import type {DatabaseSync} from 'node:sqlite';

export type ToolRelease=Readonly<{releaseVersion:string;occurrence:number}>;
export type ToolGrant=Readonly<{toolId:string;toolRevision:string;profileId:string}>;
export type ToolRegistration=Readonly<{
  id:string;revision:string;title:string;description:string;source:string;effect:'read';
  inputSchema:Readonly<Record<string,unknown>>;available:boolean;profileIds?:readonly string[];
}>;
export type ToolProfile=Readonly<{id:string;title:string;available:boolean}>;

type ErrorCode='TORI_TOOL_INVALID'|'TORI_TOOL_STALE'|'TORI_TOOL_UNAVAILABLE';
export class ToolGrantError extends Error {
  readonly code:ErrorCode;
  constructor(code:ErrorCode){super(code);this.name='ToolGrantError';this.code=code;}
}
const fail=(code:ErrorCode):never=>{throw new ToolGrantError(code);};
const id=(value:unknown):value is string=>typeof value==='string'&&/^[a-z0-9][a-z0-9_.:-]{0,127}$/i.test(value);
const revisionId=(value:unknown):value is string=>typeof value==='string'&&value.length>0&&value.length<=512&&
  !/[\u0000-\u001f\u007f]/u.test(value);
const safeRevision=(value:unknown):value is number=>Number.isSafeInteger(value)&&Number(value)>=0;
function validSelection(value:ToolRelease){
  return id(value?.releaseVersion)&&safeRevision(value.occurrence)&&value.occurrence>0;
}
function sameSelection(left:ToolRelease|undefined,right:ToolRelease|undefined){
  return !!left&&!!right&&left.releaseVersion===right.releaseVersion&&left.occurrence===right.occurrence;
}

/** Open only after the ordinary host has authenticated and resolved a workspace.
 * This is a Tori narrowing layer; it never installs a tool or grants VICT scopes.
 */
export function openToolAssignments(db:DatabaseSync,workspaceId:string){
  if(!id(workspaceId))return fail('TORI_TOOL_INVALID');
  db.exec(`
    CREATE TABLE IF NOT EXISTS tori_tool_policy_recovery_v1 (
      workspace TEXT PRIMARY KEY, revision INTEGER NOT NULL CHECK(revision>=0),
      last_occurrence INTEGER NOT NULL CHECK(last_occurrence>0), release_version TEXT
    );
    CREATE TABLE IF NOT EXISTS tori_tool_grant_recovery_v1 (
      workspace TEXT NOT NULL, release_version TEXT NOT NULL, occurrence INTEGER NOT NULL CHECK(occurrence>0),
      tool_id TEXT NOT NULL, tool_revision TEXT NOT NULL, profile_id TEXT NOT NULL,
      PRIMARY KEY(workspace,release_version,occurrence,tool_id,tool_revision,profile_id)
    );
  `);
  const readState=db.prepare('SELECT revision,last_occurrence,release_version FROM tori_tool_policy_recovery_v1 WHERE workspace=?');
  const setState=db.prepare(`INSERT INTO tori_tool_policy_recovery_v1 VALUES(?,?,?,?)
    ON CONFLICT(workspace) DO UPDATE SET revision=excluded.revision,last_occurrence=excluded.last_occurrence,
    release_version=excluded.release_version`);
  const add=db.prepare('INSERT OR IGNORE INTO tori_tool_grant_recovery_v1 VALUES(?,?,?,?,?,?)');
  const remove=db.prepare(`DELETE FROM tori_tool_grant_recovery_v1 WHERE workspace=? AND release_version=?
    AND occurrence=? AND tool_id=? AND tool_revision=? AND profile_id=?`);
  const clear=db.prepare('DELETE FROM tori_tool_grant_recovery_v1 WHERE workspace=?');
  const readGrants=db.prepare(`SELECT tool_id,tool_revision,profile_id FROM tori_tool_grant_recovery_v1
    WHERE workspace=? AND release_version=? AND occurrence=? ORDER BY tool_id,tool_revision,profile_id`);
  const findGrant=db.prepare(`SELECT 1 AS granted FROM tori_tool_grant_recovery_v1
    WHERE workspace=? AND release_version=? AND occurrence=? AND tool_id=? AND tool_revision=? AND profile_id=?`);
  function state(){
    const row=readState.get(workspaceId);
    const revision=Number(row?.revision??0), occurrence=Number(row?.last_occurrence??0);
    if(!safeRevision(revision)||!safeRevision(occurrence)||(row&&occurrence<1)||
      (row?.release_version!==undefined&&row.release_version!==null&&!id(row.release_version)))return fail('TORI_TOOL_UNAVAILABLE');
    return {revision,occurrence,selection:row?.release_version?
      {releaseVersion:String(row.release_version),occurrence}:undefined};
  }
  function transaction<T>(callback:()=>T):T{
    db.exec('BEGIN IMMEDIATE');
    try{const result=callback();db.exec('COMMIT');return result;}
    catch(error){db.exec('ROLLBACK');throw error;}
  }
  function set(change:{revision:number;occurrence:number},selection?:ToolRelease){
    if(!safeRevision(change.revision+1))return fail('TORI_TOOL_UNAVAILABLE');
    setState.run(workspaceId,change.revision+1,selection?.occurrence??change.occurrence,selection?.releaseVersion??null);
  }
  const grantArgs=(binding:ToolRelease,grant:ToolGrant)=>
    [workspaceId,binding.releaseVersion,binding.occurrence,grant.toolId,grant.toolRevision,grant.profileId] as const;
  const sameTool=(grant:ToolGrant)=>id(grant.toolId)&&revisionId(grant.toolRevision)&&id(grant.profileId);
  return Object.freeze({
    revision:()=>state().revision,
    /** Mount must first prove the selection belongs to the durable VICT occurrence.
     * Reopening the same active occurrence is idempotent. Older or retired
     * occurrences cannot reactivate. Never call this from a browser request. */
    observeSelection(selection:ToolRelease,stillCurrent:()=>boolean){
      if(!validSelection(selection))return fail('TORI_TOOL_INVALID');
      return transaction(()=>{
        if(stillCurrent()!==true)return fail('TORI_TOOL_UNAVAILABLE');
        const current=state();
        if(sameSelection(current.selection,selection))return current.revision;
        if(selection.occurrence<=current.occurrence)return fail('TORI_TOOL_STALE');
        clear.run(workspaceId);
        set(current,selection);
        return current.revision+1;
      });
    },
    /** Durable invalidation, not ordinary process shutdown, reload or temporary
     * HTTP disconnect. It advances the revision and remembers the retired epoch. */
    retireSelection(selection:ToolRelease,stillAuthorizedToRetire:()=>boolean){
      return transaction(()=>{
        if(stillAuthorizedToRetire()!==true)return fail('TORI_TOOL_UNAVAILABLE');
        const current=state();
        if(!sameSelection(current.selection,selection))return fail('TORI_TOOL_STALE');
        clear.run(workspaceId);
        set(current);
        return current.revision+1;
      });
    },
    current(selection:ToolRelease){return sameSelection(state().selection,selection);},
    snapshot(selection:ToolRelease){
      const current=state();
      if(!sameSelection(current.selection,selection))return fail('TORI_TOOL_STALE');
      const grants=readGrants.all(workspaceId,selection.releaseVersion,selection.occurrence).map(row=>({
        toolId:String(row.tool_id),toolRevision:String(row.tool_revision),profileId:String(row.profile_id),
      }));
      return {revision:current.revision,grants};
    },
    allows(selection:ToolRelease,grant:ToolGrant,stillEligible:()=>boolean){
      try{return sameTool(grant)&&sameSelection(state().selection,selection)&&stillEligible()===true&&
        !!findGrant.get(...grantArgs(selection,grant))&&stillEligible()===true&&sameSelection(state().selection,selection);}
      catch{return false;}
    },
    /** precondition is host-derived, never accepted from a request. It rechecks
     * released source/profile admission for grants and current owner for revokes. */
    change(selection:ToolRelease,expected:number,grant:ToolGrant,enabled:boolean,precondition:()=>boolean){
      if(!validSelection(selection)||!safeRevision(expected)||!sameTool(grant)||typeof enabled!=='boolean')
        return fail('TORI_TOOL_INVALID');
      return transaction(()=>{
        const current=state();
        if(current.revision!==expected||!sameSelection(current.selection,selection))return fail('TORI_TOOL_STALE');
        if(precondition()!==true)return fail('TORI_TOOL_UNAVAILABLE');
        const result=(enabled?add:remove).run(...grantArgs(selection,grant));
        if(precondition()!==true)return fail('TORI_TOOL_UNAVAILABLE');
        if(result.changes)set(current,selection);
        return current.revision+Number(!!result.changes);
      });
    },
  });
}
export type ToolAssignments=ReturnType<typeof openToolAssignments>;

/** Same closed browser contract; this port is valid only for the trusted exact
 * mounted release occurrence captured by the host. Tool descriptions/schemas
 * are already trusted static declarations, never invocation arguments.
 */
export function createToolSettingsCatalog(store:ToolAssignments,context:Readonly<{
  selection:ToolRelease;
  stillCurrent():boolean;
  profiles():readonly ToolProfile[];
  tools():readonly ToolRegistration[];
}>){
  const selection=Object.freeze({...context.selection});
  const current=()=>context.stillCurrent()===true&&store.current(selection);
  const scope=(tool:ToolRegistration,profileId:string)=>!tool.profileIds||tool.profileIds.includes(profileId);
  function registries(){
    const profiles=context.profiles();
    const tools=context.tools();
    if(profiles.some(row=>!id(row.id)||typeof row.available!=='boolean')||
      tools.some(row=>!id(row.id)||!revisionId(row.revision)||row.effect!=='read'||typeof row.available!=='boolean'||
        (row.profileIds!==undefined&&(!Array.isArray(row.profileIds)||!row.profileIds.length||
          row.profileIds.some(profileId=>!profiles.some(profile=>profile.id===profileId))||
          new Set(row.profileIds).size!==row.profileIds.length)))||
      new Set(profiles.map(row=>row.id)).size!==profiles.length||new Set(tools.map(row=>row.id)).size!==tools.length)
      return fail('TORI_TOOL_UNAVAILABLE');
    return {profiles,tools};
  }
  function view(){
    if(!current())return fail('TORI_TOOL_UNAVAILABLE');
    const {profiles,tools}=registries(),snapshot=store.snapshot(selection);
    if(!current())return fail('TORI_TOOL_UNAVAILABLE');
    return {revision:snapshot.revision,
      profiles:profiles.filter(row=>row.available).map(({id,title})=>({id,title})),
      tools:tools.map(tool=>({...tool,grantedProfileIds:snapshot.grants.filter(row=>
        row.toolId===tool.id&&row.toolRevision===tool.revision&&scope(tool,row.profileId)&&profiles.some(profile=>profile.id===row.profileId&&profile.available))
        .map(row=>row.profileId)}))};
  }
  return Object.freeze({
    view,
    command(input:unknown){
      if(!input||typeof input!=='object'||Array.isArray(input))return fail('TORI_TOOL_INVALID');
      const data=input as Record<string,unknown>;
      const keys=['action','revision','toolId','toolRevision','profileId','enabled'];
      if(Object.keys(data).length!==keys.length||keys.some(k=>!Object.hasOwn(data,k))||data.action!=='set-agent-grant'||
        !safeRevision(data.revision)||!id(data.toolId)||!revisionId(data.toolRevision)||!id(data.profileId)||
        typeof data.enabled!=='boolean')return fail('TORI_TOOL_INVALID');
      const grant={toolId:data.toolId,toolRevision:data.toolRevision,profileId:data.profileId},enabled=data.enabled;
      store.change(selection,data.revision,grant,enabled,()=>{
        if(!current())return false;
        const {profiles,tools}=registries();
        const profile=profiles.find(row=>row.id===grant.profileId);
        const tool=tools.find(row=>row.id===grant.toolId&&row.revision===grant.toolRevision);
        return !!profile&&!!tool&&(!enabled||(profile.available&&tool.available&&scope(tool,profile.id)));
      });
      return view();
    },
    allows(grant:ToolGrant){
      return store.allows(selection,grant,()=>{
        if(!current())return false;
        const {profiles,tools}=registries();
        return profiles.some(row=>row.id===grant.profileId&&row.available)&&
          tools.some(row=>row.id===grant.toolId&&row.revision===grant.toolRevision&&row.available&&scope(row,grant.profileId));
      });
    },
  });
}

export const TORI_SCENE_READ_TOOL='tori.scene-review.card.offer';
export type ToolSettingsCatalog=ReturnType<typeof createToolSettingsCatalog>;

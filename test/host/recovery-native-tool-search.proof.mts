import assert from 'node:assert/strict';
import test from 'node:test';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {ToolSearchProcessor} from '@mastra/core/processors';
import {RequestContext} from '@mastra/core/request-context';
import {createTool} from '@mastra/core/tools';
import {z} from 'zod';
import {openToolAssignments,createToolSettingsCatalog} from '../../src/host/tool-assignments.ts';

test('exact native search stages narrow a fictional registered read against durable revocation',async()=>{
  const temp=mkdtempSync(join(tmpdir(),'fictional-tori-search-'));
  let db:DatabaseSync|undefined;
  try{
    const toolId='fictional_scene_read',privateId='fictional_private_scene_read';
    const version='r1',profileId='tori',binding={releaseVersion:'r1',occurrence:1};
    const authorized={toolId,toolRevision:version,profileId};
    const toolRow=(id:string)=>({id,revision:version,title:id,description:'fictional scene notes',source:'fixture',
      effect:'read' as const,inputSchema:{type:'object'},available:true});
    function open(){
      db=new DatabaseSync(join(temp,'grants.sqlite'));
      const storage=openToolAssignments(db,'fixture-workspace');
      storage.observeSelection(binding,()=>true);
      return createToolSettingsCatalog(storage,{selection:binding,stillCurrent:()=>true,
        profiles:()=>[{id:profileId,title:'Tori',available:true}],tools:()=>[toolRow(toolId),toolRow(privateId)]});
    }
    let catalog=open();
    const set=(enabled:boolean)=>catalog.command({action:'set-agent-grant',revision:catalog.view().revision,...authorized,enabled});
    set(true);
    const context=new RequestContext([['mastra__threadId','fictional-turn']]);
    const other=new RequestContext([['mastra__threadId','different-turn']]);
    let reads=0;
    const phases=new Set<string>();
    const make=(id:string)=>createTool({id,description:'Read a fictional scene note.',inputSchema:z.object({}),
      execute:async()=>id===toolId&&catalog.allows(authorized)?{ok:++reads>0}:{ok:false}});
    const admitted=make(toolId),ungranted=make(privateId);
    const processor=()=>new ToolSearchProcessor({
      tools:{[toolId]:admitted,[privateId]:ungranted},
      injectCatalog:false,search:{autoLoad:false},storage:'in-memory',
      filter:({phase,toolName,tool,requestContext})=>{
        phases.add(phase);
        return requestContext===context&&toolName===toolId&&tool===admitted&&catalog.allows(authorized);
      },
    });
    const system:string[]=[];
    const step=(p:ToolSearchProcessor,ctx=context)=>
      p.processInputStep({tools:{},requestContext:ctx,messageList:{addSystem:(value:string)=>{system.push(value);}}} as never);
    const first=await step(processor());
    assert.deepEqual(Object.keys(first.tools).sort(),['load_tool','search_tools']);
    assert(!system.join(' ').includes(toolId)&&!system.join(' ').includes(privateId));
    const p=processor();
    const initial=await step(p);
    const search=await initial.tools.search_tools?.execute?.({query:'fictional scene notes'});
    assert.deepEqual(search.results.map(r=>r.name),[toolId]);
    assert.equal((await step(p)).tools[toolId],undefined);
    const refused=await initial.tools.load_tool?.execute?.({toolName:privateId});
    assert.equal(refused.success,false);
    const loaded=await initial.tools.load_tool?.execute?.({toolName:toolId});
    assert.equal(loaded.success,true);
    assert.equal((await step(p,other)).tools[toolId],undefined);
    const stale=(await step(p)).tools[toolId];
    assert.equal(stale,admitted);
    assert.deepEqual(await stale.execute({}),{ok:true});
    set(false);
    assert.equal((await step(p)).tools[toolId],undefined);
    assert.deepEqual(await stale.execute({}),{ok:false});
    assert.equal(reads,1);
    assert.deepEqual([...phases].sort(),['active','load','search']);
    db?.close();db=undefined;
    catalog=open();
    const restarted=await step(processor());
    const replay=await restarted.tools.load_tool?.execute?.({toolName:toolId});
    assert.equal(replay.success,false);
    assert.deepEqual(await stale.execute({}),{ok:false});
    assert.equal(reads,1);
  }finally{db?.close();rmSync(temp,{recursive:true,force:true});}
});

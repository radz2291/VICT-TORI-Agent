import assert from 'node:assert/strict';
import test from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {createNativeHelperGrants,composeToolSettingsCatalog} from '../../src/host/native-helper-tool-grants.ts';
import {createToolSettingsCatalog,openToolAssignments} from '../../src/host/tool-assignments.ts';

test('each native helper needs an exact per-agent grant, current release and independently supported route',()=>{
  const db=new DatabaseSync(':memory:');
  const profiles=()=>[{id:'tori',title:'Tori',available:true},{id:'tori.reviewer',title:'Reviewer',available:true}];
  const selected={releaseVersion:'native.base',occurrence:1};
  let active:undefined|typeof selected=selected,searchSupported=true;
  const helpers=createNativeHelperGrants({db,workspaceId:'fixture.local',frameworkIdentity:'framework.proof.1',profiles,
    supported:group=>group==='skills'||searchSupported,activeSelection:()=>active});
  helpers.mount();
  const external=openToolAssignments(db,'fixture.local');
  const sceneRelease={releaseVersion:'scene.installed',occurrence:2};
  external.observeSelection(sceneRelease,()=>true);
  const scene=createToolSettingsCatalog(external,{selection:sceneRelease,stillCurrent:()=>true,profiles,
    tools:()=>[{id:'tori.scene-review.card.offer',revision:'scene.source.1',title:'Scene Review',
      description:'Read an authorized fictional scene.',source:'Scene Review',effect:'read',available:true,inputSchema:{type:'object'}}]});
  const owner=composeToolSettingsCatalog([scene,helpers.catalog],()=>external.revision()+helpers.revision());
  const grant=(toolId:string,profileId:string,enabled=true)=>{
    const view=owner.view(), tool=view.tools.find(t=>t.id===toolId)!;
    owner.command({action:'set-agent-grant',revision:view.revision,profileId,toolId,toolRevision:tool.revision,enabled});
  };
  try{
    const has=(name:string,role='tori',release=selected,kind:'discovery'|'skills'='discovery')=>
      helpers.assigned(role,name,kind,release.releaseVersion,release.occurrence)!==undefined;
    assert.equal(owner.view().tools.length,6);
    assert(!has('search_tools')&&!has('load_tool'));
    assert(!has('search_skills','tori',selected,'skills'));
    const stale=owner.view().revision;
    grant('tori.native-helper.search_tools','tori');
    assert(has('search_tools')&&!has('search_tools','tori.reviewer')&&!has('load_tool'));
    const tool=owner.view().tools.find(t=>t.id.endsWith('load_tool'))!;
    assert.throws(()=>owner.command({action:'set-agent-grant',revision:stale,profileId:'tori',
      toolId:tool.id,toolRevision:tool.revision,enabled:true}),{code:'TORI_TOOL_STALE'});
    grant('tori.native-helper.load_tool','tori.reviewer');
    assert(!has('load_tool')&&has('load_tool','tori.reviewer'));
    assert(!has('search_tools','tori',selected,'skills'));
    assert(!has('search_tools','tori',{...selected,occurrence:2}));
    searchSupported=false;
    assert(!has('search_tools'));
    assert.throws(()=>grant('tori.native-helper.load_tool','tori'),{code:'TORI_TOOL_UNAVAILABLE'});
    grant('tori.native-helper.search_tools','tori',false);
    searchSupported=true;
    assert(!has('search_tools'));
    active=undefined;
    assert(!has('load_tool','tori.reviewer'));
    active={releaseVersion:'native.new',occurrence:2};
    assert(!has('load_tool','tori.reviewer',selected));
    assert(has('load_tool','tori.reviewer',active));
    const other=createNativeHelperGrants({db,workspaceId:'fixture.local',frameworkIdentity:'framework.proof.2',
      profiles,supported:()=>true,activeSelection:()=>active});
    other.mount();
    assert.equal(other.assigned('tori.reviewer','load_tool','discovery',active.releaseVersion,active.occurrence),undefined);
  }finally{db.close();}
});

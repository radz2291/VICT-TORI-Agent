import assert from 'node:assert/strict';
import {copyFileSync, mkdtempSync, rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {scaffold,checked} from '@victframework/scaffolder/composite';

const route='tori.desk-handoff.workspace';
const documentId='tori.desk-handoff.notes';
const file='declarations/handoff.yaml';
const element=(id:string,tag:string,children:string[])=>({id,kind:'element',tag,children});
const text=(id:string,value:string)=>({id,kind:'text',content:{type:'literal',value}});
const css=(style:Record<string,string>)=>Object.entries(style).map(([property,value])=>({property,value:{type:'text',value}}));
const nodes=Object.fromEntries([
  {...element('handoff','section',['desk','priority','next','later','laterList']),attributes:{'aria-label':'Library desk shift notes'},localStyle:css({'box-sizing':'border-box','max-width':'48rem','margin-inline':'auto',padding:'clamp(1rem, 4vw, 2rem)', 'overflow-wrap':'anywhere'})},
  element('desk','p',['deskText']),text('deskText','Willowbank Library · Evening shift'),
  element('priority','h2',['priorityText']),text('priorityText','First check'),
  element('next','p',['nextText']),text('nextText','Call the bookshop before 6 pm to confirm tomorrow’s story-time delivery. The order sheet is in the blue folder.'),
  element('later','h2',['laterText']),text('laterText','Also on the desk'),
  element('laterList','ul',['returns','room']),
  element('returns','li',['returnsText']),text('returnsText','Hold the two damaged returns for the morning repair check.'),
  element('room','li',['roomText']),text('roomText','Meeting Room B is ready for the 7 pm reading club.'),
].map(node=>[node.id,node]));

const temp=mkdtempSync(join(tmpdir(),'desk-handoff-author-'));
try {
  const authored=scaffold(temp,{app:{
    format:'vict-composite@1',
    app:{id:'tori.desk-handoff.authoring',name:'Desk Handoff authoring',revision:'1',composition:{}},
    modules:[file],
  },fragments:[[file,{
    id:'tori-desk-handoff',
    routes:[{id:route,path:'/desk-handoff',screenId:route}],
    screens:[{id:route,title:'Desk Handoff',uiDocument:{documentId,revision:'1'}}],
    documents:[{schema:'vict.ui-document@1',id:documentId,revision:'1',root:'handoff',nodes}],
    purposes:{['screen:'+route]:'Tell the incoming library desk worker what needs attention first.'},
  }]]},{});
  assert.ok(authored.created.includes(file));
  const build=checked(temp,{});
  assert.equal(build.plan.documentPlans?.[documentId+'@1']?.documentId,documentId);
  assert.ok(build.sourceEvidence.entries.some(entry=>entry.key==='document:'+documentId+'@1' && entry.span.file===file));
  copyFileSync(join(temp,file),new URL('./'+file,import.meta.url));
  console.log(JSON.stringify({created:authored.created,document:documentId,authoringVersion:build.plan.applicationVersion}));
} finally {
  rmSync(temp,{recursive:true,force:true});
}

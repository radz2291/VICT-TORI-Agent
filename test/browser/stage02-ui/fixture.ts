import { mount } from 'svelte';
import '@victframework/ui-svelte/styles.css';
import '@victframework/ui-svelte/catalog.css';
import '@victframework/ui-ai-svelte/styles.css';
import '../../../src/browser/forest.css';
import Workspace from '../../../src/browser/Workspace.svelte';
import type { Stage02Intent, Stage02View } from '../../../src/browser/stage02-port';

let stage: Stage02View = {
  revision: 1,
  entries: [
    {id:'brief',title:'Daily Brief',description:'Get a short summary of recent work.',version:'1.0.0',state:'available',scheduleLabel:'08:30 MYT',access:['Activity summaries']},
    {id:'check',title:'Scheduled Job Check',description:'See which jobs need attention.',version:'1.0.0',state:'enabled',scheduleLabel:'08:35 MYT',access:['Schedule status']},
  ],
  activity: [
    {id:'1',title:'Daily Brief',status:'uncertain',at:'2026-12-10T00:30:00.000Z',detail:'The host could not confirm the result.'},
    {id:'2',title:'Scheduled Job Check',status:'completed',at:'2026-12-10T00:35:00.000Z'},
  ],
};

mount(Workspace, {target: document.getElementById('app')!, props: {port: {
  async read() {return {revision:1,stage02:true,sessions:[{id:'chat',title:'Tori chat'}],agents:[{id:'tori',title:'Tori'}],sessionId:'chat',agentId:'tori',messages:[],run:null};},
  subscribe() {return () => {};},
  async selectSession() {}, async selectAgent() {}, async send() {}, async stop() {},
  stage02: {
    async read() {return stage;},
    async command(intent: Stage02Intent) {
      if (intent.expectedRevision !== stage.revision) throw new Error('fixture-stale');
      const revision = stage.revision + 1;
      switch (intent.kind) {
        case 'prepare':
          stage = {...stage,revision,candidate:{id:'candidate',extensionId:intent.extensionId,title:'Daily Brief',version:'1.0.0',action:intent.action,releaseVersion:'release-exact-candidate',lockDigest:'sha256:'+'a'.repeat(64),access:['Activity summaries']}};
          break;
        case 'approve':
          stage = {...stage,revision,candidate:undefined,entries:stage.entries.map(item => item.id==='brief' ? {...item,state:'enabled'} : item)};
          break;
        case 'withdraw': stage = {...stage,revision,candidate:undefined}; break;
        case 'pause':
        case 'resume': stage = {...stage,revision,entries:stage.entries.map(item => item.id===intent.extensionId ? {...item,state:intent.kind==='pause'?'paused':'enabled'} : item)}; break;
        case 'run': throw new Error('fixture-run-rejected');
      }
      return stage;
    },
  },
}}});

import assert from 'node:assert/strict';
import test from 'node:test';
import { setImmediate as tick } from 'node:timers/promises';
import type { AgentStreamEvent } from '@victframework/contracts';
import type { AgentTurnRecord } from '@victframework/runtime';
import type { NativeConversationDocument, NativeConversationRequest } from '../../src/browser/port.ts';
import { createWorkspacePorts, type WorkspaceRuntime } from '../../src/host/workspace-projection.ts';

for(const reportsPartialText of [true,false]) {
  test('a dropped provider stream is interrupted, '+(reportsPartialText?'preserving the reply and a quiet note after re-opening':'without inventing an assistant message'), async()=>{
    const release={applicationVersion:'installed',selectionOccurrence:'selected',conversationSourceDigest:'digest'};
    const document={release,plan:{sourceDigest:release.conversationSourceDigest},localState:{}} as NativeConversationDocument;
    const session={id:'workspace',title:'My workspace',profileId:'tori'};
    const turn={turnId:'turn',actorId:'owner',threadId:'thread',streamId:'stream',status:'running'} as AgentTurnRecord;
    const user={id:'saved-user',role:'user',text:'Original prompt.'} as const;
    const assistant={id:'saved-assistant',role:'assistant',text:'The part already delivered.',completion:'provider-stream-dropped'} as const;
    let saved:Awaited<ReturnType<WorkspaceRuntime['history']>>=[];
    let deliver:((event:AgentStreamEvent)=>void)|undefined;
    let finish!:(result:AgentTurnRecord)=>void;
    const runtime:WorkspaceRuntime={
      sessions:()=>[session],agents:[{id:'tori',title:'Tori'}],
      hub:{
        async subscribe(_stream:string,sub:{deliver:(event:AgentStreamEvent)=>void}){deliver=sub.deliver;},
        unsubscribe(){deliver=undefined;},
      } as WorkspaceRuntime['hub'],
      async history(){return saved;},
      async start(){return {turn,outcomePromise:new Promise(resolve=>{finish=resolve;})};},
      async stop(){assert.fail('An interrupted connection is no longer stoppable');},
    };
    const options={installedConversation:{current:()=>document,
      async dispatch(_intent:NativeConversationRequest,admit:()=>Promise<string>){await admit();return true;},
    }};
    const port=createWorkspacePorts(runtime,options)('test');
    const request:NativeConversationRequest={actionId:'tori.conversation.send',sessionId:session.id,
      projectionRevision:(await port.read()).revision,release,requestId:'test-request',text:user.text};
    assert.equal(await port.dispatchInstalledConversation!(request),true);
    if(reportsPartialText){
      deliver!({...turn,kind:'text.delta',delta:assistant.text} as AgentStreamEvent);
      const live=await port.read();
      assert.deepEqual(live.messages.map(m=>m.text),[user.text,assistant.text]);
      assert.equal(live.nativeConversation?.projection?.canStop,true);
      assert.doesNotMatch(live.nativeConversation!.projection!.transcriptData,/Provider connection interrupted/);
    }
    saved=reportsPartialText?[user,assistant]:[user];
    finish({...turn,status:'failed',errorCode:'VICT_AGENT_PROVIDER_STREAM_DROPPED'});
    await tick();

    const settled=await port.read();
    const reopened=await createWorkspacePorts(runtime,options)('new-browser').read();
    assert.equal(settled.run?.phase,'interrupted');
    assert.equal(reopened.run,null);
    for(const view of [settled,reopened]){
      assert.deepEqual(view.messages,saved);
      const projection=view.nativeConversation!.projection!;
      assert.equal(projection.activeRunId,null);
      assert.equal(projection.canStop,false);
      assert.equal(projection.canSend,true);
      const transcript=JSON.parse(projection.transcriptData);
      assert.equal(transcript.messages[0].events,undefined);
      if(reportsPartialText){
        assert.equal(transcript.messages[1].text,assistant.text);
        assert.deepEqual(transcript.messages[1].events.map(({kind,text}:{kind:string;text:string})=>[kind,text]),[
          ['text',assistant.text],['summary','Partial reply · Provider connection interrupted'],
        ]);
      }else assert.equal(transcript.messages.length,1);
    }
  });
}

import assert from 'node:assert/strict';
import test from 'node:test';
import {createChatExtensionCards,type RegisteredChatCard} from '../../src/host/chat-extension-cards.ts';

test('typed cards reject malformed proposals, scope answers, and cannot regain a stale activation',async()=>{
  const first='test.scene',second='test.other';
  const offered={prompt:'Which framing?',options:[{id:'keep',label:'Keep'},{id:'change',label:'Change'}]};
  const make=(extensionId:string):RegisteredChatCard=>({
    extensionId,contributionId:extensionId+'.choice',revision:'1',documentId:extensionId+'.card',documentRevision:'1',
    offerActionId:extensionId+'.offer',answerActionId:extensionId+'.answer',
    parseOffer(v){return v&&typeof v==='object'&&Object.keys(v).length===2&&'prompt' in v&&'options' in v
      ?v as typeof offered:undefined;},
  });
  const a=make(first),b=make(second);
  const scope={actorId:'actor-a',workspaceId:'workspace-a',sessionId:'session-a',threadId:'thread-a'};
  const other={actorId:'actor-a',workspaceId:'workspace-a',sessionId:'session-b',threadId:'thread-b'};
  const state=new Map([[first,{epoch:1,enabled:true}],[second,{epoch:1,enabled:true}]]);
  let pause:Promise<void>|undefined,atFence:(()=>void)|undefined,writeEffects=0;
  const capture=(extensionId:string)=>{
    const item=state.get(extensionId);
    return item?.enabled?{extensionId,releaseVersion:'apprel-a',selectionOccurrence:1,epoch:item.epoch}:undefined;
  };
  const current=(activation:ReturnType<typeof capture>)=>!!activation&&JSON.stringify(activation)===JSON.stringify(capture(activation.extensionId));
  let cards:ReturnType<typeof createChatExtensionCards>;
  const host={async dispatch(request:Parameters<typeof cards.authorizeAnswer>[0]['request'],context:unknown){
    const admitted=await cards.authorizeAnswer({request,context,selectionRevision:1,releaseVersion:'apprel-a'});
    if(!admitted)return {ok:false as const,code:'DENIED',message:'denied'};
    const value=await cards.commitAnswer(request.input,'native-answer-'+(++writeEffects));
    return {ok:true as const,value,receipt:{generation:'mounted-a',actionId:request.actionId,releaseVersion:'apprel-a',
      effect:'acknowledged' as const,runStatus:'completed' as const}};
  }};
  const mount={appId:'app',workspaceId:scope.workspaceId,generation:'mounted-a',selection:{releaseVersion:'apprel-a',occurrence:1},host};
  cards=createChatExtensionCards({storePath:':memory:',registrations:[a,b],current:()=>mount,questionLifetimeMs:1000,now:()=>0,
    lifecycle:{capture,isCurrent:current,async authorizes(activation){
      atFence?.();
      await pause;
      return current(activation);
    }},
    authorizeSession(actor,workspace,session){
      const match=[scope,other].find(x=>x.actorId===actor&&x.workspaceId===workspace&&x.sessionId===session);
      return match&&{id:match.sessionId,workspaceId:match.workspaceId,threadId:match.threadId};
    },
    document:()=>({plan:{},localState:{}} as never),
  });
  try{
    const offer=(registration:RegisteredChatCard,turnId:string,value:unknown=offered,activation=capture(registration.extensionId))=>
      cards.recordOffer({...scope,registration,activation:activation!,turnId,nativeRunId:'offer-'+turnId,value});
    const list=(...turns:string[])=>cards.read(scope.actorId,scope.workspaceId,scope.sessionId,turns.map(turn=>({role:'assistant',replyToRun:turn})));
    assert.equal(await offer(a,'malformed',{...offered,prompt:'<script>alert(1)</script>'}),false);
    assert.equal(await offer(a,'unknown',{...offered,renderer:'foreign'}),false);
    assert.equal(await offer(a,'duplicate-option',{...offered,options:[offered.options[0],offered.options[0]]}),false);
    assert.equal(await offer({...a},'unregistered'),false);
    assert.equal(await offer(a,'turn-a'),true);
    assert.deepEqual(await list('other-turn'),[]);
    assert.equal((await cards.read(scope.actorId,scope.workspaceId,scope.sessionId,[{role:'assistant',replyToRun:'turn-a',completion:'provider-stream-dropped'}])).length,0);
    const [card]=await list('turn-a');
    assert.ok(card);
    const answer={cardId:card.id,requestId:'answer-once',expectedRevision:card.revision,optionId:'keep'};
    assert.equal(await cards.answer(other.actorId,other.workspaceId,other.sessionId,answer),false);
    assert.equal(await cards.answer(scope.actorId,scope.workspaceId,scope.sessionId,{...answer,optionId:'missing'}),false);
    assert.equal(await cards.answer(scope.actorId,scope.workspaceId,scope.sessionId,answer),true);
    assert.equal(await cards.answer(scope.actorId,scope.workspaceId,scope.sessionId,answer),true);
    assert.equal(await cards.answer(scope.actorId,scope.workspaceId,scope.sessionId,{...answer,requestId:'answer-again'}),false);
    assert.equal((await list('turn-a'))[0]?.revision,2);
    assert.equal((await list('turn-a'))[0]?.selected,'keep');

    const old=capture(first);
    const hold=Promise.withResolvers<void>(),entered=Promise.withResolvers<void>();
    pause=hold.promise;atFence=entered.resolve;
    const late=offer(a,'late-turn',offered,old);
    await entered.promise;
    state.set(first,{epoch:2,enabled:false});
    state.set(first,{epoch:3,enabled:true});
    hold.resolve();
    assert.equal(await late,false);
    pause=undefined;atFence=undefined;
    assert.deepEqual(await list('turn-a','late-turn'),[]);
    assert.equal(await cards.answer(scope.actorId,scope.workspaceId,scope.sessionId,answer),false);
    assert.equal(await offer(a,'fresh-turn'),true);
    assert.equal(await offer(b,'different-fixture'),true);
    assert.equal((await list('fresh-turn','different-fixture')).length,2);
    state.set(first,{epoch:4,enabled:false});
    assert.deepEqual((await list('fresh-turn','different-fixture')).map(row=>row.turnId),['different-fixture']);
  }finally{cards.close();}
});


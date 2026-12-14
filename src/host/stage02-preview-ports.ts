import type {WorkspaceView} from '../browser/port.ts';
import type {LocalWorkspacePort} from './local-http.ts';
import {Stage02Error} from './stage02-http.ts';

type Factory=(browserSession:string)=>LocalWorkspacePort;
type Session=Readonly<{rebind(factory:Factory,epoch:number):Promise<void>}>;
/** Rebinds only browser projections after an already VICT-selected native
 * release is mounted. A UI epoch orders snapshots, not action/turn authority. */
export function createStage02PreviewPorts(archiveDeletionRecovered=0){
  let factory:Factory|undefined,epoch=0;
  const subscriptions=new Set<Session>();
  return {
    async switchTo(next:Factory){
      factory=next;
      const revision=++epoch;
      for(const session of subscriptions)await session.rebind(next,revision);
    },
    create(sessionId:string):LocalWorkspacePort {
      if(!factory)throw new Stage02Error('UNAVAILABLE');
      let target=factory(sessionId),activeEpoch=epoch,lastSession:string|null=null;
      let unsubscribe:(()=>void)|undefined;
      let listener:((view:WorkspaceView)=>void)|undefined;
      const capture=(view:WorkspaceView):WorkspaceView=>{
        lastSession=view.sessionId;
        return {...view,stage02Epoch:activeEpoch,...(archiveDeletionRecovered?{archiveDeletionRecovered}:{})};
      };
      async function read(){await ensureCurrent();return capture(await target.read());}
      const session:Session={
        async rebind(next,revision){
          unsubscribe?.();
          const previous=lastSession;
          target=next(sessionId);
          activeEpoch=revision;
          if(previous)await target.selectSession(previous).catch(()=>undefined);
          if(listener){
            unsubscribe=target.subscribe(v=>listener?.(capture(v)));
            listener(await read());
          }
        },
      };
      async function ensureCurrent(){if(activeEpoch!==epoch&&factory)await session.rebind(factory,epoch);}
      async function required(
        call:(port:LocalWorkspacePort)=>Promise<unknown>|undefined,
      ):Promise<void>{await ensureCurrent();const outcome=call(target);if(!outcome)throw new Stage02Error('UNAVAILABLE');await outcome;}
      return {
        read,
        async currentSessionId(){await ensureCurrent();return target.currentSessionId?target.currentSessionId():(await target.read()).sessionId;},
        subscribe(next){
          listener=next;
          subscriptions.add(session);
          unsubscribe=target.subscribe(v=>next(capture(v)));
          return ()=>{unsubscribe?.();unsubscribe=undefined;listener=undefined;subscriptions.delete(session);};
        },
        async selectSession(id){await ensureCurrent();await target.selectSession(id);lastSession=id;},
        createConversation:()=>required(x=>x.createConversation?.()),
        manageConversation:input=>required(x=>x.manageConversation?.(input)),
        async selectAgent(id,context){await ensureCurrent();return target.selectAgent(id,context);},
        selectModel:(id,revision)=>required(x=>x.selectModel?.(id,revision)),
        selectConversationModel:input=>required(x=>x.selectConversationModel?.(input)),
        inlineVersion:input=>required(x=>x.inlineVersion?.(input)),
        async decideBuilderPreparation(input,authorized){await ensureCurrent();return target.decideBuilderPreparation?.(input,authorized)??false;},
        async chatExtensionAnswer(request){await ensureCurrent();return target.chatExtensionAnswer?.(request)??false;},
        async send(text,request){await ensureCurrent();return target.send(text,request);},
        async stop(){await ensureCurrent();return target.stop();},
        async dispatchInstalledConversation(request){await ensureCurrent();return target.dispatchInstalledConversation?.(request)??false;},
        refreshAfterSettingsChange:()=>target.refreshAfterSettingsChange?.(),
        openReasoning:(id,signal)=>target.openReasoning?.(id,signal)??Promise.resolve(undefined),
      };
    },
  };
}

import {lstatSync,realpathSync} from 'node:fs';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';

const appScope='actor_id=? AND workspace_id=? AND session_id=?';
const ownStores=[
  ['scene-review.sqlite',[
    'SELECT 1 FROM tori_scene_question WHERE '+appScope+' LIMIT 1',
    'SELECT 1 FROM tori_scene_command WHERE '+appScope+' LIMIT 1',
  ]],
  ['scene-artifacts.sqlite',['SELECT 1 FROM tori_scene_artifact WHERE '+appScope+' LIMIT 1']],
  ['scene-drafts.sqlite',['SELECT 1 FROM tori_scene_draft WHERE actorId=? AND workspaceId=? AND sessionId=? LIMIT 1']],
  ['chat-extension-cards.sqlite',['SELECT 1 FROM tori_chat_extension_card WHERE '+appScope+' LIMIT 1']],
  ['stage04-builder-handoff.sqlite',['SELECT 1 FROM tori_builder_handoff_v1 WHERE actor=? AND workspace=? AND session=? LIMIT 1']],
  ['stage04-worker.sqlite',["SELECT 1 FROM tori_worker_commit_v1 WHERE actor=? AND workspace=? AND json_extract(binding,'$.originSessionId')=? LIMIT 1"]],
] as const;

/** The installed tree eraser owns native and control data only.
 * Refuse eligibility for chats with product records outside that contract. */
export function hasCumulativeChatData(directory:string,scope:{actorId:string;workspaceId:string;chatId:string}){
  for(const [name,queries] of ownStores){
    const path=join(directory,name);
    try{
      const file=lstatSync(path,{throwIfNoEntry:false});
      if(!file)continue;
      if(!file.isFile()||file.isSymbolicLink()||realpathSync(path)!==path)return true;
      const database=new DatabaseSync(path,{readOnly:true});
      try{
        if(queries.some(query=>database.prepare(query).get(scope.actorId,scope.workspaceId,scope.chatId)))return true;
      }finally{database.close();}
    }catch{return true;}
  }
  return false;
}

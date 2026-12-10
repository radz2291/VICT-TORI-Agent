import {createCipheriv,createDecipheriv,hkdfSync,randomBytes} from 'node:crypto';
import type {DatabaseSync} from 'node:sqlite';

import type {TracePart} from '../host/ordered-turn-trace.ts';
export type ThinkingDiagnostic=Readonly<{displayKind:'summary'|'reasoning'|'trace';text:string;ordered?:readonly TracePart[]}>;
export type ThinkingReply=Readonly<{id:string;turnId:string}>;
type SqlSession=Readonly<{id:string;workspaceId:string}>;

/** Owner UI diagnostics only. The chat and model histories never query this table. */
export function createThinkingDiagnostics(db:DatabaseSync, ownerId:string, vaultKey:Uint8Array){
  const key=Buffer.from(hkdfSync('sha256',vaultKey,'tori','owner-thinking-diagnostics/v1',32));
  db.exec(`CREATE TABLE IF NOT EXISTS tori_thinking_diagnostic(
    session_id TEXT NOT NULL REFERENCES tori_work_session(id) ON DELETE CASCADE,
    reply_id TEXT NOT NULL, turn_id TEXT NOT NULL, nonce BLOB NOT NULL,
    ciphertext BLOB NOT NULL, tag BLOB NOT NULL,
    PRIMARY KEY(session_id,reply_id), UNIQUE(session_id,turn_id)
  ) STRICT;`);
  function aad(session:SqlSession,reply:ThinkingReply){return Buffer.from(JSON.stringify([ownerId,session.workspaceId,session.id,reply.id,reply.turnId]));}
  return {
    save(session:SqlSession,reply:ThinkingReply,input:ThinkingDiagnostic){
      if(!input.text.trim()&&!input.ordered?.length)return;
      const nonce=randomBytes(12);
      const cipher=createCipheriv('aes-256-gcm',key,nonce);
      cipher.setAAD(aad(session,reply));
      const encrypted=Buffer.concat([cipher.update(JSON.stringify(input),'utf8'),cipher.final()]);
      db.prepare('INSERT INTO tori_thinking_diagnostic VALUES(?,?,?,?,?,?) ON CONFLICT DO NOTHING')
        .run(session.id,reply.id,reply.turnId,nonce,encrypted,cipher.getAuthTag());
    },
    read(session:SqlSession,replies:readonly ThinkingReply[]){
      const result:Array<ThinkingDiagnostic&{replyId:string}>=[];
      const get=db.prepare('SELECT nonce,ciphertext,tag FROM tori_thinking_diagnostic WHERE session_id=? AND reply_id=? AND turn_id=?');
      for(const reply of replies){
        const row=get.get(session.id,reply.id,reply.turnId);
        if(!row)continue;
        try{
          const plain=createDecipheriv('aes-256-gcm',key,row.nonce as Uint8Array);
          plain.setAAD(aad(session,reply));
          plain.setAuthTag(row.tag as Uint8Array);
          const value=JSON.parse(Buffer.concat([plain.update(row.ciphertext as Uint8Array),plain.final()]).toString('utf8'));
          if ((value.displayKind==='summary'||value.displayKind==='reasoning'||value.displayKind==='trace')&&typeof value.text==='string'&&(value.text.trim()||Array.isArray(value.ordered)))
            result.push({replyId:reply.id,displayKind:value.displayKind,text:value.text,...(Array.isArray(value.ordered)?{ordered:value.ordered}:{} )});
        }catch{/* An invalid or unreadable record must not leak or interrupt chat. */}
      }
      return result;
    },
    close(){key.fill(0);},
  };
}

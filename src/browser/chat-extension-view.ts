import type { ChatExtensionCardView } from '../host/chat-extension-cards';

/** Attach only host-projected, typed card references to existing assistant rows. */
export function presentChatExtensionCards(data:string,cards:readonly ChatExtensionCardView[]):string{
  if(!cards.length)return data;
  try{
    const parsed=JSON.parse(data);
    if(parsed?.version!==1||!Array.isArray(parsed.messages))return data;
    const byMessage=new Map<string,ChatExtensionCardView[]>();
    for(const card of cards){
      const key=card.turnId+':assistant';
      byMessage.set(key,[...(byMessage.get(key)??[]),card]);
    }
    const messages=parsed.messages.map((row:Record<string,unknown>)=>{
      const additions=row.role==='assistant'&&typeof row.id==='string'?byMessage.get(row.id):undefined;
      if(!additions?.length)return row;
      const prior=Array.isArray(row.events)?row.events:typeof row.text==='string'&&row.text
        ?[{id:row.id+':text',kind:'text',text:row.text}]:[];
      return {...row,events:[...prior,...additions.map(card=>({
        id:'tori.extension-card:'+card.id,kind:'activity',
        activity:{id:'tori.extension-card:'+card.id,title:'Interactive response',state:'completed',detail:card.prompt},
      }))]};
    });
    return JSON.stringify({version:1,messages});
  }catch{return data;}
}


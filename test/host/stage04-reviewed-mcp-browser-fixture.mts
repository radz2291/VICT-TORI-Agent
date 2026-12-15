import {readFile} from 'node:fs/promises';
import {startStandardLocalHost} from '../../src/host/standard-local-host.ts';

const {settings}=JSON.parse(await readFile(process.argv[2],'utf8'));
const original=globalThis.fetch;
globalThis.fetch=async(input,init)=>{
  const url=new URL(input instanceof Request?input.url:String(input));
  if(url.protocol!=='http:'||url.hostname!=='127.0.0.1')throw Error('External requests are not allowed in this fixture.');
  return original(input,init);
};
const host=await startStandardLocalHost({settings});
try{
  console.log(JSON.stringify({bootstrap:host.server.bootstrapUrl}));
  await new Promise<void>(resolve=>{process.once('SIGTERM',()=>resolve());process.once('SIGINT',()=>resolve());});
}finally{await host.close();}

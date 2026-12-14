import {launchWindowsTori} from './review-stage04-windows.mts';

const [workerDirectory,readyPath,...extra]=process.argv.slice(2);
if(extra.length)throw Error('Pass the prepared Windows worker directory and a fresh private ready-file path.');
await launchWindowsTori(workerDirectory,readyPath,'owner');

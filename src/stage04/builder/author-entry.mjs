import {readFileSync} from 'node:fs';
import {authorPackage} from './author.mjs';
try{process.stdout.write(JSON.stringify(authorPackage(JSON.parse(readFileSync(0,'utf8')))));}
catch{process.stderr.write('Native candidate authoring did not validate.\n');process.exitCode=1;}

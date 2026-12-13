import {canonical,isHttps} from '../program.mjs';
import {createProgramRules} from '../rules.mjs';

function serve(rules, streams) {
  let response;
  try {
    const {program,inputs,validLinks} = JSON.parse(streams.in.readAsString());
    const values = Object.values(inputs);
    const links = new Set(validLinks.map(index => values[index]));
    const {runProgram} = rules(value => links.has(value));
    response = {intent:runProgram(program,inputs)};
  } catch {
    response = {refused:'INVALID'};
  }
  streams.out.puts(JSON.stringify(response));
  streams.out.flush();
}

// The trusted entry code is passed as an argument to the pinned, precompiled
// interpreter. The guest has no filesystem preopens, even for its own source.
const source = Buffer.from('('+serve.toString()+')('+createProgramRules.toString()+',std)');
const prefix = Buffer.alloc(4);
prefix.writeInt32LE(source.length);
export function windowsRequest(payload) {
  const {program,inputs} = JSON.parse(payload);
  const validLinks = Object.entries(inputs ?? {}).flatMap(([key,value],index) =>
    program?.fields?.[key]?.codec === 'https' && isHttps(value) ? [index] : []);
  const input = Buffer.from(canonical({program,inputs,validLinks}));
  return {input, entry:Buffer.concat([prefix,source])};
}

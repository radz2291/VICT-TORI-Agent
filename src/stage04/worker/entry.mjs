import {runProgram, shape} from './program.mjs';
try {
  // The parent explicitly bounds and closes the request pipe; no other source of input.
  const chunks = [];
  for await (const chunk of process.stdin) chunks.push(chunk);
  const value = JSON.parse(new TextDecoder('utf-8', {fatal:true}).decode(Buffer.concat(chunks)));
  shape(value, ['program', 'inputs']);
  process.stdout.write(JSON.stringify({intent: runProgram(value.program, value.inputs)}));
} catch {
  process.stdout.write(JSON.stringify({refused: 'INVALID'}));
}

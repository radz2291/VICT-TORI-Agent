globalThis.fetch=()=>{throw Error('Network requests are disabled in the no-account stock SIWC fixture');};
if (!process.send) throw Error('Dedicated fixture IPC required');
process.once('message', value => {
  if (value !== 'fixture-stop') throw Error('Unexpected fixture control');
  process.disconnect();
  process.emit('SIGTERM');
});
process.channel?.unref();
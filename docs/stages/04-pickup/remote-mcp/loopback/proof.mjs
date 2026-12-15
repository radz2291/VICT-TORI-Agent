import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { createServer, request } from 'node:https';
import { Readable } from 'node:stream';
import { MCPClient, MCPServer } from '@mastra/mcp';
import { createTool } from '@mastra/core/tools';
import { z } from 'zod';

const protocolVersion = '2026-07-28';
const name = 'owned-fictional-https-mcp';
const version = '1.0.0';
const description = 'Read one fictional marker';
const schema = (key, value) => ({ $schema: 'https://json-schema.org/draft/2020-12/schema', type: 'object', properties: { [key]: { type: 'string', const: value } }, required: [key], additionalProperties: false });
const read = name => readFile(join(process.argv[2], name));
const maxBytes = 65536;
const refused = () => new Error('MCP_BOUND_FIXTURE_REFUSED');
const requestHeaders = new Set(['accept','content-type','mcp-protocol-version','mcp-method','mcp-name','mcp-session-id','last-event-id']);
function ownedFetch(url, ca, bearer, stats, shutdown) {
  const exact = url.href;
  return async (input, init = {}) => {
    if (String(input) !== exact) throw refused();
    const { method = 'GET', body, signal } = init;
    if (!['GET','POST','DELETE'].includes(method) || (body != null && (method !== 'POST' || typeof body !== 'string' || Buffer.byteLength(body) > maxBytes))) throw refused();
    const headers = {};
    for (const [name, value] of new Headers(init.headers)) {
      if (!requestHeaders.has(name)) {
        console.log(JSON.stringify({ refusedSdkHeaderName: name }));
        throw refused();
      }
      headers[name] = value;
    }
    headers.authorization = 'Bearer ' + bearer;
    const deadline = AbortSignal.any([AbortSignal.timeout(3000), shutdown, ...(signal ? [signal] : [])]);
    return new Promise((resolve, reject) => {
      const req = request({ hostname:'127.0.0.1', port:Number(url.port), path:'/mcp', method, headers,
        agent:false, ca, rejectUnauthorized:true, signal:deadline }, res => {
        const status = res.statusCode ?? 0;
        if (status < 200 || status > 599 || (status >= 300 && status < 400) || res.headers.location || res.headers['set-cookie']) {
          if (status >= 300 && status < 400) stats.refusedRedirects++;
          res.destroy();
          reject(refused());
          return;
        }
        const out = new Headers();
        for (const key of ['content-type','mcp-session-id','mcp-protocol-version']) {
          if (typeof res.headers[key] === 'string') out.set(key,res.headers[key]);
        }
        if ([204,205].includes(status)) { res.destroy(); resolve(new Response(null,{status,headers:out})); return; }
        const limited = async function*() {
          let bytes = 0;
          for await (const chunk of res) {
            bytes += chunk.length;
            if (bytes > maxBytes) { res.destroy(); throw refused(); }
            yield new Uint8Array(chunk);
          }
        };
        resolve(new Response(Readable.toWeb(Readable.from(limited())), {status,headers:out}));
      });
      req.once('error', error => {
        if (['UNABLE_TO_VERIFY_LEAF_SIGNATURE','UNABLE_TO_GET_ISSUER_CERT_LOCALLY','SELF_SIGNED_CERT_IN_CHAIN'].includes(error.code)) stats.caDenials++;
        if (error.code === 'ERR_TLS_CERT_ALTNAME_INVALID') stats.sanDenials++;
        reject(refused());
      });
      req.end(body ?? undefined);
    });
  };
}

for (const scenario of ['valid','wrong-ca','wrong-san','wrong-auth','redirect']) {
  const stats = { tlsHttpRequests:0, authorized:false, authDenials:0, caDenials:0, sanDenials:0, refusedRedirects:0, handlerCalls:0, forwarded:0, tlsProtocol:null, protocol:null };
  const registry = new Map([['fixture@1',randomBytes(32).toString('hex')],['fixture-invalid@1',randomBytes(32).toString('hex')]]);
  const targetCredential = registry.get('fixture@1');
  const tool = createTool({ id:'status', description, inputSchema:z.object({id:z.literal('sample')}).strict(), outputSchema:z.object({marker:z.literal('fixture-only')}).strict(),
    execute: async () => { stats.handlerCalls++; return {marker:'fixture-only'}; } });
  const peer = new MCPServer({ id:name,name,version,tools:{status:tool} });
  const material = scenario === 'wrong-san' ? 'wrongsan' : 'valid';
  const server = createServer({ key:await read(material+'.key'), cert:await read(material+'.pem') }, (req,res) => {
    stats.tlsHttpRequests++;
    assert.equal(req.socket.encrypted,true);
    stats.tlsProtocol = req.socket.getProtocol();
    assert.match(stats.tlsProtocol, /^TLSv1\.[23]$/);
    if (req.url === '/must-not-follow') stats.forwarded++;
    if (req.url !== '/mcp' || req.headers.host !== '127.0.0.1:' + server.address().port || req.headers.cookie || req.headers['proxy-authorization']) { res.writeHead(404).end(); return; }
    if (req.headers.authorization !== 'Bearer ' + targetCredential) { stats.authDenials++; res.writeHead(401).end(); return; }
    stats.authorized = true;
    if (scenario === 'redirect') { res.writeHead(307,{Location:'/must-not-follow'}).end(); return; }
    void peer.startHTTP({url,httpPath:'/mcp',req,res}).catch(() => { if (!res.headersSent) res.writeHead(500); res.end(); });
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const {address,port} = server.address();
  assert.equal(address,'127.0.0.1');
  const url = new URL('https://127.0.0.1:'+port+'/mcp');
  const abort = new AbortController();
  const client = new MCPClient({ servers:{ owned:{url,protocolVersion,allowedHosts:[url.host],fetch:ownedFetch(url,await read(scenario === 'wrong-ca' ? 'wrongca.pem':'goodca.pem'),registry.get(scenario === 'wrong-auth' ? 'fixture-invalid@1':'fixture@1'),stats,abort.signal)}}, timeout:4000,registerProcessHooks:false });
  try {
    const {definitions,errors,errorDetails} = await client.listToolDefinitionsWithErrors({serverNames:['owned']});
    const exposed = definitions.owned?.status;
    if (scenario === 'valid') {
      assert.deepEqual(Object.keys(errors),[]);
      assert.deepEqual(Object.keys(errorDetails),[]);
      assert.deepEqual(Object.keys(definitions),['owned']);
      assert.deepEqual(Object.keys(definitions.owned),['status']);
      assert.equal(exposed.name,'status');
      assert.equal(exposed.description,description);
      assert.equal(exposed.annotations,undefined);
      assert.equal(exposed._meta,undefined);
      assert.deepEqual(exposed.inputSchema,schema('id','sample'));
      assert.deepEqual(exposed.outputSchema,schema('marker','fixture-only'));
      assert.equal(client.getServerInfo().owned?.name,name);
      assert.equal(client.getServerInfo().owned?.version,version);
      stats.protocol = client.getServerProtocolVersions().owned;
      assert.equal(stats.protocol,protocolVersion);
      const callable = await client.toolFromDefinition({serverName:'owned',definition:exposed});
      assert.equal(client.getServerProtocolVersions().owned,protocolVersion);
      assert.deepEqual(await callable.execute({id:'sample'}),{marker:'fixture-only'});
      assert.equal(client.getServerProtocolVersions().owned,protocolVersion);
    } else {
      assert.equal(exposed,undefined);
      assert.ok(Object.keys(errors).length || Object.keys(errorDetails).length);
    }
  } finally {
    try { await client.disconnect(); } finally { abort.abort(); server.closeAllConnections(); await new Promise(r=>server.close(r)); }
  }
  assert.equal(stats.handlerCalls,scenario === 'valid' ? 1 : 0);
  assert.equal(stats.forwarded,0);
  if (scenario === 'valid') assert.ok(stats.authorized);
  if (scenario === 'wrong-ca') { assert.ok(stats.caDenials); assert.equal(stats.tlsHttpRequests,0); }
  if (scenario === 'wrong-san') { assert.ok(stats.sanDenials); assert.equal(stats.tlsHttpRequests,0); }
  if (scenario === 'wrong-auth') { assert.ok(stats.authDenials); assert.equal(stats.authorized,false); }
  if (scenario === 'redirect') assert.ok(stats.refusedRedirects);
  console.log(JSON.stringify({scenario,...stats}));
}

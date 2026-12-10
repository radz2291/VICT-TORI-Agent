import { randomBytes, randomUUID } from 'node:crypto';
import { mkdirSync, mkdtempSync, lstatSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createChatGptPlanAuth } from '../src/host/chatgpt-plan-auth.ts';
import { createChatGPTPlanModel } from '../src/host/chatgpt-plan-model.ts';
import { renderPlanReadyPage } from '../src/host/chatgpt-plan-return.ts';
import { startLocalWorkspaceServer } from '../src/host/local-http.ts';
import { makeToriPlanSelection, openNativeChatGPTPlanQualification, openNativePlanConversationQualification } from '../src/host/native-fixture.ts';
import { createWorkspacePorts } from '../src/host/workspace-projection.ts';
import { PLAN_MODEL_PREFERENCE, PLAN_PROVIDER_ID } from '../src/host/plan-model-selection.ts';
import type { MastraProviderSummaryPart } from '@victframework/mastra';

const mode = process.argv[2];
const summaryQualification = mode === '--local-chatgpt-plan-native-summary-qualification';
const nativeConversation = summaryQualification || mode === '--local-chatgpt-plan-native-conversation';
const nativeDecoder = nativeConversation || mode === '--local-chatgpt-plan-native-qualification';
if (process.argv.length !== 3 || (!nativeDecoder && mode !== '--local-chatgpt-plan-qualification'))
  throw new Error('TORI_EXPLICIT_PLAN_QUALIFICATION_REQUIRED');

/** Native qualification requires the selected public VICT package. */
const native = nativeDecoder ? await import('@victframework/mastra') : undefined;
if (nativeDecoder && typeof native?.createMastraChatGPTPlanTextModel !== 'function')
  throw new Error('TORI_NATIVE_PLAN_PACKAGE_REQUIRED');


const project = dirname(dirname(fileURLToPath(import.meta.url)));
const runtimeDir = join(project, 'var');
const assetsDir = join(runtimeDir, nativeConversation?'browser-native-candidate':'browser-build');
const hostFile = join(runtimeDir, 'chatgpt-plan-host-id');

mkdirSync(runtimeDir, { recursive: true, mode: 0o700 });
if (!lstatSync(join(assetsDir,'index.html'), {throwIfNoEntry:false})?.isFile()) throw new Error('TORI_PREVIEW_BUILD_REQUIRED');

function hostId(): string {
  try { writeFileSync(hostFile, 'urn:uuid:' + randomUUID(), { mode: 0o600, flag: 'wx' }); }
  catch (error) { if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error; }
  const stat = lstatSync(hostFile);
  if (!stat.isFile() || stat.isSymbolicLink() || stat.size !== 45) throw new Error('TORI_PLAN_HOST_ID_INVALID');
  return readFileSync(hostFile,'utf8');
}

async function readModelCatalog(token: string): Promise<readonly unknown[]> {
  const response = await fetch('https://api.openai.com/v1/models', {
    headers: { Authorization: 'Bearer ' + token, Accept: 'application/json' },
    redirect: 'error', cache: 'no-store', signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error('TORI_PLAN_MODEL_LIST_UNAVAILABLE');
  const data: unknown = await response.json();
  const models = (data as { models?: unknown } | null)?.models;
  if (!Array.isArray(models)) throw new Error('TORI_PLAN_MODEL_LIST_UNAVAILABLE');
  return models;
}

function selectQualificationModel(models:readonly unknown[]) {
  const visible = new Set(models.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object') return [];
    const {slug,visibility} = entry as {slug?:unknown;visibility?:unknown};
    return typeof slug === 'string' && visibility === 'list' ? [slug] : [];
  }));
  const chosen = PLAN_MODEL_PREFERENCE.find(id => visible.has(id));
  if (!chosen) throw new Error('TORI_PLAN_TEST_MODEL_UNAVAILABLE');
  return chosen;
}

async function startWorkspace(accessToken: string, expiresAt: number, catalog:readonly unknown[]) {
  const directory = mkdtempSync(join(runtimeDir, 'plan-qualification-'));
  const vaultKey = randomBytes(32);
  const resolveAccessToken = async (signal?: AbortSignal) => {
    signal?.throwIfAborted();
    if (Date.now() + 5000 >= expiresAt) throw new Error('TORI_PLAN_CONSENT_EXPIRED');
    return accessToken;
  };
  let planSelection:ReturnType<typeof makeToriPlanSelection>|undefined;
  let runtime:Awaited<ReturnType<typeof openNativeChatGPTPlanQualification>>;
  try {
    if(nativeConversation) {
      if(!native?.createMastraChatGPTPlanTextModel)throw new Error('TORI_NATIVE_PLAN_PACKAGE_REQUIRED');
      const factory=native.createMastraChatGPTPlanTextModel;
      // This explicit qualification does not certify the grant or enable production sharing.
      // The installed SDK must observe the exact provider event before VICT can show a frame.
      const providerSummary=summaryQualification?(() => {
        if(typeof native.createMastraProviderSummarySource!=='function')
          throw new Error('TORI_NATIVE_SUMMARY_PACKAGE_REQUIRED');
        const route={provider:PLAN_PROVIDER_ID,model:PLAN_MODEL_PREFERENCE[0],
          endpoint:'https://api.openai.com/v1/responses',adapterRevision:native.MASTRA_ADAPTER_REVISION,
          configurationRevision:'tori.qualify.openai-responses.provider-summary.r1'};
        const source=native.createMastraProviderSummarySource({route,displayEvidenceId:'tori.stage01.live-qualification-only',
          // Only the trusted native decoder can reach this local source. VICT validates its exact part shape.
          decode:part=>part as MastraProviderSummaryPart});
        return {source,route};
      })():undefined;
      planSelection=makeToriPlanSelection({catalog,expiresAt,
        createModel:modelId=>factory({modelId,resolveAccessToken,
          ...(providerSummary?.route.model===modelId?{
            summarySource:providerSummary.source,
            onSummaryDiagnostic(report){
              // Only fixed outcome labels and event counts cross this explicit test boundary.
              const {request,terminal,identityConfirmed,rawEvents,summaryEvents,summaryEventsBeforeIdentity,
                summaryTextDoneEvents,matchedDeltas,filter}=report;
              process.stdout.write('TORI_SUMMARY_DIAGNOSTIC '+JSON.stringify({request,terminal,identityConfirmed,
                rawEvents,summaryEvents,summaryEventsBeforeIdentity,summaryTextDoneEvents,matchedDeltas,filter})+'\n');
            },
          }:{}),
        })});
      runtime=await openNativePlanConversationQualification({directory,vaultKey,planSelection,providerSummary});
      if(!runtime.installedConversation||!runtime.modelSelection) {
        await runtime.close();
        throw new Error('TORI_NATIVE_CONVERSATION_REQUIRED');
      }
    } else {
      const modelId=selectQualificationModel(catalog);
      runtime = await openNativeChatGPTPlanQualification({directory,vaultKey,modelId,
        createModel: () => native
          ? native.createMastraChatGPTPlanTextModel({ modelId, resolveAccessToken })
          : createChatGPTPlanModel({ modelId, getAccessToken: resolveAccessToken,
              onDiagnostic: code => process.stdout.write(code + String.fromCharCode(10)) }),
      });
    }
  } catch(error) {planSelection?.revoke();throw error;}
  finally { vaultKey.fill(0); }
  try {
    const workspace = await startLocalWorkspaceServer({assetsDir,instructions:runtime.instructions,
      ...(nativeConversation && runtime.inspectNative?{inspectNative:runtime.inspectNative}:{}),
      createWorkspacePort:createWorkspacePorts(runtime,{qualificationMode:'chatgpt-plan',
        ...(nativeConversation?{installedConversation:runtime.installedConversation,modelSelection:runtime.modelSelection}:{}),
      }),
    });
    return {
      bootstrapUrl: workspace.bootstrapUrl,
      async close() { try { await workspace.close(); } finally {
        try { await runtime.close(); } finally {planSelection?.revoke();}
      } },
    };
  } catch(error) {try{await runtime.close();}finally{planSelection?.revoke();}throw error;}
}


const startPath = '/connect/' + randomBytes(32).toString('base64url');
const readyPath = '/ready/' + randomBytes(32).toString('base64url');
let workspace: Awaited<ReturnType<typeof startWorkspace>> | undefined;
let closed = false;
let starting = false;
let launched = false;
let ready = false;
let attempt: ReturnType<ReturnType<typeof createChatGptPlanAuth>['start']>;
let expectedHost: string;
const consentServer = createServer((req,res)=>{
  const finish = (status:number,text:string,location?:string)=>{
    res.writeHead(status, {
      'Content-Type':'text/plain; charset=utf-8','Cache-Control':'no-store','Referrer-Policy':'no-referrer',
      'X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'",'Connection':'close',
      ...(location?{Location:location}:{}),
    });
    res.end(text);
  };
  if (closed || req.method !== 'GET' || req.headers.host !== expectedHost || !req.url || req.url.length > 32000) {
    finish(404,'Not found.'); return;
  }
  if (req.url===readyPath && workspace && !ready) {
    const page = renderPlanReadyPage(workspace.bootstrapUrl);
    ready=true;
    res.writeHead(200,{'Content-Type':'text/html; charset=utf-8','Cache-Control':'no-store',
      'Referrer-Policy':'no-referrer','X-Content-Type-Options':'nosniff',
      'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; base-uri 'none'",
      'Connection':'close'});
    res.end(page);
    consentServer.close();
    return;
  }
  if (req.url===startPath && !launched) {
    launched=true;
    finish(303,'Continue to ChatGPT sign-in.',attempt.authorizationUrl);
    return;
  }
  if (!launched || starting || !req.url.startsWith('/auth/callback?')) {
    finish(404,'Not found.'); return;
  }
  starting=true;
  void (async()=>{
    try{
      const grant=await attempt.complete('http://'+expectedHost+req.url);
      const catalog=await readModelCatalog(grant.accessToken);
      if (closed) { finish(410,'The qualification expired.'); return; }
      const opened=await startWorkspace(grant.accessToken,grant.expiresAt,catalog);
      if (closed) { await opened.close(); finish(410,'The qualification expired.'); return; }
      workspace=opened;
      // Break the OAuth redirect chain with an explicit top-level local link.
      finish(303,'ChatGPT consent verified.',readyPath);
      process.stdout.write('TORI_PLAN_CONSENT_VERIFIED\n');
    }catch(error){
      const code = error instanceof Error && /^[A-Z_]{5,80}$/.test(error.message) ? error.message : 'TORI_PLAN_CONNECTION_FAILED';
      process.stderr.write(code+'\n');
      finish(400,'ChatGPT plan access could not be verified. No model request was made.');
      consentServer.close();
    }
  })();
});
await new Promise<void>((resolve,reject)=>{
  consentServer.once('error',reject);
  consentServer.listen(0,'127.0.0.1',resolve);
});
const address=consentServer.address();
if (!address || typeof address==='string') throw new Error('TORI_PLAN_LOOPBACK_UNAVAILABLE');
expectedHost='127.0.0.1:'+address.port;
try { attempt=createChatGptPlanAuth().start({hostId:hostId(),redirectUri:'http://'+expectedHost+'/auth/callback'}); }
catch(error) { consentServer.close(); throw error; }
const timer=setTimeout(()=>{void close();},15*60*1000);
timer.unref();

async function close(){
  if(closed)return;
  closed=true;
  clearTimeout(timer);
  attempt.cancel();
  consentServer.close();
  await workspace?.close();
}
process.once('SIGINT',()=>{void close();});
process.once('SIGTERM',()=>{void close();});
// One-use loopback operator handoff. Do not log the OAuth URL, callback, account or tokens.
process.stdout.write('http://'+expectedHost+startPath+'\n');

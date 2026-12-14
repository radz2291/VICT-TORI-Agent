// Used only via --import by the controlled Windows cadence fixture.
import {execFileSync} from 'node:child_process';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {registerHooks} from 'node:module';
import {resolve} from 'node:path';
import {performance} from 'node:perf_hooks';
import {pathToFileURL} from 'node:url';

const key = Symbol.for('tori.cadence.host-spans');
const now = () => performance.timeOrigin + performance.now();
const completed = [];
const deltas = new Map();
const snapshots = new Map();
const markerPattern = /Beat (ordinary-\d+-1-\d+)\./g;
const milliseconds = value => Math.round(value * 100) / 100;
const base = 'b26ac4ddec693528572c5de767106cd666631de9';
const paths = ['src','extensions','scripts/launch-tori-windows.mts','package-lock.json'];
const git = (...args) => execFileSync('git',args,{encoding:'utf8',stdio:['ignore','pipe','pipe']});
const control = process.env.TORI_CADENCE_PROJECTION_ARM === 'control';

function executableFingerprint() {
  const fingerprint=createHash('sha256').update(git('diff','--binary',base,'--',...paths));
  const untracked=git('ls-files','-z','--others','--exclude-standard','--',...paths).split('\0').filter(Boolean);
  for(const path of untracked.sort()) fingerprint.update(path+'\0').update(readFileSync(path));
  return fingerprint.digest('hex');
}
const startFingerprint = executableFingerprint();

function span(label, fn) {
  const started = now();
  const finish = () => completed.push({label, started, finished:now()});
  try {
    const result = fn();
    if (result instanceof Promise) return result.finally(finish);
    finish();
    return result;
  } catch (error) {
    finish();
    throw error;
  }
}

function recordNativeDelta(text) {
  const at = now();
  for (const [, marker] of text.matchAll(markerPattern)) {
    if (!deltas.has(marker)) deltas.set(marker, at);
  }
}

function serializeWorkspace(view) {
  const started = now();
  const json = JSON.stringify(view);
  const finished = now();
  const ms = milliseconds(finished - started);
  const bytes = Buffer.byteLength(json);
  completed.push({label:'http.serialize',started,finished});
  for (const [,marker] of json.matchAll(markerPattern)) {
    if (!snapshots.has(marker)) snapshots.set(marker,{ms,bytes});
  }
  return json;
}

function summarizeWindow(start, end) {
  const groups = new Map();
  for (const entry of completed) {
    if (entry.started < start || entry.finished > end + 1) continue;
    const group = groups.get(entry.label) ?? [];
    group.push(entry.finished - entry.started);
    groups.set(entry.label,group);
  }
  return Object.fromEntries([...groups].sort(([a],[b])=>a.localeCompare(b)).map(([label,values])=>{
    const sorted = values.sort((a,b)=>a-b);
    const lower = sorted[Math.floor((values.length - 1)/2)];
    const upper = sorted[Math.floor(values.length/2)];
    return [label,{calls:values.length,medianMs:milliseconds((lower+upper)/2),
      totalMs:milliseconds(values.reduce((sum,n)=>sum+n,0))}];
  }));
}

globalThis[key] = {
  span, recordNativeDelta, serializeWorkspace,
  provenance(){
    return {projectionArm:control?'uncoalesced-control':'working-source',
      executableDiffSha256:startFingerprint,executableUnchanged:executableFingerprint()===startFingerprint};
  },
  summarize({fixture,sent,providerAt,emitted,published}) {
    return {
      beforeProvider:summarizeWindow(sent,providerAt),
      streaming:summarizeWindow(emitted[0],published.at(-1)),
      chunks:emitted.map((provider,i)=>{
        const marker = fixture+'-1-'+(i+1);
        const native = deltas.get(marker);
        return {
          providerToNativeDeltaMs:native===undefined?null:milliseconds(native-provider),
          nativeDeltaToWorkspaceMs:native===undefined?null:milliseconds(published[i]-native),
          workspaceSnapshot:snapshots.get(marker)??null,
        };
      }),
    };
  },
};

const probe = 'globalThis[Symbol.for("tori.cadence.host-spans")]';
const wrap = (label,expression) => probe+'.span('+JSON.stringify(label)+',()=>'+expression+')';

function expression(source, target, label, optional = false) {
  if (!optional && !source.includes(target)) throw Error('Cadence source anchor missing: '+label);
  return source.replaceAll(target,wrap(label,target));
}

function measuredFunction(source, name, label, optional = false) {
  const target = 'async function '+name+'(';
  if (!source.includes(target)) {
    if (optional) return source;
    throw Error('Cadence function anchor missing: '+name);
  }
  const inner = name+'CadenceImplementation';
  const wrapper = 'function '+name+'(...args:Parameters<typeof '+inner+'>){return '+
    wrap(label,inner+'(...args)')+';}\n    async function '+inner+'(';
  return source.replace(target,wrapper);
}

function subscription(source) {
  const from=source.indexOf('      subscribe(onView){');
  const to=source.indexOf('\n      ...(runtime.chatMetadata',from);
  if(from<0||to<0)throw Error('Cadence subscription boundary missing');
  return {from,to};
}

function withoutCoalescing(source) {
  const {from,to}=subscription(source);
  if(!source.slice(from,to).includes('scheduled=setImmediate('))throw Error('Expected coalescing experiment source');
  const reference=git('show',base+':src/host/workspace-projection.ts').replaceAll('\r\n','\n');
  const saved=subscription(reference);
  // Only the subscriber scheduling implementation comes from the control.
  // The loaded native app and its authority checks are otherwise identical.
  return source.slice(0,from)+reference.slice(saved.from,saved.to)+source.slice(to);
}

const instrument = {
  'src/host/workspace-projection.ts'(source) {
    if(control)source=withoutCoalescing(source);
    const map = [
      ['runtime.oneMessageModels?.()','view.modelChoices'],
      ['runtime.turnAvailable(id)','view.sendAvailability'],
      ['opts.extensionUi?.(id)','view.extensionProjection',true],
      ['opts.chatCards.read(id,history)','view.chatCards',true],
      ['runtime.builderPreparation?.read(id,run.turn.turnId)','view.preparationDecision',true],
    ];
    for (const args of map) source=expression(source,...args);
    const delta = "if(event.kind==='text.delta')run.answer+=event.delta;";
    if (!source.includes(delta)) throw Error('Cadence native fragment anchor missing');
    source=source.replace(delta,"if(event.kind==='text.delta'){"+
      probe+".recordNativeDelta(event.delta);run.answer+=event.delta;}");
    return measuredFunction(source,'read','view.read');
  },
  'src/host/workspace-extensions.ts'(source) {
    const anchor = 'async project(sessionId:string){';
    const end = 'return {extensionSurfaces:surfaces,extensionReferences:references};';
    const from = source.indexOf(anchor), to = source.indexOf(end,from);
    if (from<0||to<0) throw Error('Cadence extension projection anchor missing');
    let onlyProjection = source.slice(from,to);
    const map = [
      ['lifecycle.authorizes(activation)','project.releaseViaLifecycle'],
      ['options.authorizeSession(options.ownerActorId,options.workspaceId,sessionId)','project.session'],
      ['entry.artifactReference?.(sessionId)','project.artifactReference'],
    ];
    for (const args of map) onlyProjection=expression(onlyProjection,...args,true);
    return source.slice(0,from)+onlyProjection+source.slice(to);
  },
  'src/host/native-fixture.ts'(source) {
    const measurements = [
      ['readSelection','admission.selection'],
      ['ownerRoute','admission.route'],
      ['derive','admission.variant'],
      ['eligibleChatTools','admission.toolEligibility'],
      ['eligibleChatSkills','admission.skillEligibility',true],
      ['stillAuthorized','authority.currentRelease'],
    ];
    for (const args of measurements) source=measuredFunction(source,...args);
    const expressions = [
      ['product.credentials.get(configured.route.credentialRef)','admission.credentialLookup'],
      ['adapter.prepare(binding.modelId,credential,modelPin,configured.effective.endpoint)','admission.prepareModel'],
    ];
    for (const args of expressions) source=expression(source,...args);
    return source;
  },
  'src/host/local-http.ts'(source) {
    const target = "res.write('event: workspace\\ndata: ' + JSON.stringify(view) + '\\n\\n');";
    if (!source.includes(target)) throw Error('Cadence workspace write anchor missing');
    return source.replace(target,target.replace('JSON.stringify(view)',probe+'.serializeWorkspace(view)'));
  },
};

const targets = new Map(Object.entries(instrument).map(([path,fn])=>[pathToFileURL(resolve(path)).href,fn]));
registerHooks({
  load(url, context, next) {
    const result = next(url,context);
    const transform = targets.get(url);
    if (!transform) return result;
    const source = (typeof result.source === 'string' ? result.source : Buffer.from(result.source).toString('utf8'))
      .replaceAll('\r\n','\n');
    return {...result,source:transform(source)};
  },
});

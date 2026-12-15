import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {isDeepStrictEqual} from 'node:util';
import {reviewedMcpFixtureId} from './reviewed-mcp-connection.ts';

const protocol='2026-07-28';
const fixtures=Object.freeze({
  'tori.mcp-fictional-pilot':'stdio',
  'tori.mcp-fictional-http-pilot':'loopback',
  [reviewedMcpFixtureId]:'reviewed',
} as const);
type ReviewedId=keyof typeof fixtures;
export const fixedMcpChecklist=Object.freeze(['fixture-only'] as const);
export function isFixedMcpFixtureId(extensionId:string):extensionId is ReviewedId{
  return Object.hasOwn(fixtures,extensionId);
}
const expectedBuild='f2033516a4d15e1ba1b4698031a422f4cb1a8093';
const expectedSet='91518b56ecd79e66bee439d89d0064a2a1b5496b7bba8d837c375ac4d94d94e5';
const release='0.4.0-r0.alpha.46fc07fd';
const fail=():never=>{throw Error('TORI_FIXED_MCP_PILOT_UNAVAILABLE');};

/** The test-only reviewed registrations are active solely in the exact hardened packed consumer.
 * No endpoint or process data flows from the extension, model, Settings, or environment variables. */
export function fixedMcpFixtureFingerprint(extensionId:string){
  if(!isFixedMcpFixtureId(extensionId))return fail();
  const receipt=JSON.parse(readFileSync(new URL('../../vendor/r0/manifest.json',import.meta.url),'utf8'));
  if(receipt.frameworkBuildCommit!==expectedBuild||receipt.frameworkSetDigest!==expectedSet||
     receipt.frameworkReleaseVersion!==release)return fail();
  return createHash('sha256').update(JSON.stringify([expectedBuild,expectedSet,release,extensionId,
    fixtures[extensionId],protocol,process.execPath,process.version,'status','fixture-only']))
    .update(readFileSync(fileURLToPath(import.meta.url))).digest('hex');
}

const probeExactFixedMcp=async(transport:'stdio'|'loopback')=>{
  const adapter=await import('@victframework/mastra');
  if(!('probeVictReadOnlyMcpFixture' in adapter)||typeof adapter.probeVictReadOnlyMcpFixture!=='function')return fail();
  const observed:unknown=await adapter.probeVictReadOnlyMcpFixture(transport);
  if(!isDeepStrictEqual(observed,{transport,tool:'status',protocolVersion:protocol,marker:'fixture-only'}))return fail();
  return Object.freeze({transport,tool:'status',protocolVersion:protocol,marker:'fixture-only'});
};

/** Connection diagnostics only. Caller is the authenticated reviewed inventory, not the model bridge. */
export const fixedMcpInventoryPack=()=>{
  fixedMcpFixtureFingerprint(reviewedMcpFixtureId); // exact hardened consumer prerequisite
  return 'sha256:'+expectedSet;
};
export async function probeFixedMcpInventory(transport:'stdio'|'loopback'){
  if(transport!=='stdio'&&transport!=='loopback')return fail();
  fixedMcpInventoryPack();
  return probeExactFixedMcp(transport);
}
/** Only used inside the selected native read action. The package probe has no host authority;
 * it returns an observation, never a NativeActionResult, and offers no cancellation API. */
export async function readFixedMcpFixture(extensionId:string,fingerprint:string,authorized:()=>Promise<boolean>,signal?:AbortSignal,reviewedTransport?:'stdio'|'loopback'){
  if(!isFixedMcpFixtureId(extensionId))return fail();
  const check=async()=>{
    if(signal?.aborted||fingerprint!==fixedMcpFixtureFingerprint(extensionId)||!await authorized())return fail();
  };
  await check();
  const fixed=fixtures[extensionId];
  const transport=fixed==='reviewed'?reviewedTransport:fixed;
  if(transport!=='stdio'&&transport!=='loopback')return fail();
  if(fixed!=='reviewed'&&reviewedTransport!==undefined)return fail();
  await check();
  await probeExactFixedMcp(transport);
  await check();
  return fixedMcpChecklist;
}

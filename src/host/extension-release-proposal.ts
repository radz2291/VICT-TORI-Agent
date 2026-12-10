import type {ApplicationReleaseRecord,AuthenticatedActorContext} from '@victframework/runtime';
import type {ControlPlaneService} from '@victframework/control';

type ReleaseContent=Pick<ApplicationReleaseRecord,'applicationId'|'applicationVersion'|'releaseVersion'|
  'activationBinding'|'rendererIdentity'|'componentRegistryIdentity'|'dataAdapterIdentity'>;
type TrustedCandidate=Readonly<{
  release:Readonly<ReleaseContent>;
  expected:Readonly<{release:string;occurrence:number|'none'}>;
}>;

/**
 * Propose but never approve or select. The candidate argument is a trusted
 * registered compilation, not a copy of a browser/model payload. The native
 * assembly owns the composition binding; VICT records approvals and guards CAS.
 */
export async function proposeExtensionRelease(input:Readonly<{
  operator:Pick<ControlPlaneService,'propose'>;
  durable:Readonly<{getRelease(releaseVersion:string):Promise<ApplicationReleaseRecord|undefined>}>;
  builder:AuthenticatedActorContext;
  candidate:TrustedCandidate;
  changesetId:string;
  expiresAt:number;
}>){
  const {release,expected}=input.candidate;
  if(expected.occurrence==='none'?expected.release!=='none':
    expected.release==='none'||!Number.isSafeInteger(expected.occurrence)||expected.occurrence<1){
    throw new Error('TORI_RELEASE_BASE_INVALID');
  }
  const published=await input.durable.getRelease(release.releaseVersion);
  const fields=['applicationId','applicationVersion','releaseVersion','activationBinding','rendererIdentity',
    'componentRegistryIdentity','dataAdapterIdentity'] as const;
  if(!published||fields.some(field=>published[field]!==release[field])){
    throw new Error('TORI_RELEASE_CANDIDATE_UNSTAGED');
  }
  return input.operator.propose(input.builder,{
    changesetId:input.changesetId,
    base:{kind:'release',subjectId:release.applicationId,expectedVersion:expected.release,
      expectedSelectionRevision:expected.occurrence},
    operations:[{kind:'select-release',applicationId:release.applicationId,releaseVersion:release.releaseVersion}],
    rationale:'Select the exact reviewed Tori extension composition.',
    riskClass:'medium',requiredApproverCount:1,expiresAt:input.expiresAt,
  });
}

export { ExtensionResolutionError } from './data.ts';
export {
  DEFAULT_PACKAGE_READ_LIMITS, EXTENSION_MANIFEST_FILE, loadExtensionPackage,
  type ExtensionManifest, type ExtensionModule, type ExtensionSnapshot, type ManifestContribution,
  type PackageReadLimits,
} from './package.ts';
export {
  bindCompiledExtensionCandidate, resolveExtensionCandidate, type CandidatePackage, type ExtensionDiagnostic,
  type ExtensionKit, type ExtensionLock, type ExtensionRegistry, type PackageIdentity, type RegisteredContribution,
  type ResolvedContribution, type ResolvedExtensionCandidate, type SelectionExpectation,
} from './resolver.ts';
export type { ExtensionConfig } from './config.ts';

/** Closed public capability projection for the ordinary local Settings host.
 * A note toggle, provider connection or installed native primitive does not
 * confer automatic memory authority. There is no enable action in this profile.
 */
export const automaticMemoryUnavailable=Object.freeze({
  schema:'tori.automatic-memory-status@1',
  observer:'unavailable',
  reflector:'unavailable',
  semanticRecall:'unavailable',
  reason:'local-memory-authority-not-qualified',
} as const);
export type AutomaticMemoryStatus=typeof automaticMemoryUnavailable;

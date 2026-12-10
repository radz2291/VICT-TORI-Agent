import { refuse, text } from './data.ts';

const number = '(0|[1-9][0-9]*)';
const suffix = '(?:-([a-zA-Z0-9-]+(?:[.][a-zA-Z0-9-]+)*))?(?:\\+([a-zA-Z0-9-]+(?:[.][a-zA-Z0-9-]+)*))?';
const versionPattern = new RegExp(`^${number}[.]${number}[.]${number}${suffix}$`, 'u');
const caretPattern = new RegExp(`^\\^${number}(?:[.]${number}(?:[.]${number})?)?$`, 'u');

function tuple(match: RegExpExecArray): readonly [bigint, bigint, bigint] {
  return [BigInt(match[1]!), BigInt(match[2] ?? '0'), BigInt(match[3] ?? '0')];
}

function parseVersion(value: string, target: string): RegExpExecArray {
  const match = versionPattern.exec(value);
  if (!match || match[4]?.split('.').some(id => /^0[0-9]+$/u.test(id))) refuse('EXTENSION_INVALID_VERSION', target);
  return match;
}

export function version(value: unknown, target: string): string {
  const input = text(value, target);
  parseVersion(input, target);
  return input;
}

export function constraint(value: unknown, target: string): string {
  const input = text(value, target);
  if (caretPattern.test(input)) return input;
  return version(input, target);
}

/** Stage 02's explicit supported grammar: exact SemVer (including exact prerelease) or a stable caret range. */
export function compatible(actual: string, expected: string): boolean {
  const candidate = parseVersion(actual, 'compatibility');
  const caret = caretPattern.exec(expected);
  if (!caret) return actual === expected;
  if (candidate[4]) return false;
  const [major, minor, patch] = tuple(candidate);
  const [lowMajor, lowMinor, lowPatch] = tuple(caret);
  if (major !== lowMajor || minor < lowMinor || (minor === lowMinor && patch < lowPatch)) return false;
  if (lowMajor > 0n || caret[2] === undefined) return true;
  if (minor !== lowMinor) return false;
  return lowMinor > 0n || caret[3] === undefined || patch === lowPatch;
}

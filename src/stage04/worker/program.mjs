// Pinned interpreter for the first declared program version.
import {createHash} from 'node:crypto';
import {createProgramRules} from './rules.mjs';

export function isHttps(value) {
  if (typeof value !== 'string') return false;
  try {
    const url = new URL(value);
    return /^https:\/\//u.test(value) && !/[\s\\]/u.test(value) &&
      !value.slice(8).split(/[/?#]/u, 1)[0].includes('@') &&
      url.protocol === 'https:' && !url.username && !url.password;
  } catch { return false; }
}

export const {fail, object, shape, runProgram} = createProgramRules(isHttps);

export function canonical(value) {
  if (Array.isArray(value)) return '[' + value.map(canonical).join(',') + ']';
  if (object(value)) return '{' + Object.keys(value).sort().map(
    key => JSON.stringify(key) + ':' + canonical(value[key])).join(',') + '}';
  if (value === null || typeof value === 'boolean' ||
      (typeof value === 'number' && Number.isFinite(value)) ||
      (typeof value === 'string' && value.isWellFormed())) return JSON.stringify(value);
  return fail('INVALID');
}

export function digest(value) {
  return 'sha256:' + createHash('sha256').update(canonical(value)).digest('hex');
}

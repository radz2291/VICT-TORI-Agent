import { createHash } from 'node:crypto';
import { isAlias, isScalar, parseDocument, visit } from 'yaml';

export type Json = null | boolean | number | string | readonly Json[] | { readonly [key: string]: Json };
export type Data = Record<string, unknown>;

export class ExtensionResolutionError extends Error {
  readonly code: string;
  readonly target: string;
  constructor(code: string, target: string) {
    // Target strings originate from fixed fields or validated public identifiers, never value text.
    super(`${code}: ${target}`);
    this.name = 'ExtensionResolutionError';
    this.code = code;
    this.target = target;
  }
}

export function refuse(code: string, target: string): never {
  throw new ExtensionResolutionError(code, target);
}

const reserved = new Set(['__proto__', 'constructor', 'prototype', '<<']);

export function record(value: unknown, target: string): Data {
  if (value === null || typeof value !== 'object' || Array.isArray(value) ||
      ![null, Object.prototype].includes(Object.getPrototypeOf(value))) {
    refuse('EXTENSION_OBJECT_REQUIRED', target);
  }
  const properties = Object.getOwnPropertyDescriptors(value);
  if (Object.getOwnPropertySymbols(value).length ||
      Object.entries(properties).some(([key, descriptor]) => reserved.has(key) || !descriptor.enumerable || !('value' in descriptor))) {
    refuse('EXTENSION_NON_DATA_OBJECT', target);
  }
  return value as Data;
}

export function shape(value: unknown, allowed: readonly string[], target: string): Data {
  const object = record(value, target);
  if (Object.keys(object).some(key => !allowed.includes(key))) refuse('EXTENSION_UNKNOWN_FIELD', target);
  return object;
}

export function array(value: unknown, target: string): unknown[] {
  if (!Array.isArray(value)) refuse('EXTENSION_ARRAY_REQUIRED', target);
  return value;
}

export function exact(value: unknown, pattern: RegExp, target: string): string {
  if (typeof value !== 'string' || !pattern.test(value)) refuse('EXTENSION_INVALID_VALUE', target);
  return value;
}

export function text(value: unknown, target: string): string {
  if (typeof value !== 'string') refuse('EXTENSION_INVALID_VALUE', target);
  return value;
}

export const identifier = (value: unknown, target: string) =>
  exact(value, /^[a-z][a-z0-9-]*(?:[.][a-z][a-z0-9-]*)+$/u, target);
export const token = (value: unknown, target: string) =>
  exact(value, /^[a-z][a-zA-Z0-9._-]*$/u, target);
export const revision = (value: unknown, target: string) =>
  exact(value, /^(?:[1-9][0-9]*|[a-z][a-z0-9.-]*)$/u, target);
export const reference = (value: unknown, target: string) =>
  exact(value, /^[a-z][a-z0-9-]*(?:[.][a-z][a-z0-9-]*)+@(?:[1-9][0-9]*|[a-z][a-z0-9.-]*)$/u, target);
export const pin = (value: unknown, target: string) =>
  exact(value, /^sha256:[a-f0-9]{64}$/u, target);
export const grant = (value: unknown, target: string) =>
  exact(value, /^[a-z][a-z0-9-]*(?:[.][a-z][a-z0-9-]*)+(?::[a-z][a-z0-9-]*(?:[.][a-z][a-z0-9-]*)+)?$/u, target);

export function distinct<T>(values: readonly T[], key: (value: T) => string, target: string): void {
  const seen = new Set<string>();
  for (const value of values) {
    const id = key(value);
    if (seen.has(id)) refuse('EXTENSION_DUPLICATE', target);
    seen.add(id);
  }
}

export const order = (a: string, b: string) => a < b ? -1 : a > b ? 1 : 0;
export const digest = (data: string | Uint8Array) => `sha256:${createHash('sha256').update(data).digest('hex')}`;

export function canonical(data: Json): string {
  if (Array.isArray(data)) return `[${data.map(canonical).join(',')}]`;
  if (data !== null && typeof data === 'object') {
    const object = data as Record<string, Json>;
    return `{${Object.keys(object).sort(order).map(key => `${JSON.stringify(key)}:${canonical(object[key]!)}`).join(',')}}`;
  }
  return JSON.stringify(data);
}

export const digestData = (data: Json) => digest(canonical(data));

/** Only for plain data constructed by the validated package/candidate boundary. */
export function freeze<T>(value: T): T {
  if (value && typeof value === 'object' && !Object.isFrozen(value)) {
    for (const child of Object.values(value)) freeze(child);
    Object.freeze(value);
  }
  return value;
}

/** Parse the non-executable extension envelope, not VICT's semantic declaration schema. */
export function parseData(source: string, target: string, json = false): unknown {
  try {
    const document = parseDocument(source, {
      strict: true, uniqueKeys: true, stringKeys: true, schema: json ? 'json' : 'core',
      merge: false, prettyErrors: false, version: '1.2',
    });
    if (document.errors.length || document.warnings.length) refuse('EXTENSION_INVALID_DATA', target);
    visit(document, {
      Node(_, node) {
        if (isAlias(node) || ('tag' in node && node.tag)) refuse('EXTENSION_UNSAFE_YAML', target);
      },
      Pair(_, pair) {
        if (!isScalar(pair.key) || typeof pair.key.value !== 'string' || reserved.has(pair.key.value)) {
          refuse('EXTENSION_INVALID_KEY', target);
        }
      },
    });
    const yaml = document.toJS({ maxAliasCount: 0 });
    return json ? JSON.parse(source) : yaml;
  } catch (error) {
    if (error instanceof ExtensionResolutionError) throw error;
    refuse('EXTENSION_INVALID_DATA', target);
  }
}

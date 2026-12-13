// Both workers share the same interpreter. The WASI guest receives an exact
// URL validation projection because it does not provide a URL implementation.
export function createProgramRules(isHttps) {
  function fail(code) {
    throw Object.assign(new Error(code), {code});
  }

  function object(value) {
    return value !== null && typeof value === 'object' &&
      !Array.isArray(value) && Object.getPrototypeOf(value) === Object.prototype;
  }

  function shape(value, keys, required = keys) {
    if (!object(value) || Object.keys(value).some(key => !keys.includes(key)) ||
        required.some(key => !Object.hasOwn(value, key))) fail('INVALID');
  }

  const id = /^[a-z][a-zA-Z0-9._-]*$/u;
  const codecs = new Set(['text', 'date', 'https', 'boolean', 'integer']);

  function valid(kind, value) {
    if (kind === 'boolean') return typeof value === 'boolean';
    if (kind === 'integer') return Number.isSafeInteger(value);
    if (typeof value !== 'string' || !value.isWellFormed() || !value.trim()) return false;
    if (kind === 'text') return true;
    if (kind === 'date') {
      if (!/^(?!0000)[0-9]{4}-[0-9]{2}-[0-9]{2}$/u.test(value)) return false;
      const date = new Date(value + 'T00:00:00.000Z');
      return !Number.isNaN(+date) && date.toISOString().slice(0, 10) === value;
    }
    if (kind === 'https') return isHttps(value);
    return false;
  }

  function runProgram(program, input) {
    shape(program, ['version', 'fields', 'output', 'effect']);
    if (program.version !== 1 || !object(program.fields) || !object(program.output)) fail('INVALID');
    shape(program.effect, ['kind', 'resource']);
    if (!['artifact.append', 'candidate.prepare'].includes(program.effect.kind) ||
        typeof program.effect.resource !== 'string' || !id.test(program.effect.resource)) fail('INVALID');
    const required = [];
    for (const [key, rule] of Object.entries(program.fields)) {
      shape(rule, ['codec', 'required']);
      if (!id.test(key) || !codecs.has(rule.codec) || typeof rule.required !== 'boolean') fail('INVALID');
      if (rule.required) required.push(key);
    }
    shape(input, Object.keys(program.fields), required);
    for (const [key, value] of Object.entries(input)) {
      if (!valid(program.fields[key].codec, value)) fail('INVALID');
    }
    const fields = [];
    for (const [key, source] of Object.entries(program.output)) {
      if (!id.test(key) || typeof source !== 'string' || !Object.hasOwn(program.fields, source)) fail('INVALID');
      if (Object.hasOwn(input, source)) fields.push([key, input[source]]);
    }
    return {kind: program.effect.kind, resource: program.effect.resource, data: Object.fromEntries(fields)};
  }

  return {fail, object, shape, runProgram};
}

import { array, canonical, distinct, order, refuse, record, shape, text, token } from './data.ts';

type Scalar = string | boolean | number;
type FieldType = 'string' | 'boolean' | 'integer' | 'number';
type Field = {
  type: FieldType;
  values?: readonly Scalar[];
  defaultValue?: Scalar;
  workspaceConfigurable: boolean;
};
export type ConfigSchema = {
  readonly fields: Readonly<Record<string, Field>>;
  readonly required: readonly string[];
};
export type ExtensionConfig = Readonly<Record<string, Scalar>>;

function scalar(value: unknown, type: FieldType, target: string): Scalar {
  if ((type === 'string' && typeof value === 'string') ||
      (type === 'boolean' && typeof value === 'boolean') ||
      (typeof value === 'number' && Number.isFinite(value) &&
        ((type === 'integer' && Number.isSafeInteger(value)) ||
        (type === 'number' && (!Number.isInteger(value) || Number.isSafeInteger(value)))))) return value as Scalar;
  refuse('EXTENSION_CONFIG_TYPE', target);
}

function member(value: Scalar, choices: readonly Scalar[] | undefined, target: string): Scalar {
  if (choices && !choices.includes(value)) refuse('EXTENSION_CONFIG_ENUM', target);
  return value;
}

export function parseConfigSchema(value: unknown, secretSlots: readonly string[]): ConfigSchema {
  const input = shape(value, ['type', 'additionalProperties', 'properties', 'required', '$schema', 'description'], 'config schema');
  if (input.type !== 'object' || input.additionalProperties !== false ||
      (input.$schema !== undefined && input.$schema !== 'https://json-schema.org/draft/2020-12/schema')) {
    refuse('EXTENSION_CONFIG_SCHEMA_UNSUPPORTED', 'config schema');
  }
  if (input.description !== undefined) text(input.description, 'config description');
  const fields: Record<string, Field> = Object.create(null);
  const slots = new Set(secretSlots);
  for (const [raw, descriptor] of Object.entries(record(input.properties, 'config properties'))) {
    const key = token(raw, 'config property');
    if (slots.has(key)) refuse('EXTENSION_SECRET_IN_CONFIG', key);
    const spec = shape(descriptor, ['type', 'enum', 'default', 'workspaceConfigurable', 'description'], 'config property');
    const type = spec.type as FieldType;
    if (!['string', 'boolean', 'integer', 'number'].includes(type)) refuse('EXTENSION_CONFIG_SCHEMA_UNSUPPORTED', key);
    if (spec.workspaceConfigurable !== undefined && typeof spec.workspaceConfigurable !== 'boolean') {
      refuse('EXTENSION_CONFIG_SCHEMA_UNSUPPORTED', key);
    }
    if (spec.description !== undefined) text(spec.description, 'config field description');
    const values = spec.enum === undefined ? undefined :
      array(spec.enum, key).map(item => scalar(item, type, key));
    if (values) {
      if (!values.length) refuse('EXTENSION_CONFIG_SCHEMA_UNSUPPORTED', key);
      distinct(values, canonical, key);
    }
    const defaultValue = Object.hasOwn(spec, 'default') ?
      member(scalar(spec.default, type, key), values, key) : undefined;
    fields[key] = { type, workspaceConfigurable: spec.workspaceConfigurable === true,
      ...(values === undefined ? {} : { values }), ...(defaultValue === undefined ? {} : { defaultValue }) };
  }
  const required = array(input.required ?? [], 'required config').map(key => token(key, 'required config key'));
  distinct(required, key => key, 'required config');
  if (required.some(key => !Object.hasOwn(fields, key))) refuse('EXTENSION_CONFIG_SCHEMA_UNSUPPORTED', 'required config');
  return { fields, required: required.sort(order) };
}

export function resolveConfig(
  schema: ConfigSchema | undefined, installation: unknown, workspace: unknown, target: string,
): ExtensionConfig {
  const config: Record<string, Scalar> = Object.create(null);
  const fields = schema?.fields ?? Object.create(null);
  for (const [key, field] of Object.entries(schema?.fields ?? {})) {
    if (field.defaultValue !== undefined) config[key] = field.defaultValue;
  }
  for (const [input, override] of [[installation, false], [workspace, true]] as const) {
    if (input === undefined) continue;
    for (const [key, candidate] of Object.entries(record(input, target))) {
      if (!Object.hasOwn(fields, key)) refuse('EXTENSION_UNKNOWN_CONFIG', target);
      const field: Field = fields[key]!;
      if (override && !field.workspaceConfigurable) refuse('EXTENSION_CONFIG_NOT_WORKSPACE_SCOPED', key);
      config[key] = member(scalar(candidate, field.type, key), field.values, key);
    }
  }
  if (schema?.required.some(key => !Object.hasOwn(config, key))) refuse('EXTENSION_CONFIG_REQUIRED', target);
  return config;
}

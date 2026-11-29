// JSON schema helpers for Claude structured outputs (contract C4), ported from the Kitchen Labs
// kit's lib/ai.ts. strictSchemaProblems is the check an app's schema must pass; toClaudeSchema
// is the copy sent to Claude; schemaMismatches checks every answer against the full schema,
// including the constraints Claude never saw.
import type { JsonSchema } from '../types';

type Node = Record<string, unknown>;

/** Constraints Claude's structured outputs reject with a 400. They are dropped from the copy sent
 *  to Claude only; schemaMismatches still checks them on the answer. */
const DROPPED_KEYWORDS = new Set([
  'minimum',
  'maximum',
  'exclusiveMinimum',
  'exclusiveMaximum',
  'multipleOf',
  'minLength',
  'maxLength',
  'pattern',
  'maxItems',
  'uniqueItems',
  'minProperties',
  'maxProperties',
]);

/** The string formats Claude's structured outputs accept; any other format is dropped. */
const ALLOWED_FORMATS = new Set(['date-time', 'time', 'date', 'duration', 'email', 'hostname', 'uri', 'ipv4', 'ipv6', 'uuid']);

/** Keywords whose value is a map from a name to a subschema. */
const SCHEMA_MAPS = new Set(['properties', '$defs', 'definitions']);

function isNode(value: unknown): value is Node {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function typesOf(node: Node): unknown[] {
  return Array.isArray(node.type) ? node.type : [node.type];
}

/**
 * Lists every way `schema` breaks Claude's strict mode (contract C4); [] means it is valid.
 * Every object needs `additionalProperties: false` and every property listed in `required`.
 * Limits Claude refuses (DROPPED_KEYWORDS, minItems above 1, unknown formats) are allowed here:
 * toClaudeSchema strips them from the copy Claude sees, and schemaMismatches checks them on the
 * answer, with one corrective retry before 'invalid_output'. Recurses into properties, items,
 * anyOf/oneOf/allOf and $defs.
 */
export function strictSchemaProblems(schema: JsonSchema): string[] {
  return problemsAt(schema, '$');
}

function problemsAt(schema: unknown, path: string): string[] {
  if (!isNode(schema)) return [];
  const problems: string[] = [];
  if (typesOf(schema).includes('object') || isNode(schema.properties)) {
    const props = isNode(schema.properties) ? schema.properties : {};
    if (schema.additionalProperties !== false) problems.push(`${path}: needs additionalProperties: false`);
    const required = Array.isArray(schema.required) ? schema.required : [];
    for (const key of Object.keys(props)) {
      if (!required.includes(key)) problems.push(`${path}.${key}: must be listed in required`);
      problems.push(...problemsAt(props[key], `${path}.${key}`));
    }
  }
  if (schema.items !== undefined) problems.push(...problemsAt(schema.items, `${path}[]`));
  for (const key of ['anyOf', 'oneOf', 'allOf'] as const) {
    const branches = schema[key];
    if (Array.isArray(branches)) branches.forEach((s, i) => problems.push(...problemsAt(s, `${path}.${key}[${i}]`)));
  }
  for (const key of ['$defs', 'definitions'] as const) {
    const defs = schema[key];
    if (isNode(defs)) for (const [name, def] of Object.entries(defs)) problems.push(...problemsAt(def, `${path}.${key}.${name}`));
  }
  return problems;
}

/**
 * The schema in the form Claude's structured outputs accept (contract C4): unsupported
 * constraints dropped, `minItems` above 1 dropped, unknown formats dropped, `oneOf` rewritten as
 * `anyOf`, and nullable enums and consts split into anyOf branches. Returns a new object and
 * never mutates the input.
 */
export function toClaudeSchema(schema: JsonSchema): JsonSchema {
  const out = convert(schema);
  return isNode(out) ? out : {};
}

function convert(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(convert);
  if (!isNode(schema)) return schema;
  const out: Node = {};
  for (const [key, value] of Object.entries(schema)) {
    if (DROPPED_KEYWORDS.has(key)) continue;
    if (key === 'minItems' && typeof value === 'number' && value > 1) continue;
    if (key === 'format' && !ALLOWED_FORMATS.has(String(value))) continue;
    if (key === 'enum' || key === 'const' || key === 'required') out[key] = structuredClone(value);
    else if (SCHEMA_MAPS.has(key) && isNode(value)) {
      out[key] = Object.fromEntries(Object.entries(value).map(([name, sub]) => [name, convert(sub)]));
    } else out[key === 'oneOf' ? 'anyOf' : key] = convert(value);
  }
  return splitTypedEnum(out);
}

/**
 * Claude checks every enum or const value against one declared type, so a nullable enum such as
 * `{ type: ['string', 'null'], enum: ['light', null] }` is a 400. This splits a type union that
 * carries enum or const into one anyOf branch per type, each with only its own values; the null
 * branch stays only when null is allowed.
 */
function splitTypedEnum(node: Node): Node {
  if (!Array.isArray(node.type) || node.type.length < 2 || !('enum' in node || 'const' in node)) return node;
  const { type, enum: values, const: constant, description, ...rest } = node;
  const isConst = 'const' in node;
  const allowed: unknown[] = isConst ? [constant] : Array.isArray(values) ? values : [];
  const branches = (type as unknown[]).flatMap((t): Node[] => {
    const own = allowed.filter((v) => isType(v, t));
    if (own.length === 0) return [];
    if (t === 'null') return [{ type: 'null' }];
    return [isConst ? { ...rest, type: t, const: constant } : { ...rest, type: t, enum: own }];
  });
  if (branches.length === 0) return node;
  const split = branches.length > 1 ? { anyOf: branches } : (branches[0] as Node);
  return description === undefined ? split : { description, ...split };
}

function isType(value: unknown, type: unknown): boolean {
  switch (type) {
    case 'null':
      return value === null;
    case 'string':
    case 'boolean':
      return typeof value === type;
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return Number.isInteger(value);
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isNode(value);
    default:
      return false;
  }
}

/** Follows a local `$ref` such as "#/$defs/step". */
function resolveRef(root: unknown, ref: string): unknown {
  if (!ref.startsWith('#')) return undefined;
  let node: unknown = root;
  for (const part of ref.slice(1).split('/').filter(Boolean)) {
    if (!isNode(node)) return undefined;
    node = node[part.replace(/~1/g, '/').replace(/~0/g, '~')];
  }
  return node;
}

/**
 * Lists the ways `value` breaks `schema` ([] means it matches): type (with ['x', 'null']
 * unions), required, additionalProperties false, enum, const, nested objects, items,
 * anyOf/oneOf/allOf, local $ref, and the numeric, length and count limits Claude never saw.
 * Each entry is a path such as `$.items[2].kind` plus the rule it broke, never the value.
 */
export function schemaMismatches(value: unknown, schema: JsonSchema): string[] {
  return mismatchesAt(value, schema, schema, '$');
}

function mismatchesAt(value: unknown, schema: unknown, root: unknown, path: string): string[] {
  if (!isNode(schema)) return [];
  if (typeof schema.$ref === 'string') {
    const target = resolveRef(root, schema.$ref);
    return target === undefined ? [`${path}: unknown $ref`] : mismatchesAt(value, target, root, path);
  }
  for (const key of ['anyOf', 'oneOf'] as const) {
    const options = schema[key];
    if (Array.isArray(options) && !options.some((s) => mismatchesAt(value, s, root, path).length === 0)) {
      return [`${path}: matches none of ${key}`];
    }
  }
  const problems: string[] = [];
  if (Array.isArray(schema.allOf)) for (const s of schema.allOf) problems.push(...mismatchesAt(value, s, root, path));
  if (schema.type !== undefined) {
    const types = typesOf(schema);
    if (!types.some((t) => isType(value, t))) return [...problems, `${path}: expected ${types.join(' | ')}`];
  }
  const same = (a: unknown) => a === value || JSON.stringify(a) === JSON.stringify(value);
  if (Array.isArray(schema.enum) && !schema.enum.some(same)) problems.push(`${path}: not one of the allowed values`);
  if ('const' in schema && !same(schema.const)) problems.push(`${path}: not the required value`);
  problems.push(...limitMismatches(value, schema, path));
  if (isNode(value)) {
    const props = isNode(schema.properties) ? schema.properties : {};
    for (const key of Array.isArray(schema.required) ? schema.required : []) {
      if (typeof key === 'string' && !(key in value)) problems.push(`${path}.${key}: missing`);
    }
    for (const [key, v] of Object.entries(value)) {
      if (key in props) problems.push(...mismatchesAt(v, props[key], root, `${path}.${key}`));
      else if (schema.additionalProperties === false) problems.push(`${path}.${key}: not allowed`);
      else if (isNode(schema.additionalProperties)) {
        problems.push(...mismatchesAt(v, schema.additionalProperties, root, `${path}.${key}`));
      }
    }
  }
  if (Array.isArray(value) && schema.items !== undefined) {
    value.forEach((v, i) => problems.push(...mismatchesAt(v, schema.items, root, `${path}[${i}]`)));
  }
  return problems;
}

function num(schema: Node, key: string): number | undefined {
  const v = schema[key];
  return typeof v === 'number' ? v : undefined;
}

/** The constraints toClaudeSchema drops (plus minItems), checked locally on the answer. */
function limitMismatches(value: unknown, schema: Node, path: string): string[] {
  const problems: string[] = [];
  const below = (limit: number | undefined, n: number, label: string) => {
    if (limit !== undefined && n < limit) problems.push(`${path}: ${label} below ${limit}`);
  };
  const above = (limit: number | undefined, n: number, label: string) => {
    if (limit !== undefined && n > limit) problems.push(`${path}: ${label} above ${limit}`);
  };
  if (typeof value === 'number') {
    below(num(schema, 'minimum'), value, 'value');
    above(num(schema, 'maximum'), value, 'value');
    const exMin = num(schema, 'exclusiveMinimum');
    if (exMin !== undefined && value <= exMin) problems.push(`${path}: value not above ${exMin}`);
    const exMax = num(schema, 'exclusiveMaximum');
    if (exMax !== undefined && value >= exMax) problems.push(`${path}: value not below ${exMax}`);
    const step = num(schema, 'multipleOf');
    if (step !== undefined && step > 0 && !Number.isInteger(Number((value / step).toFixed(9)))) {
      problems.push(`${path}: not a multiple of ${step}`);
    }
  }
  if (typeof value === 'string') {
    const length = [...value].length;
    below(num(schema, 'minLength'), length, 'length');
    above(num(schema, 'maxLength'), length, 'length');
    if (typeof schema.pattern === 'string') {
      try {
        if (!new RegExp(schema.pattern, 'u').test(value)) problems.push(`${path}: does not match the pattern`);
      } catch {
        // A pattern JavaScript cannot compile is skipped rather than failing every answer.
      }
    }
  }
  if (Array.isArray(value)) {
    below(num(schema, 'minItems'), value.length, 'item count');
    above(num(schema, 'maxItems'), value.length, 'item count');
    if (schema.uniqueItems === true && new Set(value.map((v) => JSON.stringify(v))).size !== value.length) {
      problems.push(`${path}: items are not unique`);
    }
  }
  if (isNode(value)) {
    const count = Object.keys(value).length;
    below(num(schema, 'minProperties'), count, 'property count');
    above(num(schema, 'maxProperties'), count, 'property count');
  }
  return problems;
}

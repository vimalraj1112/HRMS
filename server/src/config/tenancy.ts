import { AsyncLocalStorage } from 'node:async_hooks';
import { Prisma } from '@prisma/client';
import { ApiError } from '../utils/ApiError';

/**
 * Which company the current piece of work belongs to.
 *
 * - `company`: a signed-in request (or a job started by one). Every query on a
 *   company-owned table is limited to this company and every new row gets it.
 * - `system`:  work that is not done on behalf of one company — signing in,
 *   password reset links, registration, the platform console, start-up jobs.
 *   Queries are not filtered, so code running here must filter itself.
 *
 * With no context at all, any query on a company-owned table throws. Nothing
 * can quietly read or write across companies because a context was forgotten.
 */
export type TenantContext = { kind: 'company'; companyId: string } | { kind: 'system' };

const storage = new AsyncLocalStorage<TenantContext>();

const isThenable = (value: unknown): value is PromiseLike<unknown> =>
  typeof value === 'object' && value !== null && typeof (value as { then?: unknown }).then === 'function';

/**
 * Prisma queries are lazy: they only start when `.then()` is called. Calling it
 * here, inside the context, makes `runAsSystem(() => prisma.x.find(...))` run
 * the query in that context rather than whenever the caller awaits it.
 */
function runIn<T>(context: TenantContext, fn: () => T): T {
  return storage.run(context, () => {
    const result = fn();
    if (!isThenable(result)) return result;
    return new Promise((resolve, reject) => {
      result.then(resolve, reject);
    }) as T;
  });
}

export function runWithCompany<T>(companyId: string, fn: () => T): T {
  return runIn({ kind: 'company', companyId }, fn);
}

export function runAsSystem<T>(fn: () => T): T {
  return runIn({ kind: 'system' }, fn);
}

export function getTenantContext(): TenantContext | undefined {
  return storage.getStore();
}

/** The current company; throws outside a company context. */
export function currentCompanyId(): string {
  const context = storage.getStore();
  if (context?.kind !== 'company') throw ApiError.internal('No company context for this operation');
  return context.companyId;
}

/** The current company, or null in a system context. */
export function currentCompanyIdOrNull(): string | null {
  const context = storage.getStore();
  return context?.kind === 'company' ? context.companyId : null;
}

/* ───────────────────────────── Model metadata ───────────────────────────── */

interface ModelInfo {
  /** Relation field name -> related model name. */
  relations: Map<string, string>;
  /** Relation fields this model holds the foreign key for (e.g. Goal.employee). */
  owningRelations: Set<string>;
}

const models = new Map<string, ModelInfo>();
for (const model of Prisma.dmmf.datamodel.models) {
  const relations = new Map<string, string>();
  const owningRelations = new Set<string>();
  for (const field of model.fields) {
    if (field.kind !== 'object') continue;
    relations.set(field.name, field.type);
    if (field.relationFromFields?.length) owningRelations.add(field.name);
  }
  models.set(model.name, { relations, owningRelations });
}

/** Tokens that only ever travel through system flows (looked up by hash). */
const SYSTEM_ONLY = new Set(['Company', 'CompanyVerificationToken']);

/** Models whose rows belong to a company: every model with a companyId column. */
export const TENANT_MODELS: ReadonlySet<string> = new Set(
  Prisma.dmmf.datamodel.models
    .filter((model) => !SYSTEM_ONLY.has(model.name) && model.fields.some((field) => field.name === 'companyId'))
    .map((model) => model.name),
);

/* ───────────────────────────── Query rewriting ───────────────────────────── */

type Data = Record<string, unknown>;

const isObject = (value: unknown): value is Data =>
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Date);

const each = (value: unknown, fn: (item: unknown) => unknown): unknown =>
  Array.isArray(value) ? value.map(fn) : fn(value);

/** Nested writes (create / connect inside a relation field) get the company too. */
function scopeNested(model: string, data: unknown, companyId: string): unknown {
  if (!isObject(data)) return data;
  const info = models.get(model);
  if (!info) return data;

  const output: Data = { ...data };
  for (const [field, value] of Object.entries(data)) {
    const target = info.relations.get(field);
    if (!target || !TENANT_MODELS.has(target) || !isObject(value)) continue;

    const nested: Data = { ...value };
    if (nested.create !== undefined) nested.create = each(nested.create, (item) => withCompany(target, item, companyId));
    if (isObject(nested.createMany) && Array.isArray(nested.createMany.data)) {
      nested.createMany = {
        ...nested.createMany,
        data: nested.createMany.data.map((item: unknown) => (isObject(item) ? { ...item, companyId } : item)),
      };
    }
    if (nested.connectOrCreate !== undefined) {
      nested.connectOrCreate = each(nested.connectOrCreate, (item) =>
        isObject(item)
          ? { ...item, where: { ...(item.where as Data), companyId }, create: withCompany(target, item.create, companyId) }
          : item,
      );
    }
    if (nested.upsert !== undefined) {
      nested.upsert = each(nested.upsert, (item) =>
        isObject(item)
          ? {
              ...item,
              ...(item.where ? { where: { ...(item.where as Data), companyId } } : {}),
              create: withCompany(target, item.create, companyId),
              update: scopeNested(target, item.update, companyId),
            }
          : item,
      );
    }
    if (nested.connect !== undefined) {
      nested.connect = each(nested.connect, (item) => (isObject(item) ? { ...item, companyId } : item));
    }
    if (nested.set !== undefined) {
      nested.set = each(nested.set, (item) => (isObject(item) ? { ...item, companyId } : item));
    }
    output[field] = nested;
  }
  return output;
}

/**
 * Adds the company to new-row data. Prisma does not allow mixing scalar foreign
 * keys with `connect`-style parent relations, so it follows the data's style:
 * a parent relation written as an object (`employee: { connect }`) means the
 * relation style; otherwise (scalar ids, child `create`s) the scalar column.
 */
function withCompany(model: string, data: unknown, companyId: string): unknown {
  if (!isObject(data)) return data;
  const scoped = scopeNested(model, data, companyId) as Data;
  const info = models.get(model);
  const usesRelationObjects =
    info !== undefined &&
    Object.entries(scoped).some(
      ([field, value]) => field !== 'company' && info.owningRelations.has(field) && isObject(value),
    );

  const { companyId: _ignored, company: _ignoredRelation, ...rest } = scoped;
  return usesRelationObjects ? { ...rest, company: { connect: { id: companyId } } } : { ...rest, companyId };
}

const FILTERED_OPERATIONS = new Set([
  'findUnique',
  'findUniqueOrThrow',
  'findFirst',
  'findFirstOrThrow',
  'findMany',
  'count',
  'aggregate',
  'groupBy',
  'update',
  'updateMany',
  'updateManyAndReturn',
  'delete',
  'deleteMany',
  'upsert',
]);

export function scopeArgs(model: string, operation: string, args: unknown, companyId: string): Data {
  const scoped: Data = { ...((args ?? {}) as Data) };

  if (FILTERED_OPERATIONS.has(operation)) scoped.where = { ...((scoped.where ?? {}) as Data), companyId };

  switch (operation) {
    case 'create':
      scoped.data = withCompany(model, scoped.data, companyId);
      break;
    case 'createMany':
    case 'createManyAndReturn':
      scoped.data = each(scoped.data, (item) => {
        if (!isObject(item)) return item;
        const { company: _ignored, ...rest } = item;
        return { ...rest, companyId };
      });
      break;
    case 'update':
    case 'updateMany':
    case 'updateManyAndReturn': {
      // A row can never be moved to another company.
      const data = scopeNested(model, scoped.data, companyId) as Data;
      if (isObject(data)) {
        const { companyId: _ignored, company: _ignoredRelation, ...rest } = data;
        scoped.data = rest;
      }
      break;
    }
    case 'upsert': {
      scoped.create = withCompany(model, scoped.create, companyId);
      const update = scopeNested(model, scoped.update, companyId) as Data;
      if (isObject(update)) {
        const { companyId: _ignored, company: _ignoredRelation, ...rest } = update;
        scoped.update = rest;
      }
      break;
    }
    default:
      break;
  }
  return scoped;
}

export const tenantExtension = Prisma.defineExtension({
  name: 'tenant-isolation',
  query: {
    $allModels: {
      $allOperations({ model, operation, args, query }) {
        if (!TENANT_MODELS.has(model)) return query(args);

        const context = storage.getStore();
        if (!context) {
          throw ApiError.internal(`Refusing ${model}.${operation}: no company context`);
        }
        if (context.kind === 'system') return query(args);

        return query(scopeArgs(model, operation, args, context.companyId) as typeof args);
      },
    },
  },
});

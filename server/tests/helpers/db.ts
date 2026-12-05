import { prisma } from '../../src/config/prisma';
import { runWithCompany } from '../../src/config/tenancy';
import { DEMO_COMPANY_SLUG } from '../../prisma/seed';

let demoCompany: Promise<string> | undefined;

/** Id of the seeded demo company (SuperLink), which every seeded account belongs to. */
export function demoCompanyId(): Promise<string> {
  demoCompany ??= prisma.company.findUniqueOrThrow({ where: { slug: DEMO_COMPANY_SLUG }, select: { id: true } }).then((c) => c.id);
  return demoCompany;
}

/**
 * Runs `fn` inside one company, as an authenticated request would. Prisma
 * queries start when awaited, so the await must happen inside the context.
 */
export async function asCompany<T>(companyId: string, fn: () => PromiseLike<T> | T): Promise<T> {
  return runWithCompany(companyId, async () => await fn());
}

function scopedClient(companyId: () => Promise<string>): typeof prisma {
  return new Proxy(prisma, {
    get(target, property) {
      const value: unknown = Reflect.get(target, property);
      if (typeof property !== 'string' || property.startsWith('$') || typeof value !== 'object' || value === null) {
        return value;
      }
      return new Proxy(value, {
        get(delegate, operation) {
          const method: unknown = Reflect.get(delegate, operation);
          if (typeof method !== 'function') return method;
          return async (...args: unknown[]) => {
            const id = await companyId();
            return asCompany(id, () => (method as (...a: unknown[]) => PromiseLike<unknown>).apply(delegate, args));
          };
        },
      });
    },
  });
}

/**
 * The Prisma client as the demo company: test setup and assertions see and
 * create only that company's rows, exactly like the API does for its users.
 */
export const db = scopedClient(demoCompanyId);

/** The Prisma client as any other company (for cross-company tests). */
export function dbFor(companyId: string): typeof prisma {
  return scopedClient(() => Promise.resolve(companyId));
}

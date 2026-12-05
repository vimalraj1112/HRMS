import { PrismaClient } from '@prisma/client';
import { env, isProduction } from './env';
import { logger } from './logger';
import { tenantExtension } from './tenancy';

function createClient() {
  const base = new PrismaClient({
    log: [
      { emit: 'event', level: 'warn' },
      { emit: 'event', level: 'error' },
    ],
    datasources: { db: { url: env.DATABASE_URL } },
  });

  base.$on('warn' as never, (event: { message: string }) => logger.warn({ target: 'prisma' }, event.message));
  base.$on('error' as never, (event: { message: string }) => logger.error({ target: 'prisma' }, event.message));

  // Every query on a company-owned table is limited to the current company (see tenancy.ts).
  return base.$extends(tenantExtension);
}

type ScopedClient = ReturnType<typeof createClient>;

const globalForPrisma = globalThis as unknown as { prisma?: ScopedClient };

export const prisma: ScopedClient = globalForPrisma.prisma ?? createClient();

if (!isProduction) globalForPrisma.prisma = prisma;

export async function connectDatabase(): Promise<void> {
  await prisma.$connect();
  logger.info('Database connection established');
}

export async function disconnectDatabase(): Promise<void> {
  await prisma.$disconnect();
}

export type Prisma = typeof prisma;

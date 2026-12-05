/**
 * Production first-run setup. No demo data. Safe to run on every deploy: an
 * account that already exists is never changed, so passwords set later in the
 * app are never overwritten.
 *
 * 1. Platform Admin (BOOTSTRAP_PLATFORM_ADMIN_EMAIL / _PASSWORD): manages the
 *    companies on the platform. Belongs to no company and cannot open any
 *    company's HR data.
 * 2. Company Admin (BOOTSTRAP_ADMIN_EMAIL / _PASSWORD): the first company's
 *    Super Admin, with an employee record. On an existing install the company
 *    already exists (the multi-company migration created it from the saved
 *    data). On a fresh install it is created from BOOTSTRAP_COMPANY_NAME.
 *
 *   npm run db:bootstrap --workspace server
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { Role } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const POLICY = [/.{8,}/, /[a-z]/, /[A-Z]/, /[0-9]/];
const POLICY_MESSAGE = 'must be at least 8 characters with upper and lower case letters and a number.';

function slugify(name: string): string {
  return (
    name
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'company'
  );
}

async function main(): Promise<void> {
  // Imported after dotenv so the app config sees the environment.
  const { prisma } = await import('../src/config/prisma');
  const { runAsSystem, runWithCompany } = await import('../src/config/tenancy');
  const { hashPassword } = await import('../src/utils/password');
  const { provisionCompanyDefaults } = await import('../src/modules/companies/company-defaults');

  try {
    await runAsSystem(async () => {
      await bootstrapPlatformAdmin();
      await bootstrapCompanyAdmin();
    });
  } finally {
    await prisma.$disconnect();
  }

  async function bootstrapPlatformAdmin(): Promise<void> {
    const email = (process.env.BOOTSTRAP_PLATFORM_ADMIN_EMAIL ?? '').trim().toLowerCase();
    const password = process.env.BOOTSTRAP_PLATFORM_ADMIN_PASSWORD ?? '';
    if (!email) {
      console.log('[bootstrap] BOOTSTRAP_PLATFORM_ADMIN_EMAIL not set; skipping Platform Admin setup.');
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { isPlatformAdmin: true } });
    if (existing) {
      console.log(`[bootstrap] ${email} already exists${existing.isPlatformAdmin ? ' (Platform Admin)' : ' as a company account'}; nothing changed.`);
      return;
    }
    if (!POLICY.every((rule) => rule.test(password))) {
      throw new Error(`BOOTSTRAP_PLATFORM_ADMIN_PASSWORD ${POLICY_MESSAGE}`);
    }

    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        role: Role.EMPLOYEE,
        isPlatformAdmin: true,
        companyId: null,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    console.log(`[bootstrap] Platform Admin ${email} created.`);
  }

  /** The company the Company Admin belongs to: the only one, the named one, or a new one. */
  async function resolveCompany(adminEmail: string): Promise<{ id: string; name: string }> {
    const companyName = (process.env.BOOTSTRAP_COMPANY_NAME ?? '').trim();
    const companies = await prisma.company.findMany({ select: { id: true, name: true, slug: true }, take: 2 });

    if (companyName) {
      const named = await prisma.company.findUnique({ where: { slug: slugify(companyName) }, select: { id: true, name: true } });
      if (named) return named;
    } else if (companies.length === 1 && companies[0]) {
      return companies[0];
    } else if (companies.length === 0) {
      throw new Error('BOOTSTRAP_COMPANY_NAME is required to create the first company.');
    } else {
      throw new Error('Several companies exist; set BOOTSTRAP_COMPANY_NAME to choose the Company Admin\'s company.');
    }

    const now = new Date();
    return prisma.company.create({
      data: {
        name: companyName,
        slug: slugify(companyName),
        email: adminEmail,
        status: 'ACTIVE',
        emailVerifiedAt: now,
        approvedAt: now,
      },
      select: { id: true, name: true },
    });
  }

  async function bootstrapCompanyAdmin(): Promise<void> {
    const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? '').trim().toLowerCase();
    const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
    const firstName = (process.env.BOOTSTRAP_ADMIN_FIRST_NAME ?? 'Super').trim() || 'Super';
    const lastName = (process.env.BOOTSTRAP_ADMIN_LAST_NAME ?? 'Admin').trim() || 'Admin';

    if (!email) {
      console.log('[bootstrap] BOOTSTRAP_ADMIN_EMAIL not set; skipping Company Admin setup.');
      return;
    }

    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (existing) {
      console.log(`[bootstrap] ${email} already exists (${existing.role}); nothing changed.`);
      return;
    }
    if (!POLICY.every((rule) => rule.test(password))) {
      throw new Error(`BOOTSTRAP_ADMIN_PASSWORD ${POLICY_MESSAGE}`);
    }

    const company = await resolveCompany(email);
    const passwordHash = await hashPassword(password);

    await runWithCompany(company.id, async () => {
      await provisionCompanyDefaults();
      let employeeCode = 'ADM0001';
      for (let index = 2; await prisma.employee.findFirst({ where: { employeeCode }, select: { id: true } }); index += 1) {
        employeeCode = `ADM${String(index).padStart(4, '0')}`;
      }

      const today = new Date();
      const joiningDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
      const employee =
        (await prisma.employee.findFirst({ where: { email }, select: { id: true } })) ??
        (await prisma.employee.create({
          data: { employeeCode, firstName, lastName, email, joiningDate },
          select: { id: true },
        }));

      await prisma.user.create({
        data: {
          email,
          passwordHash,
          role: Role.SUPER_ADMIN,
          employeeId: employee.id,
          mustChangePassword: false,
          passwordChangedAt: new Date(),
        },
      });
    });
    console.log(`[bootstrap] Company Admin ${email} created for "${company.name}". Sign in and change the password if it was shared.`);
  }
}

main().catch((error: unknown) => {
  console.error('[bootstrap] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

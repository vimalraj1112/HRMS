/**
 * Production first-run setup: creates ONE Super Admin (with an employee record)
 * from BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD. No demo data.
 *
 * Safe to run on every deploy: if that account already exists nothing changes,
 * so the password set later in the app is never overwritten.
 *
 *   npm run db:bootstrap --workspace server
 */
import path from 'node:path';
import dotenv from 'dotenv';
import { Role } from '@prisma/client';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const POLICY = [/.{8,}/, /[a-z]/, /[A-Z]/, /[0-9]/];

async function main(): Promise<void> {
  const email = (process.env.BOOTSTRAP_ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD ?? '';
  const firstName = (process.env.BOOTSTRAP_ADMIN_FIRST_NAME ?? 'Super').trim() || 'Super';
  const lastName = (process.env.BOOTSTRAP_ADMIN_LAST_NAME ?? 'Admin').trim() || 'Admin';

  if (!email) {
    console.log('[bootstrap] BOOTSTRAP_ADMIN_EMAIL not set; skipping Super Admin setup.');
    return;
  }

  // Imported after dotenv so the app config sees the environment.
  const { prisma } = await import('../src/config/prisma');
  const { hashPassword } = await import('../src/utils/password');

  try {
    const existing = await prisma.user.findUnique({ where: { email }, select: { id: true, role: true } });
    if (existing) {
      console.log(`[bootstrap] ${email} already exists (${existing.role}); nothing changed.`);
      return;
    }
    if (!POLICY.every((rule) => rule.test(password))) {
      throw new Error('BOOTSTRAP_ADMIN_PASSWORD must be at least 8 characters with upper and lower case letters and a number.');
    }

    let employeeCode = 'ADM0001';
    for (let index = 2; await prisma.employee.findUnique({ where: { employeeCode }, select: { id: true } }); index += 1) {
      employeeCode = `ADM${String(index).padStart(4, '0')}`;
    }

    const today = new Date();
    const joiningDate = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()));
    const employee = await prisma.employee.upsert({
      where: { email },
      update: {},
      create: { employeeCode, firstName, lastName, email, joiningDate },
      select: { id: true },
    });

    await prisma.user.create({
      data: {
        email,
        passwordHash: await hashPassword(password),
        role: Role.SUPER_ADMIN,
        employeeId: employee.id,
        mustChangePassword: false,
        passwordChangedAt: new Date(),
      },
    });
    console.log(`[bootstrap] Super Admin ${email} created. Sign in and change the password from the account menu if it was shared.`);
  } finally {
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => {
  console.error('[bootstrap] failed:', error instanceof Error ? error.message : error);
  process.exit(1);
});

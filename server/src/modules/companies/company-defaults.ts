import type { ChecklistKind, ChecklistOwner } from '@prisma/client';
import { prisma } from '../../config/prisma';

/**
 * The starter set every company begins with, the same one a single-company
 * install used to get from its migrations: a default shift, a comp-off leave
 * type and editable onboarding / exit checklists. Runs in the company's context
 * and only adds what is missing, so it is safe to run more than once.
 */

interface TemplateItem {
  title: string;
  description: string | null;
  owner: ChecklistOwner;
  dueOffsetDays: number;
}

const TEMPLATES: { kind: ChecklistKind; name: string; items: TemplateItem[] }[] = [
  {
    kind: 'ONBOARDING',
    name: 'Standard onboarding',
    items: [
      { title: 'Create sign-in account and send welcome email', description: 'Users & roles, or tick "Create sign-in accounts" when importing.', owner: 'HR', dueOffsetDays: -1 },
      { title: 'Assign shift and reporting manager', description: 'Attendance → Shifts, and the Manager field on the employee record.', owner: 'HR', dueOffsetDays: 0 },
      { title: 'Issue laptop and ID card', description: 'Record the laptop under Assets so it is returned at exit.', owner: 'IT', dueOffsetDays: 0 },
      { title: 'Upload PAN, Aadhaar and education certificates', description: 'Documents → Upload.', owner: 'EMPLOYEE', dueOffsetDays: 3 },
      { title: 'Share bank account and UAN with HR', description: 'Needed for salary and PF.', owner: 'EMPLOYEE', dueOffsetDays: 3 },
      { title: 'Add salary structure', description: 'Payroll → Salary structures.', owner: 'FINANCE', dueOffsetDays: 5 },
      { title: 'Introduce to the team and set first goals', description: 'Performance → Goals.', owner: 'MANAGER', dueOffsetDays: 7 },
      { title: '30-day check-in', description: 'How is it going? Anything blocking?', owner: 'MANAGER', dueOffsetDays: 30 },
    ],
  },
  {
    kind: 'EXIT',
    name: 'Standard exit',
    items: [
      { title: 'Accept resignation and agree the last working day', description: null, owner: 'MANAGER', dueOffsetDays: -30 },
      { title: 'Knowledge transfer and handover', description: 'Document open work and hand over to the team.', owner: 'MANAGER', dueOffsetDays: -3 },
      { title: 'Exit interview', description: null, owner: 'HR', dueOffsetDays: -2 },
      { title: 'Revoke email and system access', description: 'Deactivate the sign-in under Users & roles on the last day.', owner: 'IT', dueOffsetDays: 0 },
      { title: 'No-dues clearance from the team', description: null, owner: 'MANAGER', dueOffsetDays: 0 },
      { title: 'Full and final settlement', description: 'Pay remaining salary and leave encashment; see the settlement estimate.', owner: 'FINANCE', dueOffsetDays: 15 },
      { title: 'Issue relieving and experience letters', description: null, owner: 'HR', dueOffsetDays: 15 },
    ],
  },
];

/** The parts of the client it needs, so it can run inside a transaction. */
export type DefaultsClient = Pick<typeof prisma, 'shift' | 'leaveType' | 'checklistTemplate'>;

export async function provisionCompanyDefaults(db: DefaultsClient = prisma): Promise<void> {
  if (!(await db.shift.findFirst({ where: { code: 'GEN' }, select: { id: true } }))) {
    const hasDefault = await db.shift.findFirst({ where: { isDefault: true }, select: { id: true } });
    await db.shift.create({
      data: {
        name: 'General shift',
        code: 'GEN',
        startTime: '09:30',
        endTime: '18:30',
        breakMinutes: 60,
        graceMinutes: 15,
        halfDayMinutes: 240,
        weeklyOffDays: [0, 6],
        color: 'emerald',
        isDefault: !hasDefault,
      },
    });
  }

  if (!(await db.leaveType.findFirst({ where: { isCompOff: true }, select: { id: true } }))) {
    const codeTaken = await db.leaveType.findFirst({ where: { OR: [{ code: 'COMP' }, { name: 'Compensatory off' }] }, select: { id: true } });
    if (!codeTaken) {
      await db.leaveType.create({
        data: {
          name: 'Compensatory off',
          code: 'COMP',
          description: 'Earned by working on a holiday or weekly off.',
          annualQuota: 0,
          isPaid: true,
          isCompOff: true,
          color: '#0ea5e9',
        },
      });
    }
  }

  for (const template of TEMPLATES) {
    if (await db.checklistTemplate.findFirst({ where: { kind: template.kind }, select: { id: true } })) continue;
    await db.checklistTemplate.create({
      data: {
        kind: template.kind,
        name: template.name,
        items: {
          create: template.items.map((item, index) => ({ ...item, sortOrder: index + 1 })),
        },
      },
    });
  }
}

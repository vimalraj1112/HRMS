import { type Prisma, Role, EmploymentType, Gender, EmployeeStatus, AssetCategory, AssetStatus } from '@prisma/client';
import bcrypt from 'bcryptjs';
import path from 'node:path';
import dotenv from 'dotenv';
import { prisma } from '../src/config/prisma';
import { currentCompanyId, runAsSystem, runWithCompany } from '../src/config/tenancy';
import { provisionCompanyDefaults } from '../src/modules/companies/company-defaults';
import { calculateStatutory, resolvePtState } from '../src/modules/payroll/statutory';

dotenv.config({ path: path.resolve(__dirname, '../.env') });

const CURRENT_YEAR = new Date().getUTCFullYear();
const SALT_ROUNDS = Number(process.env.BCRYPT_SALT_ROUNDS ?? 12);

function utcDate(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

function dayOffset(days: number): Date {
  const date = utcDate(new Date());
  date.setUTCDate(date.getUTCDate() + days);
  return date;
}

function isWeekend(date: Date): boolean {
  const day = date.getUTCDay();
  return day === 0 || day === 6;
}

function atTime(date: Date, hours: number, minutes: number): Date {
  const value = utcDate(date);
  value.setUTCHours(hours, minutes, 0, 0);
  return value;
}

const DEPARTMENTS = [
  { name: 'Engineering', code: 'ENG', description: 'Product engineering and platform development' },
  { name: 'Human Resources', code: 'HR', description: 'People operations, talent and culture' },
  { name: 'Finance', code: 'FIN', description: 'Accounting, payroll and compliance' },
  { name: 'Sales', code: 'SAL', description: 'Business development and client acquisition' },
  { name: 'Customer Support', code: 'SUP', description: 'Technical support and service delivery' },
  { name: 'Operations', code: 'OPS', description: 'Business operations and administration' },
];

const DESIGNATIONS = [
  { name: 'General Manager', code: 'GM', level: 10 },
  { name: 'Engineering Manager', code: 'EM', level: 9 },
  { name: 'HR Manager', code: 'HRM', level: 8 },
  { name: 'Finance Manager', code: 'FM', level: 8 },
  { name: 'Sales Manager', code: 'SM', level: 8 },
  { name: 'Team Lead', code: 'TL', level: 7 },
  { name: 'Senior Software Engineer', code: 'SSE', level: 6 },
  { name: 'Software Engineer', code: 'SE', level: 5 },
  { name: 'QA Engineer', code: 'QA', level: 5 },
  { name: 'DevOps Engineer', code: 'DEVOPS', level: 6 },
  { name: 'HR Executive', code: 'HRE', level: 4 },
  { name: 'Recruiter', code: 'REC', level: 4 },
  { name: 'Accounts Executive', code: 'AE', level: 4 },
  { name: 'Sales Executive', code: 'SLE', level: 4 },
  { name: 'Support Engineer', code: 'SUPE', level: 4 },
  { name: 'HR Intern', code: 'HRI', level: 1 },
];

/** Leave policy fields for a seeded type, defaulting to an upfront, non-encashable quota. */
function policyOf(leaveType: { accrual?: 'UPFRONT' | 'MONTHLY'; encashable?: boolean; maxEncashDays?: number }) {
  return { accrual: leaveType.accrual ?? 'UPFRONT', encashable: leaveType.encashable ?? false, maxEncashDays: leaveType.maxEncashDays ?? 0 };
}

const LEAVE_TYPES: Array<{
  name: string;
  code: string;
  annualQuota: number;
  minDaysNotice: number;
  description: string;
  color: string;
  isPaid?: boolean;
  accrual?: 'UPFRONT' | 'MONTHLY';
  encashable?: boolean;
  maxEncashDays?: number;
}> = [
  {
    name: 'Casual Leave',
    code: 'CL',
    annualQuota: 12,
    minDaysNotice: 1,
    description: 'Short personal absences',
    color: '#3b82f6',
  },
  {
    name: 'Sick Leave',
    code: 'SL',
    annualQuota: 12,
    minDaysNotice: 0,
    description: 'Illness and medical appointments',
    color: '#ef4444',
  },
  {
    name: 'Earned Leave',
    code: 'EL',
    annualQuota: 15,
    minDaysNotice: 3,
    description: 'Planned vacation and personal time. Earned monthly; up to 10 unused days are paid out at year end.',
    color: '#10b981',
    accrual: 'MONTHLY' as const,
    encashable: true,
    maxEncashDays: 10,
  },
  {
    name: 'Paid Leave',
    code: 'PL',
    annualQuota: 0,
    minDaysNotice: 7,
    description: 'Paid leave granted by HR',
    color: '#8b5cf6',
  },
  {
    name: 'Maternity Leave',
    code: 'ML',
    annualQuota: 180,
    minDaysNotice: 30,
    description: 'Statutory maternity leave',
    color: '#ec4899',
  },
  {
    name: 'Unpaid Leave',
    code: 'UL',
    annualQuota: 0,
    minDaysNotice: 7,
    isPaid: false,
    description: 'Leave without pay',
    color: '#64748b',
  },
];

function holidaysForYear(year: number) {
  return [
    { name: "New Year's Day", date: new Date(Date.UTC(year, 0, 1)), type: 'PUBLIC' as const },
    { name: 'Republic Day', date: new Date(Date.UTC(year, 0, 26)), type: 'PUBLIC' as const },
    { name: 'Holi', date: new Date(Date.UTC(year, 2, 14)), type: 'OPTIONAL' as const },
    { name: 'Independence Day', date: new Date(Date.UTC(year, 7, 15)), type: 'PUBLIC' as const },
    { name: 'Gandhi Jayanti', date: new Date(Date.UTC(year, 9, 2)), type: 'PUBLIC' as const },
    { name: 'Christmas Day', date: new Date(Date.UTC(year, 11, 25)), type: 'PUBLIC' as const },
  ];
}

interface SeedEmployee {
  employeeCode: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string;
  gender: Gender;
  role: Role;
  password: string;
  departmentCode: string;
  designationCode: string;
  employmentType?: EmploymentType;
  joiningOffsetDays: number;
  managerIndex?: number;
  isDepartmentHead?: boolean;
  basicSalary: number;
}

const DEFAULT_PASSWORD = process.env.SEED_DEFAULT_PASSWORD ?? 'ChangeMe@123';
const SUPER_ADMIN_EMAIL = process.env.SEED_SUPER_ADMIN_EMAIL ?? 'superadmin@superlink.local';
const SUPER_ADMIN_PASSWORD = process.env.SEED_SUPER_ADMIN_PASSWORD ?? DEFAULT_PASSWORD;
const HR_ADMIN_EMAIL = process.env.SEED_HR_ADMIN_EMAIL ?? 'hradmin@superlink.local';
const HR_ADMIN_PASSWORD = process.env.SEED_HR_ADMIN_PASSWORD ?? DEFAULT_PASSWORD;

const EMPLOYEES: SeedEmployee[] = [
  {
    employeeCode: 'SL0001',
    firstName: 'Aarav',
    lastName: 'Sharma',
    email: SUPER_ADMIN_EMAIL,
    phone: '+91 98000 00001',
    gender: Gender.MALE,
    role: Role.SUPER_ADMIN,
    password: SUPER_ADMIN_PASSWORD,
    departmentCode: 'OPS',
    designationCode: 'GM',
    joiningOffsetDays: -2200,
    isDepartmentHead: true,
    basicSalary: 320000,
  },
  {
    employeeCode: 'SL0002',
    firstName: 'Priya',
    lastName: 'Nair',
    email: HR_ADMIN_EMAIL,
    phone: '+91 98000 00002',
    gender: Gender.FEMALE,
    role: Role.HR_ADMIN,
    password: HR_ADMIN_PASSWORD,
    departmentCode: 'HR',
    designationCode: 'HRM',
    joiningOffsetDays: -1900,
    isDepartmentHead: true,
    basicSalary: 180000,
  },
  {
    employeeCode: 'SL0003',
    firstName: 'Rahul',
    lastName: 'Verma',
    email: 'hrmanager@superlink.local',
    phone: '+91 98000 00003',
    gender: Gender.MALE,
    role: Role.HR_MANAGER,
    password: DEFAULT_PASSWORD,
    departmentCode: 'HR',
    designationCode: 'TL',
    joiningOffsetDays: -1500,
    managerIndex: 1,
    basicSalary: 120000,
  },
  {
    employeeCode: 'SL0004',
    firstName: 'Sneha',
    lastName: 'Iyer',
    email: 'manager.eng@superlink.local',
    phone: '+91 98000 00004',
    gender: Gender.FEMALE,
    role: Role.MANAGER,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'EM',
    joiningOffsetDays: -1400,
    managerIndex: 0,
    isDepartmentHead: true,
    basicSalary: 260000,
  },
  {
    employeeCode: 'SL0005',
    firstName: 'Imran',
    lastName: 'Khan',
    email: 'manager.support@superlink.local',
    phone: '+91 98000 00005',
    gender: Gender.MALE,
    role: Role.MANAGER,
    password: DEFAULT_PASSWORD,
    departmentCode: 'SUP',
    designationCode: 'SM',
    joiningOffsetDays: -1100,
    managerIndex: 0,
    basicSalary: 165000,
  },
  {
    employeeCode: 'SL0006',
    firstName: 'Divya',
    lastName: 'Rao',
    email: 'finance@superlink.local',
    phone: '+91 98000 00006',
    gender: Gender.FEMALE,
    role: Role.FINANCE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'FIN',
    designationCode: 'FM',
    joiningOffsetDays: -1700,
    isDepartmentHead: true,
    basicSalary: 195000,
  },
  {
    employeeCode: 'SL0007',
    firstName: 'Karan',
    lastName: 'Mehta',
    email: 'recruiter@superlink.local',
    phone: '+91 98000 00007',
    gender: Gender.MALE,
    role: Role.RECRUITER,
    password: DEFAULT_PASSWORD,
    departmentCode: 'HR',
    designationCode: 'REC',
    joiningOffsetDays: -900,
    managerIndex: 2,
    basicSalary: 85000,
  },
  {
    employeeCode: 'SL0008',
    firstName: 'Ananya',
    lastName: 'Prasad',
    email: 'ananya@superlink.local',
    phone: '+91 98000 00008',
    gender: Gender.FEMALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'SSE',
    joiningOffsetDays: -820,
    managerIndex: 3,
    basicSalary: 145000,
  },
  {
    employeeCode: 'SL0009',
    firstName: 'Vikram',
    lastName: 'Singh',
    email: 'vikram@superlink.local',
    phone: '+91 98000 00009',
    gender: Gender.MALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'SE',
    joiningOffsetDays: -640,
    managerIndex: 3,
    basicSalary: 95000,
  },
  {
    employeeCode: 'SL0010',
    firstName: 'Meera',
    lastName: 'Joshi',
    email: 'meera@superlink.local',
    phone: '+91 98000 00010',
    gender: Gender.FEMALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'QA',
    joiningOffsetDays: -520,
    managerIndex: 3,
    basicSalary: 88000,
  },
  {
    employeeCode: 'SL0011',
    firstName: 'Arjun',
    lastName: 'Nair',
    email: 'arjun@superlink.local',
    phone: '+91 98000 00011',
    gender: Gender.MALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'DEVOPS',
    joiningOffsetDays: -430,
    managerIndex: 3,
    basicSalary: 135000,
  },
  {
    employeeCode: 'SL0012',
    firstName: 'Pooja',
    lastName: 'Deshmukh',
    email: 'pooja@superlink.local',
    phone: '+91 98000 00012',
    gender: Gender.FEMALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'HR',
    designationCode: 'HRE',
    joiningOffsetDays: -380,
    managerIndex: 2,
    basicSalary: 62000,
  },
  {
    employeeCode: 'SL0013',
    firstName: 'Rohit',
    lastName: 'Shah',
    email: 'rohit@superlink.local',
    phone: '+91 98000 00013',
    gender: Gender.MALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'FIN',
    designationCode: 'AE',
    joiningOffsetDays: -300,
    managerIndex: 5,
    basicSalary: 58000,
  },
  {
    employeeCode: 'SL0014',
    firstName: 'Nisha',
    lastName: 'Bhatt',
    email: 'nisha@superlink.local',
    phone: '+91 98000 00014',
    gender: Gender.FEMALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'SAL',
    designationCode: 'SLE',
    joiningOffsetDays: -260,
    managerIndex: 0,
    basicSalary: 72000,
  },
  {
    employeeCode: 'SL0015',
    firstName: 'Sameer',
    lastName: 'Gupta',
    email: 'sameer@superlink.local',
    phone: '+91 98000 00015',
    gender: Gender.MALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'SAL',
    designationCode: 'SLE',
    joiningOffsetDays: -200,
    managerIndex: 0,
    basicSalary: 70000,
  },
  {
    employeeCode: 'SL0016',
    firstName: 'Lakshmi',
    lastName: 'Menon',
    email: 'lakshmi@superlink.local',
    phone: '+91 98000 00016',
    gender: Gender.FEMALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'SUP',
    designationCode: 'SUPE',
    joiningOffsetDays: -160,
    managerIndex: 4,
    basicSalary: 55000,
  },
  {
    employeeCode: 'SL0017',
    firstName: 'Aman',
    lastName: 'Kulkarni',
    email: 'aman@superlink.local',
    phone: '+91 98000 00017',
    gender: Gender.MALE,
    role: Role.EMPLOYEE,
    password: DEFAULT_PASSWORD,
    departmentCode: 'ENG',
    designationCode: 'SE',
    employmentType: EmploymentType.INTERN,
    joiningOffsetDays: -45,
    managerIndex: 3,
    basicSalary: 35000,
  },
];

/**
 * Demo data lives in one demo company. Every record below is created inside
 * that company's context, so it is tagged with its id like real data.
 */
export const DEMO_COMPANY_SLUG = 'superlink';

export async function runSeed(): Promise<void> {
  const company = await runAsSystem(() =>
    prisma.company.upsert({
      where: { slug: DEMO_COMPANY_SLUG },
      update: {},
      create: {
        name: 'SuperLink IT Services',
        slug: DEMO_COMPANY_SLUG,
        email: SUPER_ADMIN_EMAIL,
        employeeCodePrefix: 'SL',
        status: 'ACTIVE',
        emailVerifiedAt: new Date(),
        approvedAt: new Date(),
      },
    }),
  );
  await runWithCompany(company.id, seedCompanyData);
}

async function seedCompanyData(): Promise<void> {
  const companyId = currentCompanyId();
  await provisionCompanyDefaults();
  // Demo data is opt-in, and never with the public demo passwords in production.
  const passwords = [SUPER_ADMIN_PASSWORD, HR_ADMIN_PASSWORD, DEFAULT_PASSWORD];
  if (process.env.NODE_ENV === 'production' && passwords.some((value) => value === 'ChangeMe@123')) {
    throw new Error('Set SEED_* passwords before seeding demo data in production');
  }
  console.log('Seeding SuperLink HRMS database...');

  const departmentMap = new Map<string, string>();
  for (const department of DEPARTMENTS) {
    const record = await prisma.department.upsert({
      where: { companyId_code: { companyId, code: department.code } },
      update: { name: department.name, description: department.description },
      create: department,
    });
    departmentMap.set(department.code, record.id);
  }
  console.log(`  departments: ${departmentMap.size}`);

  const designationMap = new Map<string, string>();
  for (const designation of DESIGNATIONS) {
    const record = await prisma.designation.upsert({
      where: { companyId_code: { companyId, code: designation.code } },
      update: { name: designation.name, level: designation.level },
      create: designation,
    });
    designationMap.set(designation.code, record.id);
  }
  console.log(`  designations: ${designationMap.size}`);

  const leaveTypeMap = new Map<string, string>();
  for (const leaveType of LEAVE_TYPES) {
    const record = await prisma.leaveType.upsert({
      where: { companyId_code: { companyId, code: leaveType.code } },
      update: {
        name: leaveType.name,
        annualQuota: leaveType.annualQuota,
        minDaysNotice: leaveType.minDaysNotice,
        description: leaveType.description,
        ...policyOf(leaveType),
      },
      create: {
        name: leaveType.name,
        code: leaveType.code,
        description: leaveType.description,
        annualQuota: leaveType.annualQuota,
        minDaysNotice: leaveType.minDaysNotice,
        isPaid: leaveType.isPaid ?? true,
        color: leaveType.color,
        ...policyOf(leaveType),
      },
    });
    leaveTypeMap.set(leaveType.code, record.id);
  }
  console.log(`  leave types: ${leaveTypeMap.size}`);

  for (const year of [CURRENT_YEAR, CURRENT_YEAR + 1]) {
    for (const holiday of holidaysForYear(year)) {
      await prisma.holiday.upsert({
        where: { companyId_name_date: { companyId, name: holiday.name, date: holiday.date } },
        update: { type: holiday.type },
        create: { name: holiday.name, date: holiday.date, type: holiday.type },
      });
    }
  }
  console.log('  holidays: created for current and next year');

  const employeeIds: string[] = [];
  const createdEmployees: { id: string; userId: string; email: string; role: Role }[] = [];

  for (const [index, entry] of EMPLOYEES.entries()) {
    const passwordHash = await bcrypt.hash(entry.password, SALT_ROUNDS);

    const employee = await prisma.employee.upsert({
      where: { companyId_employeeCode: { companyId, employeeCode: entry.employeeCode } },
      update: {
        firstName: entry.firstName,
        lastName: entry.lastName,
        email: entry.email,
        phone: entry.phone,
        departmentId: departmentMap.get(entry.departmentCode),
        designationId: designationMap.get(entry.designationCode),
        status: EmployeeStatus.ACTIVE,
        bankName: 'HDFC Bank',
        bankAccountNumber: `50100${String(100000000 + index * 137)}`,
        bankIfsc: 'HDFC0000123',
        panNumber: `ABCPE${String(1234 + index)}K`,
        esiNumber: `ESI${String(3100000 + index * 17)}`,
        pfNumber: `PF/BLR/${String(10000 + index)}`,
        uan: `10${String(100000000000 + index * 7919)}`,
        payMode: 'Bank Transfer',
      },
      create: {
        employeeCode: entry.employeeCode,
        firstName: entry.firstName,
        lastName: entry.lastName,
        email: entry.email,
        phone: entry.phone,
        gender: entry.gender,
        dateOfBirth: dayOffset(-9000 - index * 120),
        address: `${10 + index}, Tech Park Road`,
        city: 'Bengaluru',
        state: 'Karnataka',
        postalCode: '560001',
        emergencyContactName: `Emergency Contact ${index + 1}`,
        emergencyContactPhone: `+91 99000 ${String(10000 + index).slice(-5)}`,
        joiningDate: dayOffset(entry.joiningOffsetDays),
        employmentType: entry.employmentType ?? EmploymentType.FULL_TIME,
        status: EmployeeStatus.ACTIVE,
        departmentId: departmentMap.get(entry.departmentCode),
        designationId: designationMap.get(entry.designationCode),
        bankName: 'HDFC Bank',
        bankAccountNumber: `50100${String(100000000 + index * 137)}`,
        bankIfsc: 'HDFC0000123',
        panNumber: `ABCPE${String(1234 + index)}K`,
        esiNumber: `ESI${String(3100000 + index * 17)}`,
        pfNumber: `PF/BLR/${String(10000 + index)}`,
        uan: `10${String(100000000000 + index * 7919)}`,
        payMode: 'Bank Transfer',
      },
    });

    employeeIds.push(employee.id);

    if (entry.isDepartmentHead) {
      await prisma.department.update({
        where: { id: departmentMap.get(entry.departmentCode) },
        data: { headId: employee.id },
      });
    }

    const user = await prisma.user.upsert({
      where: { email: entry.email },
      update: { role: entry.role, passwordHash, employeeId: employee.id, status: 'ACTIVE' },
      create: {
        email: entry.email,
        passwordHash,
        role: entry.role,
        employeeId: employee.id,
        status: 'ACTIVE',
        passwordChangedAt: new Date(),
      },
    });

    createdEmployees.push({ id: employee.id, userId: user.id, email: entry.email, role: entry.role });
  }

  for (const [index, entry] of EMPLOYEES.entries()) {
    const managerIndex = entry.managerIndex;
    if (managerIndex === undefined) continue;
    const managerId = employeeIds[managerIndex];
    if (!managerId) continue;
    await prisma.employee.update({ where: { id: employeeIds[index] }, data: { managerId } });
  }
  console.log(`  employees + users: ${createdEmployees.length}`);

  const leaveTypeIds = [...leaveTypeMap.values()];
  const balanceRows: Prisma.LeaveBalanceCreateManyInput[] = [];
  for (const employeeId of employeeIds) {
    for (const leaveTypeId of leaveTypeIds) {
      balanceRows.push({ employeeId, leaveTypeId, year: CURRENT_YEAR, allocated: 0, used: 0, pending: 0 });
    }
  }
  await prisma.leaveBalance.deleteMany({ where: { year: CURRENT_YEAR } });
  await prisma.leaveBalance.createMany({ data: balanceRows, skipDuplicates: true });

  const quotas = new Map(
    LEAVE_TYPES.map((leaveType) => [leaveType.code, leaveType.annualQuota] as const),
  );
  for (const employeeId of employeeIds) {
    for (const [code, leaveTypeId] of leaveTypeMap) {
      const quota = quotas.get(code) ?? 0;
      if (quota <= 0) continue;
      await prisma.leaveBalance.update({
        where: { employeeId_leaveTypeId_year: { employeeId, leaveTypeId, year: CURRENT_YEAR } },
        data: { allocated: quota },
      });
    }
  }
  console.log(`  leave balances: ${balanceRows.length}`);

  const holidayDates = new Set(
    (await prisma.holiday.findMany({ where: { isActive: true }, select: { date: true } })).map(
      (holiday) => holiday.date.toISOString().slice(0, 10),
    ),
  );

  const attendanceRows: Prisma.AttendanceCreateManyInput[] = [];
  for (let offset = -30; offset <= 0; offset += 1) {
    const date = dayOffset(offset);
    const isoDate = date.toISOString().slice(0, 10);
    if (holidayDates.has(isoDate)) continue;

    for (const [index, employeeId] of employeeIds.entries()) {
      // Leave today open for employee accounts so they can try self clock-in.
      if (offset === 0 && createdEmployees[index]?.role === Role.EMPLOYEE) continue;

      if (isWeekend(date)) {
        attendanceRows.push({ employeeId, date, status: 'WEEK_OFF', source: 'SYSTEM' });
        continue;
      }

      const roll = (index * 7 + Math.abs(offset) * 3) % 23;
      if (roll === 3) {
        attendanceRows.push({ employeeId, date, status: 'ABSENT', source: 'SYSTEM' });
        continue;
      }

      const lateMinutes = roll === 5 ? 35 : ((index * 5 + Math.abs(offset)) % 12) + 4;
      const checkIn = atTime(date, 9, lateMinutes);
      const workHours = 8 + ((index + Math.abs(offset)) % 3);
      const checkOut = atTime(date, 9 + workHours, ((index * 3 + Math.abs(offset)) % 50) - 20);
      const totalMinutes = Math.max(60, Math.round((checkOut.getTime() - checkIn.getTime()) / 60000));

      attendanceRows.push({
        employeeId,
        date,
        checkIn,
        checkOut,
        totalMinutes,
        status: roll === 5 ? 'LATE' : 'PRESENT',
        source: 'MANUAL',
      });
    }
  }
  await prisma.attendance.createMany({ data: attendanceRows, skipDuplicates: true });
  console.log(`  attendance records: ${attendanceRows.length}`);

  const casualLeaveId = leaveTypeMap.get('CL');
  const earnedLeaveId = leaveTypeMap.get('EL');
  const sickLeaveId = leaveTypeMap.get('SL');
  if (casualLeaveId && earnedLeaveId && sickLeaveId) {
    const employeeAt = (index: number): string => {
      const value = employeeIds[index];
      if (!value) throw new Error(`Seed employee at index ${index} is missing`);
      return value;
    };

    const hrManagerId = employeeAt(2);
    const engineeringManagerId = employeeAt(3);
    const hrAdminUser = createdEmployees.find((entry) => entry.email === HR_ADMIN_EMAIL);

    await prisma.leaveRequest.deleteMany({
      where: { employeeId: { in: employeeIds }, appliedAt: { gte: dayOffset(0) } },
    });

    const leaveRows: Prisma.LeaveRequestCreateManyInput[] = [
      {
        employeeId: employeeAt(7),
        leaveTypeId: earnedLeaveId,
        startDate: dayOffset(12),
        endDate: dayOffset(14),
        totalDays: 3,
        reason: 'Family function out of town',
        status: 'PENDING',
        managerId: engineeringManagerId,
      },
      {
        employeeId: employeeAt(8),
        leaveTypeId: casualLeaveId,
        startDate: dayOffset(5),
        endDate: dayOffset(5),
        totalDays: 1,
        reason: 'Personal appointment',
        status: 'PENDING',
        managerId: engineeringManagerId,
      },
      {
        employeeId: employeeAt(11),
        leaveTypeId: casualLeaveId,
        startDate: dayOffset(20),
        endDate: dayOffset(21),
        totalDays: 2,
        reason: 'Travel',
        status: 'PENDING',
        managerId: hrManagerId,
      },
      {
        employeeId: employeeAt(15),
        leaveTypeId: sickLeaveId,
        startDate: dayOffset(-8),
        endDate: dayOffset(-7),
        totalDays: 2,
        reason: 'Medical leave',
        status: 'APPROVED',
        managerId: engineeringManagerId,
        managerStage: 'APPROVED',
        managerActionAt: dayOffset(-9),
        hrApproverId: hrAdminUser?.userId ?? null,
        hrStage: 'APPROVED',
        hrActionAt: dayOffset(-9),
      },
    ];
    await prisma.leaveRequest.createMany({ data: leaveRows, skipDuplicates: true });

    for (const request of leaveRows) {
      if (request.employeeId && request.leaveTypeId) {
        await prisma.leaveBalance.update({
          where: {
            employeeId_leaveTypeId_year: {
              employeeId: request.employeeId,
              leaveTypeId: request.leaveTypeId,
              year: CURRENT_YEAR,
            },
          },
          data: { pending: { increment: request.totalDays ?? 0 } },
        });
      }
    }
    console.log(`  leave requests: ${leaveRows.length}`);
  }

  // Salary structures. Deterministic bands keep demo payroll stable across reseeds.
  const salaryRows: Prisma.SalaryStructureCreateManyInput[] = [];
  // Deductions come from the statutory engine (autoStatutory), like any structure saved in the app.
  const BANDS = [
    { basic: 60000, hra: 24000, transport: 3200, medical: 1500, other: 31300 },
    { basic: 45000, hra: 18000, transport: 3200, medical: 1500, other: 1200 },
    { basic: 30000, hra: 12000, transport: 2500, medical: 1250, other: 900 },
    { basic: 22500, hra: 9000, transport: 2000, medical: 1000, other: 700 },
    { basic: 15000, hra: 6000, transport: 1600, medical: 750, other: 500 },
    { basic: 8000, hra: 3200, transport: 800, medical: 500, other: 300 },
  ];

  const statutoryProfiles = new Map(
    (
      await prisma.employee.findMany({
        where: { id: { in: employeeIds } },
        select: { id: true, state: true, gender: true, pfEnabled: true },
      })
    ).map((row) => [row.id, row]),
  );

  for (const [index, employee] of createdEmployees.entries()) {
    const band = BANDS[index % BANDS.length];
    if (!band) throw new Error('Seed salary band is missing');
    const gross = band.basic + band.hra + band.transport + band.medical + band.other;
    const profile = statutoryProfiles.get(employee.id);
    const statutory = calculateStatutory({
      month: 4,
      monthlyBasic: band.basic,
      monthlyGross: gross,
      earnedBasic: band.basic,
      earnedGross: gross,
      pfEnabled: profile?.pfEnabled ?? true,
      pfCapAtCeiling: true,
      ptState: resolvePtState(profile?.state, process.env.PAYROLL_PT_STATE ?? 'KA'),
      gender: profile?.gender ?? null,
      paidSoFar: 0,
      taxDeductedSoFar: 0,
    });
    const deductions = statutory.pf + statutory.esi + statutory.professionalTax + statutory.tds;

    salaryRows.push({
      employeeId: employee.id,
      // From last January, so payroll can be run for any recent month all year round.
      effectiveFrom: utcDate(new Date(Date.UTC(CURRENT_YEAR - 1, 0, 1))),
      basicSalary: band.basic,
      hra: band.hra,
      transportAllowance: band.transport,
      medicalAllowance: band.medical,
      otherAllowance: band.other,
      grossSalary: gross,
      pf: statutory.pf,
      esi: statutory.esi,
      professionalTax: statutory.professionalTax,
      tds: statutory.tds,
      otherDeduction: 0,
      netSalary: gross - deductions,
      autoStatutory: true,
      isActive: true,
      createdById: employee.userId,
    });
  }

  await prisma.salaryStructure.deleteMany({ where: { employeeId: { in: employeeIds } } });
  await prisma.salaryStructure.createMany({ data: salaryRows, skipDuplicates: true });
  console.log(`  salary structures: ${salaryRows.length}`);

  // Shifts. The General shift comes from the migration; two more show other patterns.
  // Assignments start today so past seeded attendance keeps the default pattern.
  const SHIFTS = [
    { code: 'MOR6', name: 'Morning (6-day week)', startTime: '07:00', endTime: '16:00', weeklyOffDays: [0], color: 'sky', assign: ['nisha@superlink.local', 'sameer@superlink.local'] },
    { code: 'NGT', name: 'Night shift', startTime: '22:00', endTime: '07:00', weeklyOffDays: [0, 6], color: 'violet', assign: ['lakshmi@superlink.local'] },
  ];
  const general = await prisma.shift.findFirst({ where: { code: 'GEN' } });
  if (!general) {
    await prisma.shift.create({
      data: { code: 'GEN', name: 'General shift', startTime: '09:30', endTime: '18:30', weeklyOffDays: [0, 6], isDefault: true },
    });
  }
  for (const definition of SHIFTS) {
    const { assign, ...fields } = definition;
    const shift = await prisma.shift.upsert({ where: { companyId_code: { companyId, code: fields.code } }, create: fields, update: fields });
    const ids = createdEmployees.filter((entry) => assign.includes(entry.email)).map((entry) => entry.id);
    await prisma.shiftAssignment.deleteMany({ where: { employeeId: { in: ids } } });
    await prisma.shiftAssignment.createMany({
      data: ids.map((employeeId) => ({ employeeId, shiftId: shift.id, effectiveFrom: dayOffset(0) })),
    });
  }
  console.log(`  shifts: ${SHIFTS.length + 1}`);

  // Inventory: a small, stable asset register so the module ships with demo data.
  const seededBy = createdEmployees[0];
  const ASSETS = [
    { tag: 'SL-LAP-001', name: 'Dell Latitude 5440', category: AssetCategory.LAPTOP, brand: 'Dell', model: 'Latitude 5440', serial: 'DL5440-1001', cost: 82000, age: 210, warranty: 520, assignTo: 0 },
    { tag: 'SL-LAP-002', name: 'MacBook Air M3', category: AssetCategory.LAPTOP, brand: 'Apple', model: 'MacBook Air M3', serial: 'MBA-M3-2002', cost: 114000, age: 120, warranty: 610, assignTo: 1 },
    { tag: 'SL-MON-001', name: 'Dell UltraSharp 27"', category: AssetCategory.MONITOR, brand: 'Dell', model: 'U2723QE', serial: 'DU27-3003', cost: 42000, age: 300, warranty: 430, assignTo: 2 },
    { tag: 'SL-PHN-001', name: 'iPhone 15', category: AssetCategory.MOBILE_PHONE, brand: 'Apple', model: 'iPhone 15', serial: 'IP15-4004', cost: 79000, age: 90, warranty: 640, assignTo: 3 },
    { tag: 'SL-SIM-001', name: 'Corporate SIM - Airtel', category: AssetCategory.SIM_CARD, brand: 'Airtel', model: 'Postpaid', serial: 'SIM-5005', cost: 500, age: 400, warranty: 0, assignTo: 3 },
    { tag: 'SL-LAP-003', name: 'HP ProBook 450', category: AssetCategory.LAPTOP, brand: 'HP', model: 'ProBook 450 G10', serial: 'HP450-6006', cost: 68000, age: 45, warranty: 685, assignTo: null },
    { tag: 'SL-PRN-001', name: 'HP LaserJet Pro', category: AssetCategory.PRINTER, brand: 'HP', model: 'M404dn', serial: 'HJ404-7007', cost: 24000, age: 500, warranty: 0, assignTo: null },
    { tag: 'SL-NET-001', name: 'Cisco 24-Port Switch', category: AssetCategory.NETWORK_DEVICE, brand: 'Cisco', model: 'CBS250-24T', serial: 'CS250-8008', cost: 38000, age: 650, warranty: 0, assignTo: null },
  ] as const;

  for (const item of ASSETS) {
    const holder = item.assignTo === null ? undefined : createdEmployees[item.assignTo];
    const asset = await prisma.asset.upsert({
      where: { companyId_assetTag: { companyId, assetTag: item.tag } },
      update: { name: item.name, category: item.category, brand: item.brand, model: item.model },
      create: {
        assetTag: item.tag,
        name: item.name,
        category: item.category,
        brand: item.brand,
        model: item.model,
        serialNumber: item.serial,
        status: holder ? AssetStatus.ASSIGNED : AssetStatus.AVAILABLE,
        purchaseDate: dayOffset(-item.age),
        purchaseCost: item.cost,
        vendor: 'SuperLink Procurement',
        ...(item.warranty > 0 ? { warrantyExpiry: dayOffset(item.warranty) } : {}),
        ...(holder ? { assignedEmployeeId: holder.id, assignedAt: dayOffset(-30) } : {}),
        createdById: seededBy?.userId ?? null,
      },
    });

    if (holder) {
      const existingAssignment = await prisma.assetAssignment.findFirst({
        where: { assetId: asset.id },
        select: { id: true },
      });
      if (!existingAssignment) {
        await prisma.assetAssignment.create({
          data: {
            assetId: asset.id,
            employeeId: holder.id,
            assignedById: seededBy?.userId ?? null,
            assignedAt: dayOffset(-30),
            issueCondition: 'New',
            notes: 'Issued during onboarding',
          },
        });
      }
    }
  }
  console.log(`  assets: ${ASSETS.length}`);

  // Projects for project timesheets: each belongs to one department, and people
  // from any department can be members (Ananya, in Engineering, also works on a
  // Support contract).
  const PROJECTS = [
    {
      code: 'ENG-PORTAL', name: 'Client Portal Rebuild', department: 'ENG', manager: 'manager.eng@superlink.local',
      clientName: 'Acme Retail', defaultBillingType: 'BILLABLE' as const,
      members: ['ananya@superlink.local', 'vikram@superlink.local', 'meera@superlink.local'],
    },
    {
      code: 'SUP-AMC', name: 'Annual Support Contract', department: 'SUP', manager: 'manager.support@superlink.local',
      clientName: 'Northwind Logistics', defaultBillingType: 'BILLABLE' as const,
      members: ['ananya@superlink.local', 'lakshmi@superlink.local', 'aman@superlink.local'],
    },
    {
      code: 'ENG-INT', name: 'Internal Tools', department: 'ENG', manager: 'manager.eng@superlink.local',
      clientName: null, defaultBillingType: 'NON_BILLABLE' as const,
      members: ['vikram@superlink.local', 'arjun@superlink.local'],
    },
  ];
  const employeeIdByEmail = new Map(createdEmployees.map((entry) => [entry.email, entry.id]));
  for (const definition of PROJECTS) {
    const departmentId = departmentMap.get(definition.department);
    const managerId = employeeIdByEmail.get(definition.manager);
    if (!departmentId || !managerId) continue;
    const fields = {
      name: definition.name,
      departmentId,
      managerId,
      clientName: definition.clientName,
      defaultBillingType: definition.defaultBillingType,
      startDate: dayOffset(-120),
    };
    const project = await prisma.project.upsert({
      where: { companyId_code: { companyId, code: definition.code } },
      create: { code: definition.code, ...fields },
      update: fields,
    });
    const memberIds = definition.members.map((email) => employeeIdByEmail.get(email)).filter((id): id is string => Boolean(id));
    await prisma.projectMember.createMany({
      data: memberIds.map((employeeId) => ({ projectId: project.id, employeeId })),
      skipDuplicates: true,
    });
  }
  console.log(`  projects: ${PROJECTS.length}`);

  console.log('\nSeed complete. Development credentials:');
  for (const entry of createdEmployees) {
    console.log(`  ${entry.role.padEnd(11)} ${entry.email}`);
  }
  console.log('\nPasswords come from SEED_* environment variables (see server/.env).');
}

if (require.main === module) {
  runSeed()
    .catch((error: unknown) => {
      console.error('Seed failed:', error);
      process.exitCode = 1;
    })
    .finally(() => {
      void prisma.$disconnect();
    });
}

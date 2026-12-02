import { randomBytes } from 'node:crypto';
import { prisma } from '../../config/prisma';
import { PERMISSIONS, ROLES, type AppRole } from '../../config/rbac';
import { sendAccountInvite } from '../auth/auth.service';
import { createEmployee } from '../employees/employees.service';
import { createEmployeeSchema, type CreateEmployeeBody } from '../employees/employees.validator';
import { createUser } from '../users/users.service';
import type { CommitOutcome, ImportDefinition, RowResult } from './imports.types';
import { bool, choice, date, text } from './sheet';

interface EmployeeRow {
  body: CreateEmployeeBody;
  /** Employee code or email of the manager, resolved after everyone is created. */
  managerRef?: string;
  role: AppRole;
}

const GENDERS = { MALE: ['m', 'male'], FEMALE: ['f', 'female'], OTHER: ['o', 'other'] } as const;
const EMPLOYMENT_TYPES = {
  FULL_TIME: ['full time', 'fulltime', 'permanent', 'ft'],
  PART_TIME: ['part time', 'parttime', 'pt'],
  CONTRACT: ['contract', 'contractor'],
  INTERN: ['intern', 'internship', 'trainee'],
  CONSULTANT: ['consultant'],
} as const;
const IMPORTABLE_ROLES = ROLES.filter((role) => role !== 'SUPER_ADMIN');
const ROLE_CHOICES = Object.fromEntries(IMPORTABLE_ROLES.map((role) => [role, [role.replace(/_/g, ' ')]])) as Record<AppRole, string[]>;

/** A strong throwaway password; the person sets their own from the invite or a one-time password. */
const temporaryPassword = (): string => `${randomBytes(18).toString('base64url')}Aa1!`;

const zodMessage = (path: string, message: string): string => (path ? `${path}: ${message}` : message);

export const employeesImport: ImportDefinition<EmployeeRow> = {
  type: 'employees',
  title: 'Employees',
  description: 'Add many employees at once, optionally with sign-in accounts.',
  permission: PERMISSIONS.EMPLOYEE_CREATE,
  columns: [
    { key: 'employeeCode', header: 'Employee code', aliases: ['Emp code', 'Emp ID', 'Employee ID', 'Code'], format: 'Leave blank to number automatically', example: 'SL0101' },
    { key: 'firstName', header: 'First name', required: true, format: 'Text', example: 'Ravi' },
    { key: 'middleName', header: 'Middle name', format: 'Text', example: '' },
    { key: 'lastName', header: 'Last name', required: true, aliases: ['Surname'], format: 'Text', example: 'Kumar' },
    { key: 'email', header: 'Email', required: true, aliases: ['Work email', 'Email address'], format: 'Work email, unique', example: 'ravi.kumar@company.com' },
    { key: 'phone', header: 'Phone', aliases: ['Mobile', 'Phone number'], format: 'Digits, spaces, + or -', example: '+91 98765 43210' },
    { key: 'gender', header: 'Gender', format: 'Male, Female or Other', example: 'Male', choices: ['Male', 'Female', 'Other'] },
    { key: 'dateOfBirth', header: 'Date of birth', aliases: ['DOB', 'Birth date'], format: 'DD-MM-YYYY or YYYY-MM-DD', example: '14-08-1994' },
    { key: 'joiningDate', header: 'Joining date', required: true, aliases: ['Date of joining', 'DOJ', 'Join date'], format: 'DD-MM-YYYY or YYYY-MM-DD', example: '01-12-2026' },
    { key: 'employmentType', header: 'Employment type', aliases: ['Type'], format: 'Full time, Part time, Contract, Intern or Consultant', example: 'Full time', choices: ['Full time', 'Part time', 'Contract', 'Intern', 'Consultant'] },
    { key: 'department', header: 'Department', aliases: ['Dept'], format: 'Department name or code, as set up in the system', example: 'Engineering' },
    { key: 'designation', header: 'Designation', aliases: ['Job title', 'Title', 'Role title'], format: 'Designation name or code', example: 'Software Engineer' },
    { key: 'manager', header: 'Manager', aliases: ['Reporting manager', 'Manager code', 'Manager email'], format: 'Manager’s employee code or email (can be someone earlier or later in this file)', example: 'SL0004' },
    { key: 'address', header: 'Address', format: 'Text', example: '12 MG Road' },
    { key: 'city', header: 'City', format: 'Text', example: 'Bengaluru' },
    { key: 'state', header: 'State', format: 'Text (decides professional tax)', example: 'Karnataka' },
    { key: 'postalCode', header: 'Postal code', aliases: ['PIN', 'Pincode', 'ZIP'], format: 'Text', example: '560001' },
    { key: 'panNumber', header: 'PAN', aliases: ['PAN number'], format: 'Text', example: 'ABCDE1234F' },
    { key: 'aadhaarNumber', header: 'Aadhaar', aliases: ['Aadhaar number', 'Aadhar'], format: 'Text', example: '1234 5678 9012' },
    { key: 'bankName', header: 'Bank name', format: 'Text', example: 'HDFC Bank' },
    { key: 'bankAccountNumber', header: 'Account number', aliases: ['Bank account', 'Bank account number'], format: 'Text', example: '50100012345678' },
    { key: 'bankIfsc', header: 'IFSC', aliases: ['IFSC code'], format: 'Text', example: 'HDFC0001234' },
    { key: 'uan', header: 'UAN', format: 'Text', example: '100123456789' },
    { key: 'pfNumber', header: 'PF number', format: 'Text', example: 'KA/BNG/1234567/000/0000101' },
    { key: 'esiNumber', header: 'ESI number', format: 'Text', example: '' },
    { key: 'pfEnabled', header: 'PF', aliases: ['PF applicable'], format: 'Yes or No (default Yes)', example: 'Yes', choices: ['Yes', 'No'] },
    { key: 'role', header: 'Account role', aliases: ['Role', 'Access'], format: 'Used when creating accounts: Employee (default), Manager, HR Admin, HR Manager, Finance or Recruiter', example: 'Employee', choices: ['Employee', 'Manager', 'HR Manager', 'HR Admin', 'Finance', 'Recruiter'] },
  ],
  options: [
    {
      key: 'createAccounts',
      label: 'Create sign-in accounts',
      description: 'Each new employee gets an account with the role in the Account role column. With email turned on they receive a link to set their password.',
      default: true,
    },
  ],
  notes: [
    'Employees that already exist (same email or employee code) are not changed.',
    'Departments and designations must exist first. Create them under Employees → Departments / Designations.',
  ],

  async prepare(rows) {
    const [departments, designations, existing, users] = await Promise.all([
      prisma.department.findMany({ select: { id: true, name: true, code: true } }),
      prisma.designation.findMany({ select: { id: true, name: true, code: true } }),
      prisma.employee.findMany({ select: { id: true, employeeCode: true, email: true } }),
      prisma.user.findMany({ select: { email: true } }),
    ]);

    const byNameOrCode = <T extends { name: string; code: string }>(list: T[], value: string) =>
      list.find((item) => item.name.toLowerCase() === value.toLowerCase() || item.code.toLowerCase() === value.toLowerCase());

    const existingCodes = new Set(existing.map((employee) => employee.employeeCode.toUpperCase()));
    const existingEmails = new Set([...existing.map((employee) => employee.email.toLowerCase()), ...users.map((user) => user.email.toLowerCase())]);
    const fileCodes = new Map<string, number>();
    const fileEmails = new Map<string, number>();
    for (const row of rows) {
      const code = text(row.cells.employeeCode)?.toUpperCase();
      const email = text(row.cells.email)?.toLowerCase();
      if (code) fileCodes.set(code, fileCodes.has(code) ? -1 : row.row);
      if (email) fileEmails.set(email, fileEmails.has(email) ? -1 : row.row);
    }

    return rows.map((input): RowResult<EmployeeRow> => {
      const values = Object.fromEntries(Object.entries(input.cells).map(([key, value]) => [key, text(value) ?? '']));
      const errors: string[] = [];
      const warnings: string[] = [];

      const code = text(input.cells.employeeCode)?.toUpperCase();
      const email = text(input.cells.email)?.toLowerCase();
      if (code && existingCodes.has(code)) errors.push(`Employee code ${code} already exists`);
      if (code && fileCodes.get(code) === -1) errors.push(`Employee code ${code} appears more than once in the file`);
      if (email && existingEmails.has(email)) errors.push(`${email} already has an employee record or account`);
      if (email && fileEmails.get(email) === -1) errors.push(`${email} appears more than once in the file`);

      const parsedDate = (key: string, label: string) => {
        const value = date(input.cells[key] ?? null);
        if (value === null) errors.push(`${label} "${values[key]}" is not a date (use DD-MM-YYYY)`);
        return value ?? undefined;
      };

      const gender = choice(input.cells.gender ?? null, GENDERS);
      if (gender === null) errors.push(`Gender "${values.gender}" must be Male, Female or Other`);
      const employmentType = choice(input.cells.employmentType ?? null, EMPLOYMENT_TYPES);
      if (employmentType === null) errors.push(`Employment type "${values.employmentType}" is not recognised`);
      const pfEnabled = bool(input.cells.pfEnabled ?? null);
      if (pfEnabled === null) errors.push('PF must be Yes or No');
      const role = choice(input.cells.role ?? null, ROLE_CHOICES);
      if (role === null) errors.push(`Account role "${values.role}" is not recognised`);

      let departmentId: string | undefined;
      if (values.department) {
        departmentId = byNameOrCode(departments, values.department)?.id;
        if (!departmentId) errors.push(`Department "${values.department}" does not exist`);
      }
      let designationId: string | undefined;
      if (values.designation) {
        designationId = byNameOrCode(designations, values.designation)?.id;
        if (!designationId) errors.push(`Designation "${values.designation}" does not exist`);
      }

      const managerRef = text(input.cells.manager);
      if (managerRef) {
        const ref = managerRef.toLowerCase();
        const known =
          existing.some((employee) => employee.employeeCode.toLowerCase() === ref || employee.email.toLowerCase() === ref) ||
          fileCodes.has(managerRef.toUpperCase()) ||
          fileEmails.has(ref);
        if (!known) errors.push(`Manager "${managerRef}" is not an employee code or email in the system or this file`);
        if (ref === email || (code && ref === code.toLowerCase())) errors.push('An employee cannot be their own manager');
      }

      const candidate = {
        employeeCode: code,
        firstName: text(input.cells.firstName),
        middleName: text(input.cells.middleName),
        lastName: text(input.cells.lastName),
        email,
        phone: text(input.cells.phone),
        gender: gender ?? undefined,
        dateOfBirth: parsedDate('dateOfBirth', 'Date of birth'),
        joiningDate: parsedDate('joiningDate', 'Joining date'),
        employmentType: employmentType ?? undefined,
        departmentId,
        designationId,
        address: text(input.cells.address),
        city: text(input.cells.city),
        state: text(input.cells.state),
        postalCode: text(input.cells.postalCode),
        panNumber: text(input.cells.panNumber),
        aadhaarNumber: text(input.cells.aadhaarNumber),
        bankName: text(input.cells.bankName),
        bankAccountNumber: text(input.cells.bankAccountNumber),
        bankIfsc: text(input.cells.bankIfsc),
        uan: text(input.cells.uan),
        pfNumber: text(input.cells.pfNumber),
        esiNumber: text(input.cells.esiNumber),
        pfEnabled: pfEnabled ?? undefined,
      };

      const parsed = createEmployeeSchema.safeParse(candidate);
      if (!parsed.success) {
        for (const issue of parsed.error.issues) {
          const column = employeesImport.columns.find((entry) => entry.key === String(issue.path[0]));
          const message = issue.code === 'invalid_type' && candidate[issue.path[0] as keyof typeof candidate] === undefined ? 'is required' : issue.message;
          errors.push(zodMessage(column?.header ?? String(issue.path[0] ?? ''), message));
        }
      }
      if (!values.department) warnings.push('No department set');

      return {
        row: input.row,
        values,
        action: errors.length > 0 ? 'skip' : 'create',
        errors: [...new Set(errors)],
        warnings,
        ...(parsed.success && errors.length === 0 ? { data: { body: parsed.data, managerRef, role: role ?? 'EMPLOYEE' } } : {}),
      };
    });
  },

  async commit(rows, options, actor, meta) {
    const outcomes = new Map<number, CommitOutcome>();
    const created: Array<{ row: number; id: string; data: EmployeeRow }> = [];

    for (const row of rows) {
      if (!row.data) continue;
      try {
        const employee = await createEmployee(row.data.body, actor, meta);
        created.push({ row: row.row, id: employee.id, data: row.data });
        outcomes.set(row.row, { row: row.row, status: 'created', message: `Created as ${employee.employeeCode}` });
      } catch (error) {
        outcomes.set(row.row, { row: row.row, status: 'failed', message: error instanceof Error ? error.message : 'Could not create the employee' });
      }
    }

    // Managers are linked once everyone exists, so a file can list reports before their manager.
    for (const entry of created) {
      const ref = entry.data.managerRef?.toLowerCase();
      if (!ref) continue;
      const manager = await prisma.employee.findFirst({
        where: { OR: [{ employeeCode: { equals: ref, mode: 'insensitive' } }, { email: ref }] },
        select: { id: true },
      });
      if (manager && manager.id !== entry.id) {
        await prisma.employee.update({ where: { id: entry.id }, data: { managerId: manager.id } });
      } else {
        const outcome = outcomes.get(entry.row);
        if (outcome) outcome.message = `${outcome.message}; manager not linked`;
      }
    }

    if (options.createAccounts) {
      for (const entry of created) {
        const outcome = outcomes.get(entry.row);
        if (!outcome) continue;
        try {
          const user = await createUser(
            { email: entry.data.body.email, password: temporaryPassword(), role: entry.data.role, employeeId: entry.id, mustChangePassword: true },
            actor,
            meta,
          );
          const invited = await sendAccountInvite(user.id);
          outcome.message = `${outcome.message}; account created${invited ? ', invite emailed' : ' (issue a one-time password from Users & Roles)'}`;
        } catch (error) {
          outcome.message = `${outcome.message}; account not created: ${error instanceof Error ? error.message : 'unknown error'}`;
        }
      }
    }

    return [...outcomes.values()];
  },
};

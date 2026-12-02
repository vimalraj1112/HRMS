import { AttendanceSource, type AttendanceStatus } from '@prisma/client';
import { env } from '../../config/env';
import { prisma } from '../../config/prisma';
import { PERMISSIONS } from '../../config/rbac';
import { combineDateAndTime, addUtcDays, toUtcDate, zonedNow } from '../../utils/workdays';
import { crossesMidnight, isShortDay, minutesLate, shiftMetrics } from '../shifts/shift.rules';
import { syncCompOff } from '../leave/comp-off.service';
import { loadShiftResolver } from '../shifts/shifts.service';
import type { CommitOutcome, ImportDefinition, RowResult } from './imports.types';
import { choice, date, text, time } from './sheet';

interface AttendanceRow {
  employeeId: string;
  date: string;
  status: AttendanceStatus;
  checkIn: Date | null;
  checkOut: Date | null;
  totalMinutes: number | null;
  notes?: string;
  shiftId: string | null;
  lateMinutes: number | null;
  overtimeMinutes: number | null;
  exists: boolean;
}

const STATUSES = {
  PRESENT: ['p', 'present'],
  ABSENT: ['a', 'absent'],
  HALF_DAY: ['hd', 'half day', 'halfday', 'half'],
  LATE: ['l', 'late'],
  ON_LEAVE: ['leave', 'on leave', 'lv'],
  HOLIDAY: ['h', 'holiday'],
  WEEK_OFF: ['wo', 'week off', 'weekly off', 'off'],
} as const;
const NO_TIMES: AttendanceStatus[] = ['ABSENT', 'ON_LEAVE', 'HOLIDAY', 'WEEK_OFF'];

export const attendanceImport: ImportDefinition<AttendanceRow> = {
  type: 'attendance',
  title: 'Attendance',
  description: 'Load past attendance or a biometric export. Late, Half day and overtime follow each person’s shift.',
  permission: PERMISSIONS.ATTENDANCE_IMPORT,
  columns: [
    { key: 'employeeCode', header: 'Employee code', required: true, aliases: ['Emp code', 'Emp ID', 'Employee ID', 'User ID'], format: 'An existing employee code', example: 'SL0008' },
    { key: 'date', header: 'Date', required: true, aliases: ['Attendance date', 'Day'], format: 'DD-MM-YYYY or YYYY-MM-DD; not in the future', example: '01-12-2026' },
    { key: 'checkIn', header: 'Check in', aliases: ['In', 'In time', 'Punch in', 'First in'], format: 'HH:MM (24 hour) or 9:30 AM', example: '09:32' },
    { key: 'checkOut', header: 'Check out', aliases: ['Out', 'Out time', 'Punch out', 'Last out'], format: 'HH:MM; an earlier time means the next day on a night shift', example: '18:40' },
    { key: 'status', header: 'Status', aliases: ['Attendance'], format: 'Optional: P, A, HD, Late, Leave, Holiday, WO. Left blank it is worked out from the times and shift', example: '', choices: ['Present', 'Absent', 'Half day', 'Late', 'On leave', 'Holiday', 'Week off'] },
    { key: 'notes', header: 'Notes', aliases: ['Remarks', 'Comment'], format: 'Text, up to 255 characters', example: '' },
  ],
  options: [
    {
      key: 'overwrite',
      label: 'Replace existing records',
      description: 'Days that already have attendance are replaced. When off, those rows are skipped.',
      default: false,
    },
  ],
  notes: ['A row with no times and no status is recorded as Absent.', 'Imported days show "Import" as their source.'],

  async prepare(rows, options) {
    const employees = await prisma.employee.findMany({ select: { id: true, employeeCode: true } });
    const employeeByCode = new Map(employees.map((employee) => [employee.employeeCode.toUpperCase(), employee.id]));
    const today = zonedNow(env.ATTENDANCE_TIMEZONE).date;

    const parsed = rows.map((input) => {
      const values = Object.fromEntries(Object.entries(input.cells).map(([key, value]) => [key, text(value) ?? '']));
      const errors: string[] = [];
      const employeeId = values.employeeCode ? employeeByCode.get(values.employeeCode.toUpperCase()) : undefined;
      if (!values.employeeCode) errors.push('Employee code is required');
      else if (!employeeId) errors.push(`No employee with code ${values.employeeCode}`);

      const day = date(input.cells.date);
      if (day === undefined) errors.push('Date is required');
      else if (day === null) errors.push(`Date "${values.date}" is not a date (use DD-MM-YYYY)`);
      else if (day > today) errors.push('Attendance cannot be recorded for a future date');

      const checkIn = time(input.cells.checkIn);
      const checkOut = time(input.cells.checkOut);
      if (checkIn === null) errors.push(`Check in "${values.checkIn}" is not a time (use HH:MM)`);
      if (checkOut === null) errors.push(`Check out "${values.checkOut}" is not a time (use HH:MM)`);
      if (checkOut && !checkIn) errors.push('Check out needs a check-in time');

      const status = choice(input.cells.status, STATUSES);
      if (status === null) errors.push(`Status "${values.status}" is not recognised`);
      if (status && NO_TIMES.includes(status) && checkIn) errors.push(`A ${values.status} day cannot have check-in times`);
      if (values.notes && values.notes.length > 255) errors.push('Notes can be at most 255 characters');

      return { input, values, errors, employeeId, day: day ?? undefined, checkIn: checkIn ?? undefined, checkOut: checkOut ?? undefined, status: status ?? undefined };
    });

    const valid = parsed.filter((row) => row.employeeId && row.day);
    const dates = valid.map((row) => row.day as string).sort();
    const first = dates[0];
    const last = dates[dates.length - 1];
    const ids = [...new Set(valid.map((row) => row.employeeId as string))];

    const [shiftFor, existing] = first && last
      ? await Promise.all([
          loadShiftResolver(ids, toUtcDate(first), toUtcDate(last)),
          prisma.attendance.findMany({
            where: { employeeId: { in: ids }, date: { gte: toUtcDate(first), lte: toUtcDate(last) } },
            select: { employeeId: true, date: true },
          }),
        ])
      : [null, []];
    const existingKeys = new Set(existing.map((row) => `${row.employeeId}:${row.date.toISOString().slice(0, 10)}`));
    const seen = new Map<string, number>();
    for (const row of valid) {
      const key = `${row.employeeId}:${row.day}`;
      seen.set(key, seen.has(key) ? -1 : row.input.row);
    }

    return parsed.map((row): RowResult<AttendanceRow> => {
      const warnings: string[] = [];
      const base = { row: row.input.row, values: row.values, errors: row.errors, warnings };
      if (row.errors.length > 0 || !row.employeeId || !row.day || !shiftFor) return { ...base, action: 'skip' };

      const key = `${row.employeeId}:${row.day}`;
      if (seen.get(key) === -1) {
        row.errors.push('This employee and date appear more than once in the file');
        return { ...base, action: 'skip' };
      }

      const dayDate = toUtcDate(row.day);
      const shift = shiftFor(row.employeeId, dayDate);
      const checkIn = row.checkIn ? combineDateAndTime(row.day, row.checkIn) : null;
      let checkOut = row.checkOut ? combineDateAndTime(row.day, row.checkOut) : null;
      if (checkIn && checkOut && checkOut <= checkIn) {
        if (crossesMidnight(shift)) checkOut = addUtcDays(checkOut, 1);
        else {
          row.errors.push(`Check out must be after check in (${shift.name} does not run past midnight)`);
          return { ...base, action: 'skip' };
        }
      }
      const totalMinutes = checkIn && checkOut ? Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000) : null;

      let status: AttendanceStatus;
      if (row.status) status = row.status;
      else if (!checkIn) status = 'ABSENT';
      else if (totalMinutes !== null && isShortDay(shift, totalMinutes)) status = 'HALF_DAY';
      else status = minutesLate(shift, dayDate, checkIn) > 0 ? 'LATE' : 'PRESENT';
      if (checkIn && !checkOut) warnings.push('No check-out time; hours will be empty');

      const exists = existingKeys.has(key);
      if (exists && !options.overwrite) {
        warnings.push('Already recorded; turn on "Replace existing records" to overwrite');
        return { ...base, action: 'skip' };
      }

      return {
        ...base,
        action: exists ? 'update' : 'create',
        data: {
          employeeId: row.employeeId,
          date: row.day,
          status,
          checkIn,
          checkOut,
          totalMinutes,
          notes: row.values.notes || undefined,
          ...shiftMetrics(shift, dayDate, checkIn, checkOut),
          exists,
        },
      };
    });
  },

  async commit(rows) {
    const outcomes: CommitOutcome[] = [];
    for (const row of rows) {
      if (!row.data) continue;
      const { employeeId, exists, notes, date: day, ...fields } = row.data;
      const dateValue = toUtcDate(day);
      try {
        const saved = await prisma.attendance.upsert({
          where: { employeeId_date: { employeeId, date: dateValue } },
          create: { employeeId, date: dateValue, ...fields, notes: notes ?? null, source: AttendanceSource.IMPORT },
          update: { ...fields, notes: notes ?? null, source: AttendanceSource.IMPORT, isCorrected: false, correctedById: null, correctedAt: null },
          select: { id: true },
        });
        await syncCompOff(saved.id);
        outcomes.push({ row: row.row, status: exists ? 'updated' : 'created' });
      } catch (error) {
        outcomes.push({ row: row.row, status: 'failed', message: error instanceof Error ? error.message : 'Could not save attendance' });
      }
    }
    return outcomes;
  },
};

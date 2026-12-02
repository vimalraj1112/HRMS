import { logger } from '../../config/logger';
import { prisma } from '../../config/prisma';
import { toDateInputValue } from '../../utils/workdays';
import { notifyEmployee } from '../notifications/notifications.service';
import { expectedWorkMinutes, isWeeklyOff } from '../shifts/shift.rules';
import { resolveShift } from '../shifts/shifts.service';
import { compOffDays } from './leave.policy';
import { ensureBalance } from './leave.service';

const WORKED: string[] = ['PRESENT', 'LATE', 'HALF_DAY'];

/**
 * Brings the comp-off credit for one attendance day in line with the record:
 * working a holiday or weekly off earns comp-off, and correcting or removing
 * that work changes or takes back the credit. Safe to call repeatedly, and it
 * never throws, so attendance saving always succeeds.
 */
export async function syncCompOff(attendanceId: string): Promise<void> {
  try {
    const compOffType = await prisma.leaveType.findFirst({
      where: { isCompOff: true, isActive: true },
      select: { id: true, name: true, annualQuota: true, isCompOff: true },
      orderBy: { createdAt: 'asc' },
    });
    if (!compOffType) return;

    const attendance = await prisma.attendance.findUnique({
      where: { id: attendanceId },
      select: {
        id: true,
        employeeId: true,
        date: true,
        status: true,
        totalMinutes: true,
        compOff: { select: { id: true, days: true, leaveTypeId: true } },
        employee: { select: { joiningDate: true } },
      },
    });
    if (!attendance) return;

    const shift = await resolveShift(attendance.employeeId, attendance.date);
    const holiday = await prisma.holiday.findFirst({ where: { isActive: true, date: attendance.date }, select: { id: true } });
    const offDay = Boolean(holiday) || isWeeklyOff(shift, attendance.date);
    const worked = WORKED.includes(attendance.status) ? (attendance.totalMinutes ?? 0) : 0;
    const days = offDay ? compOffDays(worked, { expectedWorkMinutes: expectedWorkMinutes(shift), halfDayMinutes: shift.halfDayMinutes }) : 0;

    const previous = attendance.compOff ? Number(attendance.compOff.days) : 0;
    const delta = days - previous;
    if (delta === 0) return;

    const year = attendance.date.getUTCFullYear();
    const balance = await ensureBalance(attendance.employeeId, compOffType, year, attendance.employee.joiningDate);

    await prisma.$transaction(async (tx) => {
      if (days === 0) await tx.compOffCredit.delete({ where: { attendanceId } });
      else {
        await tx.compOffCredit.upsert({
          where: { attendanceId },
          create: { attendanceId, employeeId: attendance.employeeId, leaveTypeId: compOffType.id, workDate: attendance.date, days },
          update: { days },
        });
      }
      await tx.leaveBalance.update({ where: { id: balance.id }, data: { allocated: { increment: delta } } });
    });

    if (delta > 0) {
      await notifyEmployee(attendance.employeeId, {
        type: 'SUCCESS',
        title: `${delta === 1 ? 'A day' : `${delta} day`} of ${compOffType.name.toLowerCase()} credited`,
        message: `You worked on ${toDateInputValue(attendance.date)}, a ${holiday ? 'holiday' : 'weekly off'}. The time off has been added to your ${compOffType.name} balance.`,
        link: '/leaves/my',
        entityType: 'Attendance',
        entityId: attendance.id,
      });
    }
  } catch (error) {
    logger.error({ err: error instanceof Error ? error.message : error, attendanceId }, 'Could not update comp-off');
  }
}

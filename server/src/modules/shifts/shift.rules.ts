/**
 * Pure shift arithmetic. Times are "HH:MM" wall-clock values in the office
 * time zone; attendance timestamps follow the same "wall clock written as UTC"
 * convention used across the attendance module.
 */

export interface ShiftRules {
  id: string | null;
  name: string;
  code: string;
  startTime: string;
  endTime: string;
  breakMinutes: number;
  graceMinutes: number;
  halfDayMinutes: number;
  weeklyOffDays: number[];
}

export function toMinutes(time: string): number {
  const [hours = 0, minutes = 0] = time.split(':').map(Number);
  return hours * 60 + minutes;
}

export function fromMinutes(total: number): string {
  const wrapped = ((total % 1440) + 1440) % 1440;
  return `${String(Math.floor(wrapped / 60)).padStart(2, '0')}:${String(wrapped % 60).padStart(2, '0')}`;
}

/** A shift whose end is at or before its start finishes the next day (e.g. 22:00–07:00). */
export function crossesMidnight(shift: Pick<ShiftRules, 'startTime' | 'endTime'>): boolean {
  return toMinutes(shift.endTime) <= toMinutes(shift.startTime);
}

/** Length from start to end, including the break. */
export function shiftLengthMinutes(shift: Pick<ShiftRules, 'startTime' | 'endTime'>): number {
  const length = toMinutes(shift.endTime) - toMinutes(shift.startTime);
  return length > 0 ? length : length + 1440;
}

/** Hours actually expected at work: the shift length minus the break. */
export function expectedWorkMinutes(shift: Pick<ShiftRules, 'startTime' | 'endTime' | 'breakMinutes'>): number {
  return Math.max(0, shiftLengthMinutes(shift) - shift.breakMinutes);
}

/** The last on-time clock-in, e.g. 09:45 for a 09:30 start with 15 minutes' grace. */
export function lateAfter(shift: Pick<ShiftRules, 'startTime' | 'graceMinutes'>): string {
  return fromMinutes(toMinutes(shift.startTime) + shift.graceMinutes);
}

export function isWeeklyOff(shift: Pick<ShiftRules, 'weeklyOffDays'>, date: Date): boolean {
  return shift.weeklyOffDays.includes(date.getUTCDay());
}

/** The shift's start on a given day, as a wall-clock-as-UTC timestamp. */
export function shiftStartOn(shift: Pick<ShiftRules, 'startTime'>, date: Date): Date {
  return new Date(date.getTime() + toMinutes(shift.startTime) * 60_000);
}

/**
 * Minutes after the shift start, counted only once the grace period is used
 * up; 0 means on time. Clocking in early is never negative.
 */
export function minutesLate(shift: Pick<ShiftRules, 'startTime' | 'graceMinutes'>, date: Date, checkIn: Date): number {
  const late = Math.round((checkIn.getTime() - shiftStartOn(shift, date).getTime()) / 60_000);
  return late > shift.graceMinutes ? late : 0;
}

export function overtimeMinutes(shift: Pick<ShiftRules, 'startTime' | 'endTime' | 'breakMinutes'>, workedMinutes: number): number {
  return Math.max(0, workedMinutes - expectedWorkMinutes(shift));
}

export function isShortDay(shift: Pick<ShiftRules, 'halfDayMinutes'>, workedMinutes: number): boolean {
  return workedMinutes < shift.halfDayMinutes;
}

/** Everything stored on an attendance row for a day with times. */
export function shiftMetrics(shift: ShiftRules, date: Date, checkIn: Date | null, checkOut: Date | null) {
  const worked = checkIn && checkOut ? Math.max(0, Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000)) : null;
  return {
    shiftId: shift.id,
    lateMinutes: checkIn ? minutesLate(shift, date, checkIn) : null,
    overtimeMinutes: worked === null ? null : overtimeMinutes(shift, worked),
  };
}

/** Used only if the shifts table is somehow empty, so attendance never breaks. */
export const FALLBACK_SHIFT: ShiftRules = {
  id: null,
  name: 'General shift',
  code: 'GEN',
  startTime: '09:30',
  endTime: '18:30',
  breakMinutes: 60,
  graceMinutes: 15,
  halfDayMinutes: 240,
  weeklyOffDays: [0, 6],
};

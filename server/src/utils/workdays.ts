/** Days treated as weekly off when counting working days. */
export const WEEKEND_DAYS: readonly number[] = [0, 6];

export function toUtcDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export function toDateInputValue(value: Date): string {
  return value.toISOString().slice(0, 10);
}

export function startOfUtcDay(value: Date): Date {
  return new Date(Date.UTC(value.getUTCFullYear(), value.getUTCMonth(), value.getUTCDate()));
}

export function todayUtc(): Date {
  return startOfUtcDay(new Date());
}

export function addUtcDays(value: Date, days: number): Date {
  const next = new Date(value.getTime());
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

export function differenceInDays(later: Date, earlier: Date): number {
  return Math.round((startOfUtcDay(later).getTime() - startOfUtcDay(earlier).getTime()) / 86_400_000);
}

export function isWeekend(value: Date): boolean {
  return WEEKEND_DAYS.includes(value.getUTCDay());
}

/** Inclusive list of UTC dates between two dates. */
export function eachUtcDay(start: Date, end: Date): Date[] {
  const days: Date[] = [];
  let cursor = startOfUtcDay(start);
  const last = startOfUtcDay(end);

  while (cursor.getTime() <= last.getTime()) {
    days.push(cursor);
    cursor = addUtcDays(cursor, 1);
  }

  return days;
}

/** Working days in a range, excluding weekends and the supplied holiday dates. */
export function countWorkingDays(start: Date, end: Date, holidayDates: ReadonlySet<string>): number {
  return eachUtcDay(start, end).filter((day) => !isWeekend(day) && !holidayDates.has(toDateInputValue(day))).length;
}

/** Combines a YYYY-MM-DD date with an HH:MM time into a UTC timestamp. */
export function combineDateAndTime(date: string, time: string): Date {
  return new Date(`${date}T${time}:00.000Z`);
}

/**
 * The current wall-clock moment in a time zone. Attendance stores times as the
 * office wall clock written as UTC (see combineDateAndTime), so `wall` follows
 * that convention: 10:05 in Kolkata becomes 10:05Z.
 */
export function zonedNow(timeZone: string, now: Date = new Date()): { date: string; time: string; wall: Date } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes): string => parts.find((entry) => entry.type === type)?.value ?? '00';
  const date = `${part('year')}-${part('month')}-${part('day')}`;
  const time = `${part('hour')}:${part('minute')}`;
  return { date, time, wall: new Date(`${date}T${time}:${part('second')}.000Z`) };
}

/** Adds minutes to an HH:MM time, clamped to the same day. */
export function addMinutesToTime(time: string, minutes: number): string {
  const [hours = 0, mins = 0] = time.split(':').map(Number);
  const total = Math.min(hours * 60 + mins + minutes, 23 * 60 + 59);
  return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
}

export function minutesBetween(checkIn: Date | null, checkOut: Date | null): number | null {
  if (!checkIn || !checkOut) return null;
  const minutes = Math.round((checkOut.getTime() - checkIn.getTime()) / 60_000);
  return minutes > 0 ? minutes : null;
}

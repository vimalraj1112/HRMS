/**
 * Leave policy arithmetic, kept pure so the rules are easy to read and test.
 * Dates are UTC midnights (the attendance/leave convention).
 */

export type Accrual = 'UPFRONT' | 'MONTHLY';

/** Days are granted in halves, the smallest unit people can apply for. */
export const roundHalf = (value: number): number => Math.round(value * 2) / 2;

/**
 * The first month (0–11) of `year` an employee is entitled to leave for.
 * Joining on or before the 15th counts that month; later counts from the next.
 * Returns 12 when they are not entitled at all that year.
 */
export function firstEntitledMonth(year: number, joiningDate: Date): number {
  const joinYear = joiningDate.getUTCFullYear();
  if (joinYear < year) return 0;
  if (joinYear > year) return 12;
  return joiningDate.getUTCMonth() + (joiningDate.getUTCDate() > 15 ? 1 : 0);
}

/** The year's quota, pro-rated by the months left for someone who joins during it. */
export function proratedQuota(annualQuota: number, year: number, joiningDate: Date): number {
  const months = 12 - firstEntitledMonth(year, joiningDate);
  if (months >= 12) return annualQuota;
  return roundHalf((annualQuota * Math.max(0, months)) / 12);
}

/**
 * How much of `allocated` is usable by `asOf`. Upfront types give it all at
 * once; monthly types earn an equal share at the start of each entitled month.
 */
export function earnedSoFar(input: { allocated: number; accrual: Accrual; year: number; joiningDate: Date; asOf: Date }): number {
  if (input.accrual === 'UPFRONT') return input.allocated;
  const start = firstEntitledMonth(input.year, input.joiningDate);
  const entitledMonths = 12 - start;
  if (entitledMonths <= 0) return 0;

  const asOfYear = input.asOf.getUTCFullYear();
  let credited: number;
  if (asOfYear < input.year) credited = 0;
  else if (asOfYear > input.year) credited = entitledMonths;
  else credited = Math.min(entitledMonths, Math.max(0, input.asOf.getUTCMonth() - start + 1));

  return roundHalf((input.allocated * credited) / entitledMonths);
}

/** The date a leave type with a probation period becomes usable, or null if it has none. */
export function probationEndsOn(joiningDate: Date, probationMonths: number): Date | null {
  if (probationMonths <= 0) return null;
  const end = new Date(joiningDate.getTime());
  end.setUTCMonth(end.getUTCMonth() + probationMonths);
  return end;
}

/**
 * Comp-off earned for a day worked on a holiday or weekly off: a full day for
 * the shift's working hours, half a day for at least the half-day threshold.
 */
export function compOffDays(workedMinutes: number, shift: { expectedWorkMinutes: number; halfDayMinutes: number }): number {
  if (workedMinutes >= shift.expectedWorkMinutes && shift.expectedWorkMinutes > 0) return 1;
  if (workedMinutes >= shift.halfDayMinutes && shift.halfDayMinutes > 0) return 0.5;
  return 0;
}

/**
 * Year-end split of unused leave: what carries forward (capped) and what is
 * paid out (capped), with the rest lapsing.
 */
export function yearEndSplit(input: {
  remaining: number;
  allowsCarryForward: boolean;
  maxCarryForward: number;
  encashable: boolean;
  maxEncashDays: number;
}): { carried: number; encashed: number; lapsed: number } {
  const remaining = Math.max(0, input.remaining);
  const carried = input.allowsCarryForward ? Math.min(remaining, input.maxCarryForward) : 0;
  const encashed = input.encashable ? Math.min(remaining - carried, input.maxEncashDays) : 0;
  return { carried, encashed, lapsed: Math.max(0, remaining - carried - encashed) };
}

/** Pay for encashed days, at the monthly basic divided by 30. */
export function encashmentAmount(days: number, monthlyBasic: number): number {
  return Math.round(((days * monthlyBasic) / 30) * 100) / 100;
}

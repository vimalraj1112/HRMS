import { describe, expect, it } from 'vitest';
import {
  compOffDays,
  earnedSoFar,
  encashmentAmount,
  firstEntitledMonth,
  probationEndsOn,
  proratedQuota,
  roundHalf,
  yearEndSplit,
} from '../../src/modules/leave/leave.policy';

const d = (value: string) => new Date(`${value}T00:00:00.000Z`);

describe('pro-rating for joiners', () => {
  it('counts the joining month only when joining by the 15th', () => {
    expect(firstEntitledMonth(2027, d('2025-06-20'))).toBe(0);
    expect(firstEntitledMonth(2027, d('2027-04-15'))).toBe(3);
    expect(firstEntitledMonth(2027, d('2027-04-16'))).toBe(4);
    expect(firstEntitledMonth(2027, d('2028-01-01'))).toBe(12);
  });

  it('pro-rates the quota to the nearest half day', () => {
    expect(proratedQuota(12, 2027, d('2020-01-01'))).toBe(12);
    expect(proratedQuota(12, 2027, d('2027-07-01'))).toBe(6);
    expect(proratedQuota(15, 2027, d('2027-10-10'))).toBe(4); // 3 months of 15 = 3.75, rounds up
    expect(proratedQuota(12, 2027, d('2028-02-01'))).toBe(0);
    expect(roundHalf(1.24)).toBe(1);
    expect(roundHalf(1.25)).toBe(1.5);
  });
});

describe('monthly accrual', () => {
  const base = { allocated: 12, accrual: 'MONTHLY' as const, year: 2027, joiningDate: d('2020-01-01') };

  it('earns an equal share at the start of each month', () => {
    expect(earnedSoFar({ ...base, asOf: d('2027-01-05') })).toBe(1);
    expect(earnedSoFar({ ...base, asOf: d('2027-06-30') })).toBe(6);
    expect(earnedSoFar({ ...base, asOf: d('2027-12-01') })).toBe(12);
    expect(earnedSoFar({ ...base, asOf: d('2026-12-31') })).toBe(0);
    expect(earnedSoFar({ ...base, asOf: d('2028-03-01') })).toBe(12);
  });

  it('spreads a joiner’s pro-rated allocation over their remaining months', () => {
    // Joined 1 July: 6 days over 6 months.
    const joiner = { allocated: 6, accrual: 'MONTHLY' as const, year: 2027, joiningDate: d('2027-07-01') };
    expect(earnedSoFar({ ...joiner, asOf: d('2027-06-30') })).toBe(0);
    expect(earnedSoFar({ ...joiner, asOf: d('2027-07-01') })).toBe(1);
    expect(earnedSoFar({ ...joiner, asOf: d('2027-09-15') })).toBe(3);
  });

  it('gives everything at once for upfront leave', () => {
    expect(earnedSoFar({ ...base, accrual: 'UPFRONT', asOf: d('2027-01-01') })).toBe(12);
  });
});

describe('probation, comp-off and year end', () => {
  it('works out when probation ends', () => {
    expect(probationEndsOn(d('2027-03-10'), 6)?.toISOString().slice(0, 10)).toBe('2027-09-10');
    expect(probationEndsOn(d('2027-03-10'), 0)).toBeNull();
  });

  it('credits a full or half day of comp-off', () => {
    const shift = { expectedWorkMinutes: 480, halfDayMinutes: 240 };
    expect(compOffDays(500, shift)).toBe(1);
    expect(compOffDays(300, shift)).toBe(0.5);
    expect(compOffDays(200, shift)).toBe(0);
  });

  it('splits unused leave into carried, encashed and lapsed', () => {
    expect(yearEndSplit({ remaining: 20, allowsCarryForward: true, maxCarryForward: 5, encashable: true, maxEncashDays: 10 })).toEqual({
      carried: 5,
      encashed: 10,
      lapsed: 5,
    });
    expect(yearEndSplit({ remaining: 3, allowsCarryForward: false, maxCarryForward: 0, encashable: true, maxEncashDays: 10 })).toEqual({
      carried: 0,
      encashed: 3,
      lapsed: 0,
    });
    expect(yearEndSplit({ remaining: -2, allowsCarryForward: true, maxCarryForward: 5, encashable: true, maxEncashDays: 10 }).encashed).toBe(0);
  });

  it('pays encashment at basic / 30 per day', () => {
    expect(encashmentAmount(10, 30000)).toBe(10000);
    expect(encashmentAmount(1.5, 25000)).toBe(1250);
  });
});

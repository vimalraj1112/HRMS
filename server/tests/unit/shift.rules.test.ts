import { describe, expect, it } from 'vitest';
import {
  crossesMidnight,
  expectedWorkMinutes,
  isShortDay,
  isWeeklyOff,
  lateAfter,
  minutesLate,
  overtimeMinutes,
  shiftLengthMinutes,
  shiftMetrics,
  type ShiftRules,
} from '../../src/modules/shifts/shift.rules';

const general: ShiftRules = {
  id: 'gen',
  name: 'General',
  code: 'GEN',
  startTime: '09:30',
  endTime: '18:30',
  breakMinutes: 60,
  graceMinutes: 15,
  halfDayMinutes: 240,
  weeklyOffDays: [0, 6],
};

const night: ShiftRules = { ...general, id: 'ngt', code: 'NGT', startTime: '22:00', endTime: '07:00', weeklyOffDays: [0] };

const day = new Date('2026-12-02T00:00:00.000Z'); // a Wednesday
const at = (time: string, base = day) => new Date(`${base.toISOString().slice(0, 10)}T${time}:00.000Z`);

describe('shift rules', () => {
  it('measures day and overnight shifts', () => {
    expect(crossesMidnight(general)).toBe(false);
    expect(crossesMidnight(night)).toBe(true);
    expect(shiftLengthMinutes(general)).toBe(540);
    expect(shiftLengthMinutes(night)).toBe(540);
    expect(expectedWorkMinutes(general)).toBe(480);
  });

  it('applies the grace period before marking late', () => {
    expect(lateAfter(general)).toBe('09:45');
    expect(lateAfter({ startTime: '23:50', graceMinutes: 15 })).toBe('00:05');
    expect(minutesLate(general, day, at('09:20'))).toBe(0);
    expect(minutesLate(general, day, at('09:45'))).toBe(0);
    expect(minutesLate(general, day, at('09:50'))).toBe(20);
  });

  it('counts overtime beyond the expected hours and flags short days', () => {
    expect(overtimeMinutes(general, 480)).toBe(0);
    expect(overtimeMinutes(general, 545)).toBe(65);
    expect(isShortDay(general, 239)).toBe(true);
    expect(isShortDay(general, 240)).toBe(false);
  });

  it('uses the shift weekly offs', () => {
    expect(isWeeklyOff(general, new Date('2026-12-05T00:00:00Z'))).toBe(true); // Saturday
    expect(isWeeklyOff(night, new Date('2026-12-05T00:00:00Z'))).toBe(false);
    expect(isWeeklyOff(night, new Date('2026-12-06T00:00:00Z'))).toBe(true); // Sunday
  });

  it('works out the metrics for an overnight shift clocked out the next morning', () => {
    const checkIn = at('22:10');
    const checkOut = at('07:30', new Date('2026-12-03T00:00:00Z'));
    expect(shiftMetrics(night, day, checkIn, checkOut)).toEqual({ shiftId: 'ngt', lateMinutes: 0, overtimeMinutes: 80 });
    expect(shiftMetrics(night, day, at('22:20'), null)).toEqual({ shiftId: 'ngt', lateMinutes: 20, overtimeMinutes: null });
  });
});

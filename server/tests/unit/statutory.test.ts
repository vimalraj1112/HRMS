import { describe, expect, it } from 'vitest';
import {
  calculateAnnualTax,
  calculateEsi,
  calculateMonthlyTds,
  calculatePf,
  calculateProfessionalTax,
  calculateStatutory,
  financialYearOf,
  monthsLeftInFinancialYear,
  resolvePtState,
} from '../../src/modules/payroll/statutory';

describe('provident fund', () => {
  it('caps PF wages at the ceiling and splits the employer share into EPF and EPS', () => {
    expect(calculatePf({ basic: 30_000, enabled: true, capAtCeiling: true })).toEqual({
      wage: 15_000,
      employee: 1_800,
      employerEpf: 550,
      employerEps: 1_250,
      employerTotal: 1_800,
    });
  });

  it('pays on full basic when the ceiling is not applied, with EPS still capped', () => {
    const pf = calculatePf({ basic: 30_000, enabled: true, capAtCeiling: false });
    expect(pf.employee).toBe(3_600);
    expect(pf.employerEps).toBe(1_250);
    expect(pf.employerEpf).toBe(2_350);
  });

  it('charges nothing when the employee has opted out', () => {
    expect(calculatePf({ basic: 30_000, enabled: false, capAtCeiling: true }).employee).toBe(0);
  });

  it('uses actual basic below the ceiling', () => {
    expect(calculatePf({ basic: 8_000, enabled: true, capAtCeiling: true }).employee).toBe(960);
  });
});

describe('ESI', () => {
  it('covers gross up to the threshold and rounds contributions up', () => {
    expect(calculateEsi({ monthlyGross: 20_000, earnedGross: 18_000 })).toEqual({
      covered: true,
      wage: 18_000,
      employee: 135,
      employer: 585,
    });
    expect(calculateEsi({ monthlyGross: 13_300, earnedGross: 13_300 }).employee).toBe(100);
  });

  it('does not apply above the threshold', () => {
    expect(calculateEsi({ monthlyGross: 21_001, earnedGross: 21_001 }).covered).toBe(false);
    expect(calculateEsi({ monthlyGross: 21_000, earnedGross: 21_000 }).covered).toBe(true);
  });
});

describe('professional tax', () => {
  it('applies Karnataka slabs with the higher February amount', () => {
    expect(calculateProfessionalTax({ state: 'KA', earnedGross: 24_999, month: 5 }).amount).toBe(0);
    expect(calculateProfessionalTax({ state: 'KA', earnedGross: 25_000, month: 5 }).amount).toBe(200);
    expect(calculateProfessionalTax({ state: 'KA', earnedGross: 25_000, month: 2 }).amount).toBe(300);
  });

  it('uses separate Maharashtra slabs for women', () => {
    expect(calculateProfessionalTax({ state: 'MH', earnedGross: 9_000, month: 5, gender: 'MALE' }).amount).toBe(175);
    expect(calculateProfessionalTax({ state: 'MH', earnedGross: 20_000, month: 5, gender: 'FEMALE' }).amount).toBe(0);
    expect(calculateProfessionalTax({ state: 'MH', earnedGross: 30_000, month: 5, gender: 'FEMALE' }).amount).toBe(200);
  });

  it('resolves address states and falls back to the company state', () => {
    expect(resolvePtState('Karnataka', 'MH')).toBe('KA');
    expect(resolvePtState('mh', 'KA')).toBe('MH');
    expect(resolvePtState('', 'KA')).toBe('KA');
    expect(resolvePtState('Delhi', 'KA')).toBe('NONE');
    expect(calculateProfessionalTax({ state: 'NONE', earnedGross: 90_000, month: 5 }).amount).toBe(0);
  });
});

describe('income tax (new regime)', () => {
  it('charges nothing up to 12 lakh taxable thanks to the 87A rebate', () => {
    const tax = calculateAnnualTax(12_75_000);
    expect(tax.taxableIncome).toBe(12_00_000);
    expect(tax.slabTax).toBe(60_000);
    expect(tax.rebate).toBe(60_000);
    expect(tax.totalTax).toBe(0);
  });

  it('applies marginal relief just above the rebate limit', () => {
    // Taxable 12.25 lakh: slab tax 63,750 is capped at the 25,000 earned above 12 lakh, plus 4% cess.
    expect(calculateAnnualTax(13_00_000).totalTax).toBe(26_000);
  });

  it('applies the slabs and cess above the rebate range', () => {
    expect(calculateAnnualTax(16_75_000).totalTax).toBe(1_24_800);
    expect(calculateAnnualTax(24_75_000).totalTax).toBe(3_12_000);
  });

  it('adds a surcharge above 50 lakh with marginal relief', () => {
    const justAbove = calculateAnnualTax(50_85_000); // taxable 50.1 lakh
    const atThreshold = calculateAnnualTax(50_75_000); // taxable exactly 50 lakh
    expect(atThreshold.surcharge).toBe(0);
    // The extra 10,000 of income cannot cost more than 10,000 in tax + surcharge (before cess).
    const extraBeforeCess = justAbove.totalTax / 1.04 - atThreshold.totalTax / 1.04;
    expect(extraBeforeCess).toBeLessThanOrEqual(10_001);
    expect(justAbove.surcharge).toBeGreaterThan(0);
  });
});

describe('TDS spreading', () => {
  it('counts the months left in the financial year', () => {
    expect(monthsLeftInFinancialYear(4)).toBe(12);
    expect(monthsLeftInFinancialYear(12)).toBe(4);
    expect(monthsLeftInFinancialYear(3)).toBe(1);
    expect(financialYearOf(2027, 1)).toBe(2026);
    expect(financialYearOf(2026, 4)).toBe(2026);
  });

  it('spreads the projected annual tax evenly from April', () => {
    // 1.5 lakh a month = 18 lakh a year: taxable 17.25 lakh -> 1,45,000 + cess = 1,50,800.
    const tds = calculateMonthlyTds({ month: 4, earnedGross: 1_50_000, monthlyGross: 1_50_000, paidSoFar: 0, taxDeductedSoFar: 0 });
    expect(tds.projectedIncome).toBe(18_00_000);
    expect(tds.totalTax).toBe(1_50_800);
    expect(tds.monthly).toBe(12_567);
  });

  it('collects only what is still outstanding later in the year', () => {
    const tds = calculateMonthlyTds({
      month: 1,
      earnedGross: 1_50_000,
      monthlyGross: 1_50_000,
      paidSoFar: 13_50_000,
      taxDeductedSoFar: 1_13_103,
    });
    expect(tds.monthsRemaining).toBe(3);
    expect(tds.monthly).toBe(Math.round((1_50_800 - 1_13_103) / 3));
  });

  it('never deducts a negative amount when tax was over-collected', () => {
    const tds = calculateMonthlyTds({ month: 3, earnedGross: 50_000, monthlyGross: 50_000, paidSoFar: 5_50_000, taxDeductedSoFar: 20_000 });
    expect(tds.monthly).toBe(0);
  });
});

describe('calculateStatutory', () => {
  it('combines every deduction and the employer contributions for a month', () => {
    const result = calculateStatutory({
      month: 6,
      monthlyBasic: 10_000,
      monthlyGross: 20_000,
      earnedBasic: 10_000,
      earnedGross: 20_000,
      pfEnabled: true,
      pfCapAtCeiling: true,
      ptState: 'KA',
      paidSoFar: 40_000,
      taxDeductedSoFar: 0,
    });

    expect(result.pf).toBe(1_200);
    expect(result.esi).toBe(150);
    expect(result.professionalTax).toBe(0);
    expect(result.tds).toBe(0);
    expect(result.employerPf).toBe(1_200);
    expect(result.employerEsi).toBe(650);
    expect(result.breakdown.professionalTax.stateName).toBe('Karnataka');
  });
});

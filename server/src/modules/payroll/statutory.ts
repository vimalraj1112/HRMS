/**
 * Indian statutory payroll rules: PF, ESI, professional tax and income tax (TDS).
 *
 * Every function here is pure, so the same rules drive the salary-structure
 * preview, the monthly payroll run and the unit tests. Rates are the ones in
 * force for FY 2026-27; when the law changes, update STATUTORY_RULES and the
 * PT slab table, nothing else.
 *
 * Deliberate simplifications (documented on the payslip breakdown):
 * - Only the new tax regime is supported (it is the default regime; the old
 *   regime needs investment declarations, which the system does not collect).
 * - Income from a previous employer in the same year is not considered.
 * - ESI coverage is tested monthly; the "contribution period" carry-over rule
 *   is not applied.
 */

const round = (value: number): number => Math.round(value);
const ceil = (value: number): number => Math.ceil(value - 1e-9);
const round2 = (value: number): number => Math.round(value * 100) / 100;

export const STATUTORY_RULES = {
  pf: {
    /** Employee and employer each contribute 12% of PF wages. */
    rate: 0.12,
    /** Statutory wage ceiling; contributions are capped here unless the company pays on full basic. */
    wageCeiling: 15_000,
    /** Part of the employer's 12% that goes to the pension scheme, always on wages up to the ceiling. */
    epsRate: 0.0833,
  },
  esi: {
    /** Employees whose monthly gross is at or below this are covered. */
    wageThreshold: 21_000,
    employeeRate: 0.0075,
    employerRate: 0.0325,
  },
  incomeTax: {
    regime: 'NEW' as const,
    standardDeduction: 75_000,
    /** Section 87A: no tax up to this taxable income (with marginal relief just above it). */
    rebateLimit: 12_00_000,
    slabs: [
      { upTo: 4_00_000, rate: 0 },
      { upTo: 8_00_000, rate: 0.05 },
      { upTo: 12_00_000, rate: 0.1 },
      { upTo: 16_00_000, rate: 0.15 },
      { upTo: 20_00_000, rate: 0.2 },
      { upTo: 24_00_000, rate: 0.25 },
      { upTo: Number.POSITIVE_INFINITY, rate: 0.3 },
    ],
    /** Surcharge on tax; the new regime caps it at 25%. */
    surcharge: [
      { above: 2_00_00_000, rate: 0.25 },
      { above: 1_00_00_000, rate: 0.15 },
      { above: 50_00_000, rate: 0.1 },
    ],
    cess: 0.04,
  },
} as const;

/* ───────────────────────────── Provident Fund ───────────────────────────── */

export interface PfResult {
  /** Wages the contribution is calculated on. */
  wage: number;
  employee: number;
  /** Employer share credited to the employee's PF account (EPF). */
  employerEpf: number;
  /** Employer share credited to the pension scheme (EPS). */
  employerEps: number;
  employerTotal: number;
}

export function calculatePf(input: { basic: number; enabled: boolean; capAtCeiling: boolean }): PfResult {
  const { rate, wageCeiling, epsRate } = STATUTORY_RULES.pf;
  if (!input.enabled || input.basic <= 0) {
    return { wage: 0, employee: 0, employerEpf: 0, employerEps: 0, employerTotal: 0 };
  }

  const wage = input.capAtCeiling ? Math.min(input.basic, wageCeiling) : input.basic;
  const employee = round(wage * rate);
  const employerTotal = round(wage * rate);
  const employerEps = Math.min(round(Math.min(wage, wageCeiling) * epsRate), employerTotal);

  return { wage: round2(wage), employee, employerEpf: employerTotal - employerEps, employerEps, employerTotal };
}

/* ───────────────────────────── ESI ───────────────────────────── */

export interface EsiResult {
  covered: boolean;
  /** Wages the contribution is calculated on (earned gross for the month). */
  wage: number;
  employee: number;
  employer: number;
}

/**
 * Coverage is decided on the agreed monthly gross; the contribution is on what
 * was actually earned. ESIC rounds contributions up to the next rupee.
 */
export function calculateEsi(input: { monthlyGross: number; earnedGross: number }): EsiResult {
  const { wageThreshold, employeeRate, employerRate } = STATUTORY_RULES.esi;
  if (input.monthlyGross <= 0 || input.monthlyGross > wageThreshold) {
    return { covered: false, wage: 0, employee: 0, employer: 0 };
  }

  const wage = Math.max(0, input.earnedGross);
  return { covered: true, wage: round2(wage), employee: ceil(wage * employeeRate), employer: ceil(wage * employerRate) };
}

/* ───────────────────────────── Professional tax ───────────────────────────── */

interface PtSlab {
  /** Inclusive lower bound of monthly gross for this slab. */
  from: number;
  amount: number;
  /** Amount charged in February instead, where the state collects the balance then. */
  february?: number;
}

interface PtState {
  name: string;
  /** Slabs for everyone, or for men where the state distinguishes. */
  slabs: PtSlab[];
  /** Separate slabs for women, where the state has them. */
  womenSlabs?: PtSlab[];
}

/**
 * Monthly professional tax slabs. States not listed here (including those
 * that do not levy PT) produce zero. Verify against the latest state
 * notification before relying on these for filing.
 */
export const PT_STATES: Record<string, PtState> = {
  KA: { name: 'Karnataka', slabs: [{ from: 0, amount: 0 }, { from: 25_000, amount: 200, february: 300 }] },
  MH: {
    name: 'Maharashtra',
    slabs: [
      { from: 0, amount: 0 },
      { from: 7_501, amount: 175 },
      { from: 10_001, amount: 200, february: 300 },
    ],
    womenSlabs: [
      { from: 0, amount: 0 },
      { from: 25_001, amount: 200, february: 300 },
    ],
  },
  TS: {
    name: 'Telangana',
    slabs: [
      { from: 0, amount: 0 },
      { from: 15_001, amount: 150 },
      { from: 20_001, amount: 200 },
    ],
  },
  AP: {
    name: 'Andhra Pradesh',
    slabs: [
      { from: 0, amount: 0 },
      { from: 15_001, amount: 150 },
      { from: 20_001, amount: 200 },
    ],
  },
  WB: {
    name: 'West Bengal',
    slabs: [
      { from: 0, amount: 0 },
      { from: 10_001, amount: 110 },
      { from: 15_001, amount: 130 },
      { from: 25_001, amount: 150 },
      { from: 40_001, amount: 200 },
    ],
  },
  GJ: { name: 'Gujarat', slabs: [{ from: 0, amount: 0 }, { from: 12_000, amount: 200 }] },
  NONE: { name: 'No professional tax', slabs: [{ from: 0, amount: 0 }] },
};

const STATE_ALIASES: Record<string, string> = {
  karnataka: 'KA',
  bengaluru: 'KA',
  bangalore: 'KA',
  maharashtra: 'MH',
  telangana: 'TS',
  'andhra pradesh': 'AP',
  'west bengal': 'WB',
  gujarat: 'GJ',
};

/** Maps an address state ("Karnataka", "KA", "maharashtra") to a PT table key. */
export function resolvePtState(value: string | null | undefined, fallback: string): string {
  const clean = (value ?? '').trim();
  if (!clean) return fallback;
  const upper = clean.toUpperCase();
  if (PT_STATES[upper]) return upper;
  return STATE_ALIASES[clean.toLowerCase()] ?? 'NONE';
}

export function calculateProfessionalTax(input: {
  state: string;
  earnedGross: number;
  month: number;
  gender?: string | null;
}): { state: string; amount: number } {
  const table = PT_STATES[input.state] ?? PT_STATES.NONE;
  const slabs = input.gender === 'FEMALE' && table?.womenSlabs ? table.womenSlabs : (table?.slabs ?? []);
  let slab: PtSlab | undefined;
  for (const candidate of slabs) if (input.earnedGross >= candidate.from) slab = candidate;
  if (!slab || input.earnedGross <= 0) return { state: input.state, amount: 0 };
  const amount = input.month === 2 && slab.february !== undefined ? slab.february : slab.amount;
  return { state: input.state, amount };
}

/* ───────────────────────────── Income tax (new regime) ───────────────────────────── */

function slabTax(taxable: number): number {
  let tax = 0;
  let lower = 0;
  for (const slab of STATUTORY_RULES.incomeTax.slabs) {
    if (taxable <= lower) break;
    tax += (Math.min(taxable, slab.upTo) - lower) * slab.rate;
    lower = slab.upTo;
  }
  return tax;
}

export interface AnnualTaxResult {
  grossIncome: number;
  standardDeduction: number;
  taxableIncome: number;
  slabTax: number;
  rebate: number;
  surcharge: number;
  cess: number;
  totalTax: number;
}

/** Annual income tax under the new regime, with the 87A rebate, marginal relief, surcharge and cess. */
export function calculateAnnualTax(grossIncome: number): AnnualTaxResult {
  const rules = STATUTORY_RULES.incomeTax;
  const standardDeduction = Math.min(rules.standardDeduction, Math.max(0, grossIncome));
  const taxableIncome = Math.max(0, grossIncome - standardDeduction);
  const base = slabTax(taxableIncome);

  // 87A: full rebate up to the limit; just above it, tax cannot exceed the income above the limit.
  let afterRebate = base;
  if (taxableIncome <= rules.rebateLimit) afterRebate = 0;
  else afterRebate = Math.min(base, taxableIncome - rules.rebateLimit);
  const rebate = base - afterRebate;

  // Surcharge with marginal relief at each threshold.
  let surcharge = 0;
  const band = rules.surcharge.find((entry) => taxableIncome > entry.above);
  if (band) {
    surcharge = afterRebate * band.rate;
    const lowerBand = rules.surcharge.find((entry) => band.above > entry.above);
    const taxAtThreshold = slabTax(band.above) * (1 + (lowerBand?.rate ?? 0));
    const maxTotal = taxAtThreshold + (taxableIncome - band.above);
    if (afterRebate + surcharge > maxTotal) surcharge = Math.max(0, maxTotal - afterRebate);
  }

  const cess = (afterRebate + surcharge) * rules.cess;
  return {
    grossIncome: round2(grossIncome),
    standardDeduction,
    taxableIncome: round2(taxableIncome),
    slabTax: round(base),
    rebate: round(rebate),
    surcharge: round(surcharge),
    cess: round(cess),
    totalTax: round(afterRebate + surcharge + cess),
  };
}

/** Months of the financial year (April–March) from `month` to March, inclusive. */
export function monthsLeftInFinancialYear(month: number): number {
  return month >= 4 ? 12 - month + 4 : 4 - month;
}

/** The financial year a calendar month belongs to, e.g. Jan 2027 → 2026 (FY 2026-27). */
export function financialYearOf(year: number, month: number): number {
  return month >= 4 ? year : year - 1;
}

export interface TdsResult extends AnnualTaxResult {
  projectedIncome: number;
  taxDeductedSoFar: number;
  monthsRemaining: number;
  monthly: number;
}

/**
 * This month's TDS: project the year's salary (already paid + this month +
 * the agreed gross for the months left), work out the annual tax, and spread
 * what has not yet been deducted evenly over the remaining months.
 */
export function calculateMonthlyTds(input: {
  month: number;
  earnedGross: number;
  monthlyGross: number;
  paidSoFar: number;
  taxDeductedSoFar: number;
}): TdsResult {
  const monthsRemaining = monthsLeftInFinancialYear(input.month);
  const projectedIncome = input.paidSoFar + input.earnedGross + input.monthlyGross * (monthsRemaining - 1);
  const annual = calculateAnnualTax(projectedIncome);
  const outstanding = Math.max(0, annual.totalTax - input.taxDeductedSoFar);
  return {
    ...annual,
    projectedIncome: round2(projectedIncome),
    taxDeductedSoFar: round2(input.taxDeductedSoFar),
    monthsRemaining,
    monthly: round(outstanding / monthsRemaining),
  };
}

/* ───────────────────────────── Everything for one month ───────────────────────────── */

export interface StatutoryInput {
  month: number;
  /** Agreed monthly amounts from the salary structure. */
  monthlyBasic: number;
  monthlyGross: number;
  /** What was actually earned this month after loss of pay. */
  earnedBasic: number;
  earnedGross: number;
  pfEnabled: boolean;
  pfCapAtCeiling: boolean;
  ptState: string;
  gender?: string | null;
  /** Salary already paid and TDS already deducted earlier in this financial year. */
  paidSoFar: number;
  taxDeductedSoFar: number;
  /** One-off taxable pay this month that is not PF/ESI/PT wages, e.g. leave encashment. */
  otherTaxableEarnings?: number;
}

export interface StatutoryResult {
  pf: number;
  esi: number;
  professionalTax: number;
  tds: number;
  employerPf: number;
  employerEsi: number;
  breakdown: {
    regime: 'NEW';
    pf: PfResult & { capAtCeiling: boolean };
    esi: EsiResult;
    professionalTax: { state: string; stateName: string; amount: number };
    tds: TdsResult;
  };
}

export function calculateStatutory(input: StatutoryInput): StatutoryResult {
  const pf = calculatePf({ basic: input.earnedBasic, enabled: input.pfEnabled, capAtCeiling: input.pfCapAtCeiling });
  const esi = calculateEsi({ monthlyGross: input.monthlyGross, earnedGross: input.earnedGross });
  const pt = calculateProfessionalTax({
    state: input.ptState,
    earnedGross: input.earnedGross,
    month: input.month,
    gender: input.gender,
  });
  const tds = calculateMonthlyTds({
    month: input.month,
    earnedGross: input.earnedGross + (input.otherTaxableEarnings ?? 0),
    monthlyGross: input.monthlyGross,
    paidSoFar: input.paidSoFar,
    taxDeductedSoFar: input.taxDeductedSoFar,
  });

  return {
    pf: pf.employee,
    esi: esi.employee,
    professionalTax: pt.amount,
    tds: tds.monthly,
    employerPf: pf.employerTotal,
    employerEsi: esi.employer,
    breakdown: {
      regime: 'NEW',
      pf: { ...pf, capAtCeiling: input.pfCapAtCeiling },
      esi,
      professionalTax: { state: pt.state, stateName: PT_STATES[pt.state]?.name ?? pt.state, amount: pt.amount },
      tds,
    },
  };
}

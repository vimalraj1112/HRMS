import { queryClient } from '@/lib/query-client';
import { getMyCompany } from '@/services/company.service';
import { useAuthStore } from '@/stores/auth.store';

/** The employer printed at the top of a payslip: the signed-in user's own company. */
export interface PayslipCompany {
  name: string;
  /** Free text from Company profile; may span several lines. */
  address: string;
}

export const COMPANY_QUERY_KEY = ['company', 'me'] as const;

/** Address lines as typed in Company profile (blank lines dropped). */
export function addressLines(address: string): string[] {
  return address
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
}

export async function loadPayslipCompany(): Promise<PayslipCompany> {
  try {
    const company = await queryClient.fetchQuery({ queryKey: COMPANY_QUERY_KEY, queryFn: getMyCompany, staleTime: 60_000 });
    return { name: company.name, address: company.address ?? '' };
  } catch {
    return { name: useAuthStore.getState().user?.company?.name ?? '', address: '' };
  }
}

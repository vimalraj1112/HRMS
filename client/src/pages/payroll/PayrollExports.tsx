import { useMutation, useQuery } from '@tanstack/react-query';
import { Banknote, CircleCheck, Download, FileSpreadsheet, Landmark, ShieldCheck, TriangleAlert, type LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/Button';
import { Select } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { api, toMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import type { ApiSuccess } from '@/types/api';

type ExportKind = 'bank' | 'register' | 'ecr' | 'esi';

interface ExportSummary {
  run: { id: string; label: string; status: string };
  payslips: number;
  totals: { gross: number; net: number; pfEmployee: number; pfEmployer: number; esiEmployee: number; esiEmployer: number; professionalTax: number; tds: number };
  files: {
    bank: { rows: number; amount: number; otherPayModes: number; issues: string[] };
    register: { rows: number; issues: string[] };
    ecr: { rows: number; issues: string[] };
    esi: { rows: number; issues: string[] };
  };
}

const money = (value: number): string => `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Fetches a file through the authenticated API and saves it with the server's file name. */
async function download(url: string, params?: Record<string, string | number>): Promise<void> {
  const response = await api.get<Blob>(url, { params, responseType: 'blob' });
  const disposition = String(response.headers['content-disposition'] ?? '');
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] ?? 'export';
  const href = URL.createObjectURL(response.data);
  const link = document.createElement('a');
  link.href = href;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

const FILES: Array<{ kind: ExportKind; title: string; description: string; icon: LucideIcon }> = [
  { kind: 'bank', title: 'Bank transfer file', description: 'CSV for NEFT bulk upload: name, account, IFSC and net pay.', icon: Landmark },
  { kind: 'register', title: 'Payroll register', description: 'Excel sheet with every earning, deduction and employer contribution.', icon: FileSpreadsheet },
  { kind: 'ecr', title: 'PF ECR', description: 'EPFO electronic challan cum return text file (ECR 2.0, #~# separated).', icon: ShieldCheck },
  { kind: 'esi', title: 'ESI contribution', description: 'ESIC monthly contribution upload: IP number, days and wages.', icon: Banknote },
];

export function PayrollExportsDialog({ runId, onClose }: { runId: string; onClose: () => void }) {
  const summary = useQuery({
    queryKey: ['payroll', 'exports', runId],
    queryFn: async () => (await api.get<ApiSuccess<ExportSummary>>(`/payroll/runs/${runId}/exports`)).data.data,
  });
  const [open, setOpen] = useState<ExportKind | null>(null);

  const fetchFile = useMutation({
    mutationFn: (kind: ExportKind) => download(`/payroll/runs/${runId}/exports/${kind}`),
    onError: (error) => toast.error(toMessage(error)),
  });

  const data = summary.data;

  return (
    <Modal open size="lg" title={data ? `Exports · ${data.run.label}` : 'Exports'} description="Files for the bank, EPFO and ESIC, built from this run’s payslips." onClose={onClose}>
      {summary.isPending ? (
        <CardSkeleton className="h-64" />
      ) : summary.error || !data ? (
        <ErrorState message={toMessage(summary.error)} onRetry={() => void summary.refetch()} />
      ) : (
        <div className="space-y-5">
          <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-4 text-sm sm:grid-cols-4">
            {[
              ['Net pay', data.totals.net],
              ['PF (employee + employer)', data.totals.pfEmployee + data.totals.pfEmployer],
              ['ESI (employee + employer)', data.totals.esiEmployee + data.totals.esiEmployer],
              ['TDS', data.totals.tds],
            ].map(([label, value]) => (
              <div key={label as string}>
                <dt className="text-xs text-slate-500">{label}</dt>
                <dd className="font-semibold tabular-nums text-slate-900">{money(value as number)}</dd>
              </div>
            ))}
          </dl>

          <ul className="space-y-3">
            {FILES.map((file) => {
              const info = data.files[file.kind];
              const issues = info.issues;
              const isOpen = open === file.kind;
              const detail =
                file.kind === 'bank'
                  ? `${data.files.bank.rows} payments · ${money(data.files.bank.amount)}${data.files.bank.otherPayModes > 0 ? ` · ${data.files.bank.otherPayModes} paid by cheque/cash` : ''}`
                  : file.kind === 'register'
                    ? `${info.rows} employees`
                    : `${info.rows} ${info.rows === 1 ? 'member' : 'members'}`;
              return (
                <li key={file.kind} className="rounded-xl border border-slate-200 p-4">
                  <div className="flex flex-wrap items-start gap-3">
                    <span className="rounded-lg bg-brand-50 p-2 text-brand-700">
                      <file.icon className="h-5 w-5" aria-hidden />
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="font-medium text-slate-900">{file.title}</p>
                      <p className="text-xs text-slate-500">{file.description}</p>
                      <p className="mt-1 flex items-center gap-1.5 text-xs">
                        {issues.length === 0 ? (
                          <CircleCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden />
                        ) : (
                          <TriangleAlert className="h-3.5 w-3.5 text-amber-600" aria-hidden />
                        )}
                        <span className="text-slate-600">{detail}</span>
                        {issues.length > 0 ? (
                          <button type="button" className="font-medium text-amber-800 hover:underline" onClick={() => setOpen(isOpen ? null : file.kind)}>
                            · {issues.length} left out
                          </button>
                        ) : null}
                      </p>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      leftIcon={<Download className="h-4 w-4" />}
                      disabled={info.rows === 0}
                      isLoading={fetchFile.isPending && fetchFile.variables === file.kind}
                      onClick={() => fetchFile.mutate(file.kind)}
                    >
                      Download
                    </Button>
                  </div>
                  {isOpen ? (
                    <ul className="scrollbar-thin mt-3 max-h-40 space-y-1 overflow-auto rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900">
                      {issues.map((issue) => (
                        <li key={issue}>{issue}</li>
                      ))}
                      <li className="pt-1 text-amber-800">Add the missing details on each employee’s record (Documents and banking), then download again.</li>
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ul>
          <p className="text-xs text-slate-500">
            Check the bank file layout against your bank’s bulk-upload template before uploading; most banks accept this CSV or need only the columns reordered.
          </p>
        </div>
      )}
    </Modal>
  );
}

/** Financial years that have started: April of this year onwards counts as the current one. */
function financialYears(): number[] {
  const now = new Date();
  const current = now.getUTCMonth() >= 3 ? now.getUTCFullYear() : now.getUTCFullYear() - 1;
  return [current, current - 1, current - 2];
}

export function TdsStatementButton() {
  const years = financialYears();
  const [open, setOpen] = useState(false);
  const [year, setYear] = useState(years[0] ?? new Date().getUTCFullYear());
  const fetchFile = useMutation({
    mutationFn: () => download('/payroll/tds-statement', { financialYear: year }),
    onSuccess: () => setOpen(false),
    onError: (error) => toast.error(toMessage(error)),
  });

  return (
    <>
      <Button variant="secondary" leftIcon={<FileSpreadsheet className="h-4 w-4" />} onClick={() => setOpen(true)}>
        Annual TDS statement
      </Button>
      {open ? (
        <Modal
          open
          size="sm"
          title="Annual TDS statement"
          description="Salary paid, tax under the new regime and TDS deducted month by month for each employee: the working for Form 16 Part B and the 24Q return."
          onClose={() => setOpen(false)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button leftIcon={<Download className="h-4 w-4" />} isLoading={fetchFile.isPending} onClick={() => fetchFile.mutate()}>
                Download
              </Button>
            </>
          }
        >
          <Select
            label="Financial year"
            value={String(year)}
            options={years.map((entry) => ({ value: String(entry), label: `FY ${entry}-${String((entry + 1) % 100).padStart(2, '0')} (April ${entry} – March ${entry + 1})` }))}
            onChange={(event) => setYear(Number(event.target.value))}
          />
          <p className={cn('mt-3 text-xs text-slate-500')}>Form 16 Part A (the TDS certificate) is downloaded from TRACES; this sheet supports Part B.</p>
        </Modal>
      ) : null}
    </>
  );
}

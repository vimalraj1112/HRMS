import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, CircleCheck, Clock, Search, ShieldOff, UserRound, Users } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data/DataTable';
import { EmailSettingsCard } from '@/components/settings/EmailSettingsCard';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { CompanyLogo } from '@/components/ui/CompanyLogo';
import { Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { Skeleton } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { changeCompanyStatus, getPlatformStats, listPlatformCompanies } from '@/services/company.service';
import {
  ALLOWED_STATUS_CHANGES,
  COMPANY_STATUS_LABELS,
  type CompanyStatus,
  type CompanyStatusChange,
  type PlatformCompany,
} from '@/types/company';

const HOME = { label: 'Platform', to: '/platform' };

/* ─────────────────────────── Shared pieces ─────────────────────────── */

function CompanyCell({ company }: { company: PlatformCompany }) {
  return (
    <div className="flex min-w-0 items-center gap-3">
      <CompanyLogo
        src={company.logoUrl}
        className="h-9 w-9 shrink-0 rounded-lg border border-slate-200 bg-white p-0.5"
        fallback={
          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-500">
            <Building2 className="h-4 w-4" aria-hidden />
          </span>
        }
      />
      <div className="min-w-0">
        <p className="truncate font-medium text-slate-900">{company.name}</p>
        <p className="truncate text-xs text-slate-500">{company.email}</p>
      </div>
    </div>
  );
}

const ACTION_COPY: Record<CompanyStatusChange, { label: (from: CompanyStatus) => string; tone: 'primary' | 'danger'; needsReason: boolean }> = {
  ACTIVE: {
    label: (from) => (from === 'SUSPENDED' ? 'Reactivate' : 'Approve'),
    tone: 'primary',
    needsReason: false,
  },
  REJECTED: { label: () => 'Reject', tone: 'danger', needsReason: true },
  SUSPENDED: { label: () => 'Suspend', tone: 'danger', needsReason: true },
};

function explain(change: CompanyStatusChange, company: PlatformCompany): string {
  if (change === 'ACTIVE') {
    if (company.status === 'SUSPENDED') return `People at ${company.name} will be able to sign in again.`;
    if (company.status === 'PENDING_VERIFICATION') {
      return `${company.name} has not confirmed its email yet. Approving now activates it anyway, and its administrator can sign in.`;
    }
    return `${company.name} becomes active and its administrator (${company.admin?.email ?? 'no admin found'}) can sign in.`;
  }
  if (change === 'SUSPENDED') return `Everyone at ${company.name} is signed out at once and cannot sign in until you reactivate it. No data is deleted.`;
  return `${company.name} will not be able to sign in. The administrator is told by email, with your reason.`;
}

/** Approve / reject / suspend / reactivate, with a reason where it is sent to the company. */
function StatusChangeDialog({
  company,
  change,
  onClose,
}: {
  company: PlatformCompany | null;
  change: CompanyStatusChange | null;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const mutation = useMutation({
    mutationFn: () => changeCompanyStatus(company?.id ?? '', change ?? 'ACTIVE', reason),
    onSuccess: (updated) => {
      toast.success(`${updated.name} is now ${COMPANY_STATUS_LABELS[updated.status].toLowerCase()}`);
      void queryClient.invalidateQueries({ queryKey: ['platform'] });
      setReason('');
      onClose();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  if (!company || !change) return null;
  const copy = ACTION_COPY[change];
  const label = copy.label(company.status);
  const close = () => {
    setReason('');
    onClose();
  };

  return (
    <Modal
      open
      size="sm"
      title={`${label} ${company.name}?`}
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button variant={copy.tone === 'danger' ? 'danger' : 'primary'} isLoading={mutation.isPending} onClick={() => mutation.mutate()}>
            {label}
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <p className="text-sm text-slate-600">{explain(change, company)}</p>
        {copy.needsReason ? (
          <Textarea
            label="Reason (optional, included in the email)"
            rows={3}
            maxLength={500}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        ) : null}
      </div>
    </Modal>
  );
}

function StatusActions({ company, onPick }: { company: PlatformCompany; onPick: (change: CompanyStatusChange) => void }) {
  return (
    <div className="flex justify-end gap-2">
      {ALLOWED_STATUS_CHANGES[company.status].map((change) => {
        const copy = ACTION_COPY[change];
        return (
          <Button
            key={change}
            size="sm"
            variant={copy.tone === 'danger' ? 'secondary' : 'primary'}
            className={copy.tone === 'danger' ? 'text-rose-700' : undefined}
            onClick={(event) => {
              event.stopPropagation();
              onPick(change);
            }}
          >
            {copy.label(company.status)}
          </Button>
        );
      })}
    </div>
  );
}

function useStatusDialog() {
  const [target, setTarget] = useState<{ company: PlatformCompany; change: CompanyStatusChange } | null>(null);
  return {
    open: (company: PlatformCompany, change: CompanyStatusChange) => setTarget({ company, change }),
    dialog: <StatusChangeDialog company={target?.company ?? null} change={target?.change ?? null} onClose={() => setTarget(null)} />,
  };
}

const companyColumns = (onPick: (company: PlatformCompany, change: CompanyStatusChange) => void): Column<PlatformCompany>[] => [
  { key: 'company', header: 'Company', render: (row) => <CompanyCell company={row} /> },
  {
    key: 'admin',
    header: 'Administrator',
    render: (row) =>
      row.admin ? (
        <div className="min-w-0">
          <p className="truncate text-slate-900">{row.admin.name ?? '—'}</p>
          <p className="truncate text-xs text-slate-500">{row.admin.email}</p>
        </div>
      ) : (
        <span className="text-slate-400">—</span>
      ),
  },
  {
    key: 'status',
    header: 'Status',
    render: (row) => (
      <div>
        <StatusBadge status={row.status} label={COMPANY_STATUS_LABELS[row.status]} />
        {row.statusReason && row.status !== 'ACTIVE' ? (
          <p className="mt-1 max-w-[220px] truncate text-xs text-slate-500" title={row.statusReason}>
            {row.statusReason}
          </p>
        ) : null}
      </div>
    ),
  },
  { key: 'people', header: 'Employees', render: (row) => <span className="tabular-nums">{row.employeeCount}</span>, className: 'text-right', headerClassName: 'text-right' },
  { key: 'created', header: 'Registered', render: (row) => <span className="whitespace-nowrap">{formatDate(row.createdAt)}</span> },
  { key: 'actions', header: <span className="sr-only">Actions</span>, render: (row) => <StatusActions company={row} onPick={(change) => onPick(row, change)} /> },
];

/* ─────────────────────────── Overview ─────────────────────────── */

function StatTile({ icon, label, value, hint, tone = 'neutral', to }: { icon: ReactNode; label: string; value: number | undefined; hint?: string; tone?: 'neutral' | 'warning'; to?: string }) {
  const body = (
    <Card className={cn('h-full p-5 transition-colors', to && 'hover:border-slate-300')}>
      <div className="flex items-start justify-between gap-3">
        <div>
          {value === undefined ? <Skeleton className="h-8 w-12" /> : <p className="text-3xl font-semibold tabular-nums text-slate-900">{value}</p>}
          <p className="mt-1 text-sm font-medium text-slate-700">{label}</p>
          {hint ? <p className="text-xs text-slate-500">{hint}</p> : null}
        </div>
        <span
          className={cn(
            'flex h-10 w-10 items-center justify-center rounded-xl',
            tone === 'warning' && value ? 'bg-amber-50 text-amber-700' : 'bg-slate-100 text-slate-500',
          )}
        >
          {icon}
        </span>
      </div>
    </Card>
  );
  return to ? (
    <Link to={to} className="block rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      {body}
    </Link>
  ) : (
    body
  );
}

export function PlatformOverviewPage() {
  const stats = useQuery({ queryKey: ['platform', 'stats'], queryFn: getPlatformStats });
  const pending = useQuery({
    queryKey: ['platform', 'companies', { status: 'PENDING_APPROVAL', limit: 5 }],
    queryFn: () => listPlatformCompanies({ status: 'PENDING_APPROVAL', limit: 5 }),
  });
  const statusDialog = useStatusDialog();
  const counts = stats.data?.companies;

  return (
    <>
      <PageHeader title="Platform overview" description="Companies using SuperLink HRMS and the ones waiting for you." breadcrumbs={[{ label: 'Platform' }]} />

      {stats.error ? <p className="mb-4 rounded-lg bg-rose-50 px-4 py-3 text-sm text-rose-700">{toMessage(stats.error)}</p> : null}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile icon={<Clock className="h-5 w-5" />} label="Awaiting approval" value={counts?.pendingApproval} tone="warning" hint={counts ? `${counts.pendingVerification} still confirming email` : undefined} to="/platform/companies?status=PENDING_APPROVAL" />
        <StatTile icon={<CircleCheck className="h-5 w-5" />} label="Active companies" value={counts?.active} hint={counts ? `${counts.newLast30Days} registered in the last 30 days` : undefined} to="/platform/companies?status=ACTIVE" />
        <StatTile icon={<ShieldOff className="h-5 w-5" />} label="Suspended or rejected" value={counts ? counts.suspended + counts.rejected : undefined} to="/platform/companies?status=SUSPENDED" />
        <StatTile icon={<Users className="h-5 w-5" />} label="People on the platform" value={stats.data?.employees} hint={stats.data ? `${stats.data.users} user accounts` : undefined} />
      </div>

      <Card className="mt-6">
        <CardHeader
          title="Waiting for approval"
          description="New companies cannot sign in until you approve them."
          action={
            <Link to="/platform/companies?status=PENDING_APPROVAL">
              <Button variant="secondary" size="sm">
                View all
              </Button>
            </Link>
          }
        />
        <DataTable
          columns={companyColumns(statusDialog.open)}
          rows={pending.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={pending.isPending}
          error={pending.error}
          onRetry={() => void pending.refetch()}
          emptyTitle="Nothing waiting"
          emptyDescription="New registrations show up here."
        />
      </Card>
      {statusDialog.dialog}
    </>
  );
}

/* ─────────────────────────── Companies ─────────────────────────── */

const STATUS_TABS: { value: CompanyStatus | ''; label: string }[] = [
  { value: '', label: 'All' },
  { value: 'PENDING_APPROVAL', label: 'Awaiting approval' },
  { value: 'PENDING_VERIFICATION', label: 'Awaiting email' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'SUSPENDED', label: 'Suspended' },
  { value: 'REJECTED', label: 'Rejected' },
];

const isCompanyStatus = (value: string | null): value is CompanyStatus => STATUS_TABS.some((tab) => tab.value !== '' && tab.value === value);

export function PlatformCompaniesPage() {
  // The status lives in the URL so links from emails (…?status=PENDING_APPROVAL) open the right tab.
  const [params, setParams] = useSearchParams();
  const statusParam = params.get('status');
  const status = isCompanyStatus(statusParam) ? statusParam : undefined;
  const search = params.get('search') ?? '';
  const [searchDraft, setSearchDraft] = useState(search);
  const [page, setPage] = useState(1);
  const [limit, setLimit] = useState(20);
  const statusDialog = useStatusDialog();

  const query = { page, limit, status, search: search || undefined };
  const companies = useQuery({
    queryKey: ['platform', 'companies', query],
    queryFn: () => listPlatformCompanies(query),
    placeholderData: keepPreviousData,
  });

  const updateParams = (next: { status?: string; search?: string }) => {
    const merged = new URLSearchParams(params);
    for (const [key, value] of Object.entries(next)) {
      if (value) merged.set(key, value);
      else merged.delete(key);
    }
    setPage(1);
    setParams(merged, { replace: true });
  };

  return (
    <>
      <PageHeader title="Companies" description="Approve new registrations and manage access for every company." breadcrumbs={[HOME, { label: 'Companies' }]} />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-100 p-4 lg:flex-row lg:items-center">
          <div className="-mx-1 flex gap-1 overflow-x-auto px-1" role="tablist" aria-label="Filter by status">
            {STATUS_TABS.map((tab) => {
              const active = (status ?? '') === tab.value;
              return (
                <button
                  key={tab.value || 'all'}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => updateParams({ status: tab.value })}
                  className={cn(
                    'h-8 whitespace-nowrap rounded-lg px-3 text-[13px] font-medium transition-colors',
                    active ? 'bg-slate-900 text-white' : 'text-slate-600 hover:bg-slate-100',
                  )}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
          <form
            className="relative lg:ml-auto lg:w-72"
            onSubmit={(event) => {
              event.preventDefault();
              updateParams({ search: searchDraft.trim() });
            }}
          >
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <input
              value={searchDraft}
              onChange={(event) => setSearchDraft(event.target.value)}
              placeholder="Search name or email"
              aria-label="Search companies"
              className="h-9 w-full rounded-lg border border-slate-200 bg-white pl-9 pr-3 text-sm placeholder:text-slate-400 focus:border-brand-500 focus:outline-none focus:ring-2 focus:ring-brand-500/20"
            />
          </form>
        </div>

        <DataTable
          columns={companyColumns(statusDialog.open)}
          rows={companies.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={companies.isPending}
          isFetching={companies.isFetching}
          error={companies.error}
          onRetry={() => void companies.refetch()}
          emptyTitle="No companies found"
          emptyDescription={status || search ? 'Try another filter.' : 'Companies appear here once they register.'}
          footer={<Pagination meta={companies.data?.meta} onPageChange={setPage} onLimitChange={(value) => { setLimit(value); setPage(1); }} />}
        />
      </Card>
      {statusDialog.dialog}
    </>
  );
}

/* ─────────────────────────── Email sender ─────────────────────────── */

export function PlatformEmailPage() {
  return (
    <>
      <PageHeader
        title="Email sender"
        description="Registration confirmations, approval notices, and email for companies without their own sender."
        breadcrumbs={[HOME, { label: 'Email sender' }]}
      />
      <div className="-mt-6">
        <EmailSettingsCard scope="platform" />
      </div>
      <p className="mt-4 flex items-center gap-1.5 text-xs text-slate-500">
        <UserRound className="h-3.5 w-3.5" aria-hidden />
        With the sender off, new companies skip the email check and go straight to your approval list.
      </p>
    </>
  );
}

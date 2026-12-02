import { useQuery } from '@tanstack/react-query';
import { ClockButton } from '@/components/attendance/ClockCard';
import { ChecklistTasksCard } from '@/components/checklists/ChecklistTasksCard';
import {
  Banknote,
  Briefcase,
  CalendarClock,
  CalendarDays,
  CalendarPlus,
  CalendarX2,
  ChevronRight,
  Clock,
  Eye,
  Megaphone,
  Pin,
  Plane,
  Receipt,
  Upload,
  UserCheck,
  UserX,
  Video,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis, type TooltipContentProps } from 'recharts';
import type { NameType, ValueType } from 'recharts/types/component/DefaultTooltipContent';
import { DataTable, type Column } from '@/components/data/DataTable';
import { Avatar } from '@/components/ui/Avatar';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { PageHeader } from '@/components/ui/PageHeader';
import { EmptyState, ErrorState, Skeleton } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn, formatCurrency, formatDate, fullName, initials } from '@/lib/utils';
import { getDashboard } from '@/services/dashboard.service';
import { listEmployees } from '@/services/employee.service';
import { listHolidays } from '@/services/holiday.service';
import { listInterviews } from '@/services/recruitment.service';
import { getReport } from '@/services/report.service';
import { useAuthStore } from '@/stores/auth.store';
import type { Role } from '@/types/api';
import type { DashboardPayload, DashboardPayroll } from '@/types/dashboard';
import type { EmployeeSummary } from '@/types/hr';

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

const HR_REPORT_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const PEOPLE_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const TALENT_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];

// Validated pair (dataviz validator): CVD ΔE 24.3, both ≥ 3:1 on white.
const SERIES = { present: 'var(--color-series-1)', absent: 'var(--color-series-2)' };

const plural = (count: number, noun: string): string => `${count} ${noun}${count === 1 ? '' : 's'}`;
const periodLabel = (period: { month: number; year: number }) => `${MONTHS[period.month - 1] ?? period.month} ${period.year}`;
const hasRole = (role: Role | undefined, roles: Role[]) => role !== undefined && roles.includes(role);
const todayIso = () => new Date().toISOString().slice(0, 10);

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 17) return 'Good afternoon';
  return 'Good evening';
}

/* ─────────────────────────── Welcome ─────────────────────────── */

function WelcomeIllustration() {
  return (
    <svg viewBox="0 0 240 150" className="h-full w-full" aria-hidden>
      <circle cx="120" cy="82" r="62" fill="var(--color-brand-100)" />
      <circle cx="44" cy="34" r="12" fill="none" stroke="var(--color-brand-300)" strokeWidth="2" />
      <path d="M44 27v7l5 3" stroke="var(--color-brand-400)" strokeWidth="2" strokeLinecap="round" fill="none" />
      <path d="M198 26l14-6-5 14-3-5z" fill="none" stroke="var(--color-brand-400)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx="206" cy="70" r="3" fill="var(--color-brand-300)" />
      <circle cx="30" cy="96" r="3" fill="var(--color-brand-300)" />
      {/* desk */}
      <rect x="40" y="124" width="160" height="5" rx="2.5" fill="var(--color-slate-700)" />
      {/* laptop */}
      <path d="M78 76h70a4 4 0 0 1 4 4v42H74V80a4 4 0 0 1 4-4z" fill="var(--color-slate-800)" />
      <rect x="80" y="82" width="66" height="34" rx="2" fill="var(--color-brand-50)" />
      <rect x="86" y="88" width="30" height="4" rx="2" fill="var(--color-brand-300)" />
      <rect x="86" y="96" width="48" height="3" rx="1.5" fill="var(--color-brand-200)" />
      <rect x="86" y="102" width="40" height="3" rx="1.5" fill="var(--color-brand-200)" />
      <path d="M64 122h98l-6 4H70z" fill="var(--color-slate-600)" />
      {/* floating approval card */}
      <g transform="translate(150 34)">
        <rect width="54" height="40" rx="7" fill="#fff" stroke="var(--color-brand-200)" />
        <circle cx="15" cy="20" r="8" fill="var(--color-brand-500)" />
        <path d="M11 20l3 3 6-6" stroke="#fff" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" fill="none" />
        <rect x="28" y="14" width="18" height="3" rx="1.5" fill="var(--color-slate-300)" />
        <rect x="28" y="22" width="13" height="3" rx="1.5" fill="var(--color-slate-200)" />
      </g>
      {/* calendar */}
      <g transform="translate(40 52)">
        <rect width="34" height="30" rx="5" fill="#fff" stroke="var(--color-brand-200)" />
        <rect width="34" height="9" rx="4" fill="var(--color-brand-500)" />
        <circle cx="10" cy="18" r="2" fill="var(--color-brand-300)" />
        <circle cx="17" cy="18" r="2" fill="var(--color-brand-300)" />
        <circle cx="24" cy="18" r="2" fill="var(--color-brand-500)" />
        <circle cx="10" cy="24" r="2" fill="var(--color-brand-200)" />
        <circle cx="17" cy="24" r="2" fill="var(--color-brand-200)" />
      </g>
    </svg>
  );
}

interface Attention {
  message: string;
  to: string;
  cta: string;
}

function attentionFor(data: DashboardPayload, role: Role | undefined): Attention {
  if (data.leave.pendingApprovals > 0 && hasRole(role, PEOPLE_ROLES)) {
    return {
      message: `You have ${plural(data.leave.pendingApprovals, 'leave request')} waiting for approval.`,
      to: '/leaves/requests',
      cta: 'Review it',
    };
  }
  if ((data.attendanceCorrections?.pending ?? 0) > 0 && hasRole(role, PEOPLE_ROLES)) {
    const count = data.attendanceCorrections?.pending ?? 0;
    return {
      message: `${plural(count, 'attendance correction')} ${count === 1 ? 'is' : 'are'} waiting for your approval.`,
      to: '/attendance/requests',
      cta: 'Review it',
    };
  }
  if (data.documents.pendingVerification > 0 && hasRole(role, HR_REPORT_ROLES)) {
    return {
      message: `${plural(data.documents.pendingVerification, 'document')} ${data.documents.pendingVerification === 1 ? 'is' : 'are'} waiting for verification.`,
      to: '/documents',
      cta: 'Review it',
    };
  }
  if (data.documents.expiringSoon > 0) {
    return {
      message: `${plural(data.documents.expiringSoon, 'document')} will expire within 30 days.`,
      to: '/documents',
      cta: 'View documents',
    };
  }
  return { message: 'You are all caught up. Your clock-in and hours worked are on My attendance.', to: '/attendance/my', cta: 'Open my attendance' };
}

function WelcomeCard({ name, attention, className }: { name: string | undefined; attention: Attention; className?: string }) {
  return (
    <Card className={cn('flex flex-col overflow-hidden', className)}>
      <div className="h-40 bg-gradient-to-b from-brand-50 to-white px-4 pt-4">
        <WelcomeIllustration />
      </div>
      <div className="flex flex-1 flex-col items-center px-6 pb-6 pt-2 text-center">
        <p className="text-[15px] font-semibold uppercase tracking-wide text-slate-900">Hello {name ?? 'there'}!</p>
        <p className="mt-2 text-[13px] leading-relaxed text-slate-500">
          {greeting()}! {attention.message}
        </p>
        <Link to={attention.to} className="mt-auto pt-5" tabIndex={-1}>
          <Button size="md" className="px-6">
            {attention.cta}
          </Button>
        </Link>
      </div>
    </Card>
  );
}

/* ─────────────────────────── Stat tiles ─────────────────────────── */

function StatTile({ value, label, icon, hint }: { value: ReactNode; label: string; icon: ReactNode; hint?: string }) {
  return (
    <Card className="flex items-start justify-between gap-3 p-5">
      <div className="min-w-0">
        <p className="text-[28px] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{value}</p>
        <p className="mt-2 text-[13px] leading-snug text-slate-500">{label}</p>
        {hint ? <p className="mt-0.5 truncate text-[11px] text-slate-400">{hint}</p> : null}
      </div>
      <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-50 text-slate-600 ring-1 ring-inset ring-slate-200/70">
        {icon}
      </span>
    </Card>
  );
}

/* ─────────────────────────── Attendance trend ─────────────────────────── */

interface TrendPoint {
  date: string;
  label: string;
  present: number;
  absent: number;
}

function TrendTooltip({ active, payload }: TooltipContentProps<ValueType, NameType>) {
  const point = payload?.[0]?.payload as TrendPoint | undefined;
  if (!active || !point) return null;
  return (
    <div className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs shadow-pop">
      <p className="mb-1 font-medium text-slate-900">{formatDate(point.date)}</p>
      <p className="flex items-center gap-2 text-slate-600">
        <span className="h-2 w-2 rounded-full" style={{ background: SERIES.present }} />
        Present <span className="ml-auto pl-4 font-semibold tabular-nums text-slate-900">{point.present}</span>
      </p>
      <p className="flex items-center gap-2 text-slate-600">
        <span className="h-2 w-2 rounded-full" style={{ background: SERIES.absent }} />
        Absent <span className="ml-auto pl-4 font-semibold tabular-nums text-slate-900">{point.absent}</span>
      </p>
    </div>
  );
}

function AttendanceTrend({ className }: { className?: string }) {
  const report = useQuery({ queryKey: ['dashboard', 'attendance-trend'], queryFn: () => getReport({ report: 'attendance' }) });

  const points: TrendPoint[] = (report.data?.rows ?? [])
    .map((row) => ({
      date: String(row.name),
      present: Number(row.present ?? 0) + Number(row.late ?? 0) + Number(row.halfDay ?? 0),
      absent: Number(row.absent ?? 0),
    }))
    // Week-offs and holidays carry no working-day signal.
    .filter((point) => point.present + point.absent > 0)
    .map((point) => ({
      ...point,
      label: new Date(`${point.date}T00:00:00Z`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    }));

  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5">
        <div>
          <h3 className="text-[15px] font-semibold text-slate-900">Attendance trend</h3>
          <p className="text-[13px] text-slate-500">Working days in the last 30 days</p>
        </div>
        <div className="flex items-center gap-4 text-[13px] text-slate-600">
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: SERIES.present }} aria-hidden />
            Present
          </span>
          <span className="flex items-center gap-1.5">
            <span className="h-2 w-2 rounded-full" style={{ background: SERIES.absent }} aria-hidden />
            Absent
          </span>
        </div>
      </div>
      <div className="min-h-64 flex-1 px-2 pb-3 pt-4">
        {report.isPending ? (
          <Skeleton className="mx-3 h-56" />
        ) : report.error ? (
          <ErrorState message={toMessage(report.error)} onRetry={() => void report.refetch()} />
        ) : points.length === 0 ? (
          <EmptyState title="No attendance yet" description="Recorded attendance for the last 30 days will appear here." />
        ) : (
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={points} margin={{ top: 8, right: 16, bottom: 0, left: -12 }}>
              <CartesianGrid vertical={false} stroke="var(--color-slate-100)" />
              <XAxis
                dataKey="label"
                tickLine={false}
                axisLine={false}
                tick={{ fill: 'var(--color-slate-400)', fontSize: 12 }}
                interval="preserveStartEnd"
                minTickGap={24}
              />
              <YAxis allowDecimals={false} tickLine={false} axisLine={false} tick={{ fill: 'var(--color-slate-400)', fontSize: 12 }} />
              <Tooltip content={TrendTooltip} cursor={{ stroke: 'var(--color-slate-300)', strokeDasharray: '3 3' }} />
              <Line
                type="monotone"
                dataKey="present"
                name="Present"
                stroke={SERIES.present}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
              />
              <Line
                type="monotone"
                dataKey="absent"
                name="Absent"
                stroke={SERIES.absent}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 5, strokeWidth: 2, stroke: '#fff' }}
              />
            </LineChart>
          </ResponsiveContainer>
        )}
      </div>
    </Card>
  );
}

/* ─────────────────────────── Departments ─────────────────────────── */

function DepartmentBreakdown({ total, className }: { total: number; className?: string }) {
  const report = useQuery({ queryKey: ['dashboard', 'overview'], queryFn: () => getReport({ report: 'overview' }) });
  const rows = (report.data?.rows ?? [])
    .filter((row) => row.section === 'Department')
    .map((row) => ({ name: String(row.name), total: Number(row.total ?? 0) }))
    .filter((row) => row.total > 0)
    .sort((a, b) => b.total - a.total);
  const max = Math.max(1, ...rows.map((row) => row.total));

  return (
    <Card className={cn('flex flex-col', className)}>
      <div className="px-5 pt-5">
        <h3 className="text-[15px] font-semibold text-slate-900">Total employees</h3>
        <p className="text-[13px] text-slate-500">By department</p>
      </div>
      <div className="px-5 pb-1 pt-4">
        <p className="text-[34px] font-semibold leading-none tracking-tight tabular-nums text-slate-900">{total}</p>
        <p className="mt-1 text-[13px] text-slate-500">people on the payroll</p>
      </div>
      <div className="flex-1 px-5 pb-5 pt-4">
        {report.isPending ? (
          <div className="space-y-4">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-7" />
            ))}
          </div>
        ) : report.error ? (
          <ErrorState message={toMessage(report.error)} onRetry={() => void report.refetch()} />
        ) : rows.length === 0 ? (
          <p className="text-sm text-slate-500">No departments assigned yet.</p>
        ) : (
          <ul className="space-y-3.5">
            {rows.map((row) => (
              <li key={row.name}>
                <div className="flex items-baseline justify-between gap-3 text-[13px]">
                  <span className="truncate text-slate-700">{row.name}</span>
                  <span className="font-semibold tabular-nums text-slate-900">{row.total}</span>
                </div>
                <div className="mt-1.5 h-1.5 rounded-full bg-brand-50">
                  <div className="h-full rounded-full bg-brand-500" style={{ width: `${(row.total / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}

/* ─────────────────────────── Recent joiners ─────────────────────────── */

function RecentEmployees({ className }: { className?: string }) {
  const navigate = useNavigate();
  const employees = useQuery({
    queryKey: ['dashboard', 'recent-employees'],
    queryFn: () => listEmployees({ limit: 5, sortBy: 'joiningDate', sortOrder: 'desc' }),
  });

  const columns: Column<EmployeeSummary>[] = [
    {
      key: 'code',
      header: 'ID',
      render: (row) => <span className="font-medium text-brand-700 underline decoration-brand-200 underline-offset-4">{row.employeeCode}</span>,
    },
    {
      key: 'name',
      header: 'Name',
      render: (row) => (
        <div className="flex items-center gap-2.5">
          <Avatar src={row.profilePhotoUrl} fallback={initials(row.firstName, row.lastName)} size="sm" />
          <span className="whitespace-nowrap font-medium text-slate-900">{fullName(row)}</span>
        </div>
      ),
    },
    { key: 'role', header: 'Job role', render: (row) => <span className="text-slate-500">{row.designation?.name ?? '—'}</span> },
    { key: 'status', header: 'Status', render: (row) => <StatusBadge status={row.status} /> },
    {
      key: 'view',
      header: <span className="sr-only">View</span>,
      className: 'w-10 text-right',
      render: () => <Eye className="ml-auto h-4 w-4 text-slate-400" aria-label="View" />,
    },
  ];

  return (
    <Card className={cn('overflow-hidden', className)}>
      <CardHeader
        title="Employee status"
        description="Most recent joiners"
        action={
          <Link to="/employees" className="inline-flex items-center gap-1 text-[13px] font-medium text-brand-700 hover:text-brand-800">
            View all <ChevronRight className="h-4 w-4" aria-hidden />
          </Link>
        }
      />
      <DataTable
        columns={columns}
        rows={employees.data?.items ?? []}
        rowKey={(row) => row.id}
        isLoading={employees.isPending}
        error={employees.error}
        onRetry={() => void employees.refetch()}
        onRowClick={(row) => void navigate(`/employees/${row.id}`)}
        minWidthClass="min-w-[520px]"
        emptyTitle="No employees yet"
        emptyDescription="Employees you can see will be listed here."
      />
    </Card>
  );
}

/* ─────────────────────────── Upcoming events ─────────────────────────── */

interface EventItem {
  id: string;
  title: string;
  subtitle: string;
  when: Date;
  showTime: boolean;
  icon: ReactNode;
  to: string;
}

function UpcomingEvents({ role, className }: { role: Role | undefined; className?: string }) {
  const showInterviews = hasRole(role, TALENT_ROLES);
  const holidays = useQuery({
    queryKey: ['dashboard', 'holidays'],
    queryFn: () => listHolidays({ from: todayIso(), limit: 5, sortBy: 'date', sortOrder: 'asc' }),
  });
  const interviews = useQuery({
    queryKey: ['dashboard', 'interviews'],
    queryFn: async () => {
      const page = await listInterviews({ status: 'SCHEDULED', limit: 10, sortBy: 'scheduledAt', sortOrder: 'asc' });
      const now = Date.now();
      return page.items.filter((interview) => new Date(interview.scheduledAt).getTime() >= now);
    },
    enabled: showInterviews,
  });

  const events: EventItem[] = [
    ...(holidays.data?.items ?? []).map<EventItem>((holiday) => ({
      id: `h-${holiday.id}`,
      title: holiday.name,
      subtitle: `${holiday.type.charAt(0)}${holiday.type.slice(1).toLowerCase()} holiday`,
      when: new Date(holiday.date),
      showTime: false,
      icon: <CalendarDays className="h-4 w-4" aria-hidden />,
      to: '/holidays',
    })),
    ...(interviews.data ?? []).map<EventItem>((interview) => ({
        id: `i-${interview.id}`,
        title: `Interview · ${interview.candidate.firstName} ${interview.candidate.lastName}`,
        subtitle: interview.candidate.jobOpening?.title ?? `Round ${interview.round}`,
        when: new Date(interview.scheduledAt),
        showTime: true,
        icon: <Video className="h-4 w-4" aria-hidden />,
        to: '/recruitment/interviews',
      })),
  ]
    .sort((a, b) => a.when.getTime() - b.when.getTime())
    .slice(0, 5);

  const loading = holidays.isPending || (showInterviews && interviews.isPending);

  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader title="Upcoming events" description={showInterviews ? 'Holidays and interviews' : 'Company holidays'} />
      {loading ? (
        <div className="space-y-3 p-5">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-10" />
          ))}
        </div>
      ) : events.length === 0 ? (
        <EmptyState icon={<CalendarX2 className="h-6 w-6" aria-hidden />} title="Nothing scheduled" description="Upcoming holidays and interviews show up here." />
      ) : (
        <ul className="divide-y divide-slate-100 px-2 py-1">
          {events.map((event) => (
            <li key={event.id}>
              <Link to={event.to} className="flex items-center gap-3 rounded-lg px-3 py-3 transition-colors hover:bg-slate-50">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-slate-50 text-slate-500 ring-1 ring-inset ring-slate-200/70">
                  {event.icon}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13.5px] font-medium text-slate-900">{event.title}</span>
                  <span className="block truncate text-xs text-slate-500">{event.subtitle}</span>
                </span>
                <span className="shrink-0 text-right">
                  {event.showTime ? (
                    <span className="block text-[13px] font-semibold text-slate-900">
                      {event.when.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}
                    </span>
                  ) : null}
                  <span className={cn('block text-xs', event.showTime ? 'text-slate-500' : 'font-medium text-slate-700')}>
                    {event.when.toLocaleDateString(undefined, { day: '2-digit', month: 'short', timeZone: event.showTime ? undefined : 'UTC' })}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ─────────────────────────── Announcements ─────────────────────────── */

function Announcements({ data, className }: { data: DashboardPayload['announcements']; className?: string }) {
  return (
    <Card className={cn('flex flex-col', className)}>
      <CardHeader
        title="Announcements"
        description={data.unread > 0 ? plural(data.unread, 'unread post') : 'Latest company news'}
        action={
          <div className="flex items-center gap-3">
            {data.unread > 0 ? <Badge tone="info">{data.unread} new</Badge> : null}
            <Link to="/announcements" className="text-[13px] font-medium text-brand-700 hover:text-brand-800">
              View all
            </Link>
          </div>
        }
      />
      {data.latest.length === 0 ? (
        <EmptyState icon={<Megaphone className="h-6 w-6" aria-hidden />} title="No announcements" description="When HR publishes an update it will show up here." />
      ) : (
        <ul className="divide-y divide-slate-100 px-5">
          {data.latest.slice(0, 4).map((announcement) => (
            <li key={announcement.id} className="flex items-start gap-3 py-3.5">
              <span className="mt-1 w-4 shrink-0">
                {announcement.isPinned ? (
                  <Pin className="h-4 w-4 text-brand-600" aria-label="Pinned" />
                ) : !announcement.isRead ? (
                  <span className="block h-2 w-2 rounded-full bg-brand-500" aria-label="Unread" />
                ) : null}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[13.5px] font-medium text-slate-900">{announcement.title}</p>
                <p className="mt-0.5 line-clamp-2 text-[13px] text-slate-500">{announcement.content}</p>
              </div>
              <span className="shrink-0 text-xs text-slate-400">{formatDate(announcement.publishedAt)}</span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

/* ─────────────────────────── Small summaries ─────────────────────────── */

function PayrollSummary({ payroll }: { payroll: Exclude<DashboardPayroll, null> }) {
  const isOwnPayslip = 'netSalary' in payroll;
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-slate-600">{isOwnPayslip ? 'Latest payslip' : 'Latest payroll run'}</p>
        <Banknote className="h-5 w-5 text-slate-400" aria-hidden />
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
        {formatCurrency(isOwnPayslip ? payroll.netSalary : payroll.totalNetSalary)}
      </p>
      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-slate-500">
        <span>{periodLabel(payroll)}</span>
        <StatusBadge status={payroll.status} />
        {!isOwnPayslip ? <span>{plural(payroll.employeeCount, 'employee')}</span> : null}
      </div>
    </Card>
  );
}

function RecruitmentSummary({ data }: { data: DashboardPayload['recruitment'] }) {
  const rows = [
    { label: 'Candidates in pipeline', value: data.candidatesInPipeline },
    { label: 'Interviews this week', value: data.interviewsThisWeek },
    { label: 'Offers extended', value: data.offersExtended },
  ];
  return (
    <Card className="p-5">
      <div className="flex items-center justify-between">
        <p className="text-[13px] font-medium text-slate-600">Recruitment</p>
        <Briefcase className="h-5 w-5 text-slate-400" aria-hidden />
      </div>
      <p className="mt-3 text-2xl font-semibold tracking-tight tabular-nums text-slate-900">
        {data.openJobs} <span className="text-sm font-normal text-slate-500">open {data.openJobs === 1 ? 'job' : 'jobs'}</span>
      </p>
      <ul className="mt-3 space-y-1.5 text-[13px] text-slate-500">
        {rows.map((row) => (
          <li key={row.label} className="flex justify-between">
            <span>{row.label}</span>
            <span className="font-medium tabular-nums text-slate-900">{row.value}</span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

const QUICK_ACTIONS = [
  { label: 'Clock in / out', to: '/attendance/my', icon: Clock },
  { label: 'Apply for leave', to: '/leaves/my', icon: CalendarPlus },
  { label: 'My payslips', to: '/payroll/payslips', icon: Receipt },
  { label: 'Upload document', to: '/documents', icon: Upload },
];

function QuickActions({ className }: { className?: string }) {
  return (
    <Card className={className}>
      <CardHeader title="Quick actions" description="Common self-service tasks" />
      <ul className="grid grid-cols-2 gap-2 p-3">
        {QUICK_ACTIONS.map((action) => (
          <li key={action.to}>
            <Link
              to={action.to}
              className="flex h-full flex-col gap-2 rounded-lg border border-slate-200 p-3 text-[13px] font-medium text-slate-700 transition-colors hover:border-brand-200 hover:bg-brand-50/60 hover:text-brand-800"
            >
              <action.icon className="h-4 w-4 text-brand-600" aria-hidden />
              {action.label}
            </Link>
          </li>
        ))}
      </ul>
    </Card>
  );
}

/* ─────────────────────────── Page ─────────────────────────── */

export function DashboardPage() {
  const dashboard = useQuery({ queryKey: ['dashboard'], queryFn: getDashboard });
  const user = useAuthStore((state) => state.user);
  const role = user?.role;
  const canSeeReports = hasRole(role, HR_REPORT_ROLES);
  const canSeePeople = hasRole(role, PEOPLE_ROLES);
  const isSelfOnly = role === 'EMPLOYEE';

  const header = (
    <PageHeader
      title="Dashboard"
      actions={
        <>
          <Link to="/leaves/my" tabIndex={-1}>
            <Button variant="secondary" leftIcon={<CalendarPlus className="h-4 w-4" />}>
              Apply for leave
            </Button>
          </Link>
          <ClockButton />
        </>
      }
    />
  );

  if (dashboard.isPending) {
    return (
      <>
        {header}
        <div className="grid gap-5 lg:grid-cols-12">
          <Skeleton className="h-80 rounded-xl lg:col-span-3" />
          <div className="grid gap-5 lg:col-span-9 lg:grid-cols-3">
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-24 rounded-xl" />
            <Skeleton className="h-52 rounded-xl lg:col-span-3" />
          </div>
        </div>
      </>
    );
  }

  if (dashboard.error) {
    return (
      <>
        {header}
        <Card>
          <ErrorState message={toMessage(dashboard.error)} onRetry={() => void dashboard.refetch()} />
        </Card>
      </>
    );
  }

  const data = dashboard.data;
  const attention = attentionFor(data, role);
  const tiles = isSelfOnly
    ? [
        { value: data.leave.pendingApprovals, label: 'Leave awaiting approval', icon: <CalendarClock className="h-5 w-5" aria-hidden /> },
        { value: data.leave.approvedThisMonth, label: 'Leave approved this month', icon: <UserCheck className="h-5 w-5" aria-hidden /> },
        { value: data.leave.upcoming, label: 'Upcoming leave', icon: <Plane className="h-5 w-5" aria-hidden /> },
      ]
    : [
        {
          value: data.attendance.present + data.attendance.late,
          label: 'Present',
          hint: data.attendance.late > 0 ? `Today · ${data.attendance.late} late` : 'Today',
          icon: <UserCheck className="h-5 w-5" aria-hidden />,
        },
        { value: data.attendance.absent, label: 'Absent', hint: 'Today', icon: <UserX className="h-5 w-5" aria-hidden /> },
        { value: data.attendance.onLeave, label: 'On leave', hint: 'Today', icon: <Plane className="h-5 w-5" aria-hidden /> },
      ];
  const showRecruitment = data.recruitment.openJobs + data.recruitment.candidatesInPipeline + data.recruitment.interviewsThisWeek > 0;

  return (
    <>
      {header}

      <div className="space-y-5">
        <ChecklistTasksCard />

        {/* Row 1: welcome · tiles + trend · department breakdown */}
        <div className="grid gap-5 lg:grid-cols-12">
          <WelcomeCard name={user?.employee?.firstName} attention={attention} className={cn('lg:col-span-3', canSeeReports ? 'lg:row-span-2' : '')} />

          <div className={cn('grid gap-5 sm:grid-cols-3', canSeeReports ? 'lg:col-span-6' : 'lg:col-span-9')}>
            {tiles.map((tile) => (
              <StatTile key={tile.label} {...tile} />
            ))}
            {!canSeeReports ? (
              <div className="grid gap-5 sm:col-span-3 md:grid-cols-2">
                <UpcomingEvents role={role} />
                <QuickActions />
              </div>
            ) : null}
          </div>

          {canSeeReports ? (
            <>
              <DepartmentBreakdown total={data.headcount.total} className="lg:col-span-3 lg:row-span-2" />
              <AttendanceTrend className="lg:col-span-6" />
            </>
          ) : null}
        </div>

        {/* Row 2: people · events · announcements */}
        <div className="grid gap-5 lg:grid-cols-12">
          {canSeePeople ? <RecentEmployees className="lg:col-span-6" /> : null}
          {canSeeReports ? <UpcomingEvents role={role} className="lg:col-span-3" /> : null}
          <Announcements
            data={data.announcements}
            className={canSeePeople ? (canSeeReports ? 'lg:col-span-3' : 'lg:col-span-6') : 'lg:col-span-12'}
          />
        </div>

        {/* Row 3: role-specific summaries */}
        {data.payroll || showRecruitment ? (
          <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
            {data.payroll ? <PayrollSummary payroll={data.payroll} /> : null}
            {showRecruitment ? <RecruitmentSummary data={data.recruitment} /> : null}
          </div>
        ) : null}
      </div>
    </>
  );
}

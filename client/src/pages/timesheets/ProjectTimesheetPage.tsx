import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  AlertTriangle,
  CalendarRange,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { EmptyState, ErrorState, Spinner } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { cn, formatDate, formatDateTime, fullName } from '@/lib/utils';
import { BillingBadge } from '@/pages/projects/ProjectsPage';
import { myProjects } from '@/services/project.service';
import {
  decideTimesheets,
  getTimesheetWeek,
  listTimesheetApprovals,
  saveTimesheetWeek,
  submitTimesheetWeek,
} from '@/services/timesheet.service';
import { useAuthStore } from '@/stores/auth.store';
import {
  BILLING_LABELS,
  type BillingTotals,
  type BillingType,
  type SaveTimesheetLine,
  type TimesheetApproval,
  type TimesheetEntryStatus,
  type TimesheetGridDay,
  type TimesheetLine,
  type TimesheetWeekStatus,
  type TimesheetWeekView,
} from '@/types/project';

/* ───────────────────────────── Dates and hours ───────────────────────────── */

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function mondayOf(iso: string): string {
  const date = new Date(`${iso}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return iso;
  return addDays(iso, -((date.getUTCDay() + 6) % 7));
}

function shortDate(iso: string): string {
  return new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', timeZone: 'UTC' }).format(
    new Date(`${iso}T00:00:00.000Z`),
  );
}

/** 450 → "7h 30m". */
function hm(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const whole = Math.floor(safe / 60);
  const rest = safe % 60;
  if (whole === 0) return rest === 0 ? '0h' : `${rest}m`;
  return rest === 0 ? `${whole}h` : `${whole}h ${rest}m`;
}

/** Minutes as the text shown in an hours cell: 450 → "7.5". */
function hoursText(minutes: number | undefined): string {
  if (!minutes) return '';
  return String(Math.round((minutes / 60) * 100) / 100);
}

/** "7.5", "7,5" or "7:30" → 450; "" → 0; anything else → null. */
function parseHours(text: string): number | null {
  const value = text.trim();
  if (!value) return 0;
  const clock = /^(\d{1,2}):([0-5]\d)$/.exec(value);
  if (clock) return Number(clock[1]) * 60 + Number(clock[2]);
  const hours = Number(value.replace(',', '.'));
  if (!Number.isFinite(hours) || hours < 0 || hours > 24) return null;
  return Math.round(hours * 60);
}

const WEEK_STATUS_LABELS: Record<TimesheetWeekStatus, string> = {
  EMPTY: 'Nothing logged',
  DRAFT: 'Draft — not submitted',
  SUBMITTED: 'Waiting for approval',
  APPROVED: 'Approved',
  REJECTED: 'Rejected — needs changes',
};

const LINE_STATUS_LABELS: Record<TimesheetEntryStatus, string> = {
  DRAFT: 'Draft',
  SUBMITTED: 'Submitted',
  APPROVED: 'Approved',
  REJECTED: 'Rejected',
};

function TotalsChips({ totals }: { totals: BillingTotals }) {
  const chips: { label: string; minutes: number; className: string }[] = [
    { label: 'Billable', minutes: totals.billableMinutes, className: 'bg-emerald-50 text-emerald-700' },
    { label: 'Non-billable', minutes: totals.nonBillableMinutes, className: 'bg-slate-100 text-slate-700' },
    { label: 'Exceptional', minutes: totals.exceptionalMinutes, className: 'bg-amber-50 text-amber-800' },
    { label: 'Total', minutes: totals.totalMinutes, className: 'bg-brand-50 text-brand-700' },
  ];
  return (
    <div className="flex flex-wrap gap-2">
      {chips.map((chip) => (
        <span key={chip.label} className={cn('inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs', chip.className)}>
          {chip.label}
          <span className="font-semibold tabular-nums">{hm(chip.minutes)}</span>
        </span>
      ))}
    </div>
  );
}

/* ───────────────────────────── Page ───────────────────────────── */

type Tab = 'mine' | 'approvals';

export function ProjectTimesheetPage() {
  const role = useAuthStore((state) => state.user?.role);
  const [params, setParams] = useSearchParams();
  const weekOf = params.get('weekOf') ?? todayIso();
  const weekStart = mondayOf(weekOf);

  const mine = useQuery({ queryKey: ['projects', 'mine'], queryFn: myProjects });
  const canApproveAny = can(role, 'timesheet:approve:any');
  const managesProjects = (mine.data?.managed.length ?? 0) > 0;
  const showApprovals = canApproveAny || managesProjects;
  const tab: Tab = params.get('tab') === 'approvals' && showApprovals ? 'approvals' : 'mine';

  const update = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null) next.delete(key);
      else next.set(key, value);
    }
    setParams(next, { replace: true });
  };

  const setWeek = (iso: string) => update({ weekOf: mondayOf(iso) });
  const isCurrentWeek = weekStart === mondayOf(todayIso());

  return (
    <>
      <PageHeader
        title="Project timesheet"
        description="Log your hours on each project, Monday to Sunday, as billable, non-billable or exceptional time. Each project's manager approves the hours logged to it."
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button variant="secondary" size="icon" aria-label="Previous week" onClick={() => setWeek(addDays(weekStart, -7))}>
              <ChevronLeft className="h-4 w-4" />
            </Button>
            <Button variant="secondary" size="sm" onClick={() => setWeek(todayIso())} disabled={isCurrentWeek}>
              This week
            </Button>
            <Button variant="secondary" size="icon" aria-label="Next week" onClick={() => setWeek(addDays(weekStart, 7))}>
              <ChevronRight className="h-4 w-4" />
            </Button>
          </div>
        }
      />

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="inline-flex rounded-lg bg-slate-100 p-1 text-sm" role="tablist">
          <TabButton active={tab === 'mine'} onClick={() => update({ tab: null })}>
            My hours
          </TabButton>
          {showApprovals ? (
            <TabButton active={tab === 'approvals'} onClick={() => update({ tab: 'approvals' })}>
              Approvals
            </TabButton>
          ) : null}
        </div>
        <div className="flex items-center gap-2 text-sm text-slate-600 sm:ml-auto">
          <CalendarRange className="h-4 w-4 text-slate-400" aria-hidden />
          <span className="font-medium text-slate-900">
            {formatDate(weekStart)} – {formatDate(addDays(weekStart, 6))}
          </span>
          {isCurrentWeek ? <Badge tone="info">Current week</Badge> : null}
          <div className="w-40">
            <Input
              aria-label="Week of"
              type="date"
              value={weekStart}
              onChange={(event) => event.target.value && setWeek(event.target.value)}
            />
          </div>
        </div>
      </div>

      {tab === 'mine' ? <MyHours weekStart={weekStart} /> : <Approvals weekStart={weekStart} canApproveAny={canApproveAny} />}

      <p className="mt-4 text-xs text-slate-500">
        Clock-in hours, leave and holidays are on <Link className="text-brand-700 hover:underline" to="/timesheets/my">My timesheet</Link>.
      </p>
    </>
  );
}

function TabButton({ active, onClick, children }: { active: boolean; onClick: () => void; children: string }) {
  return (
    <button
      type="button"
      role="tab"
      aria-selected={active}
      onClick={onClick}
      className={cn(
        'rounded-md px-4 py-1.5 font-medium transition',
        active ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600 hover:text-slate-900',
      )}
    >
      {children}
    </button>
  );
}

/* ───────────────────────────── My hours ───────────────────────────── */

interface DraftRow {
  key: string;
  projectId: string;
  billingType: BillingType;
  description: string;
  /** Hours text by ISO date, exactly as typed. */
  hours: Record<string, string>;
}

let rowCounter = 0;
const nextKey = () => `row-${(rowCounter += 1)}`;

function draftFrom(week: TimesheetWeekView): DraftRow[] {
  return week.lines
    .filter((line) => line.editable)
    .map((line) => ({
      key: nextKey(),
      projectId: line.projectId,
      billingType: line.billingType,
      description: line.description ?? '',
      hours: Object.fromEntries(Object.entries(line.days).map(([date, minutes]) => [date, hoursText(minutes)])),
    }));
}

function MyHours({ weekStart }: { weekStart: string }) {
  const week = useQuery({
    queryKey: ['timesheets', 'project-week', weekStart],
    queryFn: () => getTimesheetWeek({ weekOf: weekStart }),
  });

  if (week.isPending) {
    return (
      <Card className="flex justify-center p-10">
        <Spinner />
      </Card>
    );
  }
  if (week.isError) {
    return (
      <Card>
        <ErrorState message={toMessage(week.error)} onRetry={() => void week.refetch()} />
      </Card>
    );
  }
  // A fresh copy from the server (another week, a save, a decision) starts a fresh draft.
  return <WeekGrid key={`${weekStart}-${week.dataUpdatedAt}`} data={week.data} weekStart={weekStart} />;
}

function WeekGrid({ data, weekStart }: { data: TimesheetWeekView; weekStart: string }) {
  const queryClient = useQueryClient();
  const [rows, setRows] = useState<DraftRow[]>(() => draftFrom(data));
  const [dirty, setDirty] = useState(false);
  const [adding, setAdding] = useState('');

  const days = data.days;
  const lockedLines = data.lines.filter((line) => !line.editable);
  // A rejection is decided per project, so show one message per project, not per line.
  const rejected = [...new Map(data.lines.filter((line) => line.status === 'REJECTED').map((line) => [line.projectId, line])).values()];
  const projectById = useMemo(() => new Map(data.projects.map((project) => [project.id, project])), [data.projects]);
  const lockedProjects = new Set(lockedLines.map((line) => line.projectId));

  const edit = (key: string, change: Partial<DraftRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...change } : row)));
    setDirty(true);
  };

  // Live totals: locked lines as saved, plus the draft as typed.
  const problems: string[] = [];
  const byDay: Record<string, number> = {};
  const totals: BillingTotals = { billableMinutes: 0, nonBillableMinutes: 0, exceptionalMinutes: 0, totalMinutes: 0 };
  const count = (billingType: BillingType, date: string, minutes: number) => {
    byDay[date] = (byDay[date] ?? 0) + minutes;
    totals.totalMinutes += minutes;
    if (billingType === 'BILLABLE') totals.billableMinutes += minutes;
    else if (billingType === 'NON_BILLABLE') totals.nonBillableMinutes += minutes;
    else totals.exceptionalMinutes += minutes;
  };
  for (const line of lockedLines) for (const [date, minutes] of Object.entries(line.days)) count(line.billingType, date, minutes);

  const seen = new Set<string>();
  const payload: SaveTimesheetLine[] = rows.map((row) => {
    const project = projectById.get(row.projectId);
    const code = project?.code ?? 'A project';
    const key = `${row.projectId}|${row.billingType}|${row.description.trim()}`;
    if (seen.has(key)) problems.push(`${code} has two lines with the same billing type and description.`);
    seen.add(key);
    if (row.billingType === 'EXCEPTIONAL' && !row.description.trim()) problems.push(`Say why the ${code} time is exceptional.`);
    const lineDays = days.map((day) => {
      const minutes = parseHours(row.hours[day.date] ?? '');
      if (minutes === null) {
        problems.push(`${code}: "${row.hours[day.date]}" on ${shortDate(day.date)} is not a number of hours.`);
        return { date: day.date, minutes: 0 };
      }
      count(row.billingType, day.date, minutes);
      return { date: day.date, minutes };
    });
    return {
      projectId: row.projectId,
      billingType: row.billingType,
      ...(row.description.trim() ? { description: row.description.trim() } : {}),
      days: lineDays.filter((day) => day.minutes > 0),
    };
  });
  for (const day of days) if ((byDay[day.date] ?? 0) > 24 * 60) problems.push(`More than 24 hours on ${shortDate(day.date)}.`);

  const save = useMutation({
    mutationFn: () => saveTimesheetWeek(weekStart, payload),
    onSuccess: (result) => {
      queryClient.setQueryData(['timesheets', 'project-week', weekStart], result);
      toast.success('Timesheet saved');
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const submit = useMutation({
    mutationFn: async () => {
      if (dirty) await saveTimesheetWeek(weekStart, payload);
      return submitTimesheetWeek(weekStart);
    },
    onSuccess: (result) => {
      queryClient.setQueryData(['timesheets', 'project-week', weekStart], result);
      void queryClient.invalidateQueries({ queryKey: ['timesheets', 'approvals'] });
      toast.success('Submitted to the project managers');
    },
    // The draft stays as typed so nothing is lost; the server's message says what to fix.
    onError: (error) => toast.error(toMessage(error)),
  });

  const addable = data.projects.filter((project) => !lockedProjects.has(project.id));
  const hasUnsent = rows.length > 0 || data.lines.some((line) => line.status === 'DRAFT' || line.status === 'REJECTED');
  const busy = save.isPending || submit.isPending;

  const addRow = (projectId: string) => {
    const project = projectById.get(projectId);
    if (!project) return;
    setRows((current) => [
      ...current,
      { key: nextKey(), projectId, billingType: project.defaultBillingType, description: '', hours: {} },
    ]);
    setDirty(true);
    setAdding('');
  };

  return (
    <Card className="overflow-hidden">
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
        <div className="flex items-center gap-2">
          <StatusBadge status={data.week.status === 'EMPTY' ? 'DRAFT' : data.week.status} label={WEEK_STATUS_LABELS[data.week.status]} />
          {data.week.submittedAt ? (
            <span className="text-xs text-slate-500">Last submitted {formatDateTime(data.week.submittedAt)}</span>
          ) : null}
        </div>
        <div className="lg:ml-auto">
          <TotalsChips totals={totals} />
        </div>
      </div>

      {rejected.length > 0 ? (
        <div className="space-y-1 border-b border-rose-100 bg-rose-50 px-4 py-3 text-sm text-rose-800">
          {rejected.map((line) => (
            <p key={line.projectId} className="flex items-start gap-2">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              <span>
                <strong>{line.project.code}</strong> was rejected
                {line.approver ? ` by ${fullName(line.approver)}` : ''}: {line.decisionNote ?? 'no reason given'}. Change it and submit again.
              </span>
            </p>
          ))}
        </div>
      ) : null}

      {data.projects.length === 0 && data.lines.length === 0 ? (
        <EmptyState
          icon={<Clock className="h-6 w-6" aria-hidden />}
          title="You are not on any active project"
          description="Ask HR to add you to the projects you work on. You can then log your hours here."
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[1100px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50/60 text-left text-xs text-slate-500">
                <th className="w-56 px-3 py-2 font-medium">Project</th>
                <th className="w-36 px-2 py-2 font-medium">Billing</th>
                <th className="px-2 py-2 font-medium">Work done</th>
                {days.map((day) => (
                  <DayHeader key={day.date} day={day} />
                ))}
                <th className="w-20 px-2 py-2 text-right font-medium">Total</th>
                <th className="w-24 px-2 py-2" />
              </tr>
            </thead>
            <tbody>
              {lockedLines.map((line) => (
                <LockedRow key={`locked-${line.projectId}-${line.billingType}-${line.description ?? ''}`} line={line} days={days} />
              ))}
              {rows.map((row) => {
                const project = projectById.get(row.projectId);
                const rowMinutes = days.reduce((sum, day) => sum + (parseHours(row.hours[day.date] ?? '') ?? 0), 0);
                const exceptional = row.billingType === 'EXCEPTIONAL';
                return (
                  <tr key={row.key} className={cn('border-b border-slate-100 align-top', exceptional && 'bg-amber-50/40')}>
                    <td className="px-3 py-2">
                      <p className="font-medium text-slate-900">{project?.code ?? 'Project'}</p>
                      <p className="text-xs text-slate-500">
                        {project?.name ?? ''}
                        {project ? ` · ${project.department.name}` : ''}
                      </p>
                    </td>
                    <td className="px-2 py-2">
                      <Select
                        aria-label="Billing type"
                        value={row.billingType}
                        options={(Object.keys(BILLING_LABELS) as BillingType[]).map((value) => ({ value, label: BILLING_LABELS[value] }))}
                        onChange={(event) => edit(row.key, { billingType: event.target.value as BillingType })}
                      />
                    </td>
                    <td className="px-2 py-2">
                      <Input
                        aria-label="Work done"
                        value={row.description}
                        placeholder={exceptional ? 'Reason (required)' : 'Optional'}
                        error={exceptional && !row.description.trim() ? 'Required for exceptional time' : undefined}
                        onChange={(event) => edit(row.key, { description: event.target.value })}
                      />
                    </td>
                    {days.map((day) => {
                      const text = row.hours[day.date] ?? '';
                      const invalid = parseHours(text) === null;
                      return (
                        <td key={day.date} className={cn('px-1 py-2', day.isWeeklyOff || day.isHoliday ? 'bg-slate-50' : '')}>
                          <input
                            aria-label={`${project?.code ?? 'Project'} hours on ${shortDate(day.date)}`}
                            inputMode="decimal"
                            value={text}
                            placeholder="–"
                            onChange={(event) => edit(row.key, { hours: { ...row.hours, [day.date]: event.target.value } })}
                            className={cn(
                              'h-9 w-full rounded-md border px-2 text-right tabular-nums outline-none focus:border-brand-500 focus:ring-2 focus:ring-brand-500/15',
                              invalid ? 'border-rose-400 bg-rose-50' : 'border-slate-200',
                            )}
                          />
                        </td>
                      );
                    })}
                    <td className="px-2 py-2 text-right font-medium tabular-nums text-slate-900">{hm(rowMinutes)}</td>
                    <td className="px-2 py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${project?.code ?? 'line'}`}
                        onClick={() => {
                          setRows((current) => current.filter((entry) => entry.key !== row.key));
                          setDirty(true);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </td>
                  </tr>
                );
              })}
              <tr className="border-b border-slate-100">
                <td colSpan={3} className="px-3 py-2">
                  {addable.length > 0 ? (
                    <div className="flex max-w-md items-center gap-2">
                      <Select
                        aria-label="Add a project line"
                        value={adding}
                        placeholder="Add a line for…"
                        options={addable.map((project) => ({
                          value: project.id,
                          label: `${project.code} · ${project.name} (${project.department.name})`,
                        }))}
                        onChange={(event) => setAdding(event.target.value)}
                      />
                      <Button variant="secondary" leftIcon={<Plus className="h-4 w-4" />} disabled={!adding} onClick={() => addRow(adding)}>
                        Add
                      </Button>
                    </div>
                  ) : (
                    <span className="text-xs text-slate-500">Every project you are on already has submitted time this week.</span>
                  )}
                </td>
                <td colSpan={days.length + 2} />
              </tr>
            </tbody>
            <tfoot className="text-xs">
              <tr className="border-b border-slate-100 bg-slate-50/60">
                <td colSpan={3} className="px-3 py-2 font-medium text-slate-700">
                  Logged
                </td>
                {days.map((day) => (
                  <td key={day.date} className="px-2 py-2 text-right font-semibold tabular-nums text-slate-900">
                    {byDay[day.date] ? hm(byDay[day.date] ?? 0) : '–'}
                  </td>
                ))}
                <td className="px-2 py-2 text-right font-semibold tabular-nums text-slate-900">{hm(totals.totalMinutes)}</td>
                <td />
              </tr>
              <tr>
                <td colSpan={3} className="px-3 py-2 text-slate-500">
                  Attended (clock-in)
                </td>
                {days.map((day) => {
                  const logged = byDay[day.date] ?? 0;
                  const mismatch = (day.attendedMinutes > 0 || logged > 0) && Math.abs(logged - day.attendedMinutes) >= 30;
                  return (
                    <td
                      key={day.date}
                      className={cn('px-2 py-2 text-right tabular-nums', mismatch ? 'font-medium text-amber-700' : 'text-slate-500')}
                      title={mismatch ? 'Logged hours differ from attended hours by 30 minutes or more' : undefined}
                    >
                      {day.isLeave ? 'Leave' : day.isHoliday ? 'Holiday' : day.attendedMinutes ? hm(day.attendedMinutes) : '–'}
                      {mismatch ? ' ⚠' : ''}
                    </td>
                  );
                })}
                <td colSpan={2} />
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      {problems.length > 0 ? (
        <div className="border-t border-amber-100 bg-amber-50 px-4 py-3 text-sm text-amber-900">
          {[...new Set(problems)].map((problem) => (
            <p key={problem}>{problem}</p>
          ))}
        </div>
      ) : null}

      <div className="flex flex-col gap-2 border-t border-slate-200 p-4 sm:flex-row sm:items-center sm:justify-end">
        {dirty ? <span className="text-xs text-amber-700 sm:mr-auto">You have unsaved changes.</span> : null}
        <Button
          variant="secondary"
          disabled={!dirty || problems.length > 0 || busy}
          isLoading={save.isPending}
          onClick={() => save.mutate()}
        >
          Save draft
        </Button>
        <Button
          leftIcon={<Send className="h-4 w-4" />}
          disabled={!hasUnsent || problems.length > 0 || busy}
          isLoading={submit.isPending}
          onClick={() => submit.mutate()}
        >
          Submit for approval
        </Button>
      </div>
    </Card>
  );
}

function DayHeader({ day }: { day: TimesheetGridDay }) {
  const off = day.isWeeklyOff || day.isHoliday;
  return (
    <th className={cn('w-20 px-2 py-2 text-right font-medium', off && 'bg-slate-100/70')}>
      <span className="block text-slate-700">{day.weekday}</span>
      <span className="block font-normal">{shortDate(day.date)}</span>
      {day.isHoliday ? <span className="block font-normal text-brand-700">Holiday</span> : null}
      {day.isLeave ? <span className="block font-normal text-violet-700">Leave</span> : null}
    </th>
  );
}

function LockedRow({ line, days }: { line: TimesheetLine; days: TimesheetGridDay[] }) {
  return (
    <tr className={cn('border-b border-slate-100 bg-slate-50/40 text-slate-600', line.billingType === 'EXCEPTIONAL' && 'bg-amber-50/40')}>
      <td className="px-3 py-2">
        <p className="flex items-center gap-1.5 font-medium text-slate-800">
          <Lock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
          {line.project.code}
        </p>
        <p className="text-xs text-slate-500">
          {line.project.name} · {line.project.department.name}
        </p>
      </td>
      <td className="px-2 py-2">
        <BillingBadge type={line.billingType} />
      </td>
      <td className="px-2 py-2 text-xs">{line.description ?? '—'}</td>
      {days.map((day) => (
        <td key={day.date} className="px-2 py-2 text-right tabular-nums">
          {line.days[day.date] ? hoursText(line.days[day.date]) : '–'}
        </td>
      ))}
      <td className="px-2 py-2 text-right font-medium tabular-nums text-slate-900">{hm(line.totalMinutes)}</td>
      <td className="px-2 py-2 text-right">
        <StatusBadge status={line.status} label={LINE_STATUS_LABELS[line.status]} />
      </td>
    </tr>
  );
}

/* ───────────────────────────── Approvals ───────────────────────────── */

type ApprovalFilter = TimesheetEntryStatus | 'ALL';

const FILTER_OPTIONS: { value: ApprovalFilter; label: string }[] = [
  { value: 'SUBMITTED', label: 'Waiting for approval' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Rejected' },
  { value: 'ALL', label: 'All' },
];

const itemKey = (item: { weekId: string; projectId: string }) => `${item.weekId}|${item.projectId}`;

function Approvals({ weekStart, canApproveAny }: { weekStart: string; canApproveAny: boolean }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<ApprovalFilter>('SUBMITTED');
  const [thisWeekOnly, setThisWeekOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [rejecting, setRejecting] = useState<TimesheetApproval[] | null>(null);

  const approvals = useQuery({
    queryKey: ['timesheets', 'approvals', { status, thisWeekOnly, weekStart, page }],
    queryFn: () =>
      listTimesheetApprovals({ status, page, limit: 20, ...(thisWeekOnly ? { weekOf: weekStart } : {}) }),
  });
  const items = approvals.data?.items ?? [];
  const waiting = items.filter((item) => item.status === 'SUBMITTED');

  const decide = useMutation({
    mutationFn: ({ targets, action, note }: { targets: TimesheetApproval[]; action: 'APPROVE' | 'REJECT'; note?: string }) =>
      decideTimesheets(
        targets.map((item) => ({ weekId: item.weekId, projectId: item.projectId })),
        action,
        note,
      ),
    onSuccess: (result, variables) => {
      toast.success(`${result.updated} timesheet${result.updated === 1 ? '' : 's'} ${variables.action === 'APPROVE' ? 'approved' : 'rejected'}`);
      setSelected(new Set());
      setRejecting(null);
      void queryClient.invalidateQueries({ queryKey: ['timesheets'] });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const chosen = waiting.filter((item) => selected.has(itemKey(item)));
  const toggle = (item: TimesheetApproval) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(itemKey(item))) next.delete(itemKey(item));
      else next.add(itemKey(item));
      return next;
    });

  return (
    <>
      <Card className="mb-4">
        <div className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center">
          <div className="w-full sm:w-56">
            <Select
              aria-label="Status"
              value={status}
              options={FILTER_OPTIONS}
              onChange={(event) => {
                setPage(1);
                setSelected(new Set());
                setStatus(event.target.value as ApprovalFilter);
              }}
            />
          </div>
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input
              type="checkbox"
              checked={thisWeekOnly}
              onChange={(event) => {
                setPage(1);
                setThisWeekOnly(event.target.checked);
              }}
              className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
            Only the selected week
          </label>
          <p className="text-xs text-slate-500 sm:ml-auto">
            {canApproveAny ? 'You can approve time on every project.' : 'Time on the projects you manage.'}
          </p>
        </div>
        {waiting.length > 0 ? (
          <div className="flex flex-wrap items-center gap-2 border-t border-slate-200 px-4 py-3">
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={chosen.length === waiting.length}
                onChange={(event) => setSelected(event.target.checked ? new Set(waiting.map(itemKey)) : new Set())}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
              />
              Select all waiting ({waiting.length})
            </label>
            <div className="ml-auto flex gap-2">
              <Button
                size="sm"
                variant="secondary"
                leftIcon={<X className="h-4 w-4" />}
                disabled={chosen.length === 0 || decide.isPending}
                onClick={() => setRejecting(chosen)}
              >
                Reject selected
              </Button>
              <Button
                size="sm"
                leftIcon={<Check className="h-4 w-4" />}
                disabled={chosen.length === 0}
                isLoading={decide.isPending && decide.variables?.action === 'APPROVE'}
                onClick={() => decide.mutate({ targets: chosen, action: 'APPROVE' })}
              >
                Approve selected
              </Button>
            </div>
          </div>
        ) : null}
      </Card>

      {approvals.isPending ? (
        <Card className="flex justify-center p-10">
          <Spinner />
        </Card>
      ) : approvals.isError ? (
        <Card>
          <ErrorState message={toMessage(approvals.error)} onRetry={() => void approvals.refetch()} />
        </Card>
      ) : items.length === 0 ? (
        <Card>
          <EmptyState
            icon={<Check className="h-6 w-6" aria-hidden />}
            title={status === 'SUBMITTED' ? 'Nothing waiting for approval' : 'No timesheets'}
            description="Submitted project time appears here for its project manager."
          />
        </Card>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <ApprovalCard
              key={itemKey(item)}
              item={item}
              selected={selected.has(itemKey(item))}
              onToggle={() => toggle(item)}
              busy={decide.isPending}
              onApprove={() => decide.mutate({ targets: [item], action: 'APPROVE' })}
              onReject={() => setRejecting([item])}
            />
          ))}
          <Pagination meta={approvals.data?.meta} onPageChange={setPage} />
        </div>
      )}

      {rejecting ? (
        <RejectDialog
          count={rejecting.length}
          isSubmitting={decide.isPending}
          onClose={() => setRejecting(null)}
          onSubmit={(note) => decide.mutate({ targets: rejecting, action: 'REJECT', note })}
        />
      ) : null}
    </>
  );
}

function ApprovalCard({
  item,
  selected,
  onToggle,
  busy,
  onApprove,
  onReject,
}: {
  item: TimesheetApproval;
  selected: boolean;
  onToggle: () => void;
  busy: boolean;
  onApprove: () => void;
  onReject: () => void;
}) {
  const waiting = item.status === 'SUBMITTED';
  const days = Array.from({ length: 7 }, (_, index) => addDays(item.weekStart, index));
  const note = item.lines.find((line) => line.decisionNote)?.decisionNote;

  return (
    <Card className={cn('overflow-hidden', selected && 'ring-2 ring-brand-500')}>
      <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
        <div className="flex items-start gap-3">
          {waiting ? (
            <input
              type="checkbox"
              aria-label={`Select ${fullName(item.employee)} on ${item.project?.code ?? ''}`}
              checked={selected}
              onChange={onToggle}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500"
            />
          ) : null}
          <div>
            <p className="font-medium text-slate-900">
              {fullName(item.employee)} <span className="text-xs font-normal text-slate-500">({item.employee?.employeeCode})</span>
              <span className="ml-2 text-xs font-normal text-slate-500">{item.employee?.department?.name ?? ''}</span>
            </p>
            <p className="text-sm text-slate-600">
              <span className="font-mono text-xs">{item.project?.code}</span> · {item.project?.name} · {item.project?.department.name}
            </p>
            <p className="text-xs text-slate-500">
              Week of {formatDate(item.weekStart)}
              {item.submittedAt ? ` · submitted ${formatDateTime(item.submittedAt)}` : ''}
            </p>
          </div>
        </div>
        <div className="flex flex-col gap-2 lg:ml-auto lg:items-end">
          <TotalsChips totals={item.totals} />
          <div className="flex items-center gap-2">
            <StatusBadge status={item.status} label={item.status === 'SUBMITTED' ? 'Waiting' : undefined} />
            {waiting ? (
              <>
                <Button size="sm" variant="secondary" leftIcon={<X className="h-4 w-4" />} disabled={busy} onClick={onReject}>
                  Reject
                </Button>
                <Button size="sm" leftIcon={<Check className="h-4 w-4" />} disabled={busy} onClick={onApprove}>
                  Approve
                </Button>
              </>
            ) : null}
          </div>
        </div>
      </div>
      {note && !waiting ? <p className="border-b border-slate-100 bg-slate-50 px-4 py-2 text-xs text-slate-600">Note: {note}</p> : null}
      <div className="overflow-x-auto">
        <table className="w-full min-w-[800px] text-sm">
          <thead>
            <tr className="text-left text-xs text-slate-500">
              <th className="px-4 py-2 font-medium">Billing</th>
              <th className="px-2 py-2 font-medium">Work done</th>
              {days.map((date) => (
                <th key={date} className="w-16 px-2 py-2 text-right font-medium">
                  {shortDate(date)}
                </th>
              ))}
              <th className="w-20 px-4 py-2 text-right font-medium">Total</th>
            </tr>
          </thead>
          <tbody>
            {item.lines.map((line) => (
              <tr
                key={`${line.billingType}-${line.description ?? ''}`}
                className={cn('border-t border-slate-100', line.billingType === 'EXCEPTIONAL' && 'bg-amber-50/60')}
              >
                <td className="px-4 py-2">
                  <BillingBadge type={line.billingType} />
                </td>
                <td className={cn('px-2 py-2 text-xs', line.billingType === 'EXCEPTIONAL' ? 'font-medium text-amber-900' : 'text-slate-600')}>
                  {line.description ?? '—'}
                </td>
                {days.map((date) => (
                  <td key={date} className="px-2 py-2 text-right tabular-nums text-slate-700">
                    {line.days[date] ? hoursText(line.days[date]) : '–'}
                  </td>
                ))}
                <td className="px-4 py-2 text-right font-medium tabular-nums text-slate-900">{hm(line.totalMinutes)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </Card>
  );
}

function RejectDialog({
  count,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  count: number;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (note: string) => void;
}) {
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | undefined>();
  return (
    <Modal
      open
      size="sm"
      title={count === 1 ? 'Reject timesheet' : `Reject ${count} timesheets`}
      description="The employee is notified with your reason and can correct and resubmit the time."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            variant="danger"
            isLoading={isSubmitting}
            onClick={() => {
              if (!note.trim()) {
                setError('Say why the time is rejected');
                return;
              }
              onSubmit(note.trim());
            }}
          >
            Reject
          </Button>
        </>
      }
    >
      <Textarea label="Reason" value={note} error={error} onChange={(event) => setNote(event.target.value)} />
    </Modal>
  );
}

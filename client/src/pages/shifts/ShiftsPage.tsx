import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Clock, MoonStar, Pencil, Plus, Search, Star, Trash2, Users } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { DataTable, type Column } from '@/components/data/DataTable';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { cn, formatDate } from '@/lib/utils';
import { listDepartments } from '@/services/organization.service';
import { assignShift, createShift, deleteShift, getRoster, listShifts, updateShift } from '@/services/shift.service';
import { useAuthStore } from '@/stores/auth.store';
import type { RosterEntry, Shift, ShiftColor, ShiftPayload } from '@/types/shift';

/* Monday first, as people read a week; values are JS day numbers (0 = Sunday). */
const WEEK = [
  { value: 1, short: 'Mon' },
  { value: 2, short: 'Tue' },
  { value: 3, short: 'Wed' },
  { value: 4, short: 'Thu' },
  { value: 5, short: 'Fri' },
  { value: 6, short: 'Sat' },
  { value: 0, short: 'Sun' },
];

const COLORS: Record<ShiftColor, { chip: string; dot: string; label: string }> = {
  emerald: { chip: 'bg-emerald-50 text-emerald-800 ring-emerald-600/20', dot: 'bg-emerald-500', label: 'Green' },
  sky: { chip: 'bg-sky-50 text-sky-800 ring-sky-600/20', dot: 'bg-sky-500', label: 'Blue' },
  violet: { chip: 'bg-violet-50 text-violet-800 ring-violet-600/20', dot: 'bg-violet-500', label: 'Violet' },
  amber: { chip: 'bg-amber-50 text-amber-900 ring-amber-600/25', dot: 'bg-amber-500', label: 'Amber' },
  rose: { chip: 'bg-rose-50 text-rose-800 ring-rose-600/20', dot: 'bg-rose-500', label: 'Rose' },
  slate: { chip: 'bg-slate-100 text-slate-700 ring-slate-500/20', dot: 'bg-slate-500', label: 'Grey' },
};

const hours = (minutes: number): string => {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
};

/** Today's date on this device, as YYYY-MM-DD. */
const officeToday = (): string => new Date().toLocaleDateString('en-CA');

export function ShiftChip({ shift, className }: { shift: Pick<Shift, 'name' | 'color'>; className?: string }) {
  const color = COLORS[shift.color] ?? COLORS.slate;
  return (
    <span className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset', color.chip, className)}>
      <span className={cn('h-1.5 w-1.5 rounded-full', color.dot)} aria-hidden />
      {shift.name}
    </span>
  );
}

function WeekStrip({ offDays }: { offDays: number[] }) {
  return (
    <div className="flex gap-1" aria-label={`Weekly off: ${WEEK.filter((day) => offDays.includes(day.value)).map((day) => day.short).join(', ') || 'none'}`}>
      {WEEK.map((day) => {
        const off = offDays.includes(day.value);
        return (
          <span
            key={day.value}
            className={cn(
              'flex h-6 w-8 items-center justify-center rounded text-[11px] font-medium',
              off ? 'bg-slate-100 text-slate-400 line-through' : 'bg-brand-50 text-brand-800',
            )}
          >
            {day.short}
          </span>
        );
      })}
    </div>
  );
}

export function ShiftsPage() {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = can(role, 'shift:manage');
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<Shift | 'new' | null>(null);
  const [removing, setRemoving] = useState<Shift | null>(null);

  const shifts = useQuery({ queryKey: ['shifts', { includeInactive: canManage }], queryFn: () => listShifts(canManage) });

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['shifts'] });
    void queryClient.invalidateQueries({ queryKey: ['attendance', 'today'] });
  };

  const makeDefault = useMutation({
    mutationFn: (shift: Shift) => updateShift(shift.id, { isDefault: true }),
    onSuccess: (shift) => {
      toast.success(`${shift.name} is now the default shift`);
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const toggleActive = useMutation({
    mutationFn: (shift: Shift) => updateShift(shift.id, { isActive: !shift.isActive }),
    onSuccess: (shift) => {
      toast.success(shift.isActive ? `${shift.name} reactivated` : `${shift.name} deactivated`);
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (shift: Shift) => deleteShift(shift.id),
    onSuccess: () => {
      toast.success('Shift removed');
      setRemoving(null);
      refresh();
    },
    onError: (error) => {
      setRemoving(null);
      toast.error(toMessage(error));
    },
  });

  return (
    <>
      <PageHeader
        title="Shifts"
        description="Working hours, grace periods and weekly offs. Clock-in, Late, Half day, overtime and payroll follow each person's shift."
        actions={
          canManage ? (
            <Button leftIcon={<Plus className="h-4 w-4" />} onClick={() => setEditing('new')}>
              New shift
            </Button>
          ) : null
        }
      />

      {shifts.isPending ? (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          <CardSkeleton className="h-52" />
          <CardSkeleton className="h-52" />
          <CardSkeleton className="h-52" />
        </div>
      ) : shifts.error ? (
        <Card>
          <ErrorState message={toMessage(shifts.error)} onRetry={() => void shifts.refetch()} />
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {shifts.data.map((shift) => (
            <Card key={shift.id} className={cn('flex flex-col p-5', !shift.isActive && 'opacity-60')}>
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <ShiftChip shift={shift} />
                    {shift.isDefault ? (
                      <Badge tone="info">
                        <Star className="h-3 w-3" aria-hidden /> Default
                      </Badge>
                    ) : null}
                    {!shift.isActive ? <Badge>Inactive</Badge> : null}
                  </div>
                  <p className="mt-3 flex items-baseline gap-2 text-2xl font-semibold tabular-nums tracking-tight text-slate-900">
                    {shift.startTime} – {shift.endTime}
                    {shift.overnight ? (
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-violet-700">
                        <MoonStar className="h-3.5 w-3.5" aria-hidden /> next day
                      </span>
                    ) : null}
                  </p>
                  <p className="text-xs text-slate-500">Code {shift.code}</p>
                </div>
                {canManage ? (
                  <Button variant="ghost" size="icon" aria-label={`Edit ${shift.name}`} onClick={() => setEditing(shift)}>
                    <Pencil className="h-4 w-4" />
                  </Button>
                ) : null}
              </div>

              <dl className="mt-4 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-xs text-slate-500">Work hours</dt>
                  <dd className="font-medium text-slate-800">{hours(shift.expectedWorkMinutes)}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Late after</dt>
                  <dd className="font-medium tabular-nums text-slate-800">{shift.lateAfter}</dd>
                </div>
                <div>
                  <dt className="text-xs text-slate-500">Half day under</dt>
                  <dd className="font-medium text-slate-800">{hours(shift.halfDayMinutes)}</dd>
                </div>
              </dl>

              <div className="mt-4">
                <WeekStrip offDays={shift.weeklyOffDays} />
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span className="inline-flex items-center gap-1.5">
                  <Users className="h-3.5 w-3.5" aria-hidden />
                  {shift.assignedCount ?? 0} {shift.assignedCount === 1 ? 'person' : 'people'}
                </span>
                {canManage ? (
                  <span className="flex gap-1">
                    {!shift.isDefault && shift.isActive ? (
                      <Button size="sm" variant="ghost" isLoading={makeDefault.isPending && makeDefault.variables?.id === shift.id} onClick={() => makeDefault.mutate(shift)}>
                        Make default
                      </Button>
                    ) : null}
                    {!shift.isDefault ? (
                      <Button size="sm" variant="ghost" onClick={() => toggleActive.mutate(shift)}>
                        {shift.isActive ? 'Deactivate' : 'Activate'}
                      </Button>
                    ) : null}
                    {!shift.isDefault ? (
                      <Button size="sm" variant="ghost" aria-label={`Remove ${shift.name}`} onClick={() => setRemoving(shift)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    ) : null}
                  </span>
                ) : null}
              </div>
            </Card>
          ))}
        </div>
      )}

      <Roster shifts={(shifts.data ?? []).filter((shift) => shift.isActive)} canManage={canManage} />

      {editing ? (
        <ShiftDialog
          key={editing === 'new' ? 'new' : editing.id}
          shift={editing === 'new' ? null : editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        title={`Remove ${removing?.name ?? 'shift'}?`}
        message="Only shifts that have never been assigned or used for attendance can be removed. Deactivate a used shift instead to keep its history."
        confirmLabel="Remove"
        isLoading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing)}
      />
    </>
  );
}

/* ─────────────────────────── Create / edit ─────────────────────────── */

function ShiftDialog({ shift, onClose, onSaved }: { shift: Shift | null; onClose: () => void; onSaved: () => void }) {
  const [values, setValues] = useState<ShiftPayload>(
    shift
      ? {
          name: shift.name,
          code: shift.code,
          startTime: shift.startTime,
          endTime: shift.endTime,
          breakMinutes: shift.breakMinutes,
          graceMinutes: shift.graceMinutes,
          halfDayMinutes: shift.halfDayMinutes,
          weeklyOffDays: shift.weeklyOffDays,
          color: shift.color,
        }
      : {
          name: '',
          code: '',
          startTime: '09:30',
          endTime: '18:30',
          breakMinutes: 60,
          graceMinutes: 15,
          halfDayMinutes: 240,
          weeklyOffDays: [0, 6],
          color: 'sky',
        },
  );
  const [errors, setErrors] = useState<Record<string, string>>({});

  const save = useMutation({
    mutationFn: () => (shift ? updateShift(shift.id, values) : createShift(values)),
    onSuccess: (saved) => {
      toast.success(shift ? `${saved.name} updated` : `${saved.name} created`);
      onSaved();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const set = <K extends keyof ShiftPayload>(key: K, value: ShiftPayload[K]) => setValues((current) => ({ ...current, [key]: value }));

  const start = Number(values.startTime.slice(0, 2)) * 60 + Number(values.startTime.slice(3));
  const end = Number(values.endTime.slice(0, 2)) * 60 + Number(values.endTime.slice(3));
  const length = end > start ? end - start : end + 1440 - start;
  const work = Math.max(0, length - values.breakMinutes);
  const overnight = end <= start;

  const submit = () => {
    const next: Record<string, string> = {};
    if (values.name.trim().length < 2) next.name = 'Enter a name';
    if (!/^[A-Za-z0-9_-]{1,20}$/.test(values.code.trim())) next.code = 'Up to 20 letters, numbers, - or _';
    if (values.startTime === values.endTime) next.endTime = 'End must differ from start';
    if (values.halfDayMinutes > work) next.halfDayMinutes = 'Cannot be longer than the working hours';
    if (values.weeklyOffDays.length > 6) next.weeklyOffDays = 'Leave at least one working day';
    setErrors(next);
    if (Object.keys(next).length === 0) save.mutate();
  };

  return (
    <Modal
      open
      title={shift ? `Edit ${shift.name}` : 'New shift'}
      description="Changes apply from now on. Attendance already recorded keeps the figures it was saved with."
      onClose={onClose}
      size="lg"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button isLoading={save.isPending} onClick={submit}>
            {shift ? 'Save shift' : 'Create shift'}
          </Button>
        </>
      }
    >
      <div className="space-y-5">
        <div className="grid gap-4 sm:grid-cols-[1fr_140px]">
          <Input label="Name" placeholder="Morning shift" value={values.name} error={errors.name} onChange={(event) => set('name', event.target.value)} />
          <Input
            label="Code"
            placeholder="MOR"
            value={values.code}
            error={errors.code}
            onChange={(event) => set('code', event.target.value.toUpperCase())}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <Input label="Starts" type="time" value={values.startTime} onChange={(event) => set('startTime', event.target.value)} />
          <Input
            label="Ends"
            type="time"
            value={values.endTime}
            error={errors.endTime}
            hint={overnight && values.startTime !== values.endTime ? 'Ends the next day (night shift)' : undefined}
            onChange={(event) => set('endTime', event.target.value)}
          />
          <Input
            label="Break (minutes)"
            type="number"
            min={0}
            max={240}
            value={values.breakMinutes}
            onChange={(event) => set('breakMinutes', Number(event.target.value))}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="Grace period (minutes)"
            type="number"
            min={0}
            max={120}
            value={values.graceMinutes}
            hint="Clocking in later than the start plus this is marked Late."
            onChange={(event) => set('graceMinutes', Number(event.target.value))}
          />
          <Input
            label="Half day if worked under (minutes)"
            type="number"
            min={0}
            max={720}
            value={values.halfDayMinutes}
            error={errors.halfDayMinutes}
            hint={`Working hours: ${hours(work)}. Time beyond that counts as overtime.`}
            onChange={(event) => set('halfDayMinutes', Number(event.target.value))}
          />
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Weekly offs</span>
          <div className="flex flex-wrap gap-2">
            {WEEK.map((day) => {
              const off = values.weeklyOffDays.includes(day.value);
              return (
                <button
                  key={day.value}
                  type="button"
                  aria-pressed={off}
                  onClick={() =>
                    set('weeklyOffDays', off ? values.weeklyOffDays.filter((entry) => entry !== day.value) : [...values.weeklyOffDays, day.value])
                  }
                  className={cn(
                    'h-9 w-14 rounded-lg text-sm font-medium ring-1 transition-colors',
                    off ? 'bg-slate-800 text-white ring-slate-800' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50',
                  )}
                >
                  {day.short}
                </button>
              );
            })}
          </div>
          <p className={cn('mt-1.5 text-xs', errors.weeklyOffDays ? 'text-rose-600' : 'text-slate-500')}>
            {errors.weeklyOffDays ?? 'Highlighted days are off. Payroll does not count them as working days.'}
          </p>
        </div>

        <div>
          <span className="mb-1.5 block text-sm font-medium text-slate-700">Colour</span>
          <div className="flex flex-wrap gap-2">
            {(Object.keys(COLORS) as ShiftColor[]).map((color) => (
              <button
                key={color}
                type="button"
                aria-pressed={values.color === color}
                aria-label={COLORS[color].label}
                onClick={() => set('color', color)}
                className={cn(
                  'flex h-8 items-center gap-1.5 rounded-lg px-2.5 text-xs font-medium ring-1',
                  values.color === color ? 'bg-slate-900 text-white ring-slate-900' : 'bg-white text-slate-600 ring-slate-200 hover:bg-slate-50',
                )}
              >
                <span className={cn('h-2.5 w-2.5 rounded-full', COLORS[color].dot)} aria-hidden />
                {COLORS[color].label}
              </button>
            ))}
          </div>
        </div>
      </div>
    </Modal>
  );
}

/* ─────────────────────────── Roster ─────────────────────────── */

function Roster({ shifts, canManage }: { shifts: Shift[]; canManage: boolean }) {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [searchDraft, setSearchDraft] = useState('');
  const [search, setSearch] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [assigning, setAssigning] = useState<RosterEntry[] | null>(null);

  const departments = useQuery({ queryKey: ['departments', 'all'], queryFn: () => listDepartments({ limit: 100 }) });
  const roster = useQuery({
    queryKey: ['shifts', 'roster', { page, search, departmentId }],
    queryFn: () => getRoster({ page, limit: 20, search: search || undefined, departmentId: departmentId || undefined }),
    placeholderData: keepPreviousData,
  });

  const rows = roster.data?.items ?? [];
  const allOnPageSelected = rows.length > 0 && rows.every((row) => selected.has(row.id));

  const toggle = (id: string) =>
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  const columns: Column<RosterEntry>[] = [
    ...(canManage
      ? [
          {
            key: 'select',
            header: (
              <input
                type="checkbox"
                aria-label="Select everyone on this page"
                checked={allOnPageSelected}
                onChange={() =>
                  setSelected((current) => {
                    const next = new Set(current);
                    for (const row of rows) {
                      if (allOnPageSelected) next.delete(row.id);
                      else next.add(row.id);
                    }
                    return next;
                  })
                }
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-100"
              />
            ),
            className: 'w-10',
            render: (row: RosterEntry) => (
              <input
                type="checkbox"
                aria-label={`Select ${row.firstName} ${row.lastName}`}
                checked={selected.has(row.id)}
                onChange={() => toggle(row.id)}
                className="h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-100"
              />
            ),
          } satisfies Column<RosterEntry>,
        ]
      : []),
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-slate-900">
            {row.firstName} {row.lastName}
          </p>
          <p className="text-xs text-slate-500">
            {row.employeeCode}
            {row.department ? ` · ${row.department.name}` : ''}
          </p>
        </div>
      ),
    },
    {
      key: 'shift',
      header: 'Shift today',
      render: (row) =>
        row.shift ? (
          <div className="flex flex-col items-start gap-1">
            <ShiftChip shift={row.shift} />
            <span className="text-xs tabular-nums text-slate-500">
              {row.shift.startTime} – {row.shift.endTime}
              {row.isDefault ? ' · default' : row.since ? ` · since ${formatDate(row.since)}` : ''}
            </span>
          </div>
        ) : (
          <span className="text-slate-400">—</span>
        ),
    },
    {
      key: 'upcoming',
      header: 'Scheduled change',
      render: (row) =>
        row.upcoming ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-slate-600">
            <CalendarClock className="h-3.5 w-3.5 text-slate-400" aria-hidden />
            <ShiftChip shift={row.upcoming.shift} /> from {formatDate(row.upcoming.effectiveFrom)}
          </span>
        ) : (
          <span className="text-xs text-slate-400">None</span>
        ),
    },
    ...(canManage
      ? [
          {
            key: 'actions',
            header: '',
            headerClassName: 'text-right',
            className: 'text-right',
            render: (row: RosterEntry) => (
              <Button size="sm" variant="ghost" onClick={() => setAssigning([row])}>
                Change
              </Button>
            ),
          } satisfies Column<RosterEntry>,
        ]
      : []),
  ];

  return (
    <Card className="mt-6">
      <CardHeader
        title="Roster"
        description={canManage ? 'Who works which shift. Select people to move them to another shift from a date.' : 'Shifts for your team.'}
        action={
          canManage && selected.size > 0 ? (
            <Button
              size="sm"
              leftIcon={<Clock className="h-4 w-4" />}
              onClick={() => setAssigning(rows.filter((row) => selected.has(row.id)).concat(
                // People selected on other pages are kept by id only.
                [...selected].filter((id) => !rows.some((row) => row.id === id)).map((id) => ({ id }) as RosterEntry),
              ))}
            >
              Assign shift to {selected.size}
            </Button>
          ) : null
        }
      />
      <div className="flex flex-col gap-3 border-b border-slate-100 p-4 sm:flex-row">
        <form
          className="flex-1"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(searchDraft.trim());
          }}
        >
          <Input
            value={searchDraft}
            onChange={(event) => setSearchDraft(event.target.value)}
            placeholder="Search by name or employee code"
            leftSlot={<Search className="h-4 w-4" aria-hidden />}
          />
        </form>
        <div className="sm:w-64">
          <Select
            value={departmentId}
            aria-label="Department"
            placeholder="All departments"
            options={(departments.data?.items ?? []).map((department) => ({ value: department.id, label: department.name }))}
            onChange={(event) => {
              setDepartmentId(event.target.value);
              setPage(1);
            }}
          />
        </div>
      </div>
      <DataTable
        columns={columns}
        rows={rows}
        rowKey={(row) => row.id}
        isLoading={roster.isPending}
        isFetching={roster.isFetching}
        error={roster.error}
        onRetry={() => void roster.refetch()}
        emptyTitle="No employees found"
        emptyDescription="Try another search or department."
        minWidthClass="min-w-[640px]"
        footer={<Pagination meta={roster.data?.meta} onPageChange={setPage} />}
      />

      {assigning ? (
        <AssignDialog
          people={assigning}
          shifts={shifts}
          onClose={() => setAssigning(null)}
          onAssigned={() => {
            setAssigning(null);
            setSelected(new Set());
            void queryClient.invalidateQueries({ queryKey: ['shifts'] });
          }}
        />
      ) : null}
    </Card>
  );
}

function AssignDialog({
  people,
  shifts,
  onClose,
  onAssigned,
}: {
  people: RosterEntry[];
  shifts: Shift[];
  onClose: () => void;
  onAssigned: () => void;
}) {
  const single = people.length === 1 ? people[0] : null;
  const [shiftId, setShiftId] = useState(single?.shift && !single.isDefault ? single.shift.id : (shifts[0]?.id ?? ''));
  const [effectiveFrom, setEffectiveFrom] = useState(officeToday());

  const save = useMutation({
    mutationFn: () => assignShift({ shiftId, employeeIds: people.map((person) => person.id), effectiveFrom }),
    onSuccess: (result) => {
      const shift = shifts.find((entry) => entry.id === shiftId);
      toast.success(`${result.assigned} ${result.assigned === 1 ? 'person' : 'people'} moved to ${shift?.name ?? 'the shift'} from ${formatDate(effectiveFrom)}`);
      onAssigned();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const chosen = shifts.find((shift) => shift.id === shiftId);

  return (
    <Modal
      open
      title={single?.firstName ? `Change shift for ${single.firstName} ${single.lastName}` : `Assign a shift to ${people.length} people`}
      description="From this date the new shift decides Late, Half day, overtime and weekly offs. Earlier days are not changed."
      onClose={onClose}
      size="sm"
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button isLoading={save.isPending} disabled={!shiftId || !effectiveFrom} onClick={() => save.mutate()}>
            Assign shift
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select
          label="Shift"
          value={shiftId}
          options={shifts.map((shift) => ({ value: shift.id, label: `${shift.name} (${shift.startTime}–${shift.endTime})` }))}
          onChange={(event) => setShiftId(event.target.value)}
        />
        {chosen ? (
          <div className="rounded-lg bg-slate-50 px-3 py-2.5">
            <WeekStrip offDays={chosen.weeklyOffDays} />
            <p className="mt-2 text-xs text-slate-500">
              {hours(chosen.expectedWorkMinutes)} of work · late after {chosen.lateAfter} · half day under {hours(chosen.halfDayMinutes)}
            </p>
          </div>
        ) : null}
        <Input label="Effective from" type="date" value={effectiveFrom} onChange={(event) => setEffectiveFrom(event.target.value)} />
      </div>
    </Modal>
  );
}

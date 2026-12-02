import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarCheck2, CircleCheck, Clock, LogIn, LogOut, Plane, TriangleAlert } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/Modal';
import { Skeleton } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { clockIn, clockOut, getMyToday } from '@/services/attendance.service';
import type { MyAttendanceToday } from '@/types/time';

const WORK_LOCATIONS = ['Office', 'Home', 'Client site'] as const;
type WorkLocation = (typeof WORK_LOCATIONS)[number];

/* Attendance times are the office wall clock written as UTC, so always format in UTC. */
const timeFormat = new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'UTC' });
const dayFormat = new Intl.DateTimeFormat('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' });

function wall(value: string | number): string {
  return timeFormat.format(new Date(value));
}

function duration(minutes: number): string {
  const safe = Math.max(0, Math.floor(minutes));
  const hours = Math.floor(safe / 60);
  return hours > 0 ? `${hours}h ${String(safe % 60).padStart(2, '0')}m` : `${safe}m`;
}

/** Re-renders every `ms` and returns the current timestamp (0 until the first tick). */
function useTick(ms: number): number {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), ms);
    return () => window.clearInterval(id);
  }, [ms]);
  return now;
}

type ClockState =
  | { kind: 'leave'; name: string }
  | { kind: 'recorded'; status: NonNullable<MyAttendanceToday['record']>['status'] }
  | { kind: 'ready' }
  | { kind: 'working'; since: string; elapsed: number }
  | { kind: 'done'; from: string; to: string; minutes: number };

function useClock() {
  const queryClient = useQueryClient();
  const today = useQuery({
    queryKey: ['attendance', 'today'],
    queryFn: getMyToday,
    refetchInterval: 5 * 60_000,
  });
  const tick = useTick(1000);

  // The office clock: the server's wall time plus however long ago it was fetched.
  const fetchedAt = today.dataUpdatedAt;
  const officeNow = today.data ? new Date(today.data.now).getTime() + Math.max(0, (tick || fetchedAt) - fetchedAt) : 0;

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['attendance'] });
    void queryClient.invalidateQueries({ queryKey: ['timesheets'] });
    void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
  };

  const start = useMutation({
    mutationFn: clockIn,
    onSuccess: (record) => {
      toast.success(
        record.status === 'LATE'
          ? `Clocked in at ${wall(record.checkIn ?? '')}, marked late`
          : `Clocked in at ${wall(record.checkIn ?? '')}`,
      );
      refresh();
    },
    onError: (error) => {
      toast.error(toMessage(error));
      refresh();
    },
  });

  const stop = useMutation({
    mutationFn: clockOut,
    onSuccess: (record) => {
      toast.success(`Clocked out at ${wall(record.checkOut ?? '')} · ${duration(record.totalMinutes ?? 0)} worked`);
      refresh();
    },
    onError: (error) => {
      toast.error(toMessage(error));
      refresh();
    },
  });

  let state: ClockState | null = null;
  const data = today.data;
  if (data) {
    const record = data.record;
    if (record?.checkIn && record.checkOut) {
      state = { kind: 'done', from: record.checkIn, to: record.checkOut, minutes: record.totalMinutes ?? 0 };
    } else if (record?.checkIn) {
      state = { kind: 'working', since: record.checkIn, elapsed: (officeNow - new Date(record.checkIn).getTime()) / 60_000 };
    } else if (record) {
      state = { kind: 'recorded', status: record.status };
    } else if (data.onLeave) {
      state = { kind: 'leave', name: data.onLeave.name };
    } else {
      state = { kind: 'ready' };
    }
  }

  return { today, data, state, officeNow, start, stop };
}

/** Asks before a clock-out that would turn today into a half day. */
function useClockOutGuard(clock: ReturnType<typeof useClock>) {
  const [confirming, setConfirming] = useState(false);
  const elapsed = clock.state?.kind === 'working' ? clock.state.elapsed : 0;
  const halfDay = clock.data?.policy.halfDayMinutes ?? 0;
  const isShort = elapsed < halfDay;

  const request = () => (isShort ? setConfirming(true) : clock.stop.mutate({}));

  const dialog = (
    <ConfirmDialog
      open={confirming}
      title="Clock out early?"
      message={`You have worked ${duration(elapsed)} today. Clocking out before ${duration(halfDay)} records today as a half day, and you cannot clock in again until tomorrow.`}
      confirmLabel="Clock out"
      tone="primary"
      isLoading={clock.stop.isPending}
      onCancel={() => setConfirming(false)}
      onConfirm={() => clock.stop.mutate({}, { onSettled: () => setConfirming(false) })}
    />
  );

  return { request, dialog };
}

/* ─────────────────────────── Full card (My attendance) ─────────────────────────── */

export function ClockCard({ className }: { className?: string }) {
  const clock = useClock();
  const guard = useClockOutGuard(clock);
  const [location, setLocation] = useState<WorkLocation>('Office');
  const { data, state, officeNow } = clock;

  if (clock.today.isPending) return <Skeleton className={cn('h-40 rounded-xl', className)} />;
  if (clock.today.error || !data || !state) {
    return (
      <Card className={cn('flex items-center gap-3 p-5 text-sm text-slate-600', className)}>
        <TriangleAlert className="h-5 w-5 shrink-0 text-amber-500" aria-hidden />
        {toMessage(clock.today.error)}
      </Card>
    );
  }

  const policyLine = `${data.policy.shiftName} ${data.policy.officeStart}–${data.policy.officeEnd}${data.policy.overnight ? ' (ends next day)' : ''} · late after ${data.policy.lateAfter}`;

  return (
    <Card className={cn('overflow-hidden', className)}>
      <div className="flex flex-col gap-6 p-5 sm:flex-row sm:items-center sm:justify-between sm:p-6">
        <div className="flex items-center gap-4">
          <div
            className={cn(
              'flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl ring-1',
              state.kind === 'working' ? 'bg-brand-50 text-brand-600 ring-brand-200' : 'bg-slate-50 text-slate-500 ring-slate-200',
            )}
          >
            <Clock className="h-6 w-6" aria-hidden />
          </div>
          <div>
            <p className="text-3xl font-semibold tabular-nums tracking-tight text-slate-900" aria-live="off">
              {wall(officeNow)}
            </p>
            <p className="text-sm text-slate-500">
              {dayFormat.format(new Date(`${data.date}T00:00:00Z`))}
              {data.holiday ? ` · ${data.holiday.name}` : data.isWeekend ? ' · Weekly off' : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-col gap-3 sm:items-end">
          {state.kind === 'ready' ? (
            <>
              <div role="radiogroup" aria-label="Working from" className="inline-flex rounded-lg bg-slate-100 p-0.5">
                {WORK_LOCATIONS.map((option) => (
                  <button
                    key={option}
                    type="button"
                    role="radio"
                    aria-checked={location === option}
                    onClick={() => setLocation(option)}
                    className={cn(
                      'rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors',
                      location === option ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500 hover:text-slate-800',
                    )}
                  >
                    {option}
                  </button>
                ))}
              </div>
              <Button
                size="lg"
                leftIcon={<LogIn className="h-4 w-4" />}
                isLoading={clock.start.isPending}
                onClick={() => clock.start.mutate({ workFrom: location })}
              >
                Clock in
              </Button>
              <p className="text-xs text-slate-500">{policyLine}</p>
            </>
          ) : null}

          {state.kind === 'working' ? (
            <>
              <div className="flex items-center gap-2 text-sm text-slate-600">
                <span className="relative flex h-2.5 w-2.5" aria-hidden>
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-brand-400 opacity-60 motion-reduce:hidden" />
                  <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-brand-500" />
                </span>
                {data.carriedOver ? 'Night shift since' : 'Clocked in at'} <span className="font-medium text-slate-900">{wall(state.since)}</span>
                {data.record?.status === 'LATE' ? <Badge tone="warning">Late</Badge> : null}
                {data.record?.workFrom ? <Badge>{data.record.workFrom}</Badge> : null}
              </div>
              <p className="text-2xl font-semibold tabular-nums text-slate-900">{duration(state.elapsed)}</p>
              <p className="text-xs text-slate-500">
                {data.policy.shiftName} · {duration(data.policy.expectedWorkMinutes)} expected
                {state.elapsed > data.policy.expectedWorkMinutes ? ` · ${duration(state.elapsed - data.policy.expectedWorkMinutes)} overtime` : ''}
              </p>
              <Button
                size="lg"
                variant="secondary"
                leftIcon={<LogOut className="h-4 w-4" />}
                isLoading={clock.stop.isPending}
                onClick={guard.request}
              >
                Clock out
              </Button>
            </>
          ) : null}

          {state.kind === 'done' ? (
            <div className="flex items-center gap-3 text-sm text-slate-600 sm:flex-row-reverse">
              <CircleCheck className="h-8 w-8 shrink-0 text-brand-600" aria-hidden />
              <div className="sm:text-right">
                <p className="font-medium text-slate-900">Done for today · {duration(state.minutes)}</p>
                <p className="flex items-center gap-2 sm:justify-end">
                  {wall(state.from)} – {wall(state.to)}
                  {data.record ? <StatusBadge status={data.record.status} /> : null}
                </p>
              </div>
            </div>
          ) : null}

          {state.kind === 'recorded' ? (
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <CalendarCheck2 className="h-6 w-6 shrink-0 text-slate-400" aria-hidden />
              <p>
                Today is recorded as <StatusBadge status={state.status} />. Ask HR if this is wrong.
              </p>
            </div>
          ) : null}

          {state.kind === 'leave' ? (
            <div className="flex items-center gap-3 text-sm text-slate-600">
              <Plane className="h-6 w-6 shrink-0 text-violet-500" aria-hidden />
              <p>You are on approved {state.name.toLowerCase()} today. Enjoy your time off.</p>
            </div>
          ) : null}
        </div>
      </div>

      {data.missedClockOut ? (
        <div className="flex items-center gap-2 border-t border-amber-200 bg-amber-50 px-5 py-2.5 text-[13px] text-amber-900 sm:px-6">
          <TriangleAlert className="h-4 w-4 shrink-0" aria-hidden />
          You did not clock out on {formatDate(data.missedClockOut)}.
          <Link to={`/attendance/my?correct=${data.missedClockOut}`} className="font-medium underline hover:no-underline">
            Request a correction
          </Link>
        </div>
      ) : null}

      {guard.dialog}
    </Card>
  );
}

/* ─────────────────────────── Compact control (dashboard header) ─────────────────────────── */

export function ClockButton() {
  const clock = useClock();
  const guard = useClockOutGuard(clock);
  const { state } = clock;

  if (!state) {
    return (
      <Link to="/attendance/my" tabIndex={-1}>
        <Button leftIcon={<Clock className="h-4 w-4" />}>My attendance</Button>
      </Link>
    );
  }

  if (state.kind === 'ready') {
    return (
      <Button leftIcon={<LogIn className="h-4 w-4" />} isLoading={clock.start.isPending} onClick={() => clock.start.mutate({ workFrom: 'Office' })}>
        Clock in
      </Button>
    );
  }

  if (state.kind === 'working') {
    return (
      <>
        <span className="flex h-9 items-center gap-2 rounded-lg bg-brand-50 px-3 text-[13px] text-brand-800 ring-1 ring-brand-200">
          <span className="h-2 w-2 rounded-full bg-brand-500" aria-hidden />
          In since {wall(state.since)} · <span className="font-semibold tabular-nums">{duration(state.elapsed)}</span>
        </span>
        <Button variant="secondary" leftIcon={<LogOut className="h-4 w-4" />} isLoading={clock.stop.isPending} onClick={guard.request}>
          Clock out
        </Button>
        {guard.dialog}
      </>
    );
  }

  return (
    <Link to="/attendance/my" tabIndex={-1}>
      <Button variant="secondary" leftIcon={state.kind === 'done' ? <CircleCheck className="h-4 w-4 text-brand-600" /> : <Clock className="h-4 w-4" />}>
        {state.kind === 'done' ? `${duration(state.minutes)} worked today` : 'My attendance'}
      </Button>
    </Link>
  );
}

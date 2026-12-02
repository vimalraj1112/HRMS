import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, ClipboardEdit } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { Input, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { toMessage } from '@/lib/api';
import { formatDate } from '@/lib/utils';
import { cancelCorrection, listMyCorrections, requestCorrection } from '@/services/attendance-request.service';
import type { AttendanceRequest, AttendanceRequestStatus } from '@/types/attendance-request';

/** How far back corrections can be asked for (matches the server). */
export const CORRECTION_WINDOW_DAYS = 30;

const STATUS_TONE: Record<AttendanceRequestStatus, 'warning' | 'success' | 'danger' | 'neutral'> = {
  PENDING: 'warning',
  APPROVED: 'success',
  REJECTED: 'danger',
  CANCELLED: 'neutral',
};
const STATUS_LABEL: Record<AttendanceRequestStatus, string> = {
  PENDING: 'Waiting',
  APPROVED: 'Approved',
  REJECTED: 'Declined',
  CANCELLED: 'Cancelled',
};

export function CorrectionStatus({ status }: { status: AttendanceRequestStatus }) {
  return (
    <Badge tone={STATUS_TONE[status]} dot>
      {STATUS_LABEL[status]}
    </Badge>
  );
}

/** "In 09:12 → 09:30 · Out — → 19:30": what changes if the request is approved. */
export function TimeChange({ request }: { request: AttendanceRequest }) {
  const parts: Array<{ label: string; from: string | null; to: string | null }> = [];
  if (request.checkIn) parts.push({ label: 'In', from: request.current?.checkIn ?? null, to: request.checkIn });
  if (request.checkOut) parts.push({ label: 'Out', from: request.current?.checkOut ?? null, to: request.checkOut });
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3 gap-y-1 text-sm tabular-nums">
      {parts.map((part) => (
        <span key={part.label} className="inline-flex items-center gap-1">
          <span className="text-xs text-slate-500">{part.label}</span>
          <span className={part.from && part.from !== part.to ? 'text-slate-400 line-through' : 'text-slate-400'}>{part.from ?? '—'}</span>
          <ArrowRight className="h-3 w-3 text-slate-400" aria-hidden />
          <span className="font-medium text-slate-900">{part.to}</span>
        </span>
      ))}
    </span>
  );
}

/** Undefined means we did not look the day up (opened from a link), so the server keeps what is recorded. */
const recordedHint = (value: string | null | undefined): string =>
  value === undefined ? 'Leave blank to keep what is recorded' : value ? `Recorded ${value}` : 'None recorded';

const localToday = (): string => new Date().toLocaleDateString('en-CA');
const localDaysAgo = (days: number): string => {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toLocaleDateString('en-CA');
};

export function CorrectionDialog({
  initial,
  onClose,
}: {
  initial: { date?: string; checkIn?: string | null; checkOut?: string | null };
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [date, setDate] = useState(initial.date ?? localToday());
  const [checkIn, setCheckIn] = useState(initial.checkIn ?? '');
  const [checkOut, setCheckOut] = useState(initial.checkOut ?? '');
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const submit = useMutation({
    mutationFn: () =>
      requestCorrection({
        date,
        reason: reason.trim(),
        ...(checkIn && checkIn !== initial.checkIn ? { checkIn } : {}),
        ...(checkOut && checkOut !== initial.checkOut ? { checkOut } : {}),
      }),
    onSuccess: () => {
      toast.success('Correction sent for approval');
      void queryClient.invalidateQueries({ queryKey: ['attendance-requests'] });
      onClose();
    },
    onError: (failure) => setError(toMessage(failure)),
  });

  const changed = (checkIn && checkIn !== initial.checkIn) || (checkOut && checkOut !== initial.checkOut);

  return (
    <Modal
      open
      size="sm"
      title="Request a correction"
      description="Your manager (or HR) approves it, then the day is updated. Late, half day and overtime are worked out again from your shift."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button
            isLoading={submit.isPending}
            disabled={!changed || reason.trim().length < 5}
            onClick={() => {
              setError(null);
              submit.mutate();
            }}
          >
            Send for approval
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Input label="Day" type="date" value={date} min={localDaysAgo(CORRECTION_WINDOW_DAYS)} max={localToday()} onChange={(event) => setDate(event.target.value)} />
        <div className="grid grid-cols-2 gap-4">
          <Input
            label="Check in"
            type="time"
            value={checkIn}
            hint={recordedHint(initial.checkIn)}
            onChange={(event) => setCheckIn(event.target.value)}
          />
          <Input
            label="Check out"
            type="time"
            value={checkOut}
            hint={recordedHint(initial.checkOut)}
            onChange={(event) => setCheckOut(event.target.value)}
          />
        </div>
        <Textarea
          label="What happened?"
          placeholder="Forgot to clock out after the client call"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
        />
        {error ? <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">{error}</p> : null}
      </div>
    </Modal>
  );
}

/** The employee's recent correction requests, with cancel for pending ones. */
export function MyCorrectionsCard() {
  const queryClient = useQueryClient();
  const corrections = useQuery({ queryKey: ['attendance-requests', 'mine'], queryFn: () => listMyCorrections({ limit: 5 }) });
  const cancel = useMutation({
    mutationFn: (id: string) => cancelCorrection(id),
    onSuccess: () => {
      toast.success('Request cancelled');
      void queryClient.invalidateQueries({ queryKey: ['attendance-requests'] });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const items = corrections.data?.items ?? [];
  if (items.length === 0) return null;

  return (
    <Card className="mb-5">
      <CardHeader title="My correction requests" description="Your latest requests and what was decided." />
      <ul className="divide-y divide-slate-100">
        {items.map((item) => (
          <li key={item.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3">
            <span className="w-28 shrink-0 text-sm font-medium text-slate-800">{formatDate(item.date)}</span>
            <span className="min-w-0 flex-1">
              <TimeChange request={item} />
              {item.remark ? <span className="mt-0.5 block text-xs text-slate-500">“{item.remark}”</span> : null}
            </span>
            <CorrectionStatus status={item.status} />
            {item.status === 'PENDING' ? (
              <Button size="sm" variant="ghost" isLoading={cancel.isPending && cancel.variables === item.id} onClick={() => cancel.mutate(item.id)}>
                Cancel
              </Button>
            ) : null}
          </li>
        ))}
      </ul>
    </Card>
  );
}

export function RequestCorrectionButton({ onClick }: { onClick: () => void }) {
  return (
    <Button variant="secondary" leftIcon={<ClipboardEdit className="h-4 w-4" />} onClick={onClick}>
      Request correction
    </Button>
  );
}

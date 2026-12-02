import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { CorrectionStatus, TimeChange } from '@/components/attendance/CorrectionRequests';
import { DataTable, type Column } from '@/components/data/DataTable';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { toMessage } from '@/lib/api';
import { cn, formatDate } from '@/lib/utils';
import { decideCorrection, listCorrectionInbox } from '@/services/attendance-request.service';
import type { AttendanceRequest, AttendanceRequestStatus } from '@/types/attendance-request';

const FILTERS: Array<{ value: AttendanceRequestStatus; label: string }> = [
  { value: 'PENDING', label: 'Waiting' },
  { value: 'APPROVED', label: 'Approved' },
  { value: 'REJECTED', label: 'Declined' },
];

/** Attendance corrections for managers (their team) and HR (everyone). */
export function CorrectionsPage() {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AttendanceRequestStatus>('PENDING');
  const [page, setPage] = useState(1);
  const [declining, setDeclining] = useState<AttendanceRequest | null>(null);
  const [remark, setRemark] = useState('');

  const inbox = useQuery({
    queryKey: ['attendance-requests', 'inbox', { status, page }],
    queryFn: () => listCorrectionInbox({ status, page, limit: 20 }),
    placeholderData: keepPreviousData,
  });

  const decide = useMutation({
    mutationFn: (input: { id: string; decision: 'APPROVE' | 'REJECT'; remark?: string }) =>
      decideCorrection(input.id, { decision: input.decision, ...(input.remark ? { remark: input.remark } : {}) }),
    onSuccess: (result, input) => {
      toast.success(
        input.decision === 'APPROVE'
          ? `${result.employee.firstName}'s ${formatDate(result.date)} updated`
          : `Declined; ${result.employee.firstName} has been told why`,
      );
      setDeclining(null);
      setRemark('');
      void queryClient.invalidateQueries({ queryKey: ['attendance-requests'] });
      void queryClient.invalidateQueries({ queryKey: ['attendance'] });
      void queryClient.invalidateQueries({ queryKey: ['dashboard'] });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const columns: Column<AttendanceRequest>[] = [
    {
      key: 'employee',
      header: 'Employee',
      render: (row) => (
        <div>
          <p className="whitespace-nowrap font-medium text-slate-900">
            {row.employee.firstName} {row.employee.lastName}
          </p>
          <p className="text-xs text-slate-500">
            {row.employee.employeeCode}
            {row.employee.department ? ` · ${row.employee.department.name}` : ''}
          </p>
        </div>
      ),
    },
    { key: 'date', header: 'Day', render: (row) => <span className="whitespace-nowrap text-slate-700">{formatDate(row.date)}</span> },
    {
      key: 'change',
      header: 'Change',
      render: (row) => (
        <div>
          <TimeChange request={row} />
          <p className="mt-1 max-w-sm text-xs text-slate-500">“{row.reason}”</p>
        </div>
      ),
    },
    {
      key: 'status',
      header: status === 'PENDING' ? 'Asked' : 'Status',
      render: (row) =>
        status === 'PENDING' ? (
          <span className="whitespace-nowrap text-xs text-slate-500">{formatDate(row.createdAt)}</span>
        ) : (
          <div>
            <CorrectionStatus status={row.status} />
            {row.remark ? <p className="mt-1 max-w-[200px] text-xs text-slate-500">{row.remark}</p> : null}
          </div>
        ),
    },
    ...(status === 'PENDING'
      ? [
          {
            key: 'actions',
            header: '',
            headerClassName: 'text-right',
            className: 'text-right',
            render: (row: AttendanceRequest) => (
              <div className="flex justify-end gap-2">
                <Button size="sm" variant="secondary" leftIcon={<X className="h-4 w-4" />} onClick={() => setDeclining(row)}>
                  Decline
                </Button>
                <Button
                  size="sm"
                  leftIcon={<Check className="h-4 w-4" />}
                  isLoading={decide.isPending && decide.variables?.id === row.id && decide.variables.decision === 'APPROVE'}
                  onClick={() => decide.mutate({ id: row.id, decision: 'APPROVE' })}
                >
                  Approve
                </Button>
              </div>
            ),
          } satisfies Column<AttendanceRequest>,
        ]
      : []),
  ];

  return (
    <>
      <PageHeader
        title="Attendance corrections"
        description="Missed clock-ins and clock-outs your team asked to fix. Approving updates the day and recalculates late, half day, overtime and comp-off."
      />
      <Card>
        <div className="border-b border-slate-100 p-4">
          <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
            {FILTERS.map((filter) => (
              <button
                key={filter.value}
                type="button"
                aria-pressed={status === filter.value}
                onClick={() => {
                  setStatus(filter.value);
                  setPage(1);
                }}
                className={cn('rounded-md px-3 py-1.5 font-medium', status === filter.value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={inbox.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={inbox.isPending}
          isFetching={inbox.isFetching}
          error={inbox.error}
          onRetry={() => void inbox.refetch()}
          emptyTitle={status === 'PENDING' ? 'Nothing waiting' : 'No requests here'}
          emptyDescription={status === 'PENDING' ? 'Correction requests from your team will appear here.' : 'Try another filter.'}
          minWidthClass="min-w-[760px]"
          footer={<Pagination meta={inbox.data?.meta} onPageChange={setPage} />}
        />
      </Card>

      {declining ? (
        <Modal
          open
          size="sm"
          title={`Decline ${declining.employee.firstName}'s correction`}
          description="They will see this reason in their notification."
          onClose={() => setDeclining(null)}
          footer={
            <>
              <Button variant="secondary" onClick={() => setDeclining(null)}>
                Cancel
              </Button>
              <Button
                variant="danger"
                disabled={remark.trim().length < 3}
                isLoading={decide.isPending}
                onClick={() => decide.mutate({ id: declining.id, decision: 'REJECT', remark: remark.trim() })}
              >
                Decline
              </Button>
            </>
          }
        >
          <Textarea label="Reason" placeholder="Badge records show you left at 17:40" value={remark} onChange={(event) => setRemark(event.target.value)} />
        </Modal>
      ) : null}
    </>
  );
}

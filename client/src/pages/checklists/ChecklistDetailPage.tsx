import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CalendarClock, Package } from 'lucide-react';
import { useState } from 'react';
import { useParams } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardHeader } from '@/components/ui/Card';
import { ConfirmDialog } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { cn, formatDate } from '@/lib/utils';
import { cancelChecklist, getChecklist, updateChecklistTask } from '@/services/checklist.service';
import { useAuthStore } from '@/stores/auth.store';
import { OWNER_LABELS, type ChecklistDetail, type ChecklistOwner, type ChecklistTask } from '@/types/checklist';
import { ProgressBar, TaskTick } from './ChecklistsPage';

const OWNER_ORDER: ChecklistOwner[] = ['HR', 'IT', 'MANAGER', 'FINANCE', 'EMPLOYEE'];
const money = (value: number): string => `₹${value.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export function ChecklistDetailPage() {
  const { id = '' } = useParams();
  const role = useAuthStore((state) => state.user?.role);
  const canManage = can(role, 'checklist:manage');
  const queryClient = useQueryClient();
  const [cancelling, setCancelling] = useState(false);
  const checklist = useQuery({ queryKey: ['checklists', 'detail', id], queryFn: () => getChecklist(id) });

  const cancel = useMutation({
    mutationFn: () => cancelChecklist(id),
    onSuccess: (result) => {
      toast.success(result.kind === 'EXIT' ? 'Exit cancelled; the employee is active again' : 'Onboarding cancelled');
      setCancelling(false);
      void queryClient.invalidateQueries({ queryKey: ['checklists'] });
    },
    onError: (error) => {
      setCancelling(false);
      toast.error(toMessage(error));
    },
  });

  if (checklist.isPending) return <CardSkeleton className="h-96" />;
  if (checklist.error) {
    return (
      <Card>
        <ErrorState message={toMessage(checklist.error)} onRetry={() => void checklist.refetch()} />
      </Card>
    );
  }

  const data = checklist.data;
  const employee = data.employee;
  const isExit = data.kind === 'EXIT';
  const groups = OWNER_ORDER.map((owner) => ({ owner, tasks: data.tasks.filter((task) => task.owner === owner) })).filter((group) => group.tasks.length > 0);

  return (
    <>
      <PageHeader
        title={`${isExit ? 'Exit' : 'Onboarding'}: ${employee.firstName} ${employee.lastName}`}
        description={`${employee.employeeCode}${employee.designation ? ` · ${employee.designation.name}` : ''}${employee.department ? ` · ${employee.department.name}` : ''}`}
        breadcrumbs={[{ label: 'Home', to: '/dashboard' }, { label: 'Onboarding & exit', to: '/checklists' }, { label: `${employee.firstName} ${employee.lastName}` }]}
        actions={
          canManage && data.status === 'IN_PROGRESS' ? (
            <Button variant="secondary" onClick={() => setCancelling(true)}>
              {isExit ? 'Resignation withdrawn' : 'Cancel onboarding'}
            </Button>
          ) : null
        }
      />

      <div className="grid gap-5 lg:grid-cols-[1fr_320px]">
        <div className="space-y-5">
          {groups.map((group) => (
            <Card key={group.owner}>
              <CardHeader title={OWNER_LABELS[group.owner]} description={`${group.tasks.filter((task) => task.status !== 'PENDING').length} of ${group.tasks.length} done`} />
              <ul className="divide-y divide-slate-100">
                {group.tasks.map((task) => (
                  <TaskLine key={task.id} task={task} checklist={data} canSkip={canManage} />
                ))}
              </ul>
            </Card>
          ))}
        </div>

        <div className="space-y-5">
          <Card className="p-5">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-slate-900">Progress</p>
              <Badge tone={data.status === 'COMPLETED' ? 'success' : data.status === 'CANCELLED' ? 'neutral' : 'info'}>
                {data.status === 'IN_PROGRESS' ? 'In progress' : data.status === 'COMPLETED' ? 'Completed' : 'Cancelled'}
              </Badge>
            </div>
            <ProgressBar className="mt-3" done={data.progress.done} total={data.progress.total} />
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-slate-500">{isExit ? 'Last working day' : 'Joining day'}</dt>
                <dd className="font-medium text-slate-900">{formatDate(data.startDate)}</dd>
              </div>
              {data.reason ? (
                <div>
                  <dt className="text-slate-500">Reason</dt>
                  <dd className="text-slate-700">{data.reason}</dd>
                </div>
              ) : null}
            </dl>
          </Card>

          {data.settlement ? (
            <Card className="p-5">
              <p className="text-sm font-medium text-slate-900">Settlement estimate</p>
              <dl className="mt-3 space-y-2 text-sm">
                <div className="flex justify-between gap-3">
                  <dt className="text-slate-500">
                    Final month ({data.settlement.finalMonth.daysWorked}/{data.settlement.finalMonth.daysInMonth} days)
                  </dt>
                  <dd className="tabular-nums text-slate-900">{money(data.settlement.finalMonth.amount)}</dd>
                </div>
                {data.settlement.leave.map((row) => (
                  <div key={row.leaveType} className="flex justify-between gap-3">
                    <dt className="text-slate-500">
                      {row.leaveType} encashment ({row.days} days)
                    </dt>
                    <dd className="tabular-nums text-slate-900">{money(row.amount)}</dd>
                  </div>
                ))}
                <div className="flex justify-between border-t border-slate-100 pt-2 font-semibold">
                  <dt>Estimated total</dt>
                  <dd className="tabular-nums">{money(data.settlement.total)}</dd>
                </div>
              </dl>
              <p className="mt-3 text-xs leading-relaxed text-slate-500">{data.settlement.note}</p>
            </Card>
          ) : null}
        </div>
      </div>

      <ConfirmDialog
        open={cancelling}
        title={isExit ? 'Cancel this exit?' : 'Cancel onboarding?'}
        message={isExit ? 'The employee goes back to active and their last working day is cleared. Completed steps stay recorded.' : 'The checklist is closed. Completed steps stay recorded.'}
        confirmLabel="Cancel checklist"
        isLoading={cancel.isPending}
        onCancel={() => setCancelling(false)}
        onConfirm={() => cancel.mutate()}
      />
    </>
  );
}

function TaskLine({ task, checklist, canSkip }: { task: ChecklistTask; checklist: ChecklistDetail; canSkip: boolean }) {
  const queryClient = useQueryClient();
  const skip = useMutation({
    mutationFn: () => updateChecklistTask(task.id, { status: 'SKIPPED' }),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: ['checklists'] }),
    onError: (error) => toast.error(toMessage(error)),
  });
  const active = checklist.status === 'IN_PROGRESS';

  return (
    <li className={cn('flex items-start gap-3 px-5 py-3', task.status !== 'PENDING' && 'bg-slate-50/50')}>
      {active && task.canComplete ? (
        <span className="pt-0.5">
          <TaskTick task={task} />
        </span>
      ) : (
        <span className={cn('mt-1.5 h-3 w-3 shrink-0 rounded-full border-2', task.status === 'PENDING' ? 'border-slate-300' : 'border-brand-500 bg-brand-500')} aria-hidden />
      )}
      <div className="min-w-0 flex-1">
        <p className={cn('text-sm', task.status === 'PENDING' ? 'font-medium text-slate-900' : 'text-slate-500 line-through')}>
          {task.assetAssignmentId ? <Package className="mr-1 inline h-3.5 w-3.5 text-slate-400" aria-hidden /> : null}
          {task.title}
        </p>
        {task.description ? <p className="mt-0.5 text-xs text-slate-500">{task.description}</p> : null}
        {task.status === 'SKIPPED' ? <p className="mt-0.5 text-xs text-slate-500">Not needed</p> : null}
        {task.note ? <p className="mt-0.5 text-xs text-slate-600">Note: {task.note}</p> : null}
      </div>
      {task.dueDate ? (
        <span className={cn('flex shrink-0 items-center gap-1 text-xs', task.overdue ? 'font-medium text-rose-600' : 'text-slate-500')}>
          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
          {formatDate(task.dueDate)}
        </span>
      ) : null}
      {active && canSkip && task.status === 'PENDING' ? (
        <Button size="sm" variant="ghost" isLoading={skip.isPending} onClick={() => skip.mutate()}>
          Not needed
        </Button>
      ) : null}
    </li>
  );
}

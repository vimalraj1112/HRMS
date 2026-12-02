import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CalendarClock, CheckCircle2, Circle, DoorOpen, ListChecks, Plus, Settings2, Trash2, UserPlus } from 'lucide-react';
import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { CardSkeleton, EmptyState, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { cn, formatDate } from '@/lib/utils';
import {
  listChecklistTemplates,
  listChecklists,
  myChecklistTasks,
  saveChecklistTemplate,
  startExit,
  startOnboarding,
  updateChecklistTask,
} from '@/services/checklist.service';
import { listEmployees } from '@/services/employee.service';
import { useAuthStore } from '@/stores/auth.store';
import { OWNER_LABELS, type ChecklistKind, type ChecklistOwner, type ChecklistSummary, type ChecklistTemplate, type MyChecklistTask } from '@/types/checklist';

type Tab = 'tasks' | 'ONBOARDING' | 'EXIT';

export function ProgressBar({ done, total, className }: { done: number; total: number; className?: string }) {
  const percent = total === 0 ? 0 : Math.round((done / total) * 100);
  return (
    <div className={cn('flex items-center gap-2', className)}>
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-valuenow={percent} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-brand-500" style={{ width: `${percent}%` }} />
      </div>
      <span className="text-xs tabular-nums text-slate-500">
        {done}/{total}
      </span>
    </div>
  );
}

export function ChecklistsPage() {
  const role = useAuthStore((state) => state.user?.role);
  const canManage = can(role, 'checklist:manage');
  const [tab, setTab] = useState<Tab>('tasks');
  const [showCompleted, setShowCompleted] = useState(false);
  const [exiting, setExiting] = useState(false);
  const [onboarding, setOnboarding] = useState(false);
  const [editingTemplates, setEditingTemplates] = useState(false);

  const tabs: Array<{ value: Tab; label: string }> = [
    { value: 'tasks', label: 'My tasks' },
    { value: 'ONBOARDING', label: 'Onboarding' },
    { value: 'EXIT', label: 'Exits' },
  ];

  return (
    <>
      <PageHeader
        title="Onboarding & exit"
        description="Every joiner and leaver gets a checklist. HR, IT, managers, finance and the employee each tick off their own steps."
        actions={
          canManage ? (
            <>
              <Button variant="secondary" leftIcon={<Settings2 className="h-4 w-4" />} onClick={() => setEditingTemplates(true)}>
                Templates
              </Button>
              <Button variant="secondary" leftIcon={<UserPlus className="h-4 w-4" />} onClick={() => setOnboarding(true)}>
                Start onboarding
              </Button>
              <Button leftIcon={<DoorOpen className="h-4 w-4" />} onClick={() => setExiting(true)}>
                Start exit
              </Button>
            </>
          ) : null
        }
      />

      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
          {tabs.map((entry) => (
            <button
              key={entry.value}
              type="button"
              aria-pressed={tab === entry.value}
              onClick={() => setTab(entry.value)}
              className={cn('rounded-md px-3 py-1.5 font-medium', tab === entry.value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
            >
              {entry.label}
            </button>
          ))}
        </div>
        {tab !== 'tasks' ? (
          <label className="flex items-center gap-2 text-sm text-slate-600">
            <input type="checkbox" checked={showCompleted} onChange={(event) => setShowCompleted(event.target.checked)} className="h-4 w-4 rounded border-slate-300 text-brand-600" />
            Show completed
          </label>
        ) : null}
      </div>

      {tab === 'tasks' ? <MyTasks /> : <ChecklistList kind={tab} completed={showCompleted} />}

      {exiting ? <StartExitDialog onClose={() => setExiting(false)} /> : null}
      {onboarding ? <StartOnboardingDialog onClose={() => setOnboarding(false)} /> : null}
      {editingTemplates ? <TemplatesDialog onClose={() => setEditingTemplates(false)} /> : null}
    </>
  );
}

/* ─────────────────────────── My tasks ─────────────────────────── */

export function TaskTick({ task, onDone }: { task: { id: string; status: string; title: string }; onDone?: () => void }) {
  const queryClient = useQueryClient();
  const tick = useMutation({
    mutationFn: () => updateChecklistTask(task.id, { status: task.status === 'PENDING' ? 'DONE' : 'PENDING' }),
    onSuccess: (checklist) => {
      if (checklist.status === 'COMPLETED') toast.success(`${checklist.kind === 'EXIT' ? 'Exit' : 'Onboarding'} for ${checklist.employee.firstName} is complete`);
      void queryClient.invalidateQueries({ queryKey: ['checklists'] });
      onDone?.();
    },
    onError: (error) => toast.error(toMessage(error)),
  });
  const done = task.status !== 'PENDING';
  return (
    <button
      type="button"
      disabled={tick.isPending}
      aria-label={done ? `Mark "${task.title}" as not done` : `Mark "${task.title}" as done`}
      onClick={() => tick.mutate()}
      className={cn('shrink-0 rounded-full transition-colors disabled:opacity-50', done ? 'text-brand-600' : 'text-slate-300 hover:text-brand-500')}
    >
      {done ? <CheckCircle2 className="h-5 w-5" /> : <Circle className="h-5 w-5" />}
    </button>
  );
}

function MyTasks() {
  const tasks = useQuery({ queryKey: ['checklists', 'tasks', 'mine'], queryFn: myChecklistTasks });
  if (tasks.isPending) return <CardSkeleton className="h-48" />;
  if (tasks.error) return <Card><ErrorState message={toMessage(tasks.error)} onRetry={() => void tasks.refetch()} /></Card>;
  if (tasks.data.length === 0) {
    return (
      <Card>
        <EmptyState icon={<ListChecks className="h-5 w-5" />} title="Nothing to do" description="Steps for you from any onboarding or exit will show up here." />
      </Card>
    );
  }
  return (
    <Card>
      <ul className="divide-y divide-slate-100">
        {tasks.data.map((task) => (
          <TaskRow key={task.id} task={task} />
        ))}
      </ul>
    </Card>
  );
}

function TaskRow({ task }: { task: MyChecklistTask }) {
  const employee = task.checklist.employee;
  return (
    <li className="flex items-center gap-3 px-5 py-3">
      <TaskTick task={task} />
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium text-slate-900">{task.title}</p>
        <p className="text-xs text-slate-500">
          {task.checklist.kind === 'EXIT' ? 'Exit' : 'Onboarding'} · {employee.firstName} {employee.lastName} · {OWNER_LABELS[task.owner]}
        </p>
      </div>
      {task.dueDate ? (
        <span className={cn('flex items-center gap-1 text-xs', task.overdue ? 'font-medium text-rose-600' : 'text-slate-500')}>
          <CalendarClock className="h-3.5 w-3.5" aria-hidden />
          {task.overdue ? 'Overdue · ' : ''}
          {formatDate(task.dueDate)}
        </span>
      ) : null}
      <Link to={`/checklists/${task.checklist.id}`} className="text-slate-400 hover:text-brand-600" aria-label="Open checklist">
        <ArrowRight className="h-4 w-4" />
      </Link>
    </li>
  );
}

/* ─────────────────────────── Lists ─────────────────────────── */

function ChecklistList({ kind, completed }: { kind: ChecklistKind; completed: boolean }) {
  const list = useQuery({
    queryKey: ['checklists', 'list', kind, completed],
    queryFn: () => listChecklists({ kind, status: completed ? 'COMPLETED' : 'IN_PROGRESS' }),
  });
  if (list.isPending) return <CardSkeleton className="h-48" />;
  if (list.error) return <Card><ErrorState message={toMessage(list.error)} onRetry={() => void list.refetch()} /></Card>;
  if (list.data.length === 0) {
    return (
      <Card>
        <EmptyState
          icon={kind === 'EXIT' ? <DoorOpen className="h-5 w-5" /> : <UserPlus className="h-5 w-5" />}
          title={completed ? 'Nothing completed yet' : kind === 'EXIT' ? 'No exits in progress' : 'No one is being onboarded'}
          description={kind === 'ONBOARDING' ? 'Onboarding starts automatically when a new employee is added.' : 'HR starts an exit when someone resigns.'}
        />
      </Card>
    );
  }
  return (
    <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
      {list.data.map((checklist) => (
        <ChecklistCard key={checklist.id} checklist={checklist} />
      ))}
    </div>
  );
}

function ChecklistCard({ checklist }: { checklist: ChecklistSummary }) {
  const employee = checklist.employee;
  return (
    <Link to={`/checklists/${checklist.id}`} className="block rounded-xl border border-slate-200 bg-white p-4 shadow-card transition-colors hover:border-brand-300">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">
            {employee.firstName} {employee.lastName}
          </p>
          <p className="truncate text-xs text-slate-500">
            {employee.employeeCode}
            {employee.designation ? ` · ${employee.designation.name}` : ''}
          </p>
        </div>
        {checklist.overdue > 0 ? <Badge tone="danger">{checklist.overdue} overdue</Badge> : null}
      </div>
      <p className="mt-3 text-xs text-slate-500">
        {checklist.kind === 'EXIT' ? 'Last working day' : 'Joins'} <span className="font-medium text-slate-700">{formatDate(checklist.startDate)}</span>
      </p>
      <ProgressBar className="mt-2" done={checklist.progress.done} total={checklist.progress.total} />
    </Link>
  );
}

/* ─────────────────────────── Dialogs ─────────────────────────── */

function useEmployeeOptions() {
  const employees = useQuery({ queryKey: ['employees', 'checklist-picker'], queryFn: () => listEmployees({ limit: 200, sortBy: 'employeeCode', sortOrder: 'asc' }) });
  return (employees.data?.items ?? [])
    .filter((employee) => employee.status !== 'TERMINATED' && employee.status !== 'RESIGNED')
    .map((employee) => ({ value: employee.id, label: `${employee.employeeCode} · ${employee.firstName} ${employee.lastName}` }));
}

function StartExitDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const options = useEmployeeOptions();
  const [employeeId, setEmployeeId] = useState('');
  const [lastWorkingDay, setLastWorkingDay] = useState('');
  const [reason, setReason] = useState('');
  const start = useMutation({
    mutationFn: () => startExit({ employeeId, lastWorkingDay, ...(reason.trim() ? { reason: reason.trim() } : {}) }),
    onSuccess: (checklist) => {
      toast.success(`Exit started for ${checklist.employee.firstName}`);
      void queryClient.invalidateQueries({ queryKey: ['checklists'] });
      void navigate(`/checklists/${checklist.id}`);
    },
    onError: (error) => toast.error(toMessage(error)),
  });
  return (
    <Modal
      open
      size="sm"
      title="Start an exit"
      description="The employee is put on notice with this last working day. Exit steps are created, plus one task for each asset they hold."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button isLoading={start.isPending} disabled={!employeeId || !lastWorkingDay} onClick={() => start.mutate()}>
            Start exit
          </Button>
        </>
      }
    >
      <div className="space-y-4">
        <Select label="Employee" value={employeeId} placeholder="Choose who is leaving" options={options} onChange={(event) => setEmployeeId(event.target.value)} />
        <Input label="Last working day" type="date" value={lastWorkingDay} onChange={(event) => setLastWorkingDay(event.target.value)} />
        <Textarea label="Reason (optional)" value={reason} onChange={(event) => setReason(event.target.value)} />
      </div>
    </Modal>
  );
}

function StartOnboardingDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const options = useEmployeeOptions();
  const [employeeId, setEmployeeId] = useState('');
  const start = useMutation({
    mutationFn: () => startOnboarding(employeeId),
    onSuccess: (checklist) => {
      toast.success(`Onboarding started for ${checklist.employee.firstName}`);
      void queryClient.invalidateQueries({ queryKey: ['checklists'] });
      void navigate(`/checklists/${checklist.id}`);
    },
    onError: (error) => toast.error(toMessage(error)),
  });
  return (
    <Modal
      open
      size="sm"
      title="Start onboarding"
      description="New employees get onboarding automatically. Use this for someone added before checklists existed."
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button isLoading={start.isPending} disabled={!employeeId} onClick={() => start.mutate()}>
            Start onboarding
          </Button>
        </>
      }
    >
      <Select label="Employee" value={employeeId} placeholder="Choose an employee" options={options} onChange={(event) => setEmployeeId(event.target.value)} />
    </Modal>
  );
}

const OWNER_OPTIONS = (Object.keys(OWNER_LABELS) as ChecklistOwner[]).map((owner) => ({ value: owner, label: OWNER_LABELS[owner] }));

function TemplatesDialog({ onClose }: { onClose: () => void }) {
  const templates = useQuery({ queryKey: ['checklists', 'templates'], queryFn: listChecklistTemplates });
  const [kind, setKind] = useState<ChecklistKind>('ONBOARDING');
  const template = templates.data?.find((entry) => entry.kind === kind);
  return (
    <Modal open size="lg" title="Checklist templates" description="Changes apply to checklists started from now on." onClose={onClose}>
      <div className="mb-4 inline-flex rounded-lg bg-slate-100 p-0.5 text-sm">
        {(['ONBOARDING', 'EXIT'] as ChecklistKind[]).map((value) => (
          <button
            key={value}
            type="button"
            aria-pressed={kind === value}
            onClick={() => setKind(value)}
            className={cn('rounded-md px-3 py-1.5 font-medium', kind === value ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-500')}
          >
            {value === 'ONBOARDING' ? 'Onboarding' : 'Exit'}
          </button>
        ))}
      </div>
      {templates.isPending ? <CardSkeleton className="h-64" /> : template ? <TemplateEditor key={template.id} template={template} onSaved={onClose} /> : null}
    </Modal>
  );
}

function TemplateEditor({ template, onSaved }: { template: ChecklistTemplate; onSaved: () => void }) {
  const queryClient = useQueryClient();
  const [items, setItems] = useState(template.items.map(({ title, description, owner, dueOffsetDays }) => ({ title, description: description ?? '', owner, dueOffsetDays })));
  const save = useMutation({
    mutationFn: () =>
      saveChecklistTemplate(template.id, {
        name: template.name,
        items: items.filter((item) => item.title.trim()).map((item) => ({ ...item, title: item.title.trim(), description: item.description.trim() || undefined })),
      }),
    onSuccess: () => {
      toast.success('Template saved');
      void queryClient.invalidateQueries({ queryKey: ['checklists', 'templates'] });
      onSaved();
    },
    onError: (error) => toast.error(toMessage(error)),
  });
  const update = (index: number, patch: Partial<(typeof items)[number]>) => setItems((current) => current.map((item, i) => (i === index ? { ...item, ...patch } : item)));
  const anchor = template.kind === 'EXIT' ? 'last working day' : 'joining day';

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-[1fr_130px_110px_36px] gap-2 px-1 text-xs font-medium text-slate-500">
        <span>Step</span>
        <span>Who</span>
        <span>Due (days from {anchor})</span>
        <span />
      </div>
      <ul className="scrollbar-thin max-h-[50vh] space-y-2 overflow-auto">
        {items.map((item, index) => (
          <li key={index} className="grid grid-cols-[1fr_130px_110px_36px] items-start gap-2">
            <Input aria-label="Step" value={item.title} onChange={(event) => update(index, { title: event.target.value })} />
            <Select aria-label="Who" value={item.owner} options={OWNER_OPTIONS} onChange={(event) => update(index, { owner: event.target.value as ChecklistOwner })} />
            <Input aria-label="Due offset" type="number" value={item.dueOffsetDays} onChange={(event) => update(index, { dueOffsetDays: Number(event.target.value) })} />
            <Button variant="ghost" size="icon" aria-label="Remove step" onClick={() => setItems((current) => current.filter((_, i) => i !== index))}>
              <Trash2 className="h-4 w-4" />
            </Button>
          </li>
        ))}
      </ul>
      <div className="flex items-center justify-between pt-2">
        <Button variant="secondary" size="sm" leftIcon={<Plus className="h-4 w-4" />} onClick={() => setItems((current) => [...current, { title: '', description: '', owner: 'HR', dueOffsetDays: 0 }])}>
          Add step
        </Button>
        <Button isLoading={save.isPending} disabled={items.filter((item) => item.title.trim()).length === 0} onClick={() => save.mutate()}>
          Save template
        </Button>
      </div>
      {template.kind === 'EXIT' ? <p className="text-xs text-slate-500">A “Return asset” step is added automatically for each asset the leaver holds.</p> : null}
    </div>
  );
}

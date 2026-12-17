import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Pencil, Plus, Search, Trash2, UserPlus, Users, X } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { z } from 'zod';
import { DataTable, type Column } from '@/components/data/DataTable';
import { Badge, StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select, Textarea } from '@/components/ui/Input';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { Spinner } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { formatDate, fullName } from '@/lib/utils';
import { listEmployees } from '@/services/employee.service';
import { listDepartments } from '@/services/organization.service';
import {
  createProject,
  deleteProject,
  getProject,
  listProjects,
  removeProjectMembers,
  updateProject,
  upsertProjectMembers,
} from '@/services/project.service';
import { useAuthStore } from '@/stores/auth.store';
import {
  BILLING_LABELS,
  PROJECT_STATUS_LABELS,
  type BillingType,
  type PersonRef,
  type Project,
  type ProjectPayload,
  type ProjectStatus,
} from '@/types/project';

const BILLING_OPTIONS = (Object.keys(BILLING_LABELS) as BillingType[]).map((value) => ({ value, label: BILLING_LABELS[value] }));
const STATUS_OPTIONS = (Object.keys(PROJECT_STATUS_LABELS) as ProjectStatus[]).map((value) => ({
  value,
  label: PROJECT_STATUS_LABELS[value],
}));

const BILLING_TONE: Record<BillingType, 'success' | 'neutral' | 'warning'> = {
  BILLABLE: 'success',
  NON_BILLABLE: 'neutral',
  EXCEPTIONAL: 'warning',
};

export function BillingBadge({ type }: { type: BillingType }) {
  return <Badge tone={BILLING_TONE[type]}>{BILLING_LABELS[type]}</Badge>;
}

const schema = z
  .object({
    code: z
      .string()
      .trim()
      .min(2, 'Code needs at least 2 characters')
      .max(20)
      .regex(/^[A-Za-z0-9_-]+$/, 'Use letters, numbers, dashes or underscores only'),
    name: z.string().trim().min(1, 'Name is required').max(160),
    departmentId: z.string().min(1, 'Choose a department'),
    managerId: z.string().min(1, 'Choose a project manager'),
    clientName: z.string().trim().max(160),
    description: z.string().trim().max(2000),
    defaultBillingType: z.enum(['BILLABLE', 'NON_BILLABLE', 'EXCEPTIONAL']),
    status: z.enum(['ACTIVE', 'ON_HOLD', 'COMPLETED', 'ARCHIVED']),
    startDate: z.string(),
    endDate: z.string(),
  })
  .refine((value) => !value.startDate || !value.endDate || value.startDate <= value.endDate, {
    message: 'Must be on or after the start date',
    path: ['endDate'],
  });

type FormValues = z.infer<typeof schema>;

export function ProjectsPage() {
  const queryClient = useQueryClient();
  const role = useAuthStore((state) => state.user?.role);
  const canManage = can(role, 'project:manage');

  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [searchDraft, setSearchDraft] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState<ProjectStatus | ''>('');
  const [editing, setEditing] = useState<Project | null>(null);
  const [creating, setCreating] = useState(false);
  const [removing, setRemoving] = useState<Project | null>(null);
  const [membersOf, setMembersOf] = useState<Project | null>(null);
  const [formError, setFormError] = useState<string | null>(null);

  const departments = useQuery({
    queryKey: ['departments', 'list', 'project-picker'],
    queryFn: () => listDepartments({ limit: 100, sortBy: 'name', sortOrder: 'asc' }),
  });
  const departmentOptions = (departments.data?.items ?? []).map((department) => ({
    value: department.id,
    label: `${department.name} (${department.code})`,
  }));

  const projects = useQuery({
    queryKey: ['projects', 'list', { page, search, departmentId, status }],
    queryFn: () =>
      listProjects({
        page,
        limit: 20,
        search,
        sortBy: 'code',
        sortOrder: 'asc',
        ...(departmentId ? { departmentId } : {}),
        ...(status ? { status } : {}),
      }),
  });

  const invalidate = () => void queryClient.invalidateQueries({ queryKey: ['projects'] });

  const save = useMutation({
    mutationFn: (values: FormValues) => {
      const payload: ProjectPayload = {
        code: values.code.toUpperCase(),
        name: values.name,
        departmentId: values.departmentId,
        managerId: values.managerId,
        clientName: values.clientName || null,
        description: values.description || null,
        defaultBillingType: values.defaultBillingType,
        status: values.status,
        startDate: values.startDate || null,
        endDate: values.endDate || null,
      };
      if (editing) return updateProject(editing.id, payload);
      // A new project leaves out what was not filled in.
      return createProject({
        ...payload,
        clientName: payload.clientName ?? undefined,
        description: payload.description ?? undefined,
        startDate: payload.startDate ?? undefined,
        endDate: payload.endDate ?? undefined,
      });
    },
    onSuccess: () => {
      toast.success(editing ? 'Project updated' : 'Project created');
      setCreating(false);
      setEditing(null);
      invalidate();
    },
    onError: (error) => {
      setFormError(toMessage(error));
      toast.error(toMessage(error));
    },
  });

  const remove = useMutation({
    mutationFn: (id: string) => deleteProject(id),
    onSuccess: () => {
      toast.success('Project deleted');
      setRemoving(null);
      invalidate();
    },
    onError: (error) => {
      setRemoving(null);
      toast.error(toMessage(error));
    },
  });

  const columns: Column<Project>[] = [
    {
      key: 'project',
      header: 'Project',
      render: (row) => (
        <div>
          <p className="font-medium text-slate-900">
            <span className="font-mono text-xs text-slate-500">{row.code}</span> · {row.name}
          </p>
          {row.clientName ? <p className="text-xs text-slate-500">{row.clientName}</p> : null}
        </div>
      ),
    },
    { key: 'department', header: 'Department', render: (row) => row.department.name },
    { key: 'manager', header: 'Project manager', render: (row) => fullName(row.manager) },
    { key: 'billing', header: 'Default billing', render: (row) => <BillingBadge type={row.defaultBillingType} /> },
    { key: 'members', header: 'Members', render: (row) => <span className="text-slate-700">{row._count.members}</span> },
    {
      key: 'dates',
      header: 'Dates',
      className: 'text-slate-600',
      render: (row) =>
        row.startDate || row.endDate ? `${formatDate(row.startDate, 'Open')} – ${formatDate(row.endDate, 'Open')}` : '—',
    },
    {
      key: 'status',
      header: 'Status',
      render: (row) => <StatusBadge status={row.status} label={PROJECT_STATUS_LABELS[row.status]} />,
    },
    {
      key: 'actions',
      header: 'Actions',
      headerClassName: 'text-right',
      className: 'text-right',
      render: (row) => (
        <div className="flex justify-end gap-1">
          <Button
            variant="ghost"
            size="icon"
            aria-label={`Members of ${row.code}`}
            onClick={(event) => {
              event.stopPropagation();
              setMembersOf(row);
            }}
          >
            <Users className="h-4 w-4" />
          </Button>
          {canManage ? (
            <>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Edit ${row.code}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setFormError(null);
                  setEditing(row);
                }}
              >
                <Pencil className="h-4 w-4" />
              </Button>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`Delete ${row.code}`}
                onClick={(event) => {
                  event.stopPropagation();
                  setRemoving(row);
                }}
              >
                <Trash2 className="h-4 w-4 text-rose-600" />
              </Button>
            </>
          ) : null}
        </div>
      ),
    },
  ];

  return (
    <>
      <PageHeader
        title="Projects"
        description="Each project belongs to a department and has a code and a project manager, who approves the time logged to it. People from any department can be members."
        actions={
          canManage ? (
            <Button
              leftIcon={<Plus className="h-4 w-4" />}
              onClick={() => {
                setFormError(null);
                setCreating(true);
              }}
            >
              New project
            </Button>
          ) : null
        }
      />

      <Card>
        <div className="flex flex-col gap-3 border-b border-slate-200 p-4 lg:flex-row lg:items-center">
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
              placeholder="Search by code, name or client"
              leftSlot={<Search className="h-4 w-4" aria-hidden />}
            />
          </form>
          <div className="w-full lg:w-60">
            <Select
              aria-label="Department"
              value={departmentId}
              placeholder="All departments"
              options={departmentOptions}
              onChange={(event) => {
                setPage(1);
                setDepartmentId(event.target.value);
              }}
            />
          </div>
          <div className="w-full lg:w-44">
            <Select
              aria-label="Status"
              value={status}
              placeholder="Any status"
              options={STATUS_OPTIONS}
              onChange={(event) => {
                setPage(1);
                setStatus(event.target.value as ProjectStatus | '');
              }}
            />
          </div>
        </div>

        <DataTable
          columns={columns}
          rows={projects.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={projects.isPending}
          isFetching={projects.isFetching}
          error={projects.error}
          onRetry={() => void projects.refetch()}
          onRowClick={(row) => setMembersOf(row)}
          emptyTitle="No projects found"
          emptyDescription={canManage ? 'Create a project, then add the people who log time to it.' : undefined}
          emptyAction={
            canManage ? (
              <Button size="sm" onClick={() => setCreating(true)}>
                New project
              </Button>
            ) : null
          }
          footer={<Pagination meta={projects.data?.meta} onPageChange={setPage} />}
        />
      </Card>

      {creating || editing !== null ? (
        <ProjectDialog
          key={editing?.id ?? 'new'}
          project={editing}
          departmentOptions={departmentOptions}
          formError={formError}
          isSubmitting={save.isPending}
          onClose={() => {
            setCreating(false);
            setEditing(null);
            setFormError(null);
          }}
          onSubmit={(values) => save.mutate(values)}
        />
      ) : null}

      {membersOf ? (
        <MembersDialog
          project={membersOf}
          canManage={canManage}
          onClose={() => setMembersOf(null)}
          onChanged={invalidate}
        />
      ) : null}

      <ConfirmDialog
        open={removing !== null}
        title="Delete project"
        message={
          removing
            ? `Delete ${removing.code} · ${removing.name}? Projects with logged time cannot be deleted — archive them instead.`
            : ''
        }
        confirmLabel="Delete"
        isLoading={remove.isPending}
        onCancel={() => setRemoving(null)}
        onConfirm={() => removing && remove.mutate(removing.id)}
      />
    </>
  );
}

function ProjectDialog({
  project,
  departmentOptions,
  formError,
  isSubmitting,
  onClose,
  onSubmit,
}: {
  project: Project | null;
  departmentOptions: { value: string; label: string }[];
  formError: string | null;
  isSubmitting: boolean;
  onClose: () => void;
  onSubmit: (values: FormValues) => void;
}) {
  const [values, setValues] = useState<FormValues>(() => ({
    code: project?.code ?? '',
    name: project?.name ?? '',
    departmentId: project?.department.id ?? '',
    managerId: project?.manager.id ?? '',
    clientName: project?.clientName ?? '',
    description: project?.description ?? '',
    defaultBillingType: project?.defaultBillingType ?? 'BILLABLE',
    status: project?.status ?? 'ACTIVE',
    startDate: project?.startDate?.slice(0, 10) ?? '',
    endDate: project?.endDate?.slice(0, 10) ?? '',
  }));
  const [manager, setManager] = useState<PersonRef | null>(project?.manager ?? null);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const set = <K extends keyof FormValues>(key: K, value: FormValues[K]) => setValues((current) => ({ ...current, [key]: value }));

  const submit = () => {
    const result = schema.safeParse(values);
    if (!result.success) {
      const fieldErrors: Record<string, string> = {};
      for (const issue of result.error.issues) fieldErrors[issue.path.join('.')] = issue.message;
      setErrors(fieldErrors);
      return;
    }
    setErrors({});
    onSubmit(result.data);
  };

  return (
    <Modal
      open
      title={project ? `Edit ${project.code}` : 'New project'}
      onClose={onClose}
      footer={
        <>
          <Button variant="secondary" onClick={onClose}>
            Cancel
          </Button>
          <Button isLoading={isSubmitting} onClick={submit}>
            {project ? 'Save changes' : 'Create project'}
          </Button>
        </>
      }
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {formError ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700 sm:col-span-2">{formError}</p>
        ) : null}
        <Input
          label="Project code"
          hint="Short and unique, for example ENG-PORTAL"
          value={values.code}
          error={errors.code}
          onChange={(event) => set('code', event.target.value.toUpperCase())}
        />
        <Input label="Name" value={values.name} error={errors.name} onChange={(event) => set('name', event.target.value)} />
        <Select
          label="Department"
          value={values.departmentId}
          placeholder="Choose a department"
          options={departmentOptions}
          error={errors.departmentId}
          onChange={(event) => set('departmentId', event.target.value)}
        />
        <div>
          <p className="mb-1.5 block text-[13px] font-medium text-slate-700">Project manager</p>
          {manager ? (
            <div className="flex h-9 items-center justify-between rounded-lg border border-slate-200 px-3 text-sm">
              <span>
                {fullName(manager)} <span className="text-slate-400">({manager.employeeCode})</span>
              </span>
              <button
                type="button"
                className="text-slate-400 hover:text-slate-700"
                aria-label="Change project manager"
                onClick={() => {
                  setManager(null);
                  set('managerId', '');
                }}
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <EmployeeSearch
              placeholder="Search for the manager"
              onPick={(person) => {
                setManager(person);
                set('managerId', person.id);
              }}
            />
          )}
          {errors.managerId ? <p className="mt-1.5 text-xs text-rose-600">{errors.managerId}</p> : null}
        </div>
        <Input label="Client" hint="Optional" value={values.clientName} onChange={(event) => set('clientName', event.target.value)} />
        <Select
          label="Default billing"
          hint="Employees can change it on each line they log"
          value={values.defaultBillingType}
          options={BILLING_OPTIONS}
          onChange={(event) => set('defaultBillingType', event.target.value as BillingType)}
        />
        <Input label="Start date" type="date" value={values.startDate} onChange={(event) => set('startDate', event.target.value)} />
        <Input
          label="End date"
          type="date"
          value={values.endDate}
          error={errors.endDate}
          onChange={(event) => set('endDate', event.target.value)}
        />
        <Select
          label="Status"
          hint="Time can only be logged to active projects"
          value={values.status}
          options={STATUS_OPTIONS}
          onChange={(event) => set('status', event.target.value as ProjectStatus)}
        />
        <div className="sm:col-span-2">
          <Textarea label="Description" value={values.description} onChange={(event) => set('description', event.target.value)} />
        </div>
      </div>
    </Modal>
  );
}

/** Type-ahead search over current employees. */
function EmployeeSearch({
  placeholder,
  exclude = [],
  onPick,
}: {
  placeholder: string;
  exclude?: string[];
  onPick: (person: PersonRef & { department?: { name: string } | null }) => void;
}) {
  const [term, setTerm] = useState('');
  const results = useQuery({
    queryKey: ['employees', 'project-search', term],
    queryFn: () => listEmployees({ search: term, limit: 8, status: 'ACTIVE', sortBy: 'firstName', sortOrder: 'asc' }),
    enabled: term.trim().length >= 2,
  });
  const people = (results.data?.items ?? []).filter((person) => !exclude.includes(person.id));

  return (
    <div className="relative">
      <Input
        value={term}
        placeholder={placeholder}
        leftSlot={<Search className="h-4 w-4" aria-hidden />}
        onChange={(event) => setTerm(event.target.value)}
      />
      {term.trim().length >= 2 ? (
        <div className="absolute z-20 mt-1 max-h-60 w-full overflow-y-auto rounded-lg border border-slate-200 bg-white shadow-pop">
          {results.isFetching && people.length === 0 ? (
            <div className="flex justify-center p-3">
              <Spinner />
            </div>
          ) : people.length === 0 ? (
            <p className="p-3 text-sm text-slate-500">No matching employees</p>
          ) : (
            people.map((person) => (
              <button
                key={person.id}
                type="button"
                className="flex w-full items-center justify-between px-3 py-2 text-left text-sm hover:bg-slate-50"
                onClick={() => {
                  onPick(person);
                  setTerm('');
                }}
              >
                <span>
                  {fullName(person)} <span className="text-slate-400">({person.employeeCode})</span>
                </span>
                <span className="text-xs text-slate-500">{person.department?.name ?? ''}</span>
              </button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}

function MembersDialog({
  project,
  canManage,
  onClose,
  onChanged,
}: {
  project: Project;
  canManage: boolean;
  onClose: () => void;
  onChanged: () => void;
}) {
  const queryClient = useQueryClient();
  const [pending, setPending] = useState<(PersonRef & { department?: { name: string } | null })[]>([]);
  const [role, setRole] = useState('');
  const [allocation, setAllocation] = useState('');

  const detail = useQuery({ queryKey: ['projects', 'detail', project.id], queryFn: () => getProject(project.id) });
  const members = detail.data?.members ?? [];

  const refresh = () => {
    void queryClient.invalidateQueries({ queryKey: ['projects', 'detail', project.id] });
    onChanged();
  };

  const add = useMutation({
    mutationFn: () =>
      upsertProjectMembers(
        project.id,
        pending.map((person) => ({
          employeeId: person.id,
          ...(role.trim() ? { role: role.trim() } : {}),
          ...(allocation ? { allocationPercent: Number(allocation) } : {}),
        })),
      ),
    onSuccess: () => {
      toast.success(pending.length === 1 ? 'Member added' : `${pending.length} members added`);
      setPending([]);
      setRole('');
      setAllocation('');
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const remove = useMutation({
    mutationFn: (employeeId: string) => removeProjectMembers(project.id, [employeeId]),
    onSuccess: () => {
      toast.success('Member removed');
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  return (
    <Modal
      open
      size="lg"
      title={`${project.code} · ${project.name}`}
      description={`${project.department.name} · Project manager: ${fullName(project.manager)}`}
      onClose={onClose}
      footer={
        <Button variant="secondary" onClick={onClose}>
          Close
        </Button>
      }
    >
      {canManage ? (
        <div className="mb-5 rounded-xl border border-slate-200 p-4">
          <p className="mb-3 flex items-center gap-2 text-sm font-medium text-slate-900">
            <UserPlus className="h-4 w-4 text-slate-400" aria-hidden /> Add members from any department
          </p>
          <EmployeeSearch
            placeholder="Search employees by name or code"
            exclude={[...members.map((member) => member.employee.id), ...pending.map((person) => person.id)]}
            onPick={(person) => setPending((current) => [...current, person])}
          />
          {pending.length > 0 ? (
            <>
              <div className="mt-3 flex flex-wrap gap-2">
                {pending.map((person) => (
                  <span
                    key={person.id}
                    className="inline-flex items-center gap-1 rounded-full bg-brand-50 px-3 py-1 text-xs text-brand-700"
                  >
                    {fullName(person)}
                    <button
                      type="button"
                      aria-label={`Remove ${fullName(person)}`}
                      onClick={() => setPending((current) => current.filter((entry) => entry.id !== person.id))}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </span>
                ))}
              </div>
              <div className="mt-3 grid gap-3 sm:grid-cols-3 sm:items-end">
                <Input label="Role on project" hint="Optional" value={role} onChange={(event) => setRole(event.target.value)} />
                <Input
                  label="Allocation %"
                  hint="Optional"
                  type="number"
                  min={0}
                  max={100}
                  value={allocation}
                  onChange={(event) => setAllocation(event.target.value)}
                />
                <Button isLoading={add.isPending} onClick={() => add.mutate()}>
                  Add {pending.length === 1 ? 'member' : `${pending.length} members`}
                </Button>
              </div>
            </>
          ) : null}
        </div>
      ) : null}

      {detail.isPending ? (
        <div className="flex justify-center p-6">
          <Spinner />
        </div>
      ) : members.length === 0 ? (
        <p className="rounded-lg bg-slate-50 p-6 text-center text-sm text-slate-500">
          No members yet. Only members can log time to this project.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3 font-medium">Employee</th>
                <th className="py-2 pr-3 font-medium">Home department</th>
                <th className="py-2 pr-3 font-medium">Role</th>
                <th className="py-2 pr-3 text-right font-medium">Allocation</th>
                {canManage ? <th className="py-2" /> : null}
              </tr>
            </thead>
            <tbody>
              {members.map((member) => (
                <tr key={member.id} className="border-b border-slate-100 last:border-0">
                  <td className="py-2 pr-3">
                    <p className="font-medium text-slate-900">{fullName(member.employee)}</p>
                    <p className="text-xs text-slate-500">
                      {member.employee.employeeCode}
                      {member.employee.designation ? ` · ${member.employee.designation.name}` : ''}
                    </p>
                  </td>
                  <td className="py-2 pr-3 text-slate-600">
                    {member.employee.department?.name ?? '—'}
                    {member.employee.department && member.employee.department.id !== project.department.id ? (
                      <Badge tone="info" className="ml-2">
                        Other dept
                      </Badge>
                    ) : null}
                  </td>
                  <td className="py-2 pr-3 text-slate-600">{member.role ?? '—'}</td>
                  <td className="py-2 pr-3 text-right tabular-nums text-slate-600">
                    {member.allocationPercent === null ? '—' : `${member.allocationPercent}%`}
                  </td>
                  {canManage ? (
                    <td className="py-2 text-right">
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${fullName(member.employee)}`}
                        isLoading={remove.isPending && remove.variables === member.employee.id}
                        onClick={() => remove.mutate(member.employee.id)}
                      >
                        <Trash2 className="h-4 w-4 text-rose-600" />
                      </Button>
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Modal>
  );
}

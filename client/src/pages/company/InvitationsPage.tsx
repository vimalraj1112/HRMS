import { zodResolver } from '@hookform/resolvers/zod';
import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, Link2, MailPlus, RotateCw, X } from 'lucide-react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { toast } from 'sonner';
import { z } from 'zod';
import { DataTable, type Column } from '@/components/data/DataTable';
import { StatusBadge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { ConfirmDialog, Modal } from '@/components/ui/Modal';
import { PageHeader } from '@/components/ui/PageHeader';
import { Pagination } from '@/components/ui/Pagination';
import { toMessage } from '@/lib/api';
import { can } from '@/lib/permissions';
import { formatDate, humanize } from '@/lib/utils';
import { createInvitation, listInvitations, resendInvitation, revokeInvitation } from '@/services/invitation.service';
import { useAuthStore } from '@/stores/auth.store';
import type { Role } from '@/types/api';
import type { Invitation, InvitationLinkResult, InvitationStatus } from '@/types/company';

const ROLES: Role[] = ['EMPLOYEE', 'MANAGER', 'RECRUITER', 'FINANCE', 'HR_MANAGER', 'HR_ADMIN', 'SUPER_ADMIN'];

const inviteSchema = z.object({
  firstName: z.string().trim().min(1, 'Enter a first name').max(80),
  lastName: z.string().trim().min(1, 'Enter a last name').max(80),
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  role: z.enum(ROLES as [Role, ...Role[]]),
});
type InviteForm = z.infer<typeof inviteSchema>;

const STATUS_OPTIONS: { value: InvitationStatus; label: string }[] = [
  { value: 'PENDING', label: 'Pending' },
  { value: 'ACCEPTED', label: 'Accepted' },
  { value: 'REVOKED', label: 'Revoked' },
];

/** When email is off the link is shown once, right here; it cannot be fetched again. */
function ShareLink({ result, onClose }: { result: InvitationLinkResult | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  if (!result?.inviteUrl) return null;
  const url = result.inviteUrl;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success('Link copied');
    } catch {
      toast.error('Could not copy. Select the link and copy it yourself.');
    }
  };

  return (
    <Modal
      open
      size="sm"
      title="Share the invitation link"
      description={`Email is off, so send this link to ${result.invitation.firstName} yourself.`}
      onClose={onClose}
      footer={
        <Button onClick={onClose} variant="secondary">
          Done
        </Button>
      }
    >
      <div className="space-y-3">
        <div className="flex items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 p-2">
          <Link2 className="ml-1 h-4 w-4 shrink-0 text-slate-400" aria-hidden />
          <input readOnly value={url} onFocus={(event) => event.target.select()} aria-label="Invitation link" className="min-w-0 flex-1 bg-transparent text-xs text-slate-700 outline-none" />
          <Button size="sm" leftIcon={copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />} onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <p className="text-xs text-slate-500">
          It works once and expires on {formatDate(result.invitation.expiresAt)}. This is the only time the link is shown: if it is lost, use
          Resend to make a new one.
        </p>
      </div>
    </Modal>
  );
}

function InviteDialog({ open, onClose, onCreated }: { open: boolean; onClose: () => void; onCreated: (result: InvitationLinkResult) => void }) {
  const role = useAuthStore((state) => state.user?.role);
  // Only administrators who manage accounts may invite someone with more than employee access.
  const roleOptions = (can(role, 'user:manage') ? ROLES : (['EMPLOYEE'] as Role[])).map((value) => ({ value, label: humanize(value) }));
  const form = useForm<InviteForm>({
    resolver: zodResolver(inviteSchema),
    defaultValues: { firstName: '', lastName: '', email: '', role: 'EMPLOYEE' },
  });

  const close = () => {
    form.reset();
    onClose();
  };

  const mutation = useMutation({
    mutationFn: createInvitation,
    onSuccess: (result) => {
      toast.success(result.emailSent ? `Invitation sent to ${result.invitation.email}` : 'Invitation created');
      form.reset();
      onCreated(result);
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const { errors } = form.formState;
  return (
    <Modal
      open={open}
      size="sm"
      title="Invite someone"
      description="They get a link to choose a password and join your company."
      onClose={close}
      footer={
        <>
          <Button variant="secondary" onClick={close}>
            Cancel
          </Button>
          <Button type="submit" form="invite-form" isLoading={mutation.isPending} leftIcon={<MailPlus className="h-4 w-4" />}>
            Send invitation
          </Button>
        </>
      }
    >
      <form id="invite-form" className="space-y-4" onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate>
        <div className="grid gap-4 sm:grid-cols-2">
          <Input label="First name" autoFocus error={errors.firstName?.message} {...form.register('firstName')} />
          <Input label="Last name" error={errors.lastName?.message} {...form.register('lastName')} />
        </div>
        <Input label="Work email" type="email" error={errors.email?.message} {...form.register('email')} />
        <Select label="Role" options={roleOptions} error={errors.role?.message} {...form.register('role')} />
      </form>
    </Modal>
  );
}

export function InvitationsPage() {
  const queryClient = useQueryClient();
  const [page, setPage] = useState(1);
  const [status, setStatus] = useState<InvitationStatus | ''>('');
  const [inviting, setInviting] = useState(false);
  const [shareResult, setShareResult] = useState<InvitationLinkResult | null>(null);
  const [revoking, setRevoking] = useState<Invitation | null>(null);

  const query = { page, limit: 20, status: status || undefined };
  const invitations = useQuery({
    queryKey: ['invitations', query],
    queryFn: () => listInvitations(query),
    placeholderData: keepPreviousData,
  });
  const refresh = () => void queryClient.invalidateQueries({ queryKey: ['invitations'] });

  const resend = useMutation({
    mutationFn: resendInvitation,
    onSuccess: (result) => {
      toast.success(result.emailSent ? `Invitation sent again to ${result.invitation.email}` : 'New invitation link created');
      if (result.inviteUrl) setShareResult(result);
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const revoke = useMutation({
    mutationFn: revokeInvitation,
    onSuccess: (invitation) => {
      toast.success(`Invitation for ${invitation.email} revoked`);
      setRevoking(null);
      refresh();
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const columns: Column<Invitation>[] = [
    {
      key: 'person',
      header: 'Person',
      render: (row) => (
        <div className="min-w-0">
          <p className="truncate font-medium text-slate-900">
            {row.firstName} {row.lastName}
          </p>
          <p className="truncate text-xs text-slate-500">{row.email}</p>
        </div>
      ),
    },
    { key: 'role', header: 'Role', render: (row) => humanize(row.role) },
    {
      key: 'status',
      header: 'Status',
      render: (row) => (row.isExpired ? <StatusBadge status="EXPIRED" label="Expired" /> : <StatusBadge status={row.status} />),
    },
    { key: 'sent', header: 'Invited', render: (row) => <span className="whitespace-nowrap">{formatDate(row.createdAt)}</span> },
    {
      key: 'expires',
      header: 'Expires / joined',
      render: (row) => <span className="whitespace-nowrap">{row.status === 'ACCEPTED' ? formatDate(row.acceptedAt) : row.status === 'PENDING' ? formatDate(row.expiresAt) : '—'}</span>,
    },
    {
      key: 'actions',
      header: <span className="sr-only">Actions</span>,
      render: (row) =>
        row.status === 'PENDING' ? (
          <div className="flex justify-end gap-1">
            <Button
              size="sm"
              variant="ghost"
              leftIcon={<RotateCw className="h-3.5 w-3.5" />}
              isLoading={resend.isPending && resend.variables === row.id}
              disabled={resend.isPending}
              onClick={() => resend.mutate(row.id)}
            >
              Resend
            </Button>
            <Button size="sm" variant="ghost" className="text-rose-700" leftIcon={<X className="h-3.5 w-3.5" />} onClick={() => setRevoking(row)}>
              Revoke
            </Button>
          </div>
        ) : null,
    },
  ];

  return (
    <>
      <PageHeader
        title="Invitations"
        description="Invite people by email. They choose their own password and join your company only."
        actions={
          <Button leftIcon={<MailPlus className="h-4 w-4" />} onClick={() => setInviting(true)}>
            Invite someone
          </Button>
        }
      />

      <Card>
        <div className="flex items-center gap-3 border-b border-slate-100 p-4">
          <div className="w-48">
            <Select
              aria-label="Filter by status"
              value={status}
              onChange={(event) => {
                setPage(1);
                setStatus(event.target.value as InvitationStatus | '');
              }}
              options={STATUS_OPTIONS}
              placeholder="All invitations"
            />
          </div>
        </div>
        <DataTable
          columns={columns}
          rows={invitations.data?.items ?? []}
          rowKey={(row) => row.id}
          isLoading={invitations.isPending}
          isFetching={invitations.isFetching}
          error={invitations.error}
          onRetry={() => void invitations.refetch()}
          emptyTitle="No invitations yet"
          emptyDescription="Invite a colleague to give them an account in your company."
          emptyAction={
            <Button size="sm" onClick={() => setInviting(true)}>
              Invite someone
            </Button>
          }
          footer={<Pagination meta={invitations.data?.meta} onPageChange={setPage} />}
        />
      </Card>

      <InviteDialog
        open={inviting}
        onClose={() => setInviting(false)}
        onCreated={(result) => {
          setInviting(false);
          refresh();
          if (result.inviteUrl) setShareResult(result);
        }}
      />
      <ShareLink result={shareResult} onClose={() => setShareResult(null)} />
      <ConfirmDialog
        open={revoking !== null}
        title="Revoke this invitation?"
        message={revoking ? `The link sent to ${revoking.email} will stop working. You can invite them again later.` : ''}
        confirmLabel="Revoke"
        isLoading={revoke.isPending}
        onConfirm={() => revoking && revoke.mutate(revoking.id)}
        onCancel={() => setRevoking(null)}
      />
    </>
  );
}

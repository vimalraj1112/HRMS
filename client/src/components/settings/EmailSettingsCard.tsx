import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CircleCheck, CircleOff, Mail, RefreshCw, Save, Send, Server, TriangleAlert, Zap } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/Badge';
import { Button } from '@/components/ui/Button';
import { Card, CardContent, CardFooter, CardHeader } from '@/components/ui/Card';
import { Input, Select } from '@/components/ui/Input';
import { CardSkeleton, ErrorState } from '@/components/ui/States';
import { toMessage } from '@/lib/api';
import { cn, formatDateTime } from '@/lib/utils';
import { getEmailConfig, listEmailLogs, retryEmail, sendTestEmail, updateEmailConfig, type EmailScope } from '@/services/email.service';
import { useAuthStore } from '@/stores/auth.store';
import type { EmailConfig, EmailConfigPayload, EmailLogEntry, EmailProvider } from '@/types/email';

interface Draft {
  provider: EmailProvider;
  fromName: string;
  fromEmail: string;
  replyTo: string;
  smtpHost: string;
  smtpPort: string;
  smtpSecure: boolean;
  smtpUser: string;
  smtpPassword: string;
  brevoApiKey: string;
  notifyOnAlerts: boolean;
}

const toDraft = (config: EmailConfig): Draft => ({
  provider: config.provider,
  fromName: config.fromName,
  fromEmail: config.fromEmail,
  replyTo: config.replyTo,
  smtpHost: config.smtpHost,
  smtpPort: String(config.smtpPort || 587),
  smtpSecure: config.smtpSecure,
  smtpUser: config.smtpUser,
  smtpPassword: '',
  brevoApiKey: '',
  notifyOnAlerts: config.notifyOnAlerts,
});

const PROVIDERS: Array<{ value: EmailProvider; title: string; description: string; icon: ReactNode }> = [
  { value: 'DISABLED', title: 'Off', description: 'No emails are sent. Alerts stay in the app.', icon: <CircleOff className="h-5 w-5" /> },
  { value: 'SMTP', title: 'SMTP server', description: 'Google Workspace, Microsoft 365, Zoho or any mail server.', icon: <Server className="h-5 w-5" /> },
  { value: 'BREVO', title: 'Brevo', description: 'Transactional email through the Brevo API.', icon: <Zap className="h-5 w-5" /> },
];

const ENCRYPTION_OPTIONS = [
  { value: 'starttls', label: 'STARTTLS (usually port 587)' },
  { value: 'ssl', label: 'SSL/TLS (usually port 465)' },
];

const CATEGORY_LABELS: Record<string, string> = {
  NOTIFICATION: 'Alert',
  PASSWORD_RESET: 'Password reset',
  PASSWORD_CHANGED: 'Password changed',
  TEST: 'Test',
  INVITATION: 'Invitation',
  COMPANY_VERIFICATION: 'Company email check',
  COMPANY_STATUS: 'Company status',
};

/** Outgoing email: choose Off / SMTP / Brevo, send a test, and watch deliveries. Admins only. */
export function EmailSettingsCard({ scope = 'company' }: { scope?: EmailScope }) {
  const queryClient = useQueryClient();
  const myEmail = useAuthStore((state) => state.user?.email ?? '');
  const config = useQuery({ queryKey: ['email', scope, 'config'], queryFn: () => getEmailConfig(scope) });
  const [override, setOverride] = useState<Draft | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [testTo, setTestTo] = useState<string | null>(null);

  const draft = override ?? (config.data ? toDraft(config.data) : null);
  const update = (patch: Partial<Draft>) => {
    if (draft) setOverride({ ...draft, ...patch });
  };

  const save = useMutation({
    mutationFn: (payload: EmailConfigPayload) => updateEmailConfig(payload, scope),
    onSuccess: (saved) => {
      queryClient.setQueryData(['email', scope, 'config'], saved);
      void queryClient.invalidateQueries({ queryKey: ['auth', 'password-reset-available'] });
      setOverride(null);
      setErrors({});
      toast.success(saved.provider === 'DISABLED' ? 'Email delivery turned off' : 'Email settings saved');
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const test = useMutation({
    mutationFn: (to: string) => sendTestEmail(to, scope),
    onSuccess: (_result, to) => {
      toast.success(`Test email sent to ${to}. Check the inbox (and spam folder).`);
      void queryClient.invalidateQueries({ queryKey: ['email', scope, 'logs'] });
    },
    onError: (error) => {
      toast.error(toMessage(error));
      void queryClient.invalidateQueries({ queryKey: ['email', scope, 'logs'] });
    },
  });

  if (config.isPending) return <CardSkeleton className="mt-6 min-h-64" />;
  if (config.error || !draft || !config.data) {
    return (
      <Card className="mt-6">
        <ErrorState message={toMessage(config.error)} onRetry={() => void config.refetch()} />
      </Card>
    );
  }

  const saved = config.data;
  const dirty = override !== null && JSON.stringify(override) !== JSON.stringify(toDraft(saved));

  const submit = () => {
    const next: Record<string, string> = {};
    if (draft.provider !== 'DISABLED') {
      if (!draft.fromName.trim()) next.fromName = 'Enter the sender name';
      if (!/^\S+@\S+\.\S+$/.test(draft.fromEmail.trim())) next.fromEmail = 'Enter a valid sender email';
      if (draft.replyTo.trim() && !/^\S+@\S+\.\S+$/.test(draft.replyTo.trim())) next.replyTo = 'Enter a valid email or leave blank';
    }
    if (draft.provider === 'SMTP') {
      if (!draft.smtpHost.trim()) next.smtpHost = 'Enter the SMTP host';
      const port = Number(draft.smtpPort);
      if (!Number.isInteger(port) || port < 1 || port > 65535) next.smtpPort = 'Enter a port between 1 and 65535';
    }
    if (draft.provider === 'BREVO' && !saved.hasBrevoApiKey && !draft.brevoApiKey.trim()) next.brevoApiKey = 'Enter your Brevo API key';
    setErrors(next);
    if (Object.keys(next).length > 0) return;

    save.mutate({
      provider: draft.provider,
      fromName: draft.fromName.trim(),
      fromEmail: draft.fromEmail.trim(),
      replyTo: draft.replyTo.trim(),
      notifyOnAlerts: draft.notifyOnAlerts,
      ...(draft.provider === 'SMTP'
        ? {
            smtpHost: draft.smtpHost.trim(),
            smtpPort: Number(draft.smtpPort),
            smtpSecure: draft.smtpSecure,
            smtpUser: draft.smtpUser.trim(),
            ...(draft.smtpPassword ? { smtpPassword: draft.smtpPassword } : {}),
          }
        : {}),
      ...(draft.provider === 'BREVO' && draft.brevoApiKey.trim() ? { brevoApiKey: draft.brevoApiKey.trim() } : {}),
    });
  };

  const statusBadge = saved.isReady ? (
    <Badge tone="success" dot>
      {saved.provider === 'SMTP' ? 'Sending via SMTP' : 'Sending via Brevo'}
    </Badge>
  ) : (
    <Badge tone="neutral" dot>
      Off
    </Badge>
  );

  return (
    <>
      <Card className="mt-6">
        <CardHeader
          title={scope === 'platform' ? 'Platform email sender' : 'Email delivery'}
          description={
            scope === 'platform'
              ? 'Sends registration and approval emails, and emails for companies that have not set up their own sender.'
              : 'Send alerts, payslip notices and password reset links by email.'
          }
          action={statusBadge}
        />

        <CardContent className="space-y-6">
          {saved.secretsUnreadable ? (
            <p className="flex items-start gap-2 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <TriangleAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
              A stored password or API key can no longer be read (the server&apos;s encryption key changed). Enter it again and save.
            </p>
          ) : null}

          <div role="radiogroup" aria-label="Email provider" className="grid gap-3 sm:grid-cols-3">
            {PROVIDERS.map((option) => {
              const selected = draft.provider === option.value;
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={selected}
                  onClick={() => update({ provider: option.value })}
                  className={cn(
                    'flex flex-col gap-2 rounded-xl border p-4 text-left transition-colors',
                    selected ? 'border-brand-500 bg-brand-50/60 ring-1 ring-brand-500' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50',
                  )}
                >
                  <span className={cn('flex items-center gap-2 font-medium', selected ? 'text-brand-800' : 'text-slate-800')}>
                    <span className={selected ? 'text-brand-600' : 'text-slate-400'}>{option.icon}</span>
                    {option.title}
                  </span>
                  <span className="text-xs leading-relaxed text-slate-500">{option.description}</span>
                </button>
              );
            })}
          </div>

          {draft.provider !== 'DISABLED' ? (
            <>
              <fieldset className="space-y-4">
                <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Sender</legend>
                <div className="grid gap-4 sm:grid-cols-2">
                  <Input
                    label="Sender name"
                    placeholder="Superlink HR"
                    value={draft.fromName}
                    error={errors.fromName}
                    onChange={(event) => update({ fromName: event.target.value })}
                  />
                  <Input
                    label="Sender email"
                    type="email"
                    placeholder="hr@yourcompany.com"
                    value={draft.fromEmail}
                    error={errors.fromEmail}
                    hint={draft.provider === 'BREVO' ? 'Must be a sender verified in your Brevo account.' : 'Usually the mailbox you sign in with.'}
                    onChange={(event) => update({ fromEmail: event.target.value })}
                  />
                </div>
                <Input
                  label="Reply-to (optional)"
                  type="email"
                  placeholder="people@yourcompany.com"
                  value={draft.replyTo}
                  error={errors.replyTo}
                  hint="Where replies go, if not the sender address."
                  onChange={(event) => update({ replyTo: event.target.value })}
                />
              </fieldset>

              {draft.provider === 'SMTP' ? (
                <fieldset className="space-y-4">
                  <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">SMTP server</legend>
                  <div className="grid gap-4 sm:grid-cols-[1fr_120px]">
                    <Input
                      label="Host"
                      placeholder="smtp.gmail.com"
                      value={draft.smtpHost}
                      error={errors.smtpHost}
                      onChange={(event) => update({ smtpHost: event.target.value })}
                    />
                    <Input
                      label="Port"
                      type="number"
                      min={1}
                      max={65535}
                      value={draft.smtpPort}
                      error={errors.smtpPort}
                      onChange={(event) => update({ smtpPort: event.target.value })}
                    />
                  </div>
                  <Select
                    label="Encryption"
                    value={draft.smtpSecure ? 'ssl' : 'starttls'}
                    options={ENCRYPTION_OPTIONS}
                    onChange={(event) => {
                      const secure = event.target.value === 'ssl';
                      // Move to the matching standard port if the current one is the other standard port.
                      const port = secure && draft.smtpPort === '587' ? '465' : !secure && draft.smtpPort === '465' ? '587' : draft.smtpPort;
                      update({ smtpSecure: secure, smtpPort: port });
                    }}
                  />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Input
                      label="Username"
                      autoComplete="off"
                      placeholder="hr@yourcompany.com"
                      value={draft.smtpUser}
                      onChange={(event) => update({ smtpUser: event.target.value })}
                    />
                    <Input
                      label="Password"
                      type="password"
                      autoComplete="new-password"
                      placeholder={saved.hasSmtpPassword ? '•••••••• (saved)' : 'App password'}
                      value={draft.smtpPassword}
                      hint={saved.hasSmtpPassword ? 'Leave blank to keep the saved password.' : 'For Gmail or Microsoft 365, use an app password.'}
                      onChange={(event) => update({ smtpPassword: event.target.value })}
                    />
                  </div>
                </fieldset>
              ) : null}

              {draft.provider === 'BREVO' ? (
                <fieldset className="space-y-4">
                  <legend className="mb-3 text-xs font-semibold uppercase tracking-wide text-slate-500">Brevo</legend>
                  <Input
                    label="API key"
                    type="password"
                    autoComplete="new-password"
                    placeholder={saved.hasBrevoApiKey ? `${saved.brevoApiKeyHint ?? '••••'} (saved)` : 'xkeysib-…'}
                    value={draft.brevoApiKey}
                    error={errors.brevoApiKey}
                    hint={
                      saved.hasBrevoApiKey
                        ? 'Leave blank to keep the saved key.'
                        : 'Create one in Brevo under SMTP & API → API keys. It is stored encrypted and never shown again.'
                    }
                    onChange={(event) => update({ brevoApiKey: event.target.value })}
                  />
                </fieldset>
              ) : null}
            </>
          ) : null}

          <label className="flex items-start justify-between gap-4 rounded-lg bg-slate-50 px-4 py-3">
            <span>
              <span className="block text-sm font-medium text-slate-800">Email in-app alerts</span>
              <span className="mt-0.5 block text-xs text-slate-500">
                Leave decisions, payslip notices, attendance corrections and other notifications are also sent by email.
                Password reset emails are always sent while delivery is on.
              </span>
            </span>
            <input
              type="checkbox"
              checked={draft.notifyOnAlerts}
              onChange={(event) => update({ notifyOnAlerts: event.target.checked })}
              className="mt-1 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-100"
            />
          </label>
        </CardContent>

        <CardFooter className="flex-col items-stretch gap-4 sm:flex-row sm:items-end sm:justify-between">
          <form
            className="flex flex-1 items-end gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              test.mutate((testTo ?? myEmail).trim());
            }}
          >
            <div className="max-w-xs flex-1">
              <Input
                label="Send a test email to"
                type="email"
                value={testTo ?? myEmail}
                disabled={!saved.isReady || dirty}
                onChange={(event) => setTestTo(event.target.value)}
              />
            </div>
            <Button
              type="submit"
              variant="secondary"
              leftIcon={<Send className="h-4 w-4" />}
              isLoading={test.isPending}
              disabled={!saved.isReady || dirty}
              title={dirty ? 'Save your changes first' : !saved.isReady ? 'Turn on email delivery first' : undefined}
            >
              Send test
            </Button>
          </form>
          <div className="flex items-center gap-3">
            <span className="text-xs text-slate-400">{dirty ? 'Unsaved changes' : 'All changes saved'}</span>
            <Button leftIcon={<Save className="h-4 w-4" />} isLoading={save.isPending} disabled={!dirty} onClick={submit}>
              Save email settings
            </Button>
          </div>
        </CardFooter>
      </Card>

      <EmailLogCard scope={scope} />
    </>
  );
}

function EmailLogCard({ scope }: { scope: EmailScope }) {
  const queryClient = useQueryClient();
  const logs = useQuery({ queryKey: ['email', scope, 'logs'], queryFn: () => listEmailLogs({ limit: 10 }, scope), refetchInterval: 30_000 });

  const retry = useMutation({
    mutationFn: (id: string) => retryEmail(id, scope),
    onSuccess: (result) => {
      if (result.status === 'SENT') toast.success('Email sent');
      else toast.error(result.error ?? 'The email could not be sent');
      void queryClient.invalidateQueries({ queryKey: ['email', scope, 'logs'] });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  const items = logs.data?.items ?? [];

  return (
    <Card className="mt-6">
      <CardHeader
        title="Recent emails"
        description="The last 10 emails and whether they were delivered. Failed emails are retried automatically up to 3 times."
        action={
          <Button variant="ghost" size="icon" aria-label="Refresh" onClick={() => void logs.refetch()}>
            <RefreshCw className={cn('h-4 w-4', logs.isFetching && 'animate-spin')} />
          </Button>
        }
      />
      {logs.isPending ? (
        <CardSkeleton className="m-5 min-h-24" />
      ) : items.length === 0 ? (
        <p className="flex items-center justify-center gap-2 px-5 py-10 text-sm text-slate-500">
          <Mail className="h-4 w-4" aria-hidden />
          No emails sent yet.
        </p>
      ) : (
        <ul className="divide-y divide-slate-100">
          {items.map((entry) => (
            <EmailLogRow key={entry.id} entry={entry} retrying={retry.isPending && retry.variables === entry.id} onRetry={() => retry.mutate(entry.id)} />
          ))}
        </ul>
      )}
    </Card>
  );
}

function EmailLogRow({ entry, retrying, onRetry }: { entry: EmailLogEntry; retrying: boolean; onRetry: () => void }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1 px-5 py-3 text-sm">
      <span className="w-24 shrink-0">
        {entry.status === 'SENT' ? (
          <Badge tone="success" dot>
            Sent
          </Badge>
        ) : entry.status === 'FAILED' ? (
          <Badge tone="danger" dot>
            Failed
          </Badge>
        ) : (
          <Badge tone="warning" dot>
            Sending
          </Badge>
        )}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium text-slate-800">{entry.subject}</span>
        <span className="block truncate text-xs text-slate-500">
          {entry.toName ? `${entry.toName} · ` : ''}
          {entry.toEmail} · {CATEGORY_LABELS[entry.category] ?? entry.category}
          {entry.attempts > 1 ? ` · ${entry.attempts} attempts` : ''}
        </span>
        {entry.error && entry.status !== 'SENT' ? <span className="mt-0.5 block text-xs text-rose-600">{entry.error}</span> : null}
      </span>
      <span className="flex shrink-0 items-center gap-2 text-xs text-slate-400">
        {entry.status === 'SENT' ? <CircleCheck className="h-3.5 w-3.5 text-brand-600" aria-hidden /> : null}
        {formatDateTime(entry.sentAt ?? entry.createdAt)}
        {entry.canRetry ? (
          <Button size="sm" variant="secondary" isLoading={retrying} onClick={onRetry}>
            Retry
          </Button>
        ) : null}
      </span>
    </li>
  );
}

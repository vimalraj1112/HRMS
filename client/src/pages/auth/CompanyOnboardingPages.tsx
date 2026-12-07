import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { Building2, CircleCheck, Clock, ImagePlus, Loader2, MailCheck, TriangleAlert, UserPlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input, Textarea } from '@/components/ui/Input';
import { normalizeError, toMessage } from '@/lib/api';
import { passwordRules } from '@/lib/auth-helpers';
import { humanize } from '@/lib/utils';
import { registerCompany, verifyCompanyEmail } from '@/services/company.service';
import { acceptInvitation, previewInvitation } from '@/services/invitation.service';
import type { RegisterCompanyResult } from '@/types/company';
import { AuthCard } from './PasswordResetPages';

/* ─────────────────────────── Register a company ─────────────────────────── */

const LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_LOGO_BYTES = 2 * 1024 * 1024;

const optionalPhone = z
  .string()
  .trim()
  .refine((value) => value === '' || /^[+]?[0-9\s()-]{7,20}$/.test(value), 'Enter a valid phone number');

const registerSchema = z
  .object({
    companyName: z.string().trim().min(2, 'Company name is too short').max(160),
    companyEmail: z.string().trim().min(1, 'Company email is required').email('Enter a valid email address'),
    phone: optionalPhone,
    address: z.string().trim().max(500),
    adminFirstName: z.string().trim().min(1, 'Enter a first name').max(80),
    adminLastName: z.string().trim().min(1, 'Enter a last name').max(80),
    adminEmail: z.string().trim().min(1, 'Your email is required').email('Enter a valid email address'),
    password: passwordRules,
    confirmPassword: z.string().min(1, 'Confirm your password'),
  })
  .refine((value) => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

type RegisterForm = z.infer<typeof registerSchema>;

function LogoPicker({
  file,
  preview,
  error,
  onChange,
}: {
  file: File | null;
  preview: string | null;
  error: string | null;
  onChange: (file: File | null) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div>
      <p className="mb-1.5 text-[13px] font-medium text-slate-700">
        Company logo <span className="font-normal text-slate-400">(optional)</span>
      </p>
      <div className="flex items-center gap-4">
        <div className="flex h-16 w-16 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-dashed border-slate-300 bg-slate-50">
          {preview ? (
            <img src={preview} alt="Logo preview" className="h-full w-full object-contain" />
          ) : (
            <ImagePlus className="h-6 w-6 text-slate-400" aria-hidden />
          )}
        </div>
        <div className="min-w-0 flex-1 space-y-1.5">
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="secondary" size="sm" onClick={() => inputRef.current?.click()}>
              {file ? 'Change logo' : 'Upload logo'}
            </Button>
            {file ? (
              <Button type="button" variant="ghost" size="sm" leftIcon={<X className="h-3.5 w-3.5" />} onClick={() => onChange(null)}>
                Remove
              </Button>
            ) : null}
          </div>
          <p className="truncate text-xs text-slate-500">{file ? file.name : 'PNG, JPEG or WebP, up to 2 MB.'}</p>
        </div>
        <input
          ref={inputRef}
          type="file"
          accept={LOGO_TYPES.join(',')}
          className="sr-only"
          tabIndex={-1}
          aria-label="Company logo"
          onChange={(event) => {
            onChange(event.target.files?.[0] ?? null);
            event.target.value = '';
          }}
        />
      </div>
      {error ? <p className="mt-1.5 text-xs text-rose-600" role="alert">{error}</p> : null}
    </div>
  );
}

function SectionTitle({ step, title, description }: { step: number; title: string; description: string }) {
  return (
    <div className="flex items-start gap-3">
      <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-semibold text-brand-700">{step}</span>
      <div>
        <h2 className="text-sm font-semibold text-slate-900">{title}</h2>
        <p className="text-xs text-slate-500">{description}</p>
      </div>
    </div>
  );
}

export function RegisterCompanyPage() {
  const [logo, setLogo] = useState<{ file: File; preview: string } | null>(null);
  const [logoError, setLogoError] = useState<string | null>(null);

  // Release the preview image when it is replaced or the page closes.
  useEffect(() => {
    const preview = logo?.preview;
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [logo]);
  const [result, setResult] = useState<(RegisterCompanyResult & { email: string }) | null>(null);

  const form = useForm<RegisterForm>({
    resolver: zodResolver(registerSchema),
    defaultValues: {
      companyName: '',
      companyEmail: '',
      phone: '',
      address: '',
      adminFirstName: '',
      adminLastName: '',
      adminEmail: '',
      password: '',
      confirmPassword: '',
    },
  });

  const mutation = useMutation({
    mutationFn: ({ confirmPassword: _confirm, ...values }: RegisterForm) => registerCompany({ ...values, logo: logo?.file ?? null }),
    onSuccess: (data, values) => setResult({ ...data, email: values.adminEmail }),
    onError: (error) => {
      const normalized = normalizeError(error);
      // Field problems reported by the server go next to the field.
      for (const fieldError of normalized.errors) {
        const field = fieldError.field.replace(/^body\./, '') as keyof RegisterForm;
        if (field in form.getValues()) form.setError(field, { message: fieldError.message });
      }
      toast.error(toMessage(error));
    },
  });

  const chooseLogo = (file: File | null) => {
    if (file && !LOGO_TYPES.includes(file.type)) {
      setLogoError('The logo must be a PNG, JPEG or WebP image.');
      return;
    }
    if (file && file.size > MAX_LOGO_BYTES) {
      setLogoError('The logo must be 2 MB or smaller.');
      return;
    }
    setLogoError(null);
    setLogo(file ? { file, preview: URL.createObjectURL(file) } : null);
  };

  if (result) {
    const waitingForEmail = result.status === 'PENDING_VERIFICATION';
    return (
      <AuthCard
        icon={waitingForEmail ? <MailCheck className="h-5 w-5" aria-hidden /> : <Clock className="h-5 w-5" aria-hidden />}
        title={waitingForEmail ? 'Confirm your email' : 'Registration received'}
        subtitle={waitingForEmail ? 'One more step before we review your company.' : 'Your company is waiting for approval.'}
      >
        <div className="space-y-3 text-sm text-slate-600">
          {waitingForEmail ? (
            <p>
              We sent a confirmation link to <span className="font-medium text-slate-900">{result.email}</span>. Open it to confirm the
              address. A platform administrator then reviews your company.
            </p>
          ) : (
            <p>A platform administrator will review your company shortly.</p>
          )}
          <p>
            You can sign in as <span className="font-medium text-slate-900">{result.email}</span> with the password you chose once the
            company is approved.
          </p>
        </div>
      </AuthCard>
    );
  }

  const { errors } = form.formState;

  return (
    <AuthCard
      wide
      icon={<Building2 className="h-5 w-5" aria-hidden />}
      title="Register your company"
      subtitle="Set up a SuperLink HRMS workspace for your organisation."
    >
      <form className="space-y-7" onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate>
        <section className="space-y-4">
          <SectionTitle step={1} title="Company details" description="Shown to your employees and on payslips." />
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="sm:col-span-2">
              <Input label="Company name" autoFocus autoComplete="organization" error={errors.companyName?.message} {...form.register('companyName')} />
            </div>
            <Input
              label="Company email"
              type="email"
              autoComplete="email"
              placeholder="hr@company.com"
              error={errors.companyEmail?.message}
              {...form.register('companyEmail')}
            />
            <Input label="Phone (optional)" type="tel" autoComplete="tel" error={errors.phone?.message} {...form.register('phone')} />
            <div className="sm:col-span-2">
              <Textarea label="Address (optional)" rows={2} className="min-h-16" error={errors.address?.message} {...form.register('address')} />
            </div>
            <div className="sm:col-span-2">
              <LogoPicker file={logo?.file ?? null} preview={logo?.preview ?? null} error={logoError} onChange={chooseLogo} />
            </div>
          </div>
        </section>

        <section className="space-y-4 border-t border-slate-100 pt-6">
          <SectionTitle step={2} title="Your administrator account" description="You become the Super Admin of this company." />
          <div className="grid gap-4 sm:grid-cols-2">
            <Input label="First name" autoComplete="given-name" error={errors.adminFirstName?.message} {...form.register('adminFirstName')} />
            <Input label="Last name" autoComplete="family-name" error={errors.adminLastName?.message} {...form.register('adminLastName')} />
            <div className="sm:col-span-2">
              <Input
                label="Your work email"
                type="email"
                autoComplete="email"
                hint="You sign in with this email."
                error={errors.adminEmail?.message}
                {...form.register('adminEmail')}
              />
            </div>
            <Input
              label="Password"
              type="password"
              autoComplete="new-password"
              hint="At least 8 characters, with upper and lower case letters and a number."
              error={errors.password?.message}
              {...form.register('password')}
            />
            <Input
              label="Confirm password"
              type="password"
              autoComplete="new-password"
              error={errors.confirmPassword?.message}
              {...form.register('confirmPassword')}
            />
          </div>
        </section>

        <div className="space-y-3 border-t border-slate-100 pt-6">
          <Button type="submit" block size="lg" isLoading={mutation.isPending}>
            Register company
          </Button>
          <p className="text-center text-xs text-slate-500">A platform administrator approves each new company before anyone can sign in.</p>
        </div>
      </form>
    </AuthCard>
  );
}

/* ─────────────────────────── Confirm the company email ─────────────────────────── */

export function VerifyCompanyEmailPage() {
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const verify = useMutation({ mutationFn: verifyCompanyEmail });
  const { mutate } = verify;
  const started = useRef(false);

  useEffect(() => {
    // The link works once, so it is sent once even if React runs effects twice.
    if (!token || started.current) return;
    started.current = true;
    mutate(token);
  }, [token, mutate]);

  if (!token) {
    return (
      <AuthCard icon={<TriangleAlert className="h-5 w-5" aria-hidden />} title="Link incomplete" subtitle="This confirmation link is missing its code.">
        <p className="text-sm text-slate-600">Open the link from your email again.</p>
      </AuthCard>
    );
  }

  if (verify.isError) {
    return (
      <AuthCard icon={<TriangleAlert className="h-5 w-5" aria-hidden />} title="Could not confirm" subtitle="The link did not work.">
        <p className="text-sm text-slate-600">{toMessage(verify.error)}</p>
      </AuthCard>
    );
  }

  if (!verify.isSuccess) {
    return (
      <AuthCard icon={<Loader2 className="h-5 w-5 animate-spin" aria-hidden />} title="Confirming your email" subtitle="This takes a moment.">
        <p className="text-sm text-slate-600">Please wait…</p>
      </AuthCard>
    );
  }

  const status = verify.data.status;
  return (
    <AuthCard
      icon={<CircleCheck className="h-5 w-5" aria-hidden />}
      title="Email confirmed"
      subtitle={status === 'ACTIVE' ? 'Your company is ready.' : 'Your company is waiting for approval.'}
    >
      <p className="text-sm text-slate-600">
        {status === 'ACTIVE'
          ? 'You can sign in now with the email and password you registered with.'
          : status === 'PENDING_APPROVAL'
            ? 'A platform administrator will review your company. You will get an email once it is approved.'
            : `Your company is currently ${humanize(status).toLowerCase()}.`}
      </p>
    </AuthCard>
  );
}

/* ─────────────────────────── Accept an invitation ─────────────────────────── */

const acceptSchema = z
  .object({ password: passwordRules, confirmPassword: z.string().min(1, 'Confirm your password') })
  .refine((value) => value.password === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export function AcceptInvitePage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';

  const preview = useQuery({
    queryKey: ['invitations', 'preview', token],
    queryFn: () => previewInvitation(token),
    enabled: Boolean(token),
    retry: false,
  });

  const form = useForm<z.infer<typeof acceptSchema>>({
    resolver: zodResolver(acceptSchema),
    defaultValues: { password: '', confirmPassword: '' },
  });

  const accept = useMutation({
    mutationFn: (values: z.infer<typeof acceptSchema>) => acceptInvitation(token, values.password),
    onSuccess: (data) => {
      toast.success(`Welcome to ${data.companyName}. Sign in with your new password.`);
      void navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  if (!token) {
    return (
      <AuthCard icon={<TriangleAlert className="h-5 w-5" aria-hidden />} title="Link incomplete" subtitle="This invitation link is missing its code.">
        <p className="text-sm text-slate-600">Open the link from your invitation again, or ask your administrator to send a new one.</p>
      </AuthCard>
    );
  }

  if (preview.isPending) {
    return (
      <AuthCard icon={<Loader2 className="h-5 w-5 animate-spin" aria-hidden />} title="Opening your invitation" subtitle="This takes a moment.">
        <p className="text-sm text-slate-600">Please wait…</p>
      </AuthCard>
    );
  }

  if (preview.isError) {
    return (
      <AuthCard icon={<TriangleAlert className="h-5 w-5" aria-hidden />} title="Invitation unavailable" subtitle="This link cannot be used.">
        <p className="text-sm text-slate-600">{toMessage(preview.error)} Ask your administrator to send a new invitation.</p>
      </AuthCard>
    );
  }

  const invite = preview.data;
  return (
    <AuthCard
      icon={<UserPlus className="h-5 w-5" aria-hidden />}
      title={`Join ${invite.companyName}`}
      subtitle={`Hi ${invite.firstName}, choose a password to activate your account.`}
    >
      <dl className="mb-5 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 rounded-lg bg-slate-50 px-4 py-3 text-sm">
        <dt className="text-slate-500">Email</dt>
        <dd className="truncate font-medium text-slate-900">{invite.email}</dd>
        <dt className="text-slate-500">Role</dt>
        <dd className="font-medium text-slate-900">{humanize(invite.role)}</dd>
      </dl>
      <form className="space-y-5" onSubmit={form.handleSubmit((values) => accept.mutate(values))} noValidate>
        <input type="email" value={invite.email} autoComplete="username" readOnly hidden />
        <Input
          label="Password"
          type="password"
          autoComplete="new-password"
          autoFocus
          hint="At least 8 characters, with upper and lower case letters and a number."
          error={form.formState.errors.password?.message}
          {...form.register('password')}
        />
        <Input
          label="Confirm password"
          type="password"
          autoComplete="new-password"
          error={form.formState.errors.confirmPassword?.message}
          {...form.register('confirmPassword')}
        />
        <Button type="submit" block size="lg" isLoading={accept.isPending}>
          Activate account
        </Button>
      </form>
      <p className="mt-4 text-center text-xs text-slate-500">
        Already activated?{' '}
        <Link to="/login" className="font-medium text-brand-700">
          Sign in
        </Link>
      </p>
    </AuthCard>
  );
}

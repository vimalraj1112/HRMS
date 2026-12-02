import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation } from '@tanstack/react-query';
import { ArrowLeft, CircleCheck, KeyRound, Mail, MailCheck } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { toMessage } from '@/lib/api';
import { forgotPasswordRequest, resetPasswordRequest } from '@/services/auth.service';

/** Same rules the server enforces, so problems show before submitting. */
const passwordRules = z
  .string()
  .min(8, 'Use at least 8 characters')
  .max(128, 'Use at most 128 characters')
  .regex(/[a-z]/, 'Include a lowercase letter')
  .regex(/[A-Z]/, 'Include an uppercase letter')
  .regex(/[0-9]/, 'Include a number');

function AuthCard({ icon, title, subtitle, children }: { icon: ReactNode; title: string; subtitle: string; children: ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 bg-[radial-gradient(ellipse_at_top,var(--color-brand-100),transparent_60%)] px-4 py-10">
      <div className="w-full max-w-md">
        <div className="mb-6 text-center">
          <div className="mx-auto mb-4 flex h-12 w-12 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 text-white shadow-lg shadow-brand-600/30">
            {icon}
          </div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">{title}</h1>
          <p className="mt-1 text-sm text-slate-500">{subtitle}</p>
        </div>
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-card sm:p-7">{children}</div>
        <p className="mt-6 text-center text-sm">
          <Link to="/login" className="inline-flex items-center gap-1.5 font-medium text-brand-700 hover:text-brand-800">
            <ArrowLeft className="h-4 w-4" aria-hidden />
            Back to sign in
          </Link>
        </p>
      </div>
    </div>
  );
}

/* ─────────────────────────── Forgot password ─────────────────────────── */

const forgotSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
});

export function ForgotPasswordPage() {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const form = useForm<z.infer<typeof forgotSchema>>({ resolver: zodResolver(forgotSchema), defaultValues: { email: '' } });

  const mutation = useMutation({
    mutationFn: (email: string) => forgotPasswordRequest(email),
    onSuccess: (_data, email) => setSentTo(email),
    onError: (error) => toast.error(toMessage(error)),
  });

  if (sentTo) {
    return (
      <AuthCard icon={<MailCheck className="h-5 w-5" aria-hidden />} title="Check your email" subtitle="A reset link is on its way.">
        <div className="space-y-3 text-sm text-slate-600">
          <p>
            If <span className="font-medium text-slate-900">{sentTo}</span> belongs to an account, you will receive an email with a
            link to choose a new password. The link expires soon and works once.
          </p>
          <p className="text-slate-500">Nothing after a few minutes? Check your spam folder, or ask your HR administrator.</p>
          <Button variant="secondary" block onClick={() => setSentTo(null)}>
            Use a different email
          </Button>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      icon={<KeyRound className="h-5 w-5" aria-hidden />}
      title="Forgot your password?"
      subtitle="Enter your work email and we will send you a reset link."
    >
      <form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values.email))} noValidate>
        <Input
          label="Work email"
          type="email"
          autoComplete="email"
          autoFocus
          placeholder="you@company.com"
          leftSlot={<Mail className="h-4 w-4" />}
          error={form.formState.errors.email?.message}
          {...form.register('email')}
        />
        <Button type="submit" block size="lg" isLoading={mutation.isPending}>
          Send reset link
        </Button>
      </form>
    </AuthCard>
  );
}

/* ─────────────────────────── Reset password ─────────────────────────── */

const resetSchema = z
  .object({ newPassword: passwordRules, confirmPassword: z.string().min(1, 'Confirm your new password') })
  .refine((value) => value.newPassword === value.confirmPassword, { path: ['confirmPassword'], message: 'Passwords do not match' });

export function ResetPasswordPage() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const token = params.get('token') ?? '';
  const form = useForm<z.infer<typeof resetSchema>>({
    resolver: zodResolver(resetSchema),
    defaultValues: { newPassword: '', confirmPassword: '' },
  });

  const mutation = useMutation({
    mutationFn: (values: z.infer<typeof resetSchema>) => resetPasswordRequest({ token, ...values }),
    onSuccess: () => {
      toast.success('Password updated. Sign in with your new password.');
      void navigate('/login', { replace: true });
    },
    onError: (error) => toast.error(toMessage(error)),
  });

  if (!token) {
    return (
      <AuthCard icon={<KeyRound className="h-5 w-5" aria-hidden />} title="Link incomplete" subtitle="This reset link is missing its code.">
        <p className="mb-4 text-sm text-slate-600">Open the link from your email again, or request a new one.</p>
        <Link to="/forgot-password" tabIndex={-1}>
          <Button block>Request a new link</Button>
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      icon={<CircleCheck className="h-5 w-5" aria-hidden />}
      title="Choose a new password"
      subtitle="You will be signed out everywhere and can sign in with the new password."
    >
      <form className="space-y-5" onSubmit={form.handleSubmit((values) => mutation.mutate(values))} noValidate>
        <Input
          label="New password"
          type="password"
          autoComplete="new-password"
          autoFocus
          hint="At least 8 characters, with upper and lower case letters and a number."
          error={form.formState.errors.newPassword?.message}
          {...form.register('newPassword')}
        />
        <Input
          label="Confirm new password"
          type="password"
          autoComplete="new-password"
          error={form.formState.errors.confirmPassword?.message}
          {...form.register('confirmPassword')}
        />
        {mutation.error ? (
          <p className="rounded-lg bg-rose-50 px-3 py-2 text-sm text-rose-700">
            {toMessage(mutation.error)}{' '}
            <Link to="/forgot-password" className="font-medium underline">
              Request a new link
            </Link>
          </p>
        ) : null}
        <Button type="submit" block size="lg" isLoading={mutation.isPending}>
          Update password
        </Button>
      </form>
    </AuthCard>
  );
}

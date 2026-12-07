import { zodResolver } from '@hookform/resolvers/zod';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight, CalendarCheck, Eye, EyeOff, Lock, Mail, ShieldCheck, Users, Wallet } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { z } from 'zod';
import { Button } from '@/components/ui/Button';
import { CompanyLogo } from '@/components/ui/CompanyLogo';
import { Input } from '@/components/ui/Input';
import { toMessage } from '@/lib/api';
import { homePathFor } from '@/lib/auth-helpers';
import { queryClient } from '@/lib/query-client';
import { loginRequest, passwordResetAvailableRequest } from '@/services/auth.service';
import { useAuthStore } from '@/stores/auth.store';

const loginSchema = z.object({
  email: z.string().trim().min(1, 'Email is required').email('Enter a valid email address'),
  password: z.string().min(1, 'Password is required'),
});

type LoginForm = z.infer<typeof loginSchema>;

export function LoginPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const mustChangePassword = useAuthStore((state) => state.user?.mustChangePassword ?? false);
  const isPlatformAdmin = useAuthStore((state) => state.user?.isPlatformAdmin ?? false);
  const setSession = useAuthStore((state) => state.setSession);
  const [showPassword, setShowPassword] = useState(false);
  // Self-service reset is offered only when an admin has set up email delivery.
  const resetAvailable = useQuery({
    queryKey: ['auth', 'password-reset-available'],
    queryFn: passwordResetAvailableRequest,
    staleTime: 5 * 60_000,
    retry: false,
  });

  useEffect(() => {
    if (!isAuthenticated) return;
    void navigate(mustChangePassword ? '/change-password' : homePathFor({ isPlatformAdmin }), { replace: true });
  }, [isAuthenticated, mustChangePassword, isPlatformAdmin, navigate]);

  const form = useForm<LoginForm>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
  });

  const loginMutation = useMutation({
    mutationFn: (values: LoginForm) => loginRequest(values.email, values.password),
    onSuccess: (data) => {
      setSession({ user: data.user, accessToken: data.tokens.accessToken });
      void queryClient.invalidateQueries();

      if (data.user.mustChangePassword) {
        toast.info('Please set a new password to finish signing in.');
        void navigate('/change-password', { replace: true });
        return;
      }

      toast.success(`Welcome back, ${data.user.employee?.firstName ?? data.user.email}`);
      // A remembered page is only reused by the same kind of account.
      const from = data.user.isPlatformAdmin ? undefined : (location.state as { from?: string } | null)?.from;
      void navigate(from ?? homePathFor(data.user), { replace: true });
    },
    onError: (error) => {
      toast.error(toMessage(error));
    },
  });

  const onSubmit = form.handleSubmit((values) => loginMutation.mutate(values));

  return (
    <div className="flex min-h-screen bg-white">
      {/* Brand panel */}
      <aside className="relative hidden w-[46%] max-w-2xl flex-col justify-between overflow-hidden bg-brand-950 p-12 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-90"
          style={{
            background:
              'radial-gradient(600px circle at 0% 0%, rgb(19 151 106 / 0.35), transparent 60%), radial-gradient(500px circle at 100% 100%, rgb(55 174 128 / 0.2), transparent 60%)',
          }}
          aria-hidden
        />
        <div
          className="pointer-events-none absolute inset-0 opacity-[0.07] [background-image:linear-gradient(white_1px,transparent_1px),linear-gradient(90deg,white_1px,transparent_1px)] [background-size:44px_44px]"
          aria-hidden
        />

        <div className="relative flex items-center gap-3">
          <CompanyLogo
            className="h-10 w-10 rounded-xl bg-white p-1"
            fallback={
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-gradient-to-br from-brand-400 to-brand-600 text-sm font-bold shadow-lg shadow-brand-900/40">
                SL
              </div>
            }
          />
          <div className="leading-tight">
            <p className="font-semibold">SuperLink IT Services</p>
            <p className="text-xs text-slate-400">People Platform</p>
          </div>
        </div>

        <div className="relative max-w-md">
          <h2 className="text-4xl font-semibold leading-tight tracking-tight">
            Everything about your people, in one calm place.
          </h2>
          <p className="mt-4 text-base text-slate-300">
            Attendance, leave, payroll, hiring and performance — with the right access for every role.
          </p>
          <ul className="mt-10 space-y-5">
            {HIGHLIGHTS.map((item) => (
              <li key={item.title} className="flex gap-4">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/[0.07] text-brand-300 ring-1 ring-white/10">
                  <item.icon className="h-5 w-5" aria-hidden />
                </span>
                <span>
                  <span className="block font-medium">{item.title}</span>
                  <span className="block text-sm text-slate-400">{item.description}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-slate-500">
          &copy; {new Date().getFullYear()} SuperLink IT Services &middot; Human Resource Management System
        </p>
      </aside>

      {/* Form */}
      <main className="flex flex-1 items-center justify-center bg-slate-50 px-4 py-12 sm:px-8 lg:bg-white">
        <div className="w-full max-w-sm">
          <div className="mb-8">
            <CompanyLogo
              className="mb-6 h-12 w-12 lg:hidden"
              fallback={
                <div className="mb-6 flex h-11 w-11 items-center justify-center rounded-xl bg-gradient-to-br from-brand-500 to-brand-700 font-bold text-white shadow-lg shadow-brand-600/30 lg:hidden">
                  SL
                </div>
              }
            />
            <h1 className="text-2xl font-semibold tracking-tight text-slate-900">Welcome back</h1>
            <p className="mt-1.5 text-sm text-slate-500">Sign in to SuperLink HRMS with your work email.</p>
          </div>

          <form onSubmit={onSubmit} noValidate className="space-y-5">
            <Input
              label="Work email"
              type="email"
              autoComplete="email"
              autoFocus
              placeholder="you@company.com"
              leftSlot={<Mail className="h-4 w-4" />}
              error={form.formState.errors.email?.message}
              className="h-10"
              {...form.register('email')}
            />

            <div>
              <div className="relative">
                <Input
                  label="Password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  placeholder="Enter your password"
                  leftSlot={<Lock className="h-4 w-4" />}
                  error={form.formState.errors.password?.message}
                  className="h-10 pr-10"
                  {...form.register('password')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((value) => !value)}
                  className="absolute right-1.5 top-[30px] flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                >
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
              {resetAvailable.data?.enabled ? (
                <Link to="/forgot-password" className="mt-2 inline-block text-xs font-medium text-brand-600 hover:text-brand-700">
                  Forgot password?
                </Link>
              ) : (
                <details className="group mt-2 text-xs text-slate-500">
                  <summary className="inline-flex cursor-pointer list-none items-center gap-1 font-medium text-brand-600 hover:text-brand-700">
                    Forgot password?
                  </summary>
                  <p className="mt-1.5 rounded-lg bg-slate-100 px-3 py-2 leading-relaxed text-slate-600">
                    Ask your HR Admin to issue a one-time password from Users &amp; Roles. You will set your own password at your next sign-in.
                  </p>
                </details>
              )}
            </div>

            <Button type="submit" block size="lg" isLoading={loginMutation.isPending} rightIcon={<ArrowRight className="h-4 w-4" />}>
              Sign in
            </Button>
          </form>

          <p className="mt-6 text-center text-sm text-slate-500">
            New to SuperLink HRMS?{' '}
            <Link to="/register" className="font-medium text-brand-700 hover:text-brand-800">
              Register your company
            </Link>
          </p>

          <p className="mt-8 flex items-center justify-center gap-1.5 text-xs text-slate-400">
            <ShieldCheck className="h-3.5 w-3.5" aria-hidden />
            Protected sign-in &middot; repeated failed attempts lock the account
          </p>
        </div>
      </main>
    </div>
  );
}

const HIGHLIGHTS = [
  { icon: CalendarCheck, title: 'Time & leave', description: 'Attendance, weekly timesheets and two-stage leave approvals.' },
  { icon: Wallet, title: 'Payroll', description: 'Salary structures, monthly runs and downloadable payslips.' },
  { icon: Users, title: 'Talent', description: 'Hiring pipeline, goals, KPIs and performance reviews.' },
];

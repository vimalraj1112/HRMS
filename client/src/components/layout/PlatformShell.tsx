import { Building2, KeyRound, LayoutDashboard, LogOut, Mail, Menu, ShieldCheck, X, type LucideIcon } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { toMessage } from '@/lib/api';
import { cn } from '@/lib/utils';
import { logoutRequest } from '@/services/auth.service';
import { useAuthStore } from '@/stores/auth.store';

const NAV: { label: string; to: string; icon: LucideIcon }[] = [
  { label: 'Overview', to: '/platform', icon: LayoutDashboard },
  { label: 'Companies', to: '/platform/companies', icon: Building2 },
  { label: 'Email sender', to: '/platform/email', icon: Mail },
];

function Brand() {
  return (
    <Link to="/platform" className="flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-900 text-white">
        <ShieldCheck className="h-[18px] w-[18px]" aria-hidden />
      </span>
      <span className="leading-tight">
        <span className="block text-[15px] font-semibold tracking-tight text-slate-900">SuperLink HRMS</span>
        <span className="block text-[11px] font-medium text-slate-500">Platform console</span>
      </span>
    </Link>
  );
}

/**
 * Layout for platform administrators. They manage companies only and never see
 * any company's HR data, so this has none of the HR menu.
 */
export function PlatformShell({ children }: { children: ReactNode }) {
  const user = useAuthStore((state) => state.user);
  const clear = useAuthStore((state) => state.clear);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);

  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMobileOpen(false);
  }

  const signOut = async () => {
    setSigningOut(true);
    try {
      await logoutRequest();
    } catch (error) {
      toast.error(toMessage(error));
    } finally {
      clear();
      setSigningOut(false);
      void navigate('/login', { replace: true });
    }
  };

  const iconButton = 'flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900';

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center gap-2 border-b border-slate-200/80 bg-white px-4 lg:px-6">
        <button type="button" className={cn(iconButton, '-ml-1 lg:hidden')} onClick={() => setMobileOpen(true)} aria-label="Open navigation">
          <Menu className="h-5 w-5" />
        </button>
        <Brand />
        <div className="ml-auto flex items-center gap-1">
          <span className="mr-2 hidden truncate text-sm text-slate-500 sm:block">{user?.email}</span>
          <Link to="/change-password" className={iconButton} aria-label="Change password" title="Change password">
            <KeyRound className="h-[18px] w-[18px]" />
          </Link>
          <button type="button" onClick={() => void signOut()} disabled={signingOut} className={cn(iconButton, 'hover:text-rose-600')} aria-label="Sign out" title="Sign out">
            <LogOut className="h-[18px] w-[18px]" />
          </button>
        </div>
      </header>

      {mobileOpen ? (
        <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden />
      ) : null}

      <aside
        className={cn(
          'fixed bottom-0 left-0 top-0 z-50 flex w-60 flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 lg:top-16 lg:z-30 lg:translate-x-0',
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
        aria-label="Platform navigation"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-4 lg:hidden">
          <Brand />
          <button type="button" className={iconButton} onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X className="h-5 w-5" />
          </button>
        </div>
        <nav className="flex-1 space-y-0.5 px-3 pt-5">
          {NAV.map((item) => {
            const active = pathname === item.to;
            return (
              <Link
                key={item.to}
                to={item.to}
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'flex h-9 items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors',
                  active ? 'bg-brand-50 font-semibold text-brand-700' : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900',
                )}
              >
                <item.icon className={cn('h-[18px] w-[18px]', active ? 'text-brand-600' : 'text-slate-400')} aria-hidden />
                {item.label}
              </Link>
            );
          })}
        </nav>
        <p className="border-t border-slate-100 px-5 py-4 text-[11px] leading-relaxed text-slate-400">
          Platform accounts manage companies only. They cannot open any company&apos;s employee, attendance, leave or payroll data.
        </p>
      </aside>

      <div className="pt-16 lg:pl-60">
        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-7">
          <div className="mx-auto w-full max-w-[1200px]">{children}</div>
        </main>
      </div>
    </div>
  );
}

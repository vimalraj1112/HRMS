import { ChevronDown, CircleHelp, KeyRound, LifeBuoy, LogOut, Menu, MonitorSmartphone, Search, Settings, UserRound, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { toast } from 'sonner';
import { Avatar } from '@/components/ui/Avatar';
import { CompanyLogo } from '@/components/ui/CompanyLogo';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { NotificationBell } from '@/components/layout/NotificationBell';
import { findNavItem, isGroup, visibleSections, type NavGroup, type NavItem } from '@/config/navigation';
import { toMessage } from '@/lib/api';
import { logoutAllRequest, logoutRequest } from '@/services/auth.service';
import { useAuthStore } from '@/stores/auth.store';
import { cn, initials } from '@/lib/utils';
import type { Role } from '@/types/api';

interface AppShellProps {
  children: ReactNode;
}

const IS_MAC = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);
const SETTINGS_ROLES: Role[] = ['SUPER_ADMIN', 'HR_ADMIN'];

function prettyRole(role: string | undefined): string {
  if (!role) return '';
  return role
    .split('_')
    .map((word) => (word === 'HR' ? word : word.charAt(0) + word.slice(1).toLowerCase()))
    .join(' ');
}

/** Up to two letters for a logo placeholder: "Acme Labs" -> "AL". */
function monogram(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((word) => word.charAt(0).toUpperCase())
    .join('');
  return letters || 'HR';
}

function Brand() {
  const companyName = useAuthStore((state) => state.user?.company?.name ?? null);
  return (
    <Link
      to="/dashboard"
      className="flex min-w-0 items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
      title={companyName ?? 'SuperLink HR'}
    >
      <CompanyLogo
        className="h-8 w-8 shrink-0"
        fallback={
          <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-600 text-[13px] font-bold tracking-tight text-white">
            {companyName ? monogram(companyName) : 'SL'}
          </span>
        }
      />
      {companyName ? (
        <span className="truncate text-[15px] font-semibold tracking-tight text-slate-900">{companyName}</span>
      ) : (
        <span className="text-[17px] font-semibold tracking-tight text-slate-900">
          SuperLink<span className="text-brand-600"> HR</span>
        </span>
      )}
    </Link>
  );
}

const linkBase =
  'relative flex h-9 w-full items-center gap-3 rounded-lg px-3 text-[13.5px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500';

function SidebarLink({ item, active }: { item: NavItem; active: boolean }) {
  return (
    <Link
      to={item.to}
      aria-current={active ? 'page' : undefined}
      className={cn(
        linkBase,
        active ? 'bg-brand-50 font-semibold text-brand-700' : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900',
      )}
    >
      {active ? <span className="absolute -left-3 inset-y-1.5 w-[3px] rounded-r-full bg-brand-600" aria-hidden /> : null}
      <item.icon className={cn('h-[18px] w-[18px] shrink-0', active ? 'text-brand-600' : 'text-slate-400')} aria-hidden />
      <span className="truncate">{item.label}</span>
    </Link>
  );
}

function SidebarGroup({
  group,
  open,
  currentPath,
  onToggle,
}: {
  group: NavGroup;
  open: boolean;
  currentPath: string | undefined;
  onToggle: () => void;
}) {
  const containsCurrent = group.children.some((child) => child.to === currentPath);
  return (
    <div>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={cn(
          linkBase,
          containsCurrent ? 'font-semibold text-slate-900' : 'font-medium text-slate-600 hover:bg-slate-50 hover:text-slate-900',
        )}
      >
        <group.icon className={cn('h-[18px] w-[18px] shrink-0', containsCurrent ? 'text-brand-600' : 'text-slate-400')} aria-hidden />
        <span className="flex-1 truncate text-left">{group.label}</span>
        <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition-transform duration-200', open && 'rotate-180')} aria-hidden />
      </button>
      {open ? (
        <ul className="relative ml-[21px] mt-0.5 space-y-0.5 border-l border-slate-200 py-0.5 pl-3 animate-fade-in">
          {group.children.map((child) => {
            const active = child.to === currentPath;
            return (
              <li key={child.to}>
                <Link
                  to={child.to}
                  aria-current={active ? 'page' : undefined}
                  className={cn(
                    'relative flex h-8 items-center rounded-md px-2.5 text-[13px] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500',
                    active ? 'bg-brand-50 font-semibold text-brand-700' : 'text-slate-500 hover:bg-slate-50 hover:text-slate-900',
                  )}
                >
                  {active ? <span className="absolute -left-[13px] inset-y-1 w-[2px] rounded-full bg-brand-600" aria-hidden /> : null}
                  <span className="truncate">{child.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}

export function AppShell({ children }: AppShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [signingOut, setSigningOut] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const user = useAuthStore((state) => state.user);
  const clear = useAuthStore((state) => state.clear);
  const navigate = useNavigate();
  const { pathname } = useLocation();
  const sections = visibleSections(user?.role);
  const current = findNavItem(user?.role, pathname);
  const [openGroups, setOpenGroups] = useState<Set<string>>(() => new Set(current?.group ? [current.group] : []));

  // After navigating: close overlays and make sure the current page's group is expanded.
  // (State is adjusted during render rather than in an effect.)
  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setMenuOpen(false);
    setMobileOpen(false);
    setPaletteOpen(false);
    if (current?.group && !openGroups.has(current.group)) setOpenGroups(new Set(openGroups).add(current.group));
  }

  // Global shortcut: Ctrl/⌘ + K opens the quick-jump palette.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((open) => !open);
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, []);

  // The account menu closes on outside click and on Escape.
  useEffect(() => {
    if (!menuOpen) return undefined;
    const onPointer = (event: MouseEvent) => {
      if (!menuRef.current?.contains(event.target as Node)) setMenuOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [menuOpen]);

  const toggleGroup = (label: string) =>
    setOpenGroups((previous) => {
      const next = new Set(previous);
      if (next.has(label)) next.delete(label);
      else next.add(label);
      return next;
    });

  const signOut = useCallback(
    async (everywhere: boolean) => {
      setSigningOut(true);
      try {
        await (everywhere ? logoutAllRequest() : logoutRequest());
        if (everywhere) toast.success('Signed out of all devices');
      } catch (error) {
        toast.error(toMessage(error));
      } finally {
        clear();
        setSigningOut(false);
        void navigate('/login', { replace: true });
      }
    },
    [clear, navigate],
  );

  const displayName = user?.employee ? `${user.employee.firstName} ${user.employee.lastName}` : (user?.email ?? 'User');
  const avatarFallback = initials(user?.employee?.firstName, user?.employee?.lastName);
  const iconButton =
    'flex h-9 w-9 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900';

  return (
    <div className="min-h-screen">
      {/* ── Top bar ───────────────────────────────────────── */}
      <header className="fixed inset-x-0 top-0 z-40 flex h-16 items-center border-b border-slate-200/80 bg-white print:hidden">
        <div className="flex h-full shrink-0 items-center gap-2 px-4 lg:w-64 lg:px-6">
          <button type="button" className={cn(iconButton, '-ml-1 lg:hidden')} onClick={() => setMobileOpen(true)} aria-label="Open navigation">
            <Menu className="h-5 w-5" />
          </button>
          <Brand />
        </div>

        <div className="flex flex-1 items-center gap-2 px-3 sm:px-6">
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="group hidden h-10 w-full max-w-sm items-center gap-2.5 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-400 transition-colors hover:border-slate-300 sm:flex"
            aria-label="Search pages and help"
          >
            <Search className="h-4 w-4 shrink-0" aria-hidden />
            <span className="flex-1 text-left">Search</span>
            <kbd className="rounded border border-slate-200 bg-slate-50 px-1.5 py-px font-sans text-[11px] font-medium text-slate-500">
              {IS_MAC ? '⌘' : 'Ctrl'} K
            </kbd>
          </button>

          <div className="ml-auto flex items-center gap-1">
            <button type="button" onClick={() => setPaletteOpen(true)} className={cn(iconButton, 'sm:hidden')} aria-label="Search">
              <Search className="h-[18px] w-[18px]" />
            </button>
            <Link to="/help" className={iconButton} aria-label="Help center" title="Help center">
              <CircleHelp className="h-[18px] w-[18px]" />
            </Link>
            <NotificationBell />
            {user?.role && SETTINGS_ROLES.includes(user.role) ? (
              <Link to="/settings" className={cn(iconButton, 'hidden sm:flex')} aria-label="Settings" title="Settings">
                <Settings className="h-[18px] w-[18px]" />
              </Link>
            ) : null}

            <div className="relative ml-2" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                aria-label="Account menu"
                aria-expanded={menuOpen}
                aria-haspopup="menu"
                className="flex items-center rounded-full ring-offset-2 transition-shadow hover:ring-2 hover:ring-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
              >
                <Avatar src={user?.employee?.profilePhotoUrl ?? null} fallback={avatarFallback} size="md" />
              </button>

              {menuOpen ? (
                <div role="menu" className="absolute right-0 z-50 mt-2 w-64 overflow-hidden rounded-xl border border-slate-200 bg-white shadow-pop animate-pop-in">
                  <div className="flex items-center gap-3 border-b border-slate-100 px-4 py-3">
                    <Avatar src={user?.employee?.profilePhotoUrl ?? null} fallback={avatarFallback} size="md" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">{displayName}</p>
                      <p className="truncate text-xs text-slate-500">{user?.email}</p>
                      <p className="mt-0.5 text-[11px] font-medium text-brand-700">{prettyRole(user?.role)}</p>
                    </div>
                  </div>
                  <div className="p-1.5">
                    <MenuLink to="/profile" icon={UserRound}>
                      My profile
                    </MenuLink>
                    <MenuLink to="/change-password" icon={KeyRound}>
                      Change password
                    </MenuLink>
                    <MenuLink to="/help" icon={LifeBuoy}>
                      Help center
                    </MenuLink>
                  </div>
                  <div className="border-t border-slate-100 p-1.5">
                    <MenuButton icon={LogOut} onClick={() => void signOut(false)} disabled={signingOut}>
                      {signingOut ? 'Signing out…' : 'Sign out'}
                    </MenuButton>
                    <MenuButton icon={MonitorSmartphone} onClick={() => void signOut(true)} disabled={signingOut} tone="danger">
                      Sign out of all devices
                    </MenuButton>
                  </div>
                </div>
              ) : null}
            </div>
          </div>
        </div>
      </header>

      {/* ── Sidebar ───────────────────────────────────────── */}
      {mobileOpen ? (
        <div className="fixed inset-0 z-40 bg-slate-900/40 backdrop-blur-[2px] animate-fade-in lg:hidden" onClick={() => setMobileOpen(false)} aria-hidden />
      ) : null}

      <aside
        className={cn(
          'fixed bottom-0 left-0 top-0 z-50 flex w-64 flex-col border-r border-slate-200/80 bg-white transition-transform duration-200 lg:top-16 lg:z-30 lg:translate-x-0 print:hidden',
          mobileOpen ? 'translate-x-0 shadow-2xl' : '-translate-x-full',
        )}
        aria-label="Main navigation"
      >
        <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-100 px-5 lg:hidden">
          <Brand />
          <button type="button" className={iconButton} onClick={() => setMobileOpen(false)} aria-label="Close navigation">
            <X className="h-5 w-5" />
          </button>
        </div>

        <nav className="scrollbar-thin flex-1 overflow-y-auto px-3 pb-6 pt-5">
          {sections.map((section) => (
            <div key={section.title} className="mb-5 last:mb-0">
              <p className="mb-1.5 px-3 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-400">{section.title}</p>
              <ul className="space-y-0.5">
                {section.entries.map((entry) => (
                  <li key={isGroup(entry) ? `group:${entry.label}` : entry.to}>
                    {isGroup(entry) ? (
                      <SidebarGroup
                        group={entry}
                        open={openGroups.has(entry.label)}
                        currentPath={current?.to}
                        onToggle={() => toggleGroup(entry.label)}
                      />
                    ) : (
                      <SidebarLink item={entry} active={current?.to === entry.to} />
                    )}
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </nav>

        <div className="shrink-0 border-t border-slate-100 p-3">
          <div className="flex items-center gap-3 rounded-xl bg-slate-50 px-3 py-2.5">
            <Avatar src={user?.employee?.profilePhotoUrl ?? null} fallback={avatarFallback} size="sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-semibold text-slate-900">{displayName}</p>
              <p className="truncate text-[11px] text-slate-500">{prettyRole(user?.role)}</p>
            </div>
            <button
              type="button"
              onClick={() => void signOut(false)}
              disabled={signingOut}
              className="rounded-md p-1.5 text-slate-400 transition-colors hover:bg-white hover:text-rose-600 disabled:opacity-50"
              aria-label="Sign out"
              title="Sign out"
            >
              <LogOut className="h-4 w-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ── Content ───────────────────────────────────────── */}
      <div className="pt-16 lg:pl-64 print:p-0">
        <main className="px-4 py-6 sm:px-6 lg:px-8 lg:py-7 print:p-0">
          <div className="mx-auto w-full max-w-[1400px]">{children}</div>
        </main>
      </div>

      {paletteOpen ? <CommandPalette onClose={() => setPaletteOpen(false)} role={user?.role} /> : null}
    </div>
  );
}

const menuItemClass =
  'flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-sm text-slate-700 transition-colors hover:bg-slate-50 hover:text-slate-900 disabled:opacity-50';

function MenuLink({ to, icon: Icon, children }: { to: string; icon: typeof UserRound; children: ReactNode }) {
  return (
    <Link to={to} role="menuitem" className={menuItemClass}>
      <Icon className="h-4 w-4 text-slate-400" aria-hidden />
      {children}
    </Link>
  );
}

function MenuButton({
  icon: Icon,
  children,
  onClick,
  disabled,
  tone,
}: {
  icon: typeof UserRound;
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  tone?: 'danger';
}) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      disabled={disabled}
      className={cn(menuItemClass, tone === 'danger' && 'text-rose-600 hover:bg-rose-50 hover:text-rose-700')}
    >
      <Icon className={cn('h-4 w-4', tone === 'danger' ? 'text-rose-400' : 'text-slate-400')} aria-hidden />
      {children}
    </button>
  );
}

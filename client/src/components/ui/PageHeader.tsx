import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { findNavItem } from '@/config/navigation';
import { cn } from '@/lib/utils';
import { useAuthStore } from '@/stores/auth.store';

export interface Breadcrumb {
  label: string;
  to?: string;
}

/** Home / Group / Page, derived from the menu so every page gets a consistent trail. */
function useAutoBreadcrumbs(title: string): Breadcrumb[] {
  const role = useAuthStore((state) => state.user?.role);
  const { pathname } = useLocation();
  const leaf = findNavItem(role, pathname);
  const trail: Breadcrumb[] = [{ label: 'Home', to: '/dashboard' }];
  if (pathname === '/dashboard') return trail.concat({ label: 'Overview' });
  if (leaf?.group && leaf.group !== leaf.label) trail.push({ label: leaf.group });
  if (leaf && leaf.to !== pathname) trail.push({ label: leaf.label, to: leaf.to });
  trail.push({ label: leaf && leaf.to === pathname ? leaf.label : title });
  return trail;
}

export function PageHeader({
  title,
  description,
  actions,
  breadcrumbs,
  className,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
  breadcrumbs?: Breadcrumb[];
  className?: string;
}) {
  const auto = useAutoBreadcrumbs(title);
  const trail = breadcrumbs && breadcrumbs.length > 0 ? breadcrumbs : auto;

  return (
    <div className={cn('mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between', className)}>
      <div className="min-w-0">
        <nav aria-label="Breadcrumb" className="mb-1.5 flex flex-wrap items-center gap-1.5 text-[13px] text-slate-400">
          {trail.map((crumb, index) => (
            <span key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
              {index > 0 ? <span className="text-slate-300">/</span> : null}
              {crumb.to && index < trail.length - 1 ? (
                <Link to={crumb.to} className="rounded transition-colors hover:text-brand-700">
                  {crumb.label}
                </Link>
              ) : (
                <span className={index === trail.length - 1 ? 'font-medium text-slate-700' : undefined}>{crumb.label}</span>
              )}
            </span>
          ))}
        </nav>
        <h1 className="truncate text-[22px] font-semibold tracking-tight text-slate-900">{title}</h1>
        {description ? <p className="mt-1 max-w-2xl text-sm text-slate-500">{description}</p> : null}
      </div>
      {actions ? <div className="flex shrink-0 flex-wrap items-center gap-2">{actions}</div> : null}
    </div>
  );
}

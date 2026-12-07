import { cva, type VariantProps } from 'class-variance-authority';
import type { HTMLAttributes, ReactNode } from 'react';
import { cn, humanize } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1.5 whitespace-nowrap rounded-md px-2 py-0.5 text-xs font-medium ring-1 ring-inset',
  {
    variants: {
      tone: {
        neutral: 'bg-slate-50 text-slate-600 ring-slate-500/15',
        success: 'bg-emerald-50 text-emerald-700 ring-emerald-600/20',
        warning: 'bg-amber-50 text-amber-800 ring-amber-600/25',
        danger: 'bg-rose-50 text-rose-700 ring-rose-600/20',
        info: 'bg-brand-50 text-brand-700 ring-brand-600/20',
        purple: 'bg-violet-50 text-violet-700 ring-violet-600/20',
      },
    },
    defaultVariants: { tone: 'neutral' },
  },
);

const DOT_BY_TONE: Record<NonNullable<BadgeProps['tone']>, string> = {
  neutral: 'bg-slate-400',
  success: 'bg-emerald-500',
  warning: 'bg-amber-500',
  danger: 'bg-rose-500',
  info: 'bg-brand-500',
  purple: 'bg-violet-500',
};

export interface BadgeProps extends HTMLAttributes<HTMLSpanElement>, VariantProps<typeof badgeVariants> {
  children: ReactNode;
  dot?: boolean;
}

export function Badge({ className, tone, dot = false, children, ...props }: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ tone }), className)} {...props}>
      {dot ? <span className={cn('h-1.5 w-1.5 rounded-full', DOT_BY_TONE[tone ?? 'neutral'])} aria-hidden /> : null}
      {children}
    </span>
  );
}

const TONE_BY_STATUS: Record<string, BadgeProps['tone']> = {
  ACTIVE: 'success',
  PRESENT: 'success',
  APPROVED: 'success',
  COMPLETED: 'success',
  OPEN: 'info',
  PENDING: 'warning',
  PENDING_VERIFICATION: 'warning',
  PENDING_APPROVAL: 'warning',
  ACCEPTED: 'success',
  REVOKED: 'neutral',
  SUBMITTED: 'info',
  SCHEDULED: 'info',
  DRAFT: 'neutral',
  INACTIVE: 'neutral',
  RESIGNED: 'neutral',
  CANCELLED: 'neutral',
  REJECTED: 'danger',
  ABSENT: 'danger',
  SUSPENDED: 'danger',
  TERMINATED: 'danger',
  LATE: 'warning',
  HALF_DAY: 'warning',
  ON_LEAVE: 'purple',
  HOLIDAY: 'info',
  WEEK_OFF: 'neutral',
  LOCKED: 'danger',
  PROCESSED: 'success',
  HIRED: 'success',
  WITHDRAWN: 'neutral',
};

export function StatusBadge({ status, label, className }: { status: string; label?: string; className?: string }) {
  return (
    <Badge tone={TONE_BY_STATUS[status] ?? 'neutral'} dot className={className}>
      {label ?? humanize(status)}
    </Badge>
  );
}

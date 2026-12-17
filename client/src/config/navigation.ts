import {
  Banknote,
  Building2,
  Bell,
  Briefcase,
  CalendarDays,
  ChartColumn,
  ClipboardList,
  Clock,
  FileText,
  FileUp,
  LayoutDashboard,
  LifeBuoy,
  MailPlus,
  Megaphone,
  Package,
  ScrollText,
  Settings,
  ShieldCheck,
  Target,
  UserRound,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { can } from '@/lib/permissions';
import type { Role } from '@/types/api';

/** A page in the menu. */
export interface NavItem {
  label: string;
  to: string;
  icon: LucideIcon;
  roles: Role[];
}

/** A module that expands to show its pages (e.g. Payroll ▾). */
export interface NavGroup {
  label: string;
  icon: LucideIcon;
  children: Omit<NavItem, 'icon'>[];
}

export type NavEntry = NavItem | NavGroup;

export interface NavSection {
  title: string;
  entries: NavEntry[];
}

export const ALL_ROLES: Role[] = [
  'SUPER_ADMIN',
  'HR_ADMIN',
  'HR_MANAGER',
  'MANAGER',
  'FINANCE',
  'RECRUITER',
  'EMPLOYEE',
];

const HR: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const PEOPLE_LEADS: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const TALENT: Role[] = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];
/** Can edit the company profile and logo (settings:manage). */
export const COMPANY_ADMINS: Role[] = ALL_ROLES.filter((role) => can(role, 'settings:manage'));
/** Can invite people to the company (employee:create). */
export const INVITERS: Role[] = ALL_ROLES.filter((role) => can(role, 'employee:create'));

export const isGroup = (entry: NavEntry): entry is NavGroup => 'children' in entry;

/**
 * Ordered by how often people need it: daily work first (General), then the
 * organisation-wide modules (Management), then administration and help (Support).
 * Inside a group, personal pages come before team/organisation pages.
 */
export const NAV_SECTIONS: NavSection[] = [
  {
    title: 'General',
    entries: [
      { label: 'Overview', to: '/dashboard', icon: LayoutDashboard, roles: ALL_ROLES },
      {
        label: 'Attendance',
        icon: Clock,
        children: [
          { label: 'My attendance', to: '/attendance/my', roles: ALL_ROLES },
          { label: 'My timesheet', to: '/timesheets/my', roles: ALL_ROLES },
          { label: 'Project timesheet', to: '/timesheets/projects', roles: ALL_ROLES },
          { label: 'Team attendance', to: '/attendance/team', roles: PEOPLE_LEADS },
          { label: 'All attendance', to: '/attendance', roles: HR },
          { label: 'Timesheets', to: '/timesheets', roles: [...PEOPLE_LEADS, 'FINANCE'] },
          { label: 'Corrections', to: '/attendance/requests', roles: PEOPLE_LEADS },
          { label: 'Shifts', to: '/shifts', roles: PEOPLE_LEADS },
        ],
      },
      {
        label: 'Leave',
        icon: CalendarDays,
        children: [
          { label: 'My leave', to: '/leaves/my', roles: ALL_ROLES },
          { label: 'Leave requests', to: '/leaves/requests', roles: PEOPLE_LEADS },
          { label: 'Leave balances', to: '/leaves/balances', roles: HR },
          { label: 'Leave types', to: '/leaves/types', roles: HR },
          { label: 'Holidays', to: '/holidays', roles: ALL_ROLES },
        ],
      },
      {
        label: 'Payroll',
        icon: Banknote,
        children: [
          { label: 'My payslips', to: '/payroll/payslips', roles: ALL_ROLES },
          { label: 'Payroll runs', to: '/payroll', roles: ['SUPER_ADMIN', 'FINANCE'] },
          { label: 'Salary structures', to: '/payroll/salary', roles: ['SUPER_ADMIN', 'FINANCE', 'HR_ADMIN'] },
        ],
      },
      { label: 'My profile', to: '/profile', icon: UserRound, roles: ALL_ROLES },
    ],
  },
  {
    title: 'Management',
    entries: [
      {
        label: 'Employees',
        icon: Users,
        children: [
          { label: 'Directory', to: '/employees', roles: PEOPLE_LEADS },
          { label: 'Org chart', to: '/org-chart', roles: PEOPLE_LEADS },
          { label: 'Departments', to: '/departments', roles: HR },
          { label: 'Projects', to: '/projects', roles: [...PEOPLE_LEADS, 'FINANCE'] },
          { label: 'Designations', to: '/designations', roles: HR },
        ],
      },
      {
        label: 'Recruitment',
        icon: Briefcase,
        children: [
          { label: 'Jobs', to: '/recruitment/jobs', roles: TALENT },
          { label: 'Candidates', to: '/recruitment/candidates', roles: TALENT },
          { label: 'Interviews', to: '/recruitment/interviews', roles: TALENT },
          { label: 'Offers', to: '/recruitment/offers', roles: ['SUPER_ADMIN', 'HR_ADMIN', 'RECRUITER'] },
        ],
      },
      {
        label: 'Performance',
        icon: Target,
        children: [
          { label: 'Goals', to: '/performance/goals', roles: ALL_ROLES },
          { label: 'Reviews', to: '/performance/reviews', roles: PEOPLE_LEADS },
        ],
      },
      { label: 'Onboarding & exit', to: '/checklists', icon: ClipboardList, roles: [...PEOPLE_LEADS, 'FINANCE'] },
      { label: 'Documents', to: '/documents', icon: FileText, roles: ALL_ROLES },
      {
        label: 'Assets',
        icon: Package,
        children: [
          { label: 'My assets', to: '/inventory/my', roles: ALL_ROLES },
          { label: 'Inventory', to: '/inventory', roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'] },
        ],
      },
      { label: 'Announcements', to: '/announcements', icon: Megaphone, roles: ALL_ROLES },
    ],
  },
  {
    title: 'Support',
    entries: [
      { label: 'Reports', to: '/reports', icon: ChartColumn, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'] },
      { label: 'Import data', to: '/imports', icon: FileUp, roles: ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE', 'RECRUITER'] },
      { label: 'Users & roles', to: '/users', icon: ShieldCheck, roles: HR },
      { label: 'Invitations', to: '/invitations', icon: MailPlus, roles: INVITERS },
      { label: 'Audit logs', to: '/audit-logs', icon: ScrollText, roles: ['SUPER_ADMIN'] },
      { label: 'Company profile', to: '/company', icon: Building2, roles: COMPANY_ADMINS },
      { label: 'Settings', to: '/settings', icon: Settings, roles: ['SUPER_ADMIN', 'HR_ADMIN'] },
      { label: 'Help center', to: '/help', icon: LifeBuoy, roles: ALL_ROLES },
    ],
  },
];

/**
 * The menu for one role. Groups keep only the pages the role can open; a group
 * left with a single page collapses into a plain link (named after the group).
 */
export function visibleSections(role: Role | undefined): NavSection[] {
  if (!role) return [];
  return NAV_SECTIONS.map((section) => ({
    title: section.title,
    entries: section.entries.flatMap<NavEntry>((entry) => {
      if (!isGroup(entry)) return entry.roles.includes(role) ? [entry] : [];
      const children = entry.children.filter((child) => child.roles.includes(role));
      if (children.length === 0) return [];
      if (children.length === 1) {
        const [only] = children;
        return only ? [{ ...only, label: entry.label, icon: entry.icon }] : [];
      }
      return [{ ...entry, children }];
    }),
  })).filter((section) => section.entries.length > 0);
}

export interface NavLeaf {
  section: string;
  group?: string;
  label: string;
  to: string;
  icon: LucideIcon;
}

/** Every page the role can open, flattened (used by search and breadcrumbs). */
export function navLeaves(role: Role | undefined): NavLeaf[] {
  return visibleSections(role).flatMap((section) =>
    section.entries.flatMap<NavLeaf>((entry) =>
      isGroup(entry)
        ? entry.children.map((child) => ({
            section: section.title,
            group: entry.label,
            label: child.label,
            to: child.to,
            icon: entry.icon,
          }))
        : [{ section: section.title, label: entry.label, to: entry.to, icon: entry.icon }],
    ),
  );
}

/**
 * The single page that best matches a pathname: an exact match, otherwise the
 * longest route that is a parent of it. Exactly one item is ever "current",
 * so /attendance/my never also lights up /attendance.
 */
export function findNavItem(role: Role | undefined, pathname: string): NavLeaf | null {
  let best: NavLeaf | null = null;
  for (const leaf of navLeaves(role)) {
    const matches = pathname === leaf.to || pathname.startsWith(`${leaf.to}/`);
    if (matches && (!best || leaf.to.length > best.to.length)) best = leaf;
  }
  return best;
}

export const BELL_ICON = Bell;

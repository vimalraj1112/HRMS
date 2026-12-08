import 'package:material_ui/material_ui.dart';

/// The web app's menu (`client/src/config/navigation.ts`), copied 1:1: same
/// sections, groups, labels, order, paths and roles. Pages the mobile app has
/// its own screen for open natively; the rest open a page that links to the web.
class NavItem {
  const NavItem(this.label, this.path, this.roles, {this.icon});

  final String label;
  final String path;
  final List<String> roles;
  final IconData? icon;
}

class NavGroup {
  const NavGroup(this.label, this.icon, this.children);

  final String label;
  final IconData icon;
  final List<NavItem> children;
}

/// Either a [NavItem] or a [NavGroup].
typedef NavEntry = Object;

class NavSection {
  const NavSection(this.title, this.entries);

  final String title;
  final List<NavEntry> entries;
}

const _all = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER', 'FINANCE', 'RECRUITER', 'EMPLOYEE'];
const _hr = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const _leads = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const _talent = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];

/// `COMPANY_ADMINS` (settings:manage) and `INVITERS` (employee:create) on the web.
const _companyAdmins = ['SUPER_ADMIN', 'HR_ADMIN'];
const _inviters = ['SUPER_ADMIN', 'HR_ADMIN', 'RECRUITER'];

const navSections = <NavSection>[
  NavSection('General', [
    NavItem('Overview', '/dashboard', _all, icon: Icons.space_dashboard_outlined),
    NavGroup('Attendance', Icons.schedule_outlined, [
      NavItem('My attendance', '/attendance/my', _all),
      NavItem('My timesheet', '/timesheets/my', _all),
      NavItem('Team attendance', '/attendance/team', _leads),
      NavItem('All attendance', '/attendance', _hr),
      NavItem('Timesheets', '/timesheets', [..._leads, 'FINANCE']),
      NavItem('Corrections', '/attendance/requests', _leads),
      NavItem('Shifts', '/shifts', _leads),
    ]),
    NavGroup('Leave', Icons.calendar_month_outlined, [
      NavItem('My leave', '/leaves/my', _all),
      NavItem('Leave requests', '/leaves/requests', _leads),
      NavItem('Leave balances', '/leaves/balances', _hr),
      NavItem('Leave types', '/leaves/types', _hr),
      NavItem('Holidays', '/holidays', _all),
    ]),
    NavGroup('Payroll', Icons.payments_outlined, [
      NavItem('My payslips', '/payroll/payslips', _all),
      NavItem('Payroll runs', '/payroll', ['SUPER_ADMIN', 'FINANCE']),
      NavItem('Salary structures', '/payroll/salary', ['SUPER_ADMIN', 'FINANCE', 'HR_ADMIN']),
    ]),
    NavItem('My profile', '/profile', _all, icon: Icons.person_outline_rounded),
  ]),
  NavSection('Management', [
    NavGroup('Employees', Icons.groups_outlined, [
      NavItem('Directory', '/employees', _leads),
      NavItem('Org chart', '/org-chart', _leads),
      NavItem('Departments', '/departments', _hr),
      NavItem('Designations', '/designations', _hr),
    ]),
    NavGroup('Recruitment', Icons.work_outline_rounded, [
      NavItem('Jobs', '/recruitment/jobs', _talent),
      NavItem('Candidates', '/recruitment/candidates', _talent),
      NavItem('Interviews', '/recruitment/interviews', _talent),
      NavItem('Offers', '/recruitment/offers', ['SUPER_ADMIN', 'HR_ADMIN', 'RECRUITER']),
    ]),
    NavGroup('Performance', Icons.track_changes_rounded, [
      NavItem('Goals', '/performance/goals', _all),
      NavItem('Reviews', '/performance/reviews', _leads),
    ]),
    NavItem('Onboarding & exit', '/checklists', [..._leads, 'FINANCE'], icon: Icons.assignment_outlined),
    NavItem('Documents', '/documents', _all, icon: Icons.description_outlined),
    NavGroup('Assets', Icons.inventory_2_outlined, [
      NavItem('My assets', '/inventory/my', _all),
      NavItem('Inventory', '/inventory', ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE']),
    ]),
    NavItem('Announcements', '/announcements', _all, icon: Icons.campaign_outlined),
  ]),
  NavSection('Support', [
    NavItem('Reports', '/reports', ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'FINANCE'], icon: Icons.bar_chart_rounded),
    NavItem('Import data', '/imports', ['SUPER_ADMIN', 'HR_ADMIN', 'FINANCE', 'RECRUITER'], icon: Icons.upload_file_outlined),
    NavItem('Users & roles', '/users', _hr, icon: Icons.verified_user_outlined),
    NavItem('Invitations', '/invitations', _inviters, icon: Icons.forward_to_inbox_outlined),
    NavItem('Audit logs', '/audit-logs', ['SUPER_ADMIN'], icon: Icons.history_edu_outlined),
    NavItem('Company profile', '/company', _companyAdmins, icon: Icons.apartment_outlined),
    NavItem('Settings', '/settings', ['SUPER_ADMIN', 'HR_ADMIN'], icon: Icons.settings_outlined),
    NavItem('Help center', '/help', _all, icon: Icons.support_outlined),
  ]),
];

/// The platform console's menu (web `PlatformShell`).
const platformSections = <NavSection>[
  NavSection('Platform', [
    NavItem('Overview', '/platform', ['*'], icon: Icons.space_dashboard_outlined),
    NavItem('Companies', '/platform/companies', ['*'], icon: Icons.apartment_outlined),
    NavItem('Email sender', '/platform/email', ['*'], icon: Icons.mail_outline_rounded),
  ]),
];

/// Pages that have a native screen in the app. Everything else in the menu
/// opens a page offering to continue in the web app.
const nativePaths = {
  '/dashboard',
  '/attendance/my',
  '/attendance/team',
  '/attendance',
  '/leaves/my',
  '/leaves/requests',
  '/holidays',
  '/payroll/payslips',
  '/profile',
  '/employees',
  '/announcements',
  '/platform',
  '/platform/companies',
};

bool _canSee(NavItem item, String role) => item.roles.contains('*') || item.roles.contains(role);

/// The menu for one role. Groups keep only pages the role can open; a group
/// left with one page becomes a plain link named after the group (as on the web).
List<NavSection> visibleSections(List<NavSection> sections, String role) {
  final result = <NavSection>[];
  for (final section in sections) {
    final entries = <NavEntry>[];
    for (final entry in section.entries) {
      if (entry is NavItem) {
        if (_canSee(entry, role)) entries.add(entry);
      } else if (entry is NavGroup) {
        final children = entry.children.where((child) => _canSee(child, role)).toList();
        if (children.length == 1) {
          entries.add(NavItem(entry.label, children.first.path, children.first.roles, icon: entry.icon));
        } else if (children.isNotEmpty) {
          entries.add(NavGroup(entry.label, entry.icon, children));
        }
      }
    }
    if (entries.isNotEmpty) result.add(NavSection(section.title, entries));
  }
  return result;
}

class NavLeaf {
  const NavLeaf({required this.label, required this.path, this.group});

  final String label;
  final String path;
  final String? group;
}

List<NavLeaf> navLeaves(List<NavSection> sections, String role) => [
  for (final section in visibleSections(sections, role))
    for (final entry in section.entries)
      if (entry is NavGroup)
        for (final child in entry.children) NavLeaf(label: child.label, path: child.path, group: entry.label)
      else if (entry is NavItem)
        NavLeaf(label: entry.label, path: entry.path),
];

/// The one menu page that best matches a path (exact, else the longest parent).
NavLeaf? findNavLeaf(List<NavSection> sections, String role, String path) {
  NavLeaf? best;
  for (final leaf in navLeaves(sections, role)) {
    final matches = path == leaf.path || path.startsWith('${leaf.path}/');
    if (matches && (best == null || leaf.path.length > best.path.length)) best = leaf;
  }
  return best;
}

/// Every menu page (any role), for building routes.
Iterable<NavItem> allNavItems(List<NavSection> sections) sync* {
  for (final section in sections) {
    for (final entry in section.entries) {
      if (entry is NavItem) yield entry;
      if (entry is NavGroup) yield* entry.children;
    }
  }
}

/// "HR_ADMIN" -> "HR Admin", as the web shows roles.
String prettyRole(String role) => role
    .split('_')
    .map((word) => word == 'HR' ? word : (word.isEmpty ? word : word[0] + word.substring(1).toLowerCase()))
    .join(' ');

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../features/announcements/presentation/announcements_screen.dart';
import '../../features/attendance/data/attendance_repository.dart';
import '../../features/attendance/presentation/attendance_screen.dart';
import '../../features/attendance/presentation/team_attendance_screen.dart';
import '../../features/auth/domain/auth_user.dart';
import '../../features/auth/presentation/login_screen.dart';
import '../../features/auth/presentation/password_screens.dart';
import '../../features/auth/presentation/session_controller.dart';
import '../../features/auth/presentation/splash_screen.dart';
import '../../features/dashboard/presentation/home_screen.dart';
import '../../features/employees/presentation/employee_detail_screen.dart';
import '../../features/employees/presentation/employee_form_screen.dart';
import '../../features/employees/presentation/employees_screen.dart';
import '../../features/leave/presentation/apply_leave_screen.dart';
import '../../features/leave/presentation/holidays_screen.dart';
import '../../features/leave/presentation/leave_screen.dart';
import '../../features/notifications/presentation/notifications_screen.dart';
import '../../features/payroll/presentation/payslips_screen.dart';
import '../../features/platform/presentation/platform_screens.dart';
import '../../features/profile/presentation/profile_screen.dart';
import 'app_shell.dart';
import 'navigation.dart';
import 'page.dart';

final _rootKey = GlobalKey<NavigatorState>(debugLabel: 'root');

const _publicPaths = {'/login', '/forgot-password', '/reset-password'};

/// Pages outside the menu that still need a permission (the server checks too).
bool _allowedExtra(AuthUser user, String location) {
  if (location.startsWith('/employees/new')) return user.can(Perm.employeeCreate);
  if (RegExp(r'^/employees/[^/]+/edit').hasMatch(location)) return user.can(Perm.employeeUpdate);
  if (location.startsWith('/leaves/apply')) return user.can(Perm.leaveApply);
  if (location.startsWith('/profile/edit')) return user.employee != null;
  return true;
}

/// The same role rules as the web menu: a menu page is open only to the roles listed for it.
bool _allowed(AuthUser user, String location) {
  final item = allNavItems(navSections).where((item) => item.path == location).firstOrNull;
  if (item != null) return item.roles.contains(user.role);
  final parent = findNavLeaf(navSections, user.role, location);
  final anyParent = allNavItems(navSections).any((item) => location.startsWith('${item.path}/'));
  if (anyParent && parent == null) return false;
  return _allowedExtra(user, location);
}

String? _redirect(SessionState session, GoRouterState state) {
  final location = state.matchedLocation;
  switch (session) {
    case SessionRestoring():
    case SessionUnavailable():
      return location == '/splash' ? null : '/splash';
    case SessionSignedOut():
      return _publicPaths.contains(location) ? null : '/login';
    case SessionSignedIn(:final user):
      if (user.mustChangePassword) return location == '/change-password' ? null : '/change-password';
      final home = user.isPlatformAdmin ? '/platform' : '/dashboard';
      if (location == '/splash' || location == '/' || _publicPaths.contains(location)) return home;
      if (location == '/change-password') return null;
      if (user.isPlatformAdmin) return location.startsWith('/platform') ? null : home;
      if (location.startsWith('/platform')) return home;
      return _allowed(user, location) ? null : home;
  }
}

class _SessionListenable extends ChangeNotifier {
  _SessionListenable(Ref ref) {
    ref.listen<SessionState>(sessionControllerProvider, (_, _) => notifyListeners());
  }
}

final appRouterProvider = Provider<GoRouter>((ref) {
  final refresh = _SessionListenable(ref);
  ref.onDispose(refresh.dispose);

  GoRoute page(String path, Widget Function(GoRouterState state) build, {List<RouteBase> routes = const []}) =>
      GoRoute(path: path, pageBuilder: (context, state) => NoTransitionPage(key: state.pageKey, child: build(state)), routes: routes);

  GoRoute detail(String path, Widget Function(GoRouterState state) build, {List<RouteBase> routes = const []}) =>
      GoRoute(path: path, builder: (context, state) => build(state), routes: routes);

  final companyRoutes = <RouteBase>[
    page('/dashboard', (_) => const HomeScreen()),
    page('/attendance/my', (_) => const AttendanceScreen()),
    page('/attendance/team', (_) => const TeamAttendanceScreen(scope: AttendanceScope.team)),
    page('/attendance', (_) => const TeamAttendanceScreen(scope: AttendanceScope.all)),
    page('/leaves/my', (_) => const MyLeavesScreen()),
    detail('/leaves/apply', (_) => const ApplyLeaveScreen()),
    page('/leaves/requests', (_) => const LeaveRequestsScreen()),
    page('/holidays', (_) => const HolidaysScreen()),
    page('/payroll/payslips', (_) => const PayslipsScreen(), routes: [detail(':id', (state) => PayslipDetailScreen(id: state.pathParameters['id']!))]),
    page('/profile', (_) => const ProfileScreen(), routes: [
      detail('edit', (_) => Consumer(builder: (context, ref, _) => EmployeeFormScreen(mode: EmployeeFormMode.self, id: ref.read(currentUserProvider)?.employee?.id))),
    ]),
    page('/employees', (_) => const EmployeesScreen(), routes: [
      detail('new', (_) => const EmployeeFormScreen(mode: EmployeeFormMode.create)),
      detail(':id', (state) => EmployeeDetailScreen(id: state.pathParameters['id']!), routes: [
        detail('edit', (state) => EmployeeFormScreen(mode: EmployeeFormMode.edit, id: state.pathParameters['id'])),
      ]),
    ]),
    page('/announcements', (_) => const AnnouncementsScreen(), routes: [detail(':id', (state) => AnnouncementDetailScreen(id: state.pathParameters['id']!))]),
    page('/notifications', (_) => const NotificationsScreen()),
    // Every other page in the web menu.
    for (final item in allNavItems(navSections))
      if (!nativePaths.contains(item.path)) page(item.path, (_) => WebOnlyPage(title: item.label, path: item.path)),
  ];

  final router = GoRouter(
    navigatorKey: _rootKey,
    initialLocation: '/splash',
    refreshListenable: refresh,
    redirect: (context, state) => _redirect(ref.read(sessionControllerProvider), state),
    routes: [
      GoRoute(path: '/splash', builder: (context, state) => const SplashScreen()),
      GoRoute(path: '/login', builder: (context, state) => const LoginScreen()),
      GoRoute(path: '/forgot-password', builder: (context, state) => ForgotPasswordScreen(initialEmail: state.extra is String ? state.extra! as String : null)),
      GoRoute(path: '/reset-password', builder: (context, state) => ResetPasswordScreen(token: state.uri.queryParameters['token'])),
      GoRoute(path: '/change-password', builder: (context, state) => const ChangePasswordScreen()),
      ShellRoute(
        builder: (context, state, child) => AppShell(location: state.uri.path, child: child),
        routes: companyRoutes,
      ),
      ShellRoute(
        builder: (context, state, child) => AppShell(location: state.uri.path, platform: true, child: child),
        routes: [
          page('/platform', (_) => const PlatformOverviewScreen()),
          page('/platform/companies', (_) => const PlatformCompaniesScreen()),
          page('/platform/email', (_) => const WebOnlyPage(title: 'Email sender', path: '/platform/email')),
        ],
      ),
    ],
    errorBuilder: (context, state) => Scaffold(appBar: AppBar(), body: const Center(child: Text('This page does not exist.'))),
  );
  ref.onDispose(router.dispose);
  return router;
});

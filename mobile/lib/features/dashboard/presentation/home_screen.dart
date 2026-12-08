import 'dart:math' as math;

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:flutter_svg/flutter_svg.dart';
import 'package:go_router/go_router.dart';
import 'package:intl/intl.dart' show DateFormat;
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../app/theme/app_colors.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../core/widgets/web_ui.dart';
import '../../attendance/data/attendance_repository.dart';
import '../../attendance/presentation/clock_card.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../../employees/data/employee_repository.dart';
import '../../leave/data/leave_repository.dart';
import '../../leave/domain/leave.dart';
import '../../notifications/data/notification_repository.dart';
import '../data/dashboard_repository.dart';

/// The web dashboard (`client/src/pages/dashboard/DashboardPage.tsx`), card for card.
const _hrReportRoles = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER'];
const _peopleRoles = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'MANAGER'];
const _talentRoles = ['SUPER_ADMIN', 'HR_ADMIN', 'HR_MANAGER', 'RECRUITER'];

String _plural(int count, String noun) => '$count $noun${count == 1 ? '' : 's'}';

class HomeScreen extends ConsumerWidget {
  const HomeScreen({super.key});

  Future<void> _refresh(WidgetRef ref) async {
    ref
      ..invalidate(dashboardProvider)
      ..invalidate(todayAttendanceProvider)
      ..invalidate(upcomingHolidaysProvider)
      ..invalidate(recentEmployeesProvider)
      ..invalidate(departmentReportProvider)
      ..invalidate(attendanceTrendProvider)
      ..invalidate(upcomingInterviewsProvider);
    await ref.read(unreadNotificationsProvider.notifier).refreshCount();
    await ref.read(dashboardProvider.future).then((_) {}, onError: (_) {});
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    if (user == null) return const SizedBox.shrink();
    final dashboard = ref.watch(dashboardProvider);
    final role = user.role;
    final canSeeReports = _hrReportRoles.contains(role);
    final canSeePeople = _peopleRoles.contains(role);

    final header = PageHeader(
      title: 'Dashboard',
      actions: [
        WebButton(label: 'Apply for leave', icon: Icons.event_available_outlined, variant: WebButtonVariant.secondary, onPressed: () => context.go('/leaves/my')),
        if (user.can(Perm.attendanceMark)) const ClockButton(),
      ],
    );

    final data = dashboard.value;
    if (data == null) {
      return WebPage(
        onRefresh: () => _refresh(ref),
        children: [
          header,
          if (dashboard.hasError)
            WebCard(child: ErrorState(error: dashboard.error, onRetry: () => ref.invalidate(dashboardProvider)))
          else ...[
            const Skeleton(height: 320, radius: 12),
            webGap,
            const Skeleton(height: 96, radius: 12),
            webGap,
            const Skeleton(height: 96, radius: 12),
          ],
        ],
      );
    }

    final isSelfOnly = role == 'EMPLOYEE';
    final tiles = isSelfOnly
        ? [
            _StatTile(value: '${data.pendingLeaveApprovals}', label: 'Leave awaiting approval', icon: Icons.pending_actions_outlined),
            _StatTile(value: '${data.approvedThisMonth}', label: 'Leave approved this month', icon: Icons.how_to_reg_outlined),
            _StatTile(value: '${data.upcomingLeave}', label: 'Upcoming leave', icon: Icons.flight_takeoff_rounded),
          ]
        : [
            _StatTile(
              value: '${data.present + data.late}',
              label: 'Present',
              hint: data.late > 0 ? 'Today · ${data.late} late' : 'Today',
              icon: Icons.how_to_reg_outlined,
            ),
            _StatTile(value: '${data.absent}', label: 'Absent', hint: 'Today', icon: Icons.person_off_outlined),
            _StatTile(value: '${data.onLeave}', label: 'On leave', hint: 'Today', icon: Icons.flight_takeoff_rounded),
          ];
    final showRecruitment = data.openJobs + data.candidates > 0;

    return WebPage(
      onRefresh: () => _refresh(ref),
      children: [
        header,
        _WelcomeCard(name: user.employee?.firstName, attention: _attentionFor(data, role)),
        webGap,
        for (final tile in tiles) ...[tile, webGap],
        if (canSeeReports) ...[
          _DepartmentBreakdown(total: data.headcountTotal),
          webGap,
          const _AttendanceTrend(),
          webGap,
        ],
        _UpcomingEvents(showInterviews: _talentRoles.contains(role)),
        webGap,
        if (!canSeeReports) ...[const _QuickActions(), webGap],
        if (canSeePeople) ...[const _RecentEmployees(), webGap],
        _Announcements(data: data),
        if (data.payrollNet != null) ...[webGap, _PayrollSummary(data: data, isOwn: !user.can('payroll:read'))],
        if (showRecruitment) ...[webGap, _RecruitmentSummary(data: data)],
      ],
    );
  }
}

// ───────────────────────────── Welcome ─────────────────────────────

class _Attention {
  const _Attention(this.message, this.path, this.cta);

  final String message;
  final String path;
  final String cta;
}

_Attention _attentionFor(DashboardData data, String role) {
  final people = _peopleRoles.contains(role);
  if (data.pendingLeaveApprovals > 0 && people) {
    return _Attention('You have ${_plural(data.pendingLeaveApprovals, 'leave request')} waiting for approval.', '/leaves/requests', 'Review it');
  }
  if (data.pendingCorrections > 0 && people) {
    final count = data.pendingCorrections;
    return _Attention('${_plural(count, 'attendance correction')} ${count == 1 ? 'is' : 'are'} waiting for your approval.', '/attendance/requests', 'Review it');
  }
  if (data.documentsPending > 0 && _hrReportRoles.contains(role)) {
    final count = data.documentsPending;
    return _Attention('${_plural(count, 'document')} ${count == 1 ? 'is' : 'are'} waiting for verification.', '/documents', 'Review it');
  }
  if (data.documentsExpiring > 0) {
    return _Attention('${_plural(data.documentsExpiring, 'document')} will expire within 30 days.', '/documents', 'View documents');
  }
  return const _Attention('You are all caught up. Your clock-in and hours worked are on My attendance.', '/attendance/my', 'Open my attendance');
}

/// The web's welcome illustration, same SVG with the theme colours filled in.
const _welcomeSvg = '''
<svg viewBox="0 0 240 150" xmlns="http://www.w3.org/2000/svg">
  <circle cx="120" cy="82" r="62" fill="#d2f0e1" />
  <circle cx="44" cy="34" r="12" fill="none" stroke="#6fcaa4" stroke-width="2" />
  <path d="M44 27v7l5 3" stroke="#37ae80" stroke-width="2" stroke-linecap="round" fill="none" />
  <path d="M198 26l14-6-5 14-3-5z" fill="none" stroke="#37ae80" stroke-width="2" stroke-linejoin="round" />
  <circle cx="206" cy="70" r="3" fill="#6fcaa4" />
  <circle cx="30" cy="96" r="3" fill="#6fcaa4" />
  <rect x="40" y="124" width="160" height="5" rx="2.5" fill="#334155" />
  <path d="M78 76h70a4 4 0 0 1 4 4v42H74V80a4 4 0 0 1 4-4z" fill="#1e293b" />
  <rect x="80" y="82" width="66" height="34" rx="2" fill="#ecf8f2" />
  <rect x="86" y="88" width="30" height="4" rx="2" fill="#6fcaa4" />
  <rect x="86" y="96" width="48" height="3" rx="1.5" fill="#a7e0c6" />
  <rect x="86" y="102" width="40" height="3" rx="1.5" fill="#a7e0c6" />
  <path d="M64 122h98l-6 4H70z" fill="#475569" />
  <g transform="translate(150 34)">
    <rect width="54" height="40" rx="7" fill="#ffffff" stroke="#a7e0c6" />
    <circle cx="15" cy="20" r="8" fill="#13976a" />
    <path d="M11 20l3 3 6-6" stroke="#ffffff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" fill="none" />
    <rect x="28" y="14" width="18" height="3" rx="1.5" fill="#cbd5e1" />
    <rect x="28" y="22" width="13" height="3" rx="1.5" fill="#e2e8f0" />
  </g>
  <g transform="translate(40 52)">
    <rect width="34" height="30" rx="5" fill="#ffffff" stroke="#a7e0c6" />
    <rect width="34" height="9" rx="4" fill="#13976a" />
    <circle cx="10" cy="18" r="2" fill="#6fcaa4" />
    <circle cx="17" cy="18" r="2" fill="#6fcaa4" />
    <circle cx="24" cy="18" r="2" fill="#13976a" />
    <circle cx="10" cy="24" r="2" fill="#a7e0c6" />
    <circle cx="17" cy="24" r="2" fill="#a7e0c6" />
  </g>
</svg>
''';

class _WelcomeCard extends StatelessWidget {
  const _WelcomeCard({required this.name, required this.attention});

  final String? name;
  final _Attention attention;

  @override
  Widget build(BuildContext context) {
    return WebCard(
      child: ClipRRect(
        borderRadius: BorderRadius.circular(12),
        child: Column(
          children: [
            Container(
              height: 160,
              padding: const EdgeInsets.fromLTRB(16, 16, 16, 0),
              decoration: const BoxDecoration(gradient: LinearGradient(begin: Alignment.topCenter, end: Alignment.bottomCenter, colors: [AppColors.brand50, AppColors.white])),
              child: SvgPicture.string(_welcomeSvg),
            ),
            Padding(
              padding: const EdgeInsets.fromLTRB(24, 8, 24, 24),
              child: Column(
                children: [
                  Text(
                    'HELLO ${(name ?? 'there').toUpperCase()}!',
                    style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, letterSpacing: 0.4, color: AppColors.slate900),
                  ),
                  const SizedBox(height: 8),
                  Text(
                    '${Fmt.greeting()}! ${attention.message}',
                    textAlign: TextAlign.center,
                    style: const TextStyle(fontSize: 13, height: 1.6, color: AppColors.slate500),
                  ),
                  const SizedBox(height: 20),
                  WebButton(label: attention.cta, onPressed: () => context.go(attention.path)),
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

// ───────────────────────────── Tiles and summaries ─────────────────────────────

class _StatTile extends StatelessWidget {
  const _StatTile({required this.value, required this.label, required this.icon, this.hint});

  final String value;
  final String label;
  final IconData icon;
  final String? hint;

  @override
  Widget build(BuildContext context) {
    return WebCard(
      padding: const EdgeInsets.all(20),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(value, style: const TextStyle(fontSize: 28, height: 1, fontWeight: FontWeight.w600, letterSpacing: -0.6, color: AppColors.slate900)),
                const SizedBox(height: 8),
                Text(label, style: const TextStyle(fontSize: 13, color: AppColors.slate500)),
                if (hint != null) ...[const SizedBox(height: 2), Text(hint!, style: const TextStyle(fontSize: 11, color: AppColors.slate400))],
              ],
            ),
          ),
          Container(
            width: 40,
            height: 40,
            decoration: BoxDecoration(color: AppColors.slate50, borderRadius: BorderRadius.circular(12), border: Border.all(color: const Color(0xB3E2E8F0))),
            child: Icon(icon, size: 20, color: AppColors.slate600),
          ),
        ],
      ),
    );
  }
}

class _PayrollSummary extends StatelessWidget {
  const _PayrollSummary({required this.data, required this.isOwn});

  final DashboardData data;
  final bool isOwn;

  @override
  Widget build(BuildContext context) {
    return WebCard(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(child: Text(isOwn ? 'Latest payslip' : 'Latest payroll run', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate600))),
              const Icon(Icons.payments_outlined, size: 20, color: AppColors.slate400),
            ],
          ),
          const SizedBox(height: 12),
          Text(Fmt.money(data.payrollNet), style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.5, color: AppColors.slate900)),
          const SizedBox(height: 8),
          Wrap(
            spacing: 8,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: [
              if (data.payrollMonth != null) Text(Fmt.monthYear(data.payrollMonth!, data.payrollYear!), style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
              if (data.payrollStatus != null) StatusBadge(data.payrollStatus!),
            ],
          ),
        ],
      ),
    );
  }
}

class _RecruitmentSummary extends StatelessWidget {
  const _RecruitmentSummary({required this.data});

  final DashboardData data;

  @override
  Widget build(BuildContext context) {
    return WebCard(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          const Row(
            children: [
              Expanded(child: Text('Recruitment', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate600))),
              Icon(Icons.work_outline_rounded, size: 20, color: AppColors.slate400),
            ],
          ),
          const SizedBox(height: 12),
          Text.rich(
            TextSpan(
              children: [
                TextSpan(text: '${data.openJobs} ', style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                TextSpan(text: 'open ${data.openJobs == 1 ? 'job' : 'jobs'}', style: const TextStyle(fontSize: 14, color: AppColors.slate500)),
              ],
            ),
          ),
          const SizedBox(height: 12),
          _SummaryRow('Candidates in pipeline', data.candidates),
        ],
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow(this.label, this.value);

  final String label;
  final int value;

  @override
  Widget build(BuildContext context) => Row(
    children: [
      Expanded(child: Text(label, style: const TextStyle(fontSize: 13, color: AppColors.slate500))),
      Text('$value', style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate900)),
    ],
  );
}

// ───────────────────────────── Departments and trend (HR) ─────────────────────────────

class _DepartmentBreakdown extends ConsumerWidget {
  const _DepartmentBreakdown({required this.total});

  final int total;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final rows = ref.watch(departmentReportProvider);
    return WebCard(
      child: Padding(
        padding: const EdgeInsets.all(20),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Total employees', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.slate900)),
            const Text('By department', style: TextStyle(fontSize: 13, color: AppColors.slate500)),
            const SizedBox(height: 16),
            Text('$total', style: const TextStyle(fontSize: 34, height: 1, fontWeight: FontWeight.w600, letterSpacing: -0.8, color: AppColors.slate900)),
            const SizedBox(height: 4),
            const Text('people on the payroll', style: TextStyle(fontSize: 13, color: AppColors.slate500)),
            const SizedBox(height: 16),
            rows.when(
              loading: () => const Column(children: [Skeleton(height: 28), SizedBox(height: 16), Skeleton(height: 28), SizedBox(height: 16), Skeleton(height: 28)]),
              error: (error, _) => ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(departmentReportProvider)),
              data: (items) {
                if (items.isEmpty) return const Text('No departments assigned yet.', style: TextStyle(fontSize: 14, color: AppColors.slate500));
                final max = items.map((row) => row.number('total')).fold<double>(1, math.max);
                return Column(
                  children: [
                    for (final row in items)
                      Padding(
                        padding: const EdgeInsets.only(bottom: 14),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: [
                            Row(
                              children: [
                                Expanded(child: Text(row.name, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: AppColors.slate700))),
                                Text(Fmt.days(row.number('total')), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                              ],
                            ),
                            const SizedBox(height: 6),
                            ClipRRect(
                              borderRadius: BorderRadius.circular(99),
                              child: LinearProgressIndicator(value: row.number('total') / max, minHeight: 6, color: AppColors.brand500, backgroundColor: AppColors.brand50),
                            ),
                          ],
                        ),
                      ),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}

const _presentColor = Color(0xFF13976A);
const _absentColor = Color(0xFFE5484D);

class _AttendanceTrend extends ConsumerWidget {
  const _AttendanceTrend();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final rows = ref.watch(attendanceTrendProvider);
    Widget legend(Color color, String label) => Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        Container(width: 8, height: 8, decoration: BoxDecoration(color: color, shape: BoxShape.circle)),
        const SizedBox(width: 6),
        Text(label, style: const TextStyle(fontSize: 13, color: AppColors.slate600)),
      ],
    );
    return WebCard(
      child: Padding(
        padding: const EdgeInsets.fromLTRB(20, 20, 20, 12),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Attendance trend', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.slate900)),
            const Text('Working days in the last 30 days', style: TextStyle(fontSize: 13, color: AppColors.slate500)),
            const SizedBox(height: 10),
            Wrap(spacing: 16, children: [legend(_presentColor, 'Present'), legend(_absentColor, 'Absent')]),
            const SizedBox(height: 12),
            rows.when(
              loading: () => const Skeleton(height: 200),
              error: (error, _) => ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(attendanceTrendProvider)),
              data: (items) => items.isEmpty
                  ? const Padding(
                      padding: EdgeInsets.symmetric(vertical: 24),
                      child: EmptyState(icon: Icons.show_chart_rounded, title: 'No attendance yet', message: 'Recorded attendance for the last 30 days will appear here.'),
                    )
                  : SizedBox(
                      height: 200,
                      child: CustomPaint(
                        size: Size.infinite,
                        painter: _TrendPainter(
                          present: [for (final row in items) row.number('present') + row.number('late') + row.number('halfDay')],
                          absent: [for (final row in items) row.number('absent')],
                          labels: [for (final row in items) DateFormat('d MMM').format(DateTime.tryParse('${row.name}T00:00:00Z') ?? DateTime.now())],
                        ),
                      ),
                    ),
            ),
          ],
        ),
      ),
    );
  }
}

/// A two-line chart in the style of the web's Recharts graph.
class _TrendPainter extends CustomPainter {
  _TrendPainter({required this.present, required this.absent, required this.labels});

  final List<double> present;
  final List<double> absent;
  final List<String> labels;

  @override
  void paint(Canvas canvas, Size size) {
    const left = 28.0;
    const bottom = 22.0;
    final chart = Rect.fromLTWH(left, 6, size.width - left - 8, size.height - bottom - 6);
    final maxValue = [...present, ...absent, 1.0].reduce(math.max);
    final top = (maxValue / 4).ceil() * 4.0;
    final grid = Paint()..color = AppColors.slate100;
    const tickStyle = TextStyle(fontSize: 11, color: AppColors.slate400, fontFamily: 'Inter');

    for (var i = 0; i <= 4; i++) {
      final y = chart.bottom - chart.height * i / 4;
      canvas.drawLine(Offset(chart.left, y), Offset(chart.right, y), grid);
      final tp = TextPainter(text: TextSpan(text: (top * i / 4).round().toString(), style: tickStyle), textDirection: TextDirection.ltr)..layout();
      tp.paint(canvas, Offset(left - tp.width - 6, y - tp.height / 2));
    }

    Offset point(int index, double value) {
      final x = present.length == 1 ? chart.center.dx : chart.left + chart.width * index / (present.length - 1);
      return Offset(x, chart.bottom - chart.height * (value / top));
    }

    void line(List<double> values, Color color) {
      final path = Path();
      for (var i = 0; i < values.length; i++) {
        final p = point(i, values[i]);
        if (i == 0) {
          path.moveTo(p.dx, p.dy);
        } else {
          final previous = point(i - 1, values[i - 1]);
          final midX = (previous.dx + p.dx) / 2;
          path.cubicTo(midX, previous.dy, midX, p.dy, p.dx, p.dy);
        }
      }
      canvas.drawPath(path, Paint()
        ..color = color
        ..style = PaintingStyle.stroke
        ..strokeWidth = 2
        ..strokeCap = StrokeCap.round);
    }

    line(present, _presentColor);
    line(absent, _absentColor);

    final step = math.max(1, (labels.length / 4).ceil());
    for (var i = 0; i < labels.length; i += step) {
      final tp = TextPainter(text: TextSpan(text: labels[i], style: tickStyle), textDirection: TextDirection.ltr)..layout();
      final x = point(i, 0).dx - tp.width / 2;
      tp.paint(canvas, Offset(x.clamp(0, size.width - tp.width), chart.bottom + 6));
    }
  }

  @override
  bool shouldRepaint(covariant _TrendPainter oldDelegate) => oldDelegate.present != present || oldDelegate.absent != absent;
}

// ───────────────────────────── Lists ─────────────────────────────

class _RecentEmployees extends ConsumerWidget {
  const _RecentEmployees();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final employees = ref.watch(recentEmployeesProvider);
    return WebCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          WebCardHeader(title: 'Employee status', description: 'Most recent joiners', action: WebLink('View all', chevron: true, onTap: () => context.go('/employees'))),
          employees.when(
            loading: () => const Padding(padding: EdgeInsets.all(20), child: Column(children: [Skeleton(height: 36), SizedBox(height: 12), Skeleton(height: 36)])),
            error: (error, _) => ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(recentEmployeesProvider)),
            data: (items) => items.isEmpty
                ? const Padding(padding: EdgeInsets.all(24), child: EmptyState(icon: Icons.groups_outlined, title: 'No employees yet', message: 'Employees you can see will be listed here.'))
                : Column(
                    children: [
                      for (var i = 0; i < items.length; i++)
                        InkWell(
                          onTap: () => context.go('/employees/${items[i].id}'),
                          child: Container(
                            padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 12),
                            decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: AppColors.slate100))),
                            child: Row(
                              children: [
                                PersonAvatar(firstName: items[i].firstName, lastName: items[i].lastName, photoUrl: items[i].profilePhotoUrl, size: 30),
                                const SizedBox(width: 10),
                                Expanded(
                                  child: Column(
                                    crossAxisAlignment: CrossAxisAlignment.start,
                                    children: [
                                      Text(items[i].fullName, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900)),
                                      Text(
                                        '${items[i].employeeCode} · ${items[i].designation?.name ?? '—'}',
                                        maxLines: 1,
                                        overflow: TextOverflow.ellipsis,
                                        style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                                      ),
                                    ],
                                  ),
                                ),
                                StatusBadge(items[i].status),
                                const SizedBox(width: 8),
                                const Icon(Icons.visibility_outlined, size: 16, color: AppColors.slate400),
                              ],
                            ),
                          ),
                        ),
                    ],
                  ),
          ),
        ],
      ),
    );
  }
}

class _UpcomingEvents extends ConsumerWidget {
  const _UpcomingEvents({required this.showInterviews});

  final bool showInterviews;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final holidays = ref.watch(upcomingHolidaysProvider);
    final interviews = showInterviews ? ref.watch(upcomingInterviewsProvider) : const AsyncValue<List<UpcomingInterview>>.data([]);
    final loading = holidays.isLoading || interviews.isLoading;
    final events = <(String, String, DateTime, bool, IconData, String)>[
      for (final holiday in holidays.value ?? const <Holiday>[])
        (holiday.name, '${Fmt.humanize(holiday.type)} holiday', holiday.date, false, Icons.calendar_month_outlined, '/holidays'),
      for (final interview in interviews.value ?? const <UpcomingInterview>[])
        ('Interview · ${interview.candidate}', interview.subtitle, interview.scheduledAt, true, Icons.videocam_outlined, '/recruitment/interviews'),
    ]..sort((a, b) => a.$3.compareTo(b.$3));

    return WebCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          WebCardHeader(title: 'Upcoming events', description: showInterviews ? 'Holidays and interviews' : 'Company holidays'),
          if (loading && events.isEmpty)
            const Padding(padding: EdgeInsets.all(20), child: Column(children: [Skeleton(height: 40), SizedBox(height: 12), Skeleton(height: 40)]))
          else if (events.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: EmptyState(icon: Icons.event_busy_outlined, title: 'Nothing scheduled', message: 'Upcoming holidays and interviews show up here.'),
            )
          else
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 4),
              child: Column(
                children: [
                  for (var i = 0; i < events.length && i < 5; i++)
                    InkWell(
                      onTap: () => context.go(events[i].$6),
                      borderRadius: BorderRadius.circular(8),
                      child: Container(
                        padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 12),
                        decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: AppColors.slate100))),
                        child: Row(
                          children: [
                            Container(
                              width: 36,
                              height: 36,
                              decoration: BoxDecoration(color: AppColors.slate50, borderRadius: BorderRadius.circular(8), border: Border.all(color: const Color(0xB3E2E8F0))),
                              child: Icon(events[i].$5, size: 16, color: AppColors.slate500),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(events[i].$1, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: AppColors.slate900)),
                                  Text(events[i].$2, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
                                ],
                              ),
                            ),
                            Column(
                              crossAxisAlignment: CrossAxisAlignment.end,
                              children: [
                                if (events[i].$4)
                                  Text(DateFormat('HH:mm').format(events[i].$3.toLocal()), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                                Text(
                                  events[i].$4 ? DateFormat('dd MMM').format(events[i].$3.toLocal()) : DateFormat('dd MMM').format(events[i].$3.toUtc()),
                                  style: TextStyle(fontSize: 12, color: events[i].$4 ? AppColors.slate500 : AppColors.slate700, fontWeight: events[i].$4 ? FontWeight.w400 : FontWeight.w500),
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _QuickActions extends StatelessWidget {
  const _QuickActions();

  static const _actions = [
    ('Clock in / out', '/attendance/my', Icons.schedule_rounded),
    ('Apply for leave', '/leaves/my', Icons.event_available_outlined),
    ('My payslips', '/payroll/payslips', Icons.receipt_long_outlined),
    ('Upload document', '/documents', Icons.upload_outlined),
  ];

  @override
  Widget build(BuildContext context) {
    return WebCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          const WebCardHeader(title: 'Quick actions', description: 'Common self-service tasks'),
          Padding(
            padding: const EdgeInsets.all(12),
            child: GridView.count(
              crossAxisCount: 2,
              shrinkWrap: true,
              physics: const NeverScrollableScrollPhysics(),
              mainAxisSpacing: 8,
              crossAxisSpacing: 8,
              childAspectRatio: 2.1,
              children: [
                for (final action in _actions)
                  Material(
                    color: AppColors.white,
                    shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: const BorderSide(color: AppColors.slate200)),
                    child: InkWell(
                      borderRadius: BorderRadius.circular(8),
                      onTap: () => context.go(action.$2),
                      child: Padding(
                        padding: const EdgeInsets.all(12),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          mainAxisAlignment: MainAxisAlignment.spaceBetween,
                          children: [
                            Icon(action.$3, size: 16, color: AppColors.brand600),
                            Text(action.$1, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate700)),
                          ],
                        ),
                      ),
                    ),
                  ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _Announcements extends StatelessWidget {
  const _Announcements({required this.data});

  final DashboardData data;

  @override
  Widget build(BuildContext context) {
    final unread = data.unreadAnnouncements;
    return WebCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          WebCardHeader(
            title: 'Announcements',
            description: unread > 0 ? _plural(unread, 'unread post') : 'Latest company news',
            action: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                if (unread > 0) ...[StatusBadge('INFO', label: '$unread new'), const SizedBox(width: 12)],
                WebLink('View all', onTap: () => context.go('/announcements')),
              ],
            ),
          ),
          if (data.latestAnnouncements.isEmpty)
            const Padding(
              padding: EdgeInsets.all(24),
              child: EmptyState(icon: Icons.campaign_outlined, title: 'No announcements', message: 'When HR publishes an update it will show up here.'),
            )
          else
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: 20),
              child: Column(
                children: [
                  for (var i = 0; i < data.latestAnnouncements.length && i < 4; i++)
                    InkWell(
                      onTap: () => context.go('/announcements/${data.latestAnnouncements[i].id}'),
                      child: Container(
                        padding: const EdgeInsets.symmetric(vertical: 14),
                        decoration: BoxDecoration(border: i == 0 ? null : const Border(top: BorderSide(color: AppColors.slate100))),
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            SizedBox(
                              width: 16,
                              child: Padding(
                                padding: const EdgeInsets.only(top: 4),
                                child: data.latestAnnouncements[i].isPinned
                                    ? const Icon(Icons.push_pin_outlined, size: 16, color: AppColors.brand600)
                                    : (!data.latestAnnouncements[i].isRead
                                          ? Container(width: 8, height: 8, decoration: const BoxDecoration(color: AppColors.brand500, shape: BoxShape.circle))
                                          : null),
                              ),
                            ),
                            const SizedBox(width: 12),
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(data.latestAnnouncements[i].title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: AppColors.slate900)),
                                  const SizedBox(height: 2),
                                  Text(data.latestAnnouncements[i].content, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: AppColors.slate500)),
                                ],
                              ),
                            ),
                            const SizedBox(width: 12),
                            Text(Fmt.instantDay(data.latestAnnouncements[i].publishedAt), style: const TextStyle(fontSize: 12, color: AppColors.slate400)),
                          ],
                        ),
                      ),
                    ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

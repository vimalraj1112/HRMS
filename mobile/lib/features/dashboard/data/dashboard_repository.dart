import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';

class DashboardAnnouncement {
  const DashboardAnnouncement({required this.id, required this.title, required this.content, required this.isPinned, required this.isRead, this.publishedAt});

  final String id;
  final String title;
  final String content;
  final bool isPinned;
  final bool isRead;
  final DateTime? publishedAt;

  factory DashboardAnnouncement.fromJson(Json json) => DashboardAnnouncement(
    id: asString(json['id']),
    title: asString(json['title']),
    content: asString(json['content']),
    isPinned: asBool(json['isPinned']),
    isRead: asBool(json['isRead']),
    publishedAt: asDateTime(json['publishedAt']),
  );
}

/// `GET /dashboard`. The server scopes every number to what this account may see.
class DashboardData {
  const DashboardData({
    required this.headcountTotal,
    required this.headcountActive,
    required this.newThisMonth,
    required this.present,
    required this.absent,
    required this.onLeave,
    required this.late,
    required this.attendanceTotal,
    required this.pendingLeaveApprovals,
    required this.approvedThisMonth,
    required this.upcomingLeave,
    required this.pendingCorrections,
    required this.documentsPending,
    required this.documentsExpiring,
    required this.unreadAnnouncements,
    required this.latestAnnouncements,
    required this.openJobs,
    required this.candidates,
    this.payrollMonth,
    this.payrollYear,
    this.payrollStatus,
    this.payrollNet,
  });

  final int headcountTotal;
  final int headcountActive;
  final int newThisMonth;
  final int present;
  final int absent;
  final int onLeave;
  final int late;
  final int attendanceTotal;
  final int pendingLeaveApprovals;
  final int approvedThisMonth;
  final int upcomingLeave;
  final int pendingCorrections;
  final int documentsPending;
  final int documentsExpiring;
  final int unreadAnnouncements;
  final List<DashboardAnnouncement> latestAnnouncements;
  final int openJobs;
  final int candidates;
  final int? payrollMonth;
  final int? payrollYear;
  final String? payrollStatus;

  /// Company total for finance roles, own net pay for everyone else.
  final double? payrollNet;

  factory DashboardData.fromJson(Json json) {
    final headcount = asJson(json['headcount']);
    final attendance = asJson(json['attendance']);
    final leave = asJson(json['leave']);
    final documents = asJson(json['documents']);
    final announcements = asJson(json['announcements']);
    final recruitment = asJson(json['recruitment']);
    final payroll = asJsonOrNull(json['payroll']);
    return DashboardData(
      headcountTotal: asInt(headcount['total']),
      headcountActive: asInt(headcount['active']),
      newThisMonth: asInt(headcount['newThisMonth']),
      present: asInt(attendance['present']),
      absent: asInt(attendance['absent']),
      onLeave: asInt(attendance['onLeave']),
      late: asInt(attendance['late']),
      attendanceTotal: asInt(attendance['total']),
      pendingLeaveApprovals: asInt(leave['pendingApprovals']),
      approvedThisMonth: asInt(leave['approvedThisMonth']),
      upcomingLeave: asInt(leave['upcoming']),
      pendingCorrections: asInt(asJsonOrNull(json['attendanceCorrections'])?['pending']),
      documentsPending: asInt(documents['pendingVerification']),
      documentsExpiring: asInt(documents['expiringSoon']),
      unreadAnnouncements: asInt(announcements['unread']),
      latestAnnouncements: asList(announcements['latest'], DashboardAnnouncement.fromJson),
      openJobs: asInt(recruitment['openJobs']),
      candidates: asInt(recruitment['candidatesInPipeline']),
      payrollMonth: payroll == null ? null : asInt(payroll['month']),
      payrollYear: payroll == null ? null : asInt(payroll['year']),
      payrollStatus: payroll == null ? null : asStringOrNull(payroll['status']),
      payrollNet: payroll == null ? null : asDoubleOrNull(payroll['totalNetSalary'] ?? payroll['netSalary']),
    );
  }
}

class DashboardRepository {
  DashboardRepository(this._api);

  final ApiClient _api;

  Future<DashboardData> load() => _api.get('/dashboard', parse: (data) => DashboardData.fromJson(asJson(data)));
}

final dashboardRepositoryProvider = Provider<DashboardRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return DashboardRepository(ref.watch(apiClientProvider));
});

final dashboardProvider = FutureProvider.autoDispose<DashboardData>((ref) => ref.watch(dashboardRepositoryProvider).load());

// ── Extra dashboard cards (same sources as the web dashboard) ──

class ReportRow {
  const ReportRow(this.values);

  final Json values;

  String get name => asString(values['name']);
  double number(String key) => asDouble(values[key]);
}

class UpcomingInterview {
  const UpcomingInterview({required this.id, required this.candidate, required this.subtitle, required this.scheduledAt});

  final String id;
  final String candidate;
  final String subtitle;
  final DateTime scheduledAt;

  factory UpcomingInterview.fromJson(Json json) {
    final candidate = asJson(json['candidate']);
    final job = asJsonOrNull(candidate['jobOpening']);
    return UpcomingInterview(
      id: asString(json['id']),
      candidate: '${asString(candidate['firstName'])} ${asString(candidate['lastName'])}'.trim(),
      subtitle: asStringOrNull(job?['title']) ?? 'Round ${asInt(json['round'], 1)}',
      scheduledAt: asDateTime(json['scheduledAt']) ?? DateTime.now(),
    );
  }
}

class DashboardExtrasRepository {
  DashboardExtrasRepository(this._api);

  final ApiClient _api;

  Future<List<ReportRow>> report(String name) => _api.get('/reports/$name', parse: (data) => asList(asJson(data)['rows'], ReportRow.new));

  Future<List<UpcomingInterview>> upcomingInterviews() async {
    final page = await _api.getPage(
      '/recruitment/interviews',
      query: {'status': 'SCHEDULED', 'limit': 10, 'sortBy': 'scheduledAt', 'sortOrder': 'asc'},
      item: UpcomingInterview.fromJson,
    );
    final now = DateTime.now();
    return page.items.where((interview) => !interview.scheduledAt.isBefore(now)).toList();
  }
}

final dashboardExtrasProvider = Provider<DashboardExtrasRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return DashboardExtrasRepository(ref.watch(apiClientProvider));
});

final departmentReportProvider = FutureProvider.autoDispose<List<ReportRow>>((ref) async {
  final rows = await ref.watch(dashboardExtrasProvider).report('overview');
  return rows.where((row) => row.values['section'] == 'Department' && row.number('total') > 0).toList()
    ..sort((a, b) => b.number('total').compareTo(a.number('total')));
});

final attendanceTrendProvider = FutureProvider.autoDispose<List<ReportRow>>((ref) async {
  final rows = await ref.watch(dashboardExtrasProvider).report('attendance');
  return rows.where((row) => row.number('present') + row.number('late') + row.number('halfDay') + row.number('absent') > 0).toList();
});

final upcomingInterviewsProvider = FutureProvider.autoDispose<List<UpcomingInterview>>((ref) => ref.watch(dashboardExtrasProvider).upcomingInterviews());

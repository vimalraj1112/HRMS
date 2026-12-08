import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';

/// A registered company, as the platform console sees it.
class PlatformCompany {
  const PlatformCompany({
    required this.id,
    required this.name,
    required this.email,
    required this.status,
    required this.userCount,
    required this.employeeCount,
    this.phone,
    this.address,
    this.logoUrl,
    this.statusReason,
    this.adminName,
    this.adminEmail,
    this.createdAt,
    this.approvedAt,
    this.emailVerifiedAt,
  });

  final String id;
  final String name;
  final String email;
  final String status;
  final int userCount;
  final int employeeCount;
  final String? phone;
  final String? address;
  final String? logoUrl;
  final String? statusReason;
  final String? adminName;
  final String? adminEmail;
  final DateTime? createdAt;
  final DateTime? approvedAt;
  final DateTime? emailVerifiedAt;

  /// Mirrors the server's allowed transitions; the server re-checks them.
  List<String> get allowedChanges => switch (status) {
    'PENDING_VERIFICATION' || 'PENDING_APPROVAL' => const ['ACTIVE', 'REJECTED'],
    'ACTIVE' => const ['SUSPENDED'],
    'SUSPENDED' || 'REJECTED' => const ['ACTIVE'],
    _ => const [],
  };

  factory PlatformCompany.fromJson(Json json) {
    final admin = asJsonOrNull(json['admin']);
    return PlatformCompany(
      id: asString(json['id']),
      name: asString(json['name']),
      email: asString(json['email']),
      status: asString(json['status']),
      userCount: asInt(json['userCount']),
      employeeCount: asInt(json['employeeCount']),
      phone: asStringOrNull(json['phone']),
      address: asStringOrNull(json['address']),
      logoUrl: asStringOrNull(json['logoUrl']),
      statusReason: asStringOrNull(json['statusReason']),
      adminName: asStringOrNull(admin?['name']),
      adminEmail: asStringOrNull(admin?['email']),
      createdAt: asDateTime(json['createdAt']),
      approvedAt: asDateTime(json['approvedAt']),
      emailVerifiedAt: asDateTime(json['emailVerifiedAt']),
    );
  }
}

class PlatformStats {
  const PlatformStats({
    required this.total,
    required this.active,
    required this.pendingApproval,
    required this.pendingVerification,
    required this.suspended,
    required this.rejected,
    required this.newLast30Days,
    required this.users,
    required this.employees,
  });

  final int total;
  final int active;
  final int pendingApproval;
  final int pendingVerification;
  final int suspended;
  final int rejected;
  final int newLast30Days;
  final int users;
  final int employees;

  factory PlatformStats.fromJson(Json json) {
    final companies = asJson(json['companies']);
    return PlatformStats(
      total: asInt(companies['total']),
      active: asInt(companies['active']),
      pendingApproval: asInt(companies['pendingApproval']),
      pendingVerification: asInt(companies['pendingVerification']),
      suspended: asInt(companies['suspended']),
      rejected: asInt(companies['rejected']),
      newLast30Days: asInt(companies['newLast30Days']),
      users: asInt(json['users']),
      employees: asInt(json['employees']),
    );
  }
}

class PlatformRepository {
  PlatformRepository(this._api);

  final ApiClient _api;

  Future<PlatformStats> stats() => _api.get('/platform/stats', parse: (data) => PlatformStats.fromJson(asJson(data)));

  Future<Paged<PlatformCompany>> companies({int page = 1, String? status, String? search}) =>
      _api.getPage('/platform/companies', query: {'page': page, 'limit': 20, 'status': status, 'search': search}, item: PlatformCompany.fromJson);

  Future<PlatformCompany> changeStatus(String id, String status, {String? reason}) => _api.patch(
    '/platform/companies/$id/status',
    body: {'status': status, if (reason != null && reason.trim().isNotEmpty) 'reason': reason.trim()},
    parse: (data) => PlatformCompany.fromJson(asJson(data)),
  );
}

final platformRepositoryProvider = Provider<PlatformRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return PlatformRepository(ref.watch(apiClientProvider));
});

final platformStatsProvider = FutureProvider.autoDispose<PlatformStats>((ref) => ref.watch(platformRepositoryProvider).stats());

class PlatformRevision extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

final platformRevisionProvider = NotifierProvider<PlatformRevision, int>(PlatformRevision.new);

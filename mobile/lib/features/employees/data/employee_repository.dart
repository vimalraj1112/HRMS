import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/json.dart';
import '../domain/employee.dart';

class EmployeeRepository {
  EmployeeRepository(this._api);

  final ApiClient _api;

  /// The server limits the list to the caller's scope (team or whole company).
  Future<Paged<EmployeeSummary>> list({int page = 1, String? search, String? status, String? departmentId}) => _api.getPage(
    '/employees',
    query: {'page': page, 'limit': 25, 'search': search, 'status': status, 'departmentId': departmentId, 'sortBy': 'firstName', 'sortOrder': 'asc'},
    item: EmployeeSummary.fromJson,
  );

  Future<EmployeeDetail> get(String id) => _api.get('/employees/$id', parse: (data) => EmployeeDetail.fromJson(asJson(data)));

  Future<EmployeeDetail> create(Map<String, Object?> body) => _api.post('/employees', body: body, parse: (data) => EmployeeDetail.fromJson(asJson(data)));

  Future<EmployeeDetail> update(String id, Map<String, Object?> body) =>
      _api.patch('/employees/$id', body: body, parse: (data) => EmployeeDetail.fromJson(asJson(data)));

  Future<void> changeStatus(String id, {required String status, DateTime? exitDate, String? reason}) => _api.patch<void>(
    '/employees/$id/status',
    body: {
      'status': status,
      if (exitDate != null) 'exitDate': Fmt.apiDate(exitDate),
      if (reason != null && reason.isNotEmpty) 'reason': reason,
    },
    parse: (_) {},
  );

  Future<List<OrgRef>> departments() async {
    final page = await _api.getPage('/departments', query: {'limit': 100, 'sortBy': 'name', 'sortOrder': 'asc'}, item: OrgRef.fromJson);
    return page.items;
  }

  Future<List<OrgRef>> designations() async {
    final page = await _api.getPage('/designations', query: {'limit': 100, 'sortBy': 'name', 'sortOrder': 'asc'}, item: OrgRef.fromJson);
    return page.items;
  }
}

final employeeRepositoryProvider = Provider<EmployeeRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return EmployeeRepository(ref.watch(apiClientProvider));
});

/// Most recent joiners (web dashboard "Employee status" card).
final recentEmployeesProvider = FutureProvider.autoDispose<List<EmployeeSummary>>((ref) async {
  ref.watch(sessionKeyProvider);
  final page = await ref.watch(apiClientProvider).getPage(
    '/employees',
    query: {'limit': 5, 'sortBy': 'joiningDate', 'sortOrder': 'desc'},
    item: EmployeeSummary.fromJson,
  );
  return page.items;
});

final employeeDetailProvider = FutureProvider.autoDispose.family<EmployeeDetail, String>((ref, id) => ref.watch(employeeRepositoryProvider).get(id));

final departmentsProvider = FutureProvider.autoDispose<List<OrgRef>>((ref) => ref.watch(employeeRepositoryProvider).departments());

final designationsProvider = FutureProvider.autoDispose<List<OrgRef>>((ref) => ref.watch(employeeRepositoryProvider).designations());

/// Bumped after an employee is added or changed so the directory reloads.
class EmployeeRevision extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

final employeeRevisionProvider = NotifierProvider<EmployeeRevision, int>(EmployeeRevision.new);

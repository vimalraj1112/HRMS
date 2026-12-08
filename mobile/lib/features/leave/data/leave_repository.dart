import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/json.dart';
import '../domain/leave.dart';

/// Leave days, sandwich rules, notice periods and approval routing are all
/// decided by the server; the app submits requests and shows the outcome.
class LeaveRepository {
  LeaveRepository(this._api);

  final ApiClient _api;

  Future<List<LeaveBalance>> myBalances({int? year}) =>
      _api.get('/leave-balances/me', query: {'year': year}, parse: (data) => asList(asJson(data)['items'], LeaveBalance.fromJson));

  Future<List<LeaveTypeRef>> activeTypes() async {
    final page = await _api.getPage('/leave-types', query: {'limit': 100}, item: LeaveTypeRef.fromJson);
    return page.items;
  }

  Future<Paged<LeaveRequest>> myRequests({int page = 1, String? status}) =>
      _api.getPage('/leaves/my', query: {'page': page, 'limit': 20, 'status': status}, item: LeaveRequest.fromJson);

  Future<Paged<LeaveRequest>> approvals({int page = 1, String? status}) =>
      _api.getPage('/leaves/approvals', query: {'page': page, 'limit': 20, 'status': status}, item: LeaveRequest.fromJson);

  /// Every request the caller may see (web "All requests" register).
  Future<Paged<LeaveRequest>> register({int page = 1, String? status}) =>
      _api.getPage('/leaves', query: {'page': page, 'limit': 20, 'status': status}, item: LeaveRequest.fromJson);

  Future<LeaveRequest> apply({required String leaveTypeId, required DateTime start, required DateTime end, required String reason, String? contact}) =>
      _api.post(
        '/leaves',
        body: {
          'leaveTypeId': leaveTypeId,
          'startDate': Fmt.apiDate(start),
          'endDate': Fmt.apiDate(end),
          'reason': reason,
          if (contact != null && contact.trim().isNotEmpty) 'contactDuringLeave': contact.trim(),
        },
        parse: (data) => LeaveRequest.fromJson(asJson(data)),
      );

  Future<LeaveRequest> decide(String id, {required bool approve, String? remark}) => _api.post(
    '/leaves/$id/decision',
    body: {'decision': approve ? 'APPROVE' : 'REJECT', if (remark != null && remark.isNotEmpty) 'remark': remark},
    parse: (data) => LeaveRequest.fromJson(asJson(data)),
  );

  Future<LeaveRequest> cancel(String id, String reason) =>
      _api.post('/leaves/$id/cancel', body: {'reason': reason}, parse: (data) => LeaveRequest.fromJson(asJson(data)));

  Future<Paged<Holiday>> holidays({int? year, DateTime? from, int page = 1, int limit = 100}) => _api.getPage(
    '/holidays',
    query: {'year': year, 'from': from == null ? null : Fmt.apiDate(from), 'page': page, 'limit': limit, 'sortBy': 'date', 'sortOrder': 'asc'},
    item: Holiday.fromJson,
  );
}

final leaveRepositoryProvider = Provider<LeaveRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return LeaveRepository(ref.watch(apiClientProvider));
});

final myLeaveBalancesProvider = FutureProvider.autoDispose<List<LeaveBalance>>((ref) => ref.watch(leaveRepositoryProvider).myBalances());

final leaveTypesProvider = FutureProvider.autoDispose<List<LeaveTypeRef>>((ref) => ref.watch(leaveRepositoryProvider).activeTypes());

final upcomingHolidaysProvider = FutureProvider.autoDispose<List<Holiday>>((ref) async {
  final page = await ref.watch(leaveRepositoryProvider).holidays(from: DateTime.now(), limit: 5);
  return page.items;
});

final holidaysForYearProvider = FutureProvider.autoDispose.family<List<Holiday>, int>((ref, year) async {
  final page = await ref.watch(leaveRepositoryProvider).holidays(year: year);
  return page.items;
});

/// Bumped after any leave change so every open leave list reloads.
class LeaveRevision extends Notifier<int> {
  @override
  int build() => 0;

  void bump() => state++;
}

final leaveRevisionProvider = NotifierProvider<LeaveRevision, int>(LeaveRevision.new);

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/format.dart';
import '../../../core/utils/json.dart';
import '../domain/attendance.dart';

enum AttendanceScope { my, team, all }

/// Attendance is decided by the server (late marks, half days, overtime).
/// The app only asks it to clock in or out and shows what it recorded.
class AttendanceRepository {
  AttendanceRepository(this._api);

  final ApiClient _api;

  Future<TodayAttendance> today() => _api.get('/attendance/my/today', parse: (data) => TodayAttendance.fromJson(asJson(data)));

  Future<AttendanceRecord> clockIn({String? workFrom}) =>
      _api.post('/attendance/clock-in', body: {'workFrom': ?workFrom}, parse: (data) => AttendanceRecord.fromJson(asJson(data)));

  Future<AttendanceRecord> clockOut() => _api.post('/attendance/clock-out', body: <String, Object?>{}, parse: (data) => AttendanceRecord.fromJson(asJson(data)));

  Future<Paged<AttendanceRecord>> list(
    AttendanceScope scope, {
    required DateTime from,
    required DateTime to,
    int page = 1,
    int limit = 100,
    String? status,
  }) {
    final path = switch (scope) {
      AttendanceScope.my => '/attendance/my',
      AttendanceScope.team => '/attendance/team',
      AttendanceScope.all => '/attendance',
    };
    return _api.getPage(
      path,
      query: {'from': Fmt.apiDate(from), 'to': Fmt.apiDate(to), 'page': page, 'limit': limit, 'status': status, 'sortBy': 'date', 'sortOrder': 'desc'},
      item: AttendanceRecord.fromJson,
    );
  }

  Future<CorrectionRequest> requestCorrection({required DateTime date, required String reason, String? checkIn, String? checkOut}) => _api.post(
    '/attendance-requests',
    body: {'date': Fmt.apiDate(date), 'reason': reason, 'checkIn': ?checkIn, 'checkOut': ?checkOut},
    parse: (data) => CorrectionRequest.fromJson(asJson(data)),
  );

  Future<Paged<CorrectionRequest>> myCorrections({int page = 1}) =>
      _api.getPage('/attendance-requests/my', query: {'page': page, 'limit': 20}, item: CorrectionRequest.fromJson);
}

final attendanceRepositoryProvider = Provider<AttendanceRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return AttendanceRepository(ref.watch(apiClientProvider));
});

final todayAttendanceProvider = FutureProvider.autoDispose<TodayAttendance>((ref) => ref.watch(attendanceRepositoryProvider).today());

/// A calendar month, as `(year, month)`.
typedef Month = ({int year, int month});

final myMonthAttendanceProvider = FutureProvider.autoDispose.family<List<AttendanceRecord>, Month>((ref, month) async {
  final from = DateTime(month.year, month.month);
  final to = DateTime(month.year, month.month + 1, 0);
  final page = await ref.watch(attendanceRepositoryProvider).list(AttendanceScope.my, from: from, to: to);
  return page.items;
});

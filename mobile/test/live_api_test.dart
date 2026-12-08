// End-to-end checks of the app's data layer against a running HRMS backend.
//
// These use the app's real ApiClient and repositories (no mocks) and need the
// local dev server with its seed data and the "Acme Labs" test company:
//
//   HRMS_API_URL=http://localhost:4000/api/v1 flutter test test/live_api_test.dart
//
// Without HRMS_API_URL the whole file is skipped, so normal `flutter test` runs
// stay self-contained.
@Tags(['live'])
library;

import 'dart:io';

import 'package:flutter_test/flutter_test.dart';
import 'package:superlink_hrms/core/api/api_client.dart';
import 'package:superlink_hrms/core/api/api_exception.dart';
import 'package:superlink_hrms/core/storage/session_store.dart';
import 'package:superlink_hrms/core/utils/json.dart';
import 'package:superlink_hrms/features/announcements/data/announcement_repository.dart';
import 'package:superlink_hrms/features/attendance/data/attendance_repository.dart';
import 'package:superlink_hrms/features/auth/data/auth_repository.dart';
import 'package:superlink_hrms/features/auth/domain/auth_user.dart';
import 'package:superlink_hrms/features/dashboard/data/dashboard_repository.dart';
import 'package:superlink_hrms/features/employees/data/employee_repository.dart';
import 'package:superlink_hrms/features/leave/data/leave_repository.dart';
import 'package:superlink_hrms/features/notifications/data/notification_repository.dart';
import 'package:superlink_hrms/features/payroll/data/payroll_repository.dart';
import 'package:superlink_hrms/features/platform/data/platform_repository.dart';
import 'package:superlink_hrms/features/profile/data/company_repository.dart';

final _baseUrl = Platform.environment['HRMS_API_URL'];

class Session {
  Session(this.client, this.user, this.store);

  final ApiClient client;
  final AuthUser user;
  final MemorySessionStore store;
}

Future<Session> signIn(String email, String password) async {
  final store = MemorySessionStore();
  final client = ApiClient(baseUrl: _baseUrl!, store: store);
  final user = AuthUser.fromJson(await client.signIn(email, password));
  return Session(client, user, store);
}

const superlinkAdmin = ('superadmin@superlink.local', 'ChangeMe@123');
const superlinkHr = ('hradmin@superlink.local', 'ChangeMe@123');
const superlinkEmployee = ('ananya@superlink.local', 'ChangeMe@123');
const superlinkManager = ('manager.eng@superlink.local', 'ChangeMe@123');
const acmeAdmin = ('priya@acme.test', 'Acme@1234');
const acmeEmployee = ('ravi@acme.test', 'Ravi@1234');
const platformAdmin = ('platform@superlink.local', 'Platform@123');

final _sessions = <String, Future<Session>>{};

/// One session per account for the whole run: the server allows only a few
/// sign-ins per IP address in 15 minutes.
Future<Session> as((String, String) account) => _sessions.putIfAbsent(account.$1, () => signIn(account.$1, account.$2));

/// The next weekday at least [days] ahead, as a local date.
DateTime weekdayAhead(int days) {
  var date = DateTime.now().add(Duration(days: days));
  while (date.weekday == DateTime.saturday || date.weekday == DateTime.sunday) {
    date = date.add(const Duration(days: 1));
  }
  return DateTime(date.year, date.month, date.day);
}

void main() {
  final skip = _baseUrl == null ? 'Set HRMS_API_URL to run the live API tests' : null;

  group('Authentication and session', skip: skip, () {
    test('sign-in returns the account with server permissions and stores the refresh token', () async {
      final session = await as(superlinkEmployee);
      expect(session.user.email, superlinkEmployee.$1);
      expect(session.user.company?.name, isNotEmpty);
      expect(session.user.can(Perm.leaveApply), isTrue);
      expect(session.user.can(Perm.employeeCreate), isFalse);
      expect(await session.store.readRefreshToken(), isNotNull, reason: 'refresh cookie must be captured from Set-Cookie');
    });

    test('wrong password gives the server message, not a crash', () async {
      final client = ApiClient(baseUrl: _baseUrl!, store: MemorySessionStore());
      await expectLater(
        client.signIn(superlinkEmployee.$1, 'Wrong@12345'),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', 401).having((e) => e.message, 'message', 'Invalid email or password')),
      );
    });

    test('session restores on a fresh client from the stored token (app restart)', () async {
      final first = await signIn(superlinkEmployee.$1, superlinkEmployee.$2);
      final restarted = ApiClient(baseUrl: _baseUrl!, store: first.store);
      final json = await restarted.restoreSession();
      expect(json, isNotNull);
      expect(AuthUser.fromJson(json!).email, superlinkEmployee.$1);
    });

    test('an expired access token is refreshed silently and the request succeeds', () async {
      final session = await as(superlinkEmployee);
      final before = await session.store.readRefreshToken();
      Json? refreshedUser;
      session.client.onUserRefreshed = (user) => refreshedUser = user;
      session.client.debugInvalidateAccessToken();
      final today = await AttendanceRepository(session.client).today();
      expect(today.policy.shiftName, isNotEmpty);
      expect(refreshedUser?['email'], superlinkEmployee.$1);
      expect(await session.store.readRefreshToken(), isNot(before), reason: 'refresh tokens rotate');
    });

    test('after sign-out the old refresh token no longer works', () async {
      final session = await signIn(superlinkEmployee.$1, superlinkEmployee.$2);
      final stored = MemorySessionStore();
      await stored.writeRefreshToken((await session.store.readRefreshToken())!);
      await session.client.signOut();
      expect(await session.store.readRefreshToken(), isNull);
      final other = ApiClient(baseUrl: _baseUrl!, store: stored);
      expect(await other.restoreSession(), isNull, reason: 'the server revoked the token');
      expect(await stored.readRefreshToken(), isNull, reason: 'a revoked token is forgotten');
    });

    test('password reset availability is readable while signed out', () async {
      final client = ApiClient(baseUrl: _baseUrl!, store: MemorySessionStore());
      expect(await AuthRepository(client).passwordResetAvailable(), isA<bool>());
    });
  });

  group('Multi-company isolation', skip: skip, () {
    test('each company sees only its own employees and company profile', () async {
      final superlink = await as(superlinkAdmin);
      final acme = await as(acmeAdmin);
      expect(superlink.user.company!.id, isNot(acme.user.company!.id));

      final superlinkPeople = await EmployeeRepository(superlink.client).list();
      final acmePeople = await EmployeeRepository(acme.client).list();
      expect(acmePeople.items, isNotEmpty);
      expect(superlinkPeople.items.map((e) => e.email).any((email) => email.endsWith('@acme.test')), isFalse);
      expect(acmePeople.items.map((e) => e.email).every((email) => email.endsWith('@acme.test')), isTrue);

      expect((await CompanyRepository(superlink.client).mine()).id, superlink.user.company!.id);
      expect((await CompanyRepository(acme.client).mine()).id, acme.user.company!.id);
    });

    test("a company admin cannot open another company's employee by id", () async {
      final superlink = await as(superlinkAdmin);
      final acme = await as(acmeAdmin);
      final superlinkEmployeeId = (await EmployeeRepository(superlink.client).list()).items.first.id;
      await expectLater(
        EmployeeRepository(acme.client).get(superlinkEmployeeId),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', anyOf(403, 404))),
      );
    });

    test('company users cannot reach the platform console, platform admins cannot reach company data', () async {
      final acme = await as(acmeAdmin);
      await expectLater(PlatformRepository(acme.client).stats(), throwsA(isA<ApiException>().having((e) => e.status, 'status', anyOf(401, 403))));

      final platform = await as(platformAdmin);
      expect(platform.user.isPlatformAdmin, isTrue);
      expect(platform.user.permissions, isEmpty);
      expect((await PlatformRepository(platform.client).stats()).total, greaterThanOrEqualTo(2));
      await expectLater(EmployeeRepository(platform.client).list(), throwsA(isA<ApiException>().having((e) => e.status, 'status', anyOf(401, 403))));
    });
  });

  group('Employee self-service', skip: skip, () {
    test('dashboard, balances, holidays, announcements and notifications load', () async {
      final session = await as(superlinkEmployee);
      final dashboard = await DashboardRepository(session.client).load();
      expect(dashboard.headcountTotal, greaterThanOrEqualTo(0));
      final balances = await LeaveRepository(session.client).myBalances();
      expect(balances, isNotEmpty);
      expect(balances.first.leaveType.name, isNotEmpty);
      await LeaveRepository(session.client).holidays(year: DateTime.now().year);
      await AnnouncementRepository(session.client).list();
      final notifications = NotificationRepository(session.client);
      expect(await notifications.unreadCount(), greaterThanOrEqualTo(0));
      await notifications.list();
    });

    test('own profile loads and the server allows editing contact details only', () async {
      final session = await as(superlinkEmployee);
      final employees = EmployeeRepository(session.client);
      final me = await employees.get(session.user.employee!.id);
      expect(me.email, superlinkEmployee.$1);

      final city = me.city ?? 'Bengaluru';
      await employees.update(me.id, {'city': city});
      expect((await employees.get(me.id)).city, city);

      await expectLater(
        employees.update(me.id, {'designationId': '00000000-0000-0000-0000-000000000000'}),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', anyOf(400, 403))),
      );
    });

    test('payslips: an employee only ever gets their own', () async {
      final session = await as(superlinkEmployee);
      final payroll = PayrollRepository(session.client);
      final mine = await payroll.myPayslips(employeeId: session.user.employee!.id);
      for (final slip in mine.items) {
        expect(slip.employeeCode, session.user.employee!.employeeCode);
      }
      if (mine.items.isNotEmpty) {
        final printable = await payroll.printable(mine.items.first.id);
        expect(printable.employeeCode, session.user.employee!.employeeCode);
      }

      // Asking for a colleague's payslips must not return them.
      final colleague = await as(superlinkManager);
      final theirs = await payroll.myPayslips(employeeId: colleague.user.employee!.id);
      expect(theirs.items.where((slip) => slip.employeeCode == colleague.user.employee!.employeeCode), isEmpty);
    });
  });

  group('Attendance (Acme test company)', skip: skip, () {
    test('clock in and out follow the server rules', () async {
      final session = await as(acmeEmployee);
      final attendance = AttendanceRepository(session.client);
      final today = await attendance.today();
      if (today.record == null && today.onLeave == null) {
        final record = await attendance.clockIn(workFrom: 'Office');
        expect(record.checkIn, isNotNull);
      }
      final after = await attendance.today();
      if (after.record?.checkIn != null && after.record?.checkOut == null) {
        final out = await attendance.clockOut();
        expect(out.checkOut, isNotNull);
        expect(out.totalMinutes, isNotNull);
      }
      // A second clock-in on the same day is refused with a readable message.
      await expectLater(attendance.clockIn(), throwsA(isA<ApiException>().having((e) => e.message, 'message', isNotEmpty)));
      final month = await attendance.list(AttendanceScope.my, from: DateTime(DateTime.now().year, DateTime.now().month), to: DateTime.now());
      expect(month.items, isNotEmpty);
    });

    test("a plain employee asking for everyone's attendance gets only their own", () async {
      final session = await as(acmeEmployee);
      final repository = AttendanceRepository(session.client);
      final all = await repository.list(AttendanceScope.all, from: DateTime.now().subtract(const Duration(days: 31)), to: DateTime.now());
      expect(all.items.every((record) => record.employee?.id == session.user.employee!.id), isTrue);
      await expectLater(
        repository.list(AttendanceScope.team, from: DateTime.now(), to: DateTime.now()),
        throwsA(isA<ApiException>().having((e) => e.status, 'status', 403)),
      );
    });
  });

  group('Leave apply, approve and cancel (SuperLink seed data)', skip: skip, () {
    test('employee applies, approvers decide, employee cancels', () async {
      final employee = await as(superlinkEmployee);
      final hr = await as(superlinkHr);
      final leave = LeaveRepository(employee.client);
      const reason = 'Mobile app end-to-end test';

      // Clear anything an earlier interrupted run left behind.
      for (final old in (await leave.myRequests()).items.where((r) => r.reason == reason && (r.status == 'PENDING' || r.status == 'APPROVED'))) {
        await leave.cancel(old.id, 'Cleanup');
      }

      final casual = (await leave.myBalances()).firstWhere((balance) => balance.leaveType.code == 'CL' && balance.available >= 1);
      final day = weekdayAhead(30);
      final request = await leave.apply(leaveTypeId: casual.leaveType.id, start: day, end: day, reason: reason);
      try {
        expect(request.status, 'PENDING');
        final hrLeave = LeaveRepository(hr.client);
        expect((await hrLeave.approvals(status: 'PENDING')).items.any((item) => item.id == request.id), isTrue);

        // A rejection needs a remark; the server says so.
        await expectLater(hrLeave.decide(request.id, approve: false), throwsA(isA<ApiException>().having((e) => e.status, 'status', 400)));

        // Manager stage, then HR's final approval (HR may act for the manager).
        var decided = await hrLeave.decide(request.id, approve: true, remark: 'OK from the mobile test');
        if (decided.status == 'PENDING') decided = await hrLeave.decide(request.id, approve: true);
        expect(decided.status, 'APPROVED');
        expect(decided.hrStage, 'APPROVED');
      } finally {
        final cancelled = await leave.cancel(request.id, 'Test finished');
        expect(cancelled.status, 'CANCELLED');
      }
    });
  });

  group('Employee management (Acme test company)', skip: skip, () {
    test('admin adds, edits and changes the status of an employee', () async {
      final admin = await as(acmeAdmin);
      final employees = EmployeeRepository(admin.client);
      final stamp = DateTime.now().millisecondsSinceEpoch;
      final created = await employees.create({
        'firstName': 'Mobile',
        'lastName': 'Tester',
        'email': 'mobile.$stamp@acme.test',
        'joiningDate': '2026-12-01',
        'employmentType': 'CONTRACT',
      });
      expect(created.employeeCode, isNotEmpty);

      await employees.update(created.id, {'phone': '+91 98765 43210', 'city': 'Chennai'});
      expect((await employees.get(created.id)).city, 'Chennai');

      await employees.changeStatus(created.id, status: 'RESIGNED', exitDate: DateTime(2026, 12, 31), reason: 'Mobile test cleanup');
      expect((await employees.get(created.id)).status, 'RESIGNED');

      expect((await employees.list(search: 'mobile.$stamp')).items.map((e) => e.id), contains(created.id));
      expect((await employees.list(search: 'mobile.$stamp', status: 'ACTIVE')).items.map((e) => e.id), isNot(contains(created.id)));
    });
  });
}

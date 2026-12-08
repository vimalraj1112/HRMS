import 'dart:convert';
import 'dart:typed_data';

import 'package:dio/dio.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:superlink_hrms/core/api/api_client.dart';
import 'package:superlink_hrms/core/api/api_exception.dart';
import 'package:superlink_hrms/core/storage/session_store.dart';
import 'package:superlink_hrms/core/utils/format.dart';
import 'package:superlink_hrms/core/utils/json.dart';
import 'package:superlink_hrms/features/attendance/domain/attendance.dart';
import 'package:superlink_hrms/features/auth/data/auth_repository.dart';
import 'package:superlink_hrms/features/auth/domain/auth_user.dart';
import 'package:superlink_hrms/features/notifications/data/notification_repository.dart';

/// Answers requests from a script, so the client's token handling can be tested offline.
class ScriptedAdapter implements HttpClientAdapter {
  ScriptedAdapter(this.handler);

  final ResponseBody Function(RequestOptions options) handler;
  final requests = <RequestOptions>[];

  @override
  Future<ResponseBody> fetch(RequestOptions options, Stream<Uint8List>? requestStream, Future<void>? cancelFuture) async {
    requests.add(options);
    return handler(options);
  }

  @override
  void close({bool force = false}) {}
}

ResponseBody json(int status, Object body, {List<String> cookies = const []}) => ResponseBody.fromString(
  jsonEncode(body),
  status,
  headers: {
    Headers.contentTypeHeader: [Headers.jsonContentType],
    if (cookies.isNotEmpty) 'set-cookie': cookies,
  },
);

Map<String, Object?> session(String token, {String role = 'EMPLOYEE'}) => {
  'success': true,
  'data': {
    'user': {
      'id': 'u1',
      'email': 'ravi@acme.test',
      'role': role,
      'mustChangePassword': false,
      'isPlatformAdmin': false,
      'company': {'id': 'c1', 'name': 'Acme Labs', 'slug': 'acme', 'logoUrl': null},
      'employee': null,
      'permissions': ['attendance:mark', 'leave:apply'],
    },
    'tokens': {'accessToken': token, 'expiresIn': 900},
  },
};

void main() {
  group('Fmt', () {
    test('calendar dates are read in UTC, never shifted by the phone time zone', () {
      expect(Fmt.day(DateTime.parse('2026-12-07T00:00:00.000Z')), '7 Dec 2026');
      expect(Fmt.dayRange(DateTime.parse('2026-12-04T00:00:00Z'), DateTime.parse('2026-12-06T00:00:00Z')), '4 Dec – 6 Dec 2026');
      expect(Fmt.dayRange(DateTime.parse('2026-12-04T00:00:00Z'), DateTime.parse('2026-12-04T00:00:00Z')), '4 Dec 2026');
    });

    test('attendance clock times show the office wall clock', () {
      expect(Fmt.wallTime(DateTime.parse('2026-12-07T09:41:00.000Z')), '09:41');
    });

    test('durations, days and money', () {
      expect(Fmt.duration(425), '7h 05m');
      expect(Fmt.duration(45), '45m');
      expect(Fmt.duration(-3), '0m');
      expect(Fmt.days(2.0), '2');
      expect(Fmt.days(1.5), '1.5');
      expect(Fmt.money(125000), '₹1,25,000.00');
      expect(Fmt.humanize('FULL_TIME'), 'Full time');
      expect(Fmt.initials('priya', 'sharma'), 'PS');
      expect(Fmt.apiDate(DateTime(2026, 3, 9)), '2026-03-09');
    });
  });

  group('JSON readers', () {
    test('tolerate strings, nulls and wrong types', () {
      expect(asDouble('12.5'), 12.5);
      expect(asDouble(null), 0);
      expect(asInt('7'), 7);
      expect(asInt(7.6), 8);
      expect(asBool('true'), isTrue);
      expect(asStringOrNull(''), isNull);
      expect(asList<int>('nope', (_) => 1), isEmpty);
    });

    test('today attendance parses the server payload', () {
      final today = TodayAttendance.fromJson({
        'date': '2026-12-07',
        'now': '2026-12-07T15:20:15.000Z',
        'policy': {'shiftName': 'General shift', 'officeStart': '09:30', 'officeEnd': '18:30', 'lateAfter': '09:45', 'halfDayMinutes': 240, 'expectedWorkMinutes': 480, 'overnight': false},
        'record': null,
        'carriedOver': false,
        'onLeave': null,
        'holiday': null,
        'isWeekend': false,
        'missedClockOut': '2026-12-04',
      });
      expect(Fmt.day(today.date), '7 Dec 2026');
      expect(Fmt.wallTime(today.now), '15:20');
      expect(today.policy.halfDayMinutes, 240);
      expect(Fmt.day(today.missedClockOut), '4 Dec 2026');
    });

    test('permissions come from the server, not from the role name', () {
      final user = AuthUser.fromJson(asJson(asJson(session('t')['data'])['user']));
      expect(user.can(Perm.leaveApply), isTrue);
      expect(user.can(Perm.employeeCreate), isFalse);
      expect(user.company?.name, 'Acme Labs');
    });
  });

  group('Validation', () {
    test('password rules match the server', () {
      expect(validateNewPassword('short'), isNotNull);
      expect(validateNewPassword('alllowercase1'), isNotNull);
      expect(validateNewPassword('NoNumbersHere'), isNotNull);
      expect(validateNewPassword('Good@Pass1'), isNull);
      expect(validateEmail('not-an-email'), isNotNull);
      expect(validateEmail('you@company.com'), isNull);
    });
  });

  group('Notification links', () {
    test('web links open the matching app screen', () {
      expect(appRouteForLink('/leaves/requests'), '/leaves/requests');
      expect(appRouteForLink('/payroll/payslips?month=3'), '/payroll/payslips');
      expect(appRouteForLink('/announcements/2b1c7a2e-1111-4a5b-9c0d-123456789abc'), '/announcements/2b1c7a2e-1111-4a5b-9c0d-123456789abc');
      expect(appRouteForLink('https://example.com'), isNull);
      expect(appRouteForLink(null), isNull);
    });
  });

  group('ApiClient', () {
    test('captures the refresh cookie at sign-in and never sends a company id', () async {
      final store = MemorySessionStore();
      final adapter = ScriptedAdapter((options) => json(200, session('access-1'), cookies: ['slhrms_rt=refresh-1; Path=/api/v1/auth; HttpOnly; SameSite=Lax']));
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: store, adapter: adapter);
      await client.signIn('ravi@acme.test', 'Ravi@1234');
      expect(await store.readRefreshToken(), 'refresh-1');
      final body = adapter.requests.single.data as Map;
      expect(body.keys, unorderedEquals(['email', 'password']));
    });

    test('a 401 refreshes once, retries the request, and rotates the stored token', () async {
      final store = MemorySessionStore();
      await store.writeRefreshToken('refresh-1');
      var refreshes = 0;
      final adapter = ScriptedAdapter((options) {
        if (options.path == '/auth/refresh') {
          refreshes++;
          expect(options.headers['Cookie'], 'slhrms_rt=refresh-1');
          return json(200, session('access-2'), cookies: ['slhrms_rt=refresh-2; Path=/api/v1/auth; HttpOnly']);
        }
        final auth = options.headers['Authorization'];
        if (auth == 'Bearer access-2') return json(200, {'success': true, 'data': {'ok': true}});
        return json(401, {'success': false, 'message': 'Token expired', 'errors': <Object>[]});
      });
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: store, adapter: adapter);
      client.debugInvalidateAccessToken();

      final results = await Future.wait([
        client.get('/dashboard', parse: (data) => asJson(data)['ok']),
        client.get('/attendance/my/today', parse: (data) => asJson(data)['ok']),
      ]);
      expect(results, [true, true]);
      expect(refreshes, 1, reason: 'concurrent 401s share one refresh');
      expect(await store.readRefreshToken(), 'refresh-2');
    });

    test('a rejected refresh token ends the session and forgets it', () async {
      final store = MemorySessionStore();
      await store.writeRefreshToken('revoked');
      var expired = false;
      final adapter = ScriptedAdapter((options) => json(401, {'success': false, 'message': 'Session expired', 'errors': <Object>[]}));
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: store, adapter: adapter)..onSessionExpired = () => expired = true;
      client.debugInvalidateAccessToken();
      await expectLater(client.get('/dashboard', parse: (data) => data), throwsA(isA<ApiException>().having((e) => e.status, 'status', 401)));
      expect(expired, isTrue);
      expect(await store.readRefreshToken(), isNull);
    });

    test('wrong current password (401 on an auth route) does not trigger a refresh', () async {
      final store = MemorySessionStore();
      await store.writeRefreshToken('refresh-1');
      final adapter = ScriptedAdapter((options) => json(401, {'success': false, 'message': 'Current password is incorrect', 'errors': <Object>[]}));
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: store, adapter: adapter);
      await expectLater(
        AuthRepository(client).changePassword(current: 'x', next: 'Good@Pass1'),
        throwsA(isA<ApiException>().having((e) => e.message, 'message', 'Current password is incorrect')),
      );
      expect(adapter.requests.where((r) => r.path == '/auth/refresh'), isEmpty);
      expect(await store.readRefreshToken(), 'refresh-1');
    });

    test('offline restore keeps the saved session so the user can retry', () async {
      final store = MemorySessionStore();
      await store.writeRefreshToken('refresh-1');
      final adapter = ScriptedAdapter((options) => throw DioException.connectionError(requestOptions: options, reason: 'offline'));
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: store, adapter: adapter);
      await expectLater(client.restoreSession(), throwsA(isA<ApiException>().having((e) => e.isNetworkError, 'network', isTrue)));
      expect(await store.readRefreshToken(), 'refresh-1');
    });

    test('validation errors keep their field messages', () async {
      final adapter = ScriptedAdapter(
        (options) => json(400, {
          'success': false,
          'message': 'Validation failed',
          'errors': [
            {'field': 'body.email', 'message': 'Another employee already uses this email address'},
          ],
        }),
      );
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1', store: MemorySessionStore(), adapter: adapter);
      try {
        await client.post('/employees', body: {'email': 'a@b.c'}, parse: (data) => data);
        fail('should throw');
      } on ApiException catch (error) {
        expect(error.fieldError('email'), 'Another employee already uses this email address');
      }
    });

    test('logo paths become absolute URLs on the configured server', () {
      final client = ApiClient(baseUrl: 'https://hrms.example/api/v1/', store: MemorySessionStore());
      expect(client.assetUrl('/branding/companies/c1/logo?v=2'), 'https://hrms.example/api/v1/branding/companies/c1/logo?v=2');
      expect(client.assetUrl(null), isNull);
    });
  });
}

import 'dart:async';

import 'package:dio/dio.dart';
import 'package:flutter/foundation.dart' show kIsWeb, visibleForTesting;

import '../storage/session_store.dart';
import '../utils/json.dart';
import 'api_exception.dart';
import 'paged.dart';

/// The single HTTP client for the HRMS API.
///
/// Authentication works exactly as it does for the web app, with one native
/// difference: the server issues its refresh token as an `httpOnly` cookie
/// (`slhrms_rt`). A browser keeps that cookie itself; here it is read from the
/// `Set-Cookie` header, kept in the device keystore and sent back as a
/// `Cookie` header on refresh and sign-out. The access token stays in memory.
///
/// The client never sends a company id. Which company's data a request sees
/// is decided by the server from the signed-in account alone.
class ApiClient {
  ApiClient({required String baseUrl, required SessionStore store, HttpClientAdapter? adapter})
    : _store = store, // ignore: prefer_initializing_formals
      _dio = Dio(_options(baseUrl)),
      _bare = Dio(_options(baseUrl)) {
    if (adapter != null) {
      _dio.httpClientAdapter = adapter;
      _bare.httpClientAdapter = adapter;
    }
    _dio.interceptors.add(InterceptorsWrapper(onRequest: _onRequest, onError: _onError));
  }

  static const refreshCookieName = 'slhrms_rt';

  final SessionStore _store;
  final Dio _dio;

  /// No interceptors: used for the refresh call itself so it can never recurse.
  final Dio _bare;

  String? _accessToken;
  Future<String?>? _refreshing;

  /// Called when the refresh token is rejected: the session is over.
  void Function()? onSessionExpired;

  /// Called with the account returned by every token refresh, so role or
  /// company changes made by an administrator show up without signing out.
  void Function(Json user)? onUserRefreshed;

  static BaseOptions _options(String baseUrl) => BaseOptions(
    baseUrl: baseUrl,
    connectTimeout: const Duration(seconds: 15),
    sendTimeout: const Duration(seconds: 30),
    receiveTimeout: const Duration(seconds: 30),
    headers: {'Accept': 'application/json', 'X-Client': 'superlink-hrms-mobile'},
  );

  String get baseUrl => _dio.options.baseUrl;

  set baseUrl(String value) {
    _dio.options.baseUrl = value;
    _bare.options.baseUrl = value;
  }

  bool get hasAccessToken => _accessToken != null;

  /// Replaces the access token with an invalid one, to test silent refresh.
  @visibleForTesting
  void debugInvalidateAccessToken() => _accessToken = 'expired.${DateTime.now().millisecondsSinceEpoch}';

  /// Full URL for a path the API returns relative to its prefix (e.g. a logo).
  String? assetUrl(String? path) {
    if (path == null || path.isEmpty) return null;
    if (path.startsWith('http://') || path.startsWith('https://')) return path;
    final base = baseUrl.endsWith('/') ? baseUrl.substring(0, baseUrl.length - 1) : baseUrl;
    return '$base${path.startsWith('/') ? path : '/$path'}';
  }

  // ───────────────────────────── Session ─────────────────────────────

  /// Signs in and returns the account (`data.user`).
  Future<Json> signIn(String email, String password) async {
    final response = await _call(() => _bare.post<Object?>('/auth/login', data: {'email': email, 'password': password}));
    return _acceptSession(response);
  }

  /// Resumes the session saved on this device. Returns null when there is none
  /// or the server no longer accepts it. Throws [ApiException] when the server
  /// cannot be reached, so the caller can offer a retry instead of signing out.
  Future<Json?> restoreSession() async {
    final stored = await _store.readRefreshToken();
    // In a browser the refresh cookie is kept (and hidden) by the browser itself,
    // so there is nothing stored here; the refresh call simply carries the cookie.
    if (stored == null && !kIsWeb) return null;
    try {
      final response = await _bare.post<Object?>(
        '/auth/refresh',
        options: Options(headers: {if (stored != null) 'Cookie': '$refreshCookieName=$stored'}),
      );
      return await _acceptSession(response);
    } on DioException catch (error) {
      final failure = ApiException.fromDio(error);
      if (failure.isNetworkError || failure.status >= 500) throw failure;
      await forgetSession();
      return null;
    }
  }

  /// Revokes the session on the server (best effort) and forgets it here.
  Future<void> signOut({bool everywhere = false}) async {
    final stored = await _store.readRefreshToken();
    final token = _accessToken;
    if (token != null) {
      try {
        await _bare.post<Object?>(
          everywhere ? '/auth/logout-all' : '/auth/logout',
          options: Options(
            headers: {'Authorization': 'Bearer $token', if (stored != null) 'Cookie': '$refreshCookieName=$stored'},
            sendTimeout: const Duration(seconds: 8),
            receiveTimeout: const Duration(seconds: 8),
          ),
        );
      } catch (_) {
        // Signing out must always succeed locally, even offline.
      }
    }
    await forgetSession();
  }

  /// Drops the tokens on this device without contacting the server.
  Future<void> forgetSession() async {
    _accessToken = null;
    await _store.clear();
  }

  Future<Json> _acceptSession(Response<Object?> response) async {
    final data = asJson(asJson(response.data)['data']);
    final accessToken = asStringOrNull(asJson(data['tokens'])['accessToken']);
    final user = asJsonOrNull(data['user']);
    if (accessToken == null || user == null) {
      throw const ApiException('The server sent an unexpected response. Please try again.');
    }
    _accessToken = accessToken;
    final refreshToken = _readRefreshCookie(response.headers);
    if (refreshToken != null) await _store.writeRefreshToken(refreshToken);
    return user;
  }

  static String? _readRefreshCookie(Headers headers) {
    for (final cookie in headers.map['set-cookie'] ?? const <String>[]) {
      final pair = cookie.split(';').first.trim();
      if (pair.startsWith('$refreshCookieName=')) {
        final value = pair.substring(refreshCookieName.length + 1);
        return value.isEmpty ? null : value;
      }
    }
    return null;
  }

  /// One refresh at a time: concurrent 401s all wait for the same attempt.
  Future<String?> _refreshAccessToken() {
    return _refreshing ??= _doRefresh().whenComplete(() => _refreshing = null);
  }

  Future<String?> _doRefresh() async {
    final hadSession = _accessToken != null;
    final user = await restoreSession();
    if (user == null) {
      _accessToken = null;
      if (hadSession) onSessionExpired?.call();
      return null;
    }
    onUserRefreshed?.call(user);
    return _accessToken;
  }

  // ───────────────────────────── Interceptors ─────────────────────────────

  void _onRequest(RequestOptions options, RequestInterceptorHandler handler) {
    final token = _accessToken;
    if (token != null) options.headers['Authorization'] = 'Bearer $token';
    handler.next(options);
  }

  /// Auth endpoints answer 401 for wrong credentials, so only `/auth/me`
  /// among them should trigger a refresh.
  static bool _canRefreshFor(String path) => !path.startsWith('/auth/') || path == '/auth/me';

  Future<void> _onError(DioException error, ErrorInterceptorHandler handler) async {
    final options = error.requestOptions;
    final shouldRefresh =
        error.response?.statusCode == 401 && options.extra['retried'] != true && _canRefreshFor(options.path) && options.data is! FormData;
    if (!shouldRefresh) return handler.next(error);

    try {
      final token = await _refreshAccessToken();
      if (token == null) return handler.next(error);
      options.extra['retried'] = true;
      options.headers['Authorization'] = 'Bearer $token';
      final retried = await _dio.fetch<Object?>(options);
      return handler.resolve(retried);
    } on ApiException catch (failure) {
      return handler.next(DioException(requestOptions: options, error: failure, type: DioExceptionType.connectionError));
    } on DioException catch (retryError) {
      return handler.next(retryError);
    }
  }

  // ───────────────────────────── Requests ─────────────────────────────

  static Map<String, dynamic>? _clean(Map<String, Object?>? query) {
    if (query == null) return null;
    final cleaned = <String, dynamic>{};
    query.forEach((key, value) {
      if (value == null) return;
      if (value is String && value.trim().isEmpty) return;
      cleaned[key] = value is DateTime ? value.toIso8601String() : value;
    });
    return cleaned;
  }

  Future<Response<Object?>> _call(Future<Response<Object?>> Function() send) async {
    try {
      return await send();
    } on DioException catch (error) {
      final inner = error.error;
      if (inner is ApiException) throw inner;
      throw ApiException.fromDio(error);
    }
  }

  /// `GET` returning the `data` field, parsed.
  Future<T> get<T>(String path, {Map<String, Object?>? query, required T Function(Object? data) parse}) async {
    final response = await _call(() => _dio.get<Object?>(path, queryParameters: _clean(query)));
    return parse(asJson(response.data)['data']);
  }

  /// `GET` of a paginated list.
  Future<Paged<T>> getPage<T>(String path, {Map<String, Object?>? query, required T Function(Json json) item}) async {
    final response = await _call(() => _dio.get<Object?>(path, queryParameters: _clean(query)));
    return Paged.fromEnvelope(asJson(response.data), item);
  }

  Future<T> post<T>(String path, {Object? body, Map<String, Object?>? query, required T Function(Object? data) parse}) async {
    final response = await _call(() => _dio.post<Object?>(path, data: body, queryParameters: _clean(query)));
    return parse(asJson(response.data)['data']);
  }

  Future<T> patch<T>(String path, {Object? body, required T Function(Object? data) parse}) async {
    final response = await _call(() => _dio.patch<Object?>(path, data: body));
    return parse(asJson(response.data)['data']);
  }

  Future<T> put<T>(String path, {Object? body, required T Function(Object? data) parse}) async {
    final response = await _call(() => _dio.put<Object?>(path, data: body));
    return parse(asJson(response.data)['data']);
  }

  Future<T> delete<T>(String path, {required T Function(Object? data) parse}) async {
    final response = await _call(() => _dio.delete<Object?>(path));
    return parse(asJson(response.data)['data']);
  }

  /// `POST` whose response body is not needed.
  Future<void> send(String path, {Object? body}) async {
    await _call(() => _dio.post<Object?>(path, data: body));
  }

  /// Downloads a file the API serves directly (e.g. an HR letter), authenticated.
  Future<List<int>> download(String path, {Map<String, Object?>? query}) async {
    final response = await _call(
      () => _dio.get<Object?>(path, queryParameters: _clean(query), options: Options(responseType: ResponseType.bytes)),
    );
    final data = response.data;
    return data is List<int> ? data : const <int>[];
  }
}

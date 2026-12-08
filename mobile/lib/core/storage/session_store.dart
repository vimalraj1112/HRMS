import 'package:flutter_secure_storage/flutter_secure_storage.dart';

/// Where the long-lived refresh token is kept between app launches.
///
/// The short-lived access token is never written to disk; it lives in memory
/// and is re-issued from the refresh token when the app starts.
abstract interface class SessionStore {
  Future<String?> readRefreshToken();
  Future<void> writeRefreshToken(String token);
  Future<void> clear();
}

/// Android Keystore / iOS Keychain backed storage.
class SecureSessionStore implements SessionStore {
  SecureSessionStore([FlutterSecureStorage? storage]) : _storage = storage ?? const FlutterSecureStorage();

  static const _refreshTokenKey = 'hrms.refresh_token';

  final FlutterSecureStorage _storage;

  @override
  Future<String?> readRefreshToken() async {
    try {
      return await _storage.read(key: _refreshTokenKey);
    } catch (_) {
      // A keystore that cannot be read (e.g. after a device restore) means signing in again.
      await clear();
      return null;
    }
  }

  @override
  Future<void> writeRefreshToken(String token) => _storage.write(key: _refreshTokenKey, value: token);

  @override
  Future<void> clear() async {
    try {
      await _storage.delete(key: _refreshTokenKey);
    } catch (_) {
      // Nothing more can be done; the server-side token is revoked on sign-out anyway.
    }
  }
}

/// For tests and tools that run outside a device.
class MemorySessionStore implements SessionStore {
  String? _token;

  @override
  Future<String?> readRefreshToken() async => _token;

  @override
  Future<void> writeRefreshToken(String token) async => _token = token;

  @override
  Future<void> clear() async => _token = null;
}

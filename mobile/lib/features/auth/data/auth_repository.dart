import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';

/// Password endpoints. Signing in and out lives in [ApiClient] because it owns the tokens.
class AuthRepository {
  AuthRepository(this._api);

  final ApiClient _api;

  Future<Json> me() => _api.get('/auth/me', parse: asJson);

  Future<void> changePassword({required String current, required String next}) => _api.send(
    '/auth/change-password',
    body: {'currentPassword': current, 'newPassword': next, 'confirmPassword': next},
  );

  /// Whether the company can send reset emails (otherwise HR resets passwords).
  Future<bool> passwordResetAvailable() => _api.get('/auth/password-reset/available', parse: (data) => asBool(asJson(data)['enabled']));

  Future<void> forgotPassword(String email) => _api.send('/auth/forgot-password', body: {'email': email});

  Future<void> resetPassword({required String token, required String password}) => _api.send(
    '/auth/reset-password',
    body: {'token': token, 'newPassword': password, 'confirmPassword': password},
  );
}

final authRepositoryProvider = Provider<AuthRepository>((ref) => AuthRepository(ref.watch(apiClientProvider)));

/// Same rules the server enforces, so problems show before submitting.
String? validateNewPassword(String? value) {
  final text = value ?? '';
  if (text.length < 8) return 'Use at least 8 characters';
  if (text.length > 128) return 'Use at most 128 characters';
  if (!RegExp('[a-z]').hasMatch(text)) return 'Include a lowercase letter';
  if (!RegExp('[A-Z]').hasMatch(text)) return 'Include an uppercase letter';
  if (!RegExp('[0-9]').hasMatch(text)) return 'Include a number';
  return null;
}

String? validateEmail(String? value) {
  final text = (value ?? '').trim();
  if (text.isEmpty) return 'Enter your email address';
  if (!RegExp(r'^[^@\s]+@[^@\s]+\.[^@\s]+$').hasMatch(text)) return 'Enter a valid email address';
  return null;
}

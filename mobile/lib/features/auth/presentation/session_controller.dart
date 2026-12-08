import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_exception.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';
import '../domain/auth_user.dart';

sealed class SessionState {
  const SessionState();
}

/// Checking the session saved on this device (app start).
class SessionRestoring extends SessionState {
  const SessionRestoring();
}

class SessionSignedOut extends SessionState {
  const SessionSignedOut({this.notice});

  /// Why the person was signed out, when it was not their choice.
  final String? notice;
}

class SessionSignedIn extends SessionState {
  const SessionSignedIn(this.user);

  final AuthUser user;
}

/// A saved session exists but the server could not be reached to resume it.
class SessionUnavailable extends SessionState {
  const SessionUnavailable(this.message);

  final String message;
}

class SessionController extends Notifier<SessionState> {
  @override
  SessionState build() {
    final api = ref.read(apiClientProvider);
    api.onSessionExpired = () => state = const SessionSignedOut(notice: 'Your session has ended. Please sign in again.');
    api.onUserRefreshed = _applyUser;
    unawaited(Future.microtask(restore));
    return const SessionRestoring();
  }

  void _applyUser(Json json) {
    if (state is! SessionSignedIn) return;
    state = SessionSignedIn(AuthUser.fromJson(json));
  }

  Future<void> restore() async {
    state = const SessionRestoring();
    try {
      final json = await ref.read(apiClientProvider).restoreSession();
      state = json == null ? const SessionSignedOut() : SessionSignedIn(AuthUser.fromJson(json));
    } on ApiException catch (error) {
      state = SessionUnavailable(error.message);
    }
  }

  /// Throws [ApiException] with the server's message when sign-in fails.
  Future<void> signIn(String email, String password) async {
    final json = await ref.read(apiClientProvider).signIn(email.trim().toLowerCase(), password);
    state = SessionSignedIn(AuthUser.fromJson(json));
  }

  Future<void> signOut({bool everywhere = false, String? notice}) async {
    await ref.read(apiClientProvider).signOut(everywhere: everywhere);
    state = SessionSignedOut(notice: notice);
  }

  /// The server ends every session when a password changes.
  Future<void> passwordChanged() async {
    await ref.read(apiClientProvider).forgetSession();
    state = const SessionSignedOut(notice: 'Password changed. Sign in with your new password.');
  }

  /// Re-reads the account (e.g. after the company profile changes).
  Future<void> reload() async {
    try {
      final json = await ref.read(apiClientProvider).get('/auth/me', parse: asJson);
      _applyUser(json);
    } on ApiException {
      // Keep the current copy; the next refresh brings the update.
    }
  }
}

final sessionControllerProvider = NotifierProvider<SessionController, SessionState>(SessionController.new);

/// The signed-in account, or null.
final currentUserProvider = Provider<AuthUser?>((ref) {
  final state = ref.watch(sessionControllerProvider);
  return state is SessionSignedIn ? state.user : null;
});

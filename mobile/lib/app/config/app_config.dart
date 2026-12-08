import 'package:flutter/foundation.dart';

/// Build-time configuration, set with `--dart-define` (see README).
///
/// No secrets live here: the app only needs to know where the API is.
abstract final class AppConfig {
  static const appName = 'SuperLink HRMS';

  /// API base URL including the `/api/v1` prefix.
  ///
  /// The default reaches a server running on the development machine from the
  /// Android emulator (10.0.2.2 is the host's loopback address). Release
  /// builds must pass the production HTTPS URL.
  static const apiUrl = String.fromEnvironment('API_URL', defaultValue: 'http://10.0.2.2:4000/api/v1');

  /// Public privacy policy page, linked from the sign-in and profile screens.
  static const privacyPolicyUrl = String.fromEnvironment('PRIVACY_POLICY_URL');

  /// The web app, for tasks the mobile app sends people to (password reset links, admin tools).
  static const webUrl = String.fromEnvironment('WEB_URL');

  /// Developers may point a debug build at another server from the sign-in
  /// screen. Release builds always use [apiUrl], so nobody can be tricked into
  /// sending their password to a different server.
  static bool get allowServerOverride => kDebugMode;

  static const appVersion = String.fromEnvironment('APP_VERSION', defaultValue: '1.0.0');
}

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:shared_preferences/shared_preferences.dart';

import '../app/config/app_config.dart';
import '../features/auth/presentation/session_controller.dart';
import 'api/api_client.dart';
import 'storage/session_store.dart';

/// Loaded in `main()` before the app starts, then injected with an override.
final sharedPreferencesProvider = Provider<SharedPreferences>(
  (ref) => throw UnimplementedError('sharedPreferencesProvider must be overridden in main()'),
);

final sessionStoreProvider = Provider<SessionStore>((ref) => SecureSessionStore());

/// The API base URL. Release builds always use the compiled-in URL; debug
/// builds may switch servers from the sign-in screen.
class ServerUrlController extends Notifier<String> {
  static const _key = 'debug.api_url';

  @override
  String build() {
    if (!AppConfig.allowServerOverride) return AppConfig.apiUrl;
    return ref.read(sharedPreferencesProvider).getString(_key) ?? AppConfig.apiUrl;
  }

  Future<void> set(String url) async {
    if (!AppConfig.allowServerOverride) return;
    final value = url.trim().replaceAll(RegExp(r'/+$'), '');
    final prefs = ref.read(sharedPreferencesProvider);
    if (value.isEmpty || value == AppConfig.apiUrl) {
      await prefs.remove(_key);
      state = AppConfig.apiUrl;
    } else {
      await prefs.setString(_key, value);
      state = value;
    }
  }
}

final serverUrlProvider = NotifierProvider<ServerUrlController, String>(ServerUrlController.new);

/// One client for the life of the app; its base URL follows [serverUrlProvider].
final apiClientProvider = Provider<ApiClient>((ref) {
  final client = ApiClient(baseUrl: ref.read(serverUrlProvider), store: ref.watch(sessionStoreProvider));
  ref.listen(serverUrlProvider, (_, next) => client.baseUrl = next);
  return client;
});

/// Changes whenever a different account signs in (or everyone signs out).
///
/// Every repository watches this, so all cached data is thrown away when the
/// account changes and nothing from one company can be shown to another.
final sessionKeyProvider = Provider<String?>((ref) {
  return ref.watch(sessionControllerProvider.select((state) => state is SessionSignedIn ? state.user.id : null));
});

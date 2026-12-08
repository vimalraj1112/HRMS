import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';

/// An in-app notification from `/notifications` (leave decisions, approvals
/// waiting, announcements...). These are the backend's own notifications; the
/// backend has no push (FCM) support, so the app checks for new ones while open.
class AppNotification {
  const AppNotification({required this.id, required this.type, required this.title, required this.message, required this.isRead, this.link, this.createdAt});

  final String id;
  final String type;
  final String title;
  final String message;
  final String? link;
  final bool isRead;
  final DateTime? createdAt;

  AppNotification copyWith({bool? isRead}) =>
      AppNotification(id: id, type: type, title: title, message: message, link: link, isRead: isRead ?? this.isRead, createdAt: createdAt);

  factory AppNotification.fromJson(Json json) => AppNotification(
    id: asString(json['id']),
    type: asString(json['type'], 'INFO'),
    title: asString(json['title']),
    message: asString(json['message']),
    link: asStringOrNull(json['link']),
    isRead: asBool(json['isRead']),
    createdAt: asDateTime(json['createdAt']),
  );
}

class NotificationRepository {
  NotificationRepository(this._api);

  final ApiClient _api;

  Future<Paged<AppNotification>> list({int page = 1, bool unreadOnly = false}) => _api.getPage(
    '/notifications',
    query: {'page': page, 'limit': 25, if (unreadOnly) 'unreadOnly': true},
    item: AppNotification.fromJson,
  );

  Future<int> unreadCount() => _api.get('/notifications/unread-count', parse: (data) => asInt(asJson(data)['unreadCount']));

  Future<AppNotification> markRead(String id) => _api.patch('/notifications/$id/read', parse: (data) => AppNotification.fromJson(asJson(data)));

  Future<int> markAllRead() => _api.post('/notifications/read-all', parse: (data) => asInt(asJson(data)['updated']));
}

final notificationRepositoryProvider = Provider<NotificationRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return NotificationRepository(ref.watch(apiClientProvider));
});

/// Unread count for the bell and tab badge, refreshed every minute while signed in.
class UnreadNotifications extends AsyncNotifier<int> {
  Timer? _timer;

  @override
  Future<int> build() async {
    final repository = ref.watch(notificationRepositoryProvider);
    if (ref.watch(sessionKeyProvider) == null) return 0;
    _timer?.cancel();
    _timer = Timer.periodic(const Duration(seconds: 60), (_) => refreshCount());
    ref.onDispose(() => _timer?.cancel());
    return repository.unreadCount();
  }

  Future<void> refreshCount() async {
    try {
      state = AsyncData(await ref.read(notificationRepositoryProvider).unreadCount());
    } catch (_) {
      // Keep the last count; the next tick tries again.
    }
  }

  void setCount(int value) => state = AsyncData(value < 0 ? 0 : value);
}

final unreadNotificationsProvider = AsyncNotifierProvider<UnreadNotifications, int>(UnreadNotifications.new, retry: (_, _) => null);

/// Turns a web app link from a notification into the matching app page.
/// The app uses the web's paths, so most links open as they are.
String? appRouteForLink(String? link) {
  if (link == null || link.isEmpty) return null;
  final uri = Uri.tryParse(link);
  final path = uri?.path ?? link;
  if (!path.startsWith('/')) return null;
  return path;
}

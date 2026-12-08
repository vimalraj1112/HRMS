import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';
import '../../dashboard/data/dashboard_repository.dart';

class Announcement {
  const Announcement({required this.id, required this.title, required this.content, required this.audience, required this.isPinned, required this.isRead, this.publishedAt, this.expiresAt, this.author});

  final String id;
  final String title;
  final String content;
  final String audience;
  final bool isPinned;
  final bool isRead;
  final DateTime? publishedAt;
  final DateTime? expiresAt;
  final String? author;

  Announcement copyWith({bool? isRead}) => Announcement(
    id: id,
    title: title,
    content: content,
    audience: audience,
    isPinned: isPinned,
    isRead: isRead ?? this.isRead,
    publishedAt: publishedAt,
    expiresAt: expiresAt,
    author: author,
  );

  factory Announcement.fromJson(Json json) => Announcement(
    id: asString(json['id']),
    title: asString(json['title']),
    content: asString(json['content']),
    audience: asString(json['audience'], 'ALL'),
    isPinned: asBool(json['isPinned']),
    isRead: asBool(json['isRead'], true),
    publishedAt: asDateTime(json['publishedAt']),
    expiresAt: asDateTime(json['expiresAt']),
    author: asStringOrNull(asJsonOrNull(json['createdBy'])?['email']),
  );
}

class AnnouncementRepository {
  AnnouncementRepository(this._api);

  final ApiClient _api;

  Future<Paged<Announcement>> list({int page = 1}) => _api.getPage('/announcements', query: {'page': page, 'limit': 20}, item: Announcement.fromJson);

  Future<Announcement> get(String id) => _api.get('/announcements/$id', parse: (data) => Announcement.fromJson(asJson(data)));

  Future<void> markRead(String id) => _api.send('/announcements/$id/read');
}

final announcementRepositoryProvider = Provider<AnnouncementRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return AnnouncementRepository(ref.watch(apiClientProvider));
});

final announcementProvider = FutureProvider.autoDispose.family<Announcement, String>((ref, id) async {
  final repository = ref.watch(announcementRepositoryProvider);
  final announcement = await repository.get(id);
  if (!announcement.isRead) {
    // Opening an announcement marks it read, as on the web.
    try {
      await repository.markRead(id);
      ref.invalidate(dashboardProvider);
    } catch (_) {
      // Reading still works if marking fails.
    }
  }
  return announcement;
});

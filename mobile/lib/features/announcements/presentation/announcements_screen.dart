import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../data/announcement_repository.dart';

class AnnouncementsScreen extends ConsumerWidget {
  const AnnouncementsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final repository = ref.watch(announcementRepositoryProvider);
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: PagedList<Announcement>(
        fetch: (page) => repository.list(page: page),
        header: const PageHeader(title: 'Announcements', description: 'Company-wide news, policy updates and targeted notices.'),
        padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
        empty: const EmptyState(icon: Icons.campaign_outlined, title: 'No announcements', message: 'Company news and updates from HR appear here.'),
        itemBuilder: (context, item) => AnnouncementTile(
          title: item.title,
          content: item.content,
          publishedAt: item.publishedAt,
          isPinned: item.isPinned,
          isRead: item.isRead,
          onTap: () => context.push('/announcements/${item.id}'),
        ),
      ),
    );
  }
}

class AnnouncementTile extends StatelessWidget {
  const AnnouncementTile({super.key, required this.title, required this.content, required this.isPinned, required this.isRead, required this.onTap, this.publishedAt});

  final String title;
  final String content;
  final DateTime? publishedAt;
  final bool isPinned;
  final bool isRead;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(Space.lg),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              if (!isRead) ...[
                Container(width: 8, height: 8, decoration: const BoxDecoration(color: AppColors.brand600, shape: BoxShape.circle)),
                const SizedBox(width: Space.sm),
              ],
              Expanded(
                child: Text(
                  title,
                  maxLines: 2,
                  overflow: TextOverflow.ellipsis,
                  style: TextStyle(fontSize: 14.5, fontWeight: isRead ? FontWeight.w500 : FontWeight.w600, color: AppColors.slate900),
                ),
              ),
              if (isPinned) const Padding(padding: EdgeInsets.only(left: Space.sm), child: Icon(Icons.push_pin_rounded, size: 16, color: AppColors.amber600)),
            ],
          ),
          const SizedBox(height: 6),
          Text(content, maxLines: 2, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13.5, height: 1.45, color: AppColors.slate600)),
          const SizedBox(height: Space.sm),
          Text(Fmt.relative(publishedAt), style: const TextStyle(fontSize: 12, color: AppColors.slate400)),
        ],
      ),
    );
  }
}

class AnnouncementDetailScreen extends ConsumerWidget {
  const AnnouncementDetailScreen({super.key, required this.id});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final announcement = ref.watch(announcementProvider(id));
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: AsyncBody(
        value: announcement,
        onRetry: () => ref.invalidate(announcementProvider(id)),
        data: (item) => ListView(
          padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
          children: [
            PageHeader(
              title: 'Announcement',
              breadcrumbs: [const Breadcrumb('Home', '/dashboard'), const Breadcrumb('Announcements', '/announcements'), Breadcrumb(item.title)],
            ),
            AppCard(
              padding: const EdgeInsets.all(Space.xl),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Wrap(
                    spacing: Space.sm,
                    children: [
                      if (item.isPinned) const StatusBadge('PINNED', label: 'Pinned', tone: Tone.warning),
                      StatusBadge('AUDIENCE', label: item.audience == 'ALL' ? 'Everyone' : 'For you', tone: Tone.info),
                    ],
                  ),
                  const SizedBox(height: Space.md),
                  Text(item.title, style: Theme.of(context).textTheme.headlineSmall),
                  const SizedBox(height: Space.sm),
                  Text(
                    [Fmt.instant(item.publishedAt), ?item.author].join(' · '),
                    style: Theme.of(context).textTheme.bodySmall,
                  ),
                  const Divider(height: Space.xxxl),
                  SelectableText(item.content, style: const TextStyle(fontSize: 15, height: 1.6, color: AppColors.slate700)),
                  if (item.expiresAt != null) ...[
                    const SizedBox(height: Space.xl),
                    Text('Visible until ${Fmt.instantDay(item.expiresAt)}', style: Theme.of(context).textTheme.bodySmall),
                  ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

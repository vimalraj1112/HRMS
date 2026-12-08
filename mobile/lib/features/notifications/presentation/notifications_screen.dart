import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../data/notification_repository.dart';

class NotificationsScreen extends ConsumerStatefulWidget {
  const NotificationsScreen({super.key});

  @override
  ConsumerState<NotificationsScreen> createState() => _NotificationsScreenState();
}

class _NotificationsScreenState extends ConsumerState<NotificationsScreen> {
  final _listKey = GlobalKey<PagedListState<AppNotification>>();
  bool _unreadOnly = false;
  bool _markingAll = false;

  Future<void> _markAll() async {
    setState(() => _markingAll = true);
    try {
      await ref.read(notificationRepositoryProvider).markAllRead();
      ref.read(unreadNotificationsProvider.notifier).setCount(0);
      await _listKey.currentState?.refresh();
      if (mounted) showSnack(context, 'All notifications marked as read');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _markingAll = false);
    }
  }

  Future<void> _open(AppNotification item) async {
    if (!item.isRead) {
      try {
        final updated = await ref.read(notificationRepositoryProvider).markRead(item.id);
        _listKey.currentState?.replaceWhere((row) => row.id == item.id, updated);
        await ref.read(unreadNotificationsProvider.notifier).refreshCount();
      } catch (_) {
        // Opening still works if marking fails.
      }
    }
    final route = appRouteForLink(item.link);
    if (!mounted) return;
    if (route != null) {
      await context.push(route);
    } else {
      await showModalBottomSheet<void>(
        context: context,
        builder: (context) => SafeArea(
          child: Padding(
            padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(item.title, style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: Space.sm),
                Text(Fmt.instant(item.createdAt), style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: Space.lg),
                Text(item.message, style: Theme.of(context).textTheme.bodyLarge),
              ],
            ),
          ),
        ),
      );
    }
  }

  @override
  Widget build(BuildContext context) {
    final repository = ref.watch(notificationRepositoryProvider);
    final unread = ref.watch(unreadNotificationsProvider).value ?? 0;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 24, 16, 0),
            child: PageHeader(
              title: 'Notifications',
              description: 'Leave decisions, approvals and company updates.',
              breadcrumbs: const [Breadcrumb('Home', '/dashboard'), Breadcrumb('Notifications')],
              actions: [
                if (unread > 0)
                  WebButton(label: _markingAll ? 'Marking…' : 'Mark all read', icon: Icons.done_all_rounded, variant: WebButtonVariant.secondary, loading: _markingAll, onPressed: _markAll),
              ],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.xs),
            child: Row(
              children: [
                ChoiceChip(label: const Text('All'), selected: !_unreadOnly, onSelected: (_) => _setFilter(false)),
                const SizedBox(width: Space.sm),
                ChoiceChip(label: Text(unread > 0 ? 'Unread ($unread)' : 'Unread'), selected: _unreadOnly, onSelected: (_) => _setFilter(true)),
              ],
            ),
          ),
          Expanded(
            child: PagedList<AppNotification>(
              key: _listKey,
              fetch: (page) => repository.list(page: page, unreadOnly: _unreadOnly),
              onLoaded: (page) {
                final count = page.extra['unreadCount'];
                if (count is num) ref.read(unreadNotificationsProvider.notifier).setCount(count.toInt());
              },
              separator: const SizedBox(height: Space.sm),
              empty: EmptyState(
                icon: Icons.notifications_none_rounded,
                title: _unreadOnly ? 'You are all caught up' : 'No notifications yet',
                message: 'Leave decisions, approvals and company updates appear here.',
              ),
              itemBuilder: (context, item) => _NotificationTile(item: item, onTap: () => _open(item)),
            ),
          ),
        ],
      ),
    );
  }

  void _setFilter(bool unreadOnly) {
    if (unreadOnly == _unreadOnly) return;
    setState(() => _unreadOnly = unreadOnly);
    // The list keeps its key, so ask it to reload with the new filter.
    WidgetsBinding.instance.addPostFrameCallback((_) => _listKey.currentState?.refresh());
  }
}

class _NotificationTile extends StatelessWidget {
  const _NotificationTile({required this.item, required this.onTap});

  final AppNotification item;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final tone = StatusBadge.toneFor(item.type);
    final icon = switch (item.type) {
      'SUCCESS' => Icons.check_circle_outline_rounded,
      'WARNING' => Icons.warning_amber_rounded,
      'ERROR' => Icons.error_outline_rounded,
      _ => Icons.notifications_none_rounded,
    };
    return AppCard(
      onTap: onTap,
      color: item.isRead ? AppColors.white : const Color(0xFFF7FCF9),
      borderColor: item.isRead ? AppColors.slate200 : AppColors.brand100,
      padding: const EdgeInsets.all(Space.md),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          IconTile(icon, tone: tone, size: 38),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        item.title,
                        style: TextStyle(fontSize: 14, fontWeight: item.isRead ? FontWeight.w500 : FontWeight.w600, color: AppColors.slate900),
                      ),
                    ),
                    if (!item.isRead) Container(width: 8, height: 8, decoration: const BoxDecoration(color: AppColors.brand600, shape: BoxShape.circle)),
                  ],
                ),
                const SizedBox(height: 3),
                Text(item.message, maxLines: 3, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, height: 1.4, color: AppColors.slate600)),
                const SizedBox(height: 6),
                Text(Fmt.relative(item.createdAt), style: const TextStyle(fontSize: 11.5, color: AppColors.slate400)),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

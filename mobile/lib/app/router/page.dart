import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../core/widgets/dialogs.dart';
import '../../core/widgets/web_ui.dart';
import '../../features/auth/presentation/session_controller.dart';
import '../config/app_config.dart';
import '../theme/app_colors.dart';
import 'breadcrumbs.dart';

/// The web's `<PageHeader>` with the breadcrumb trail worked out from the menu.
class PageHeader extends ConsumerWidget {
  const PageHeader({super.key, required this.title, this.description, this.actions = const [], this.breadcrumbs});

  final String title;
  final String? description;
  final List<Widget> actions;
  final List<Breadcrumb>? breadcrumbs;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final path = GoRouterState.of(context).uri.path;
    return WebPageHeader(
      title: title,
      description: description,
      actions: actions,
      breadcrumbs: breadcrumbs ?? autoBreadcrumbs(user, path, title),
    );
  }
}

/// A page inside the app shell: header, then content, scrolling together.
class ShellPage extends StatelessWidget {
  const ShellPage({
    super.key,
    required this.title,
    required this.children,
    this.description,
    this.actions = const [],
    this.breadcrumbs,
    this.onRefresh,
  });

  final String title;
  final String? description;
  final List<Widget> actions;
  final List<Breadcrumb>? breadcrumbs;
  final List<Widget> children;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    return WebPage(
      onRefresh: onRefresh,
      children: [PageHeader(title: title, description: description, actions: actions, breadcrumbs: breadcrumbs), ...children],
    );
  }
}

/// Menu pages that have no mobile screen yet: same title as the web page and a
/// way to continue in the web app.
class WebOnlyPage extends StatelessWidget {
  const WebOnlyPage({super.key, required this.title, required this.path});

  final String title;
  final String path;

  Future<void> _open(BuildContext context) async {
    final uri = Uri.parse('${AppConfig.webUrl}$path');
    if (!await launchUrl(uri, mode: LaunchMode.externalApplication) && context.mounted) {
      showSnack(context, 'Could not open $uri', error: true);
    }
  }

  @override
  Widget build(BuildContext context) {
    final hasWeb = AppConfig.webUrl.isNotEmpty;
    return ShellPage(
      title: title,
      children: [
        WebCard(
          padding: const EdgeInsets.fromLTRB(24, 32, 24, 28),
          child: Column(
            children: [
              Container(
                width: 48,
                height: 48,
                decoration: BoxDecoration(color: AppColors.slate50, borderRadius: BorderRadius.circular(12), border: Border.all(color: AppColors.slate200)),
                child: const Icon(Icons.desktop_windows_outlined, color: AppColors.slate400),
              ),
              const SizedBox(height: 16),
              const Text('Available in the web app', style: TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.slate900)),
              const SizedBox(height: 6),
              Text(
                hasWeb
                    ? '$title is not in the mobile app yet. Open it in the SuperLink HRMS web app with the same account.'
                    : '$title is not in the mobile app yet. Use the SuperLink HRMS web app with the same account.',
                textAlign: TextAlign.center,
                style: const TextStyle(fontSize: 13.5, height: 1.5, color: AppColors.slate500),
              ),
              if (hasWeb) ...[
                const SizedBox(height: 20),
                WebButton(label: 'Open in web app', icon: Icons.open_in_new_rounded, onPressed: () => _open(context)),
              ],
            ],
          ),
        ),
      ],
    );
  }
}

import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';

/// Building blocks that reproduce the web app's components (`client/src/components/ui`).

const webShadowCard = [
  BoxShadow(color: Color(0x0A0F172A), blurRadius: 2, offset: Offset(0, 1)),
  BoxShadow(color: Color(0x080F172A), blurRadius: 3, offset: Offset(0, 1)),
];

/// `<Card>`: white, rounded-xl, slate-200/80 border, shadow-card.
class WebCard extends StatelessWidget {
  const WebCard({super.key, required this.child, this.padding = EdgeInsets.zero, this.onTap});

  final Widget child;
  final EdgeInsetsGeometry padding;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final radius = BorderRadius.circular(12);
    return DecoratedBox(
      decoration: BoxDecoration(
        color: AppColors.white,
        borderRadius: radius,
        border: Border.all(color: const Color(0xCCE2E8F0)),
        boxShadow: webShadowCard,
      ),
      child: Material(
        type: MaterialType.transparency,
        child: InkWell(onTap: onTap, borderRadius: radius, child: Padding(padding: padding, child: child)),
      ),
    );
  }
}

/// `<CardHeader>`: title 15px semibold, description 14px slate-500, optional action, bottom divider.
class WebCardHeader extends StatelessWidget {
  const WebCardHeader({super.key, required this.title, this.description, this.action, this.divider = true});

  final String title;
  final String? description;
  final Widget? action;
  final bool divider;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 20, vertical: 16),
      decoration: divider ? const BoxDecoration(border: Border(bottom: BorderSide(color: AppColors.slate100))) : null,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 15, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                if (description != null) ...[
                  const SizedBox(height: 2),
                  Text(description!, style: const TextStyle(fontSize: 14, color: AppColors.slate500)),
                ],
              ],
            ),
          ),
          if (action != null) ...[const SizedBox(width: 16), action!],
        ],
      ),
    );
  }
}

/// A "View all ›" style link used in card headers.
class WebLink extends StatelessWidget {
  const WebLink(this.label, {super.key, required this.onTap, this.chevron = false});

  final String label;
  final VoidCallback onTap;
  final bool chevron;

  @override
  Widget build(BuildContext context) {
    return GestureDetector(
      onTap: onTap,
      behavior: HitTestBehavior.opaque,
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.brand700)),
          if (chevron) const Icon(Icons.chevron_right_rounded, size: 16, color: AppColors.brand700),
        ],
      ),
    );
  }
}

enum WebButtonVariant { primary, secondary, ghost, danger }

/// `<Button>`: rounded-lg, 14px medium; md = 36px tall, sm = 32px, lg = 44px.
class WebButton extends StatelessWidget {
  const WebButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = WebButtonVariant.primary,
    this.icon,
    this.trailingIcon,
    this.size = 36,
    this.block = false,
    this.loading = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final WebButtonVariant variant;
  final IconData? icon;
  final IconData? trailingIcon;
  final double size;
  final bool block;
  final bool loading;

  @override
  Widget build(BuildContext context) {
    final (background, foreground, border) = switch (variant) {
      WebButtonVariant.primary => (AppColors.brand600, AppColors.white, null),
      WebButtonVariant.secondary => (AppColors.white, AppColors.slate700, AppColors.slate200),
      WebButtonVariant.ghost => (Colors.transparent, AppColors.slate600, null),
      WebButtonVariant.danger => (AppColors.rose600, AppColors.white, null),
    };
    final disabled = onPressed == null || loading;
    final fontSize = size <= 32 ? 13.0 : 14.0;
    final content = Row(
      mainAxisSize: block ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: [
        if (loading)
          SizedBox(width: 15, height: 15, child: CircularProgressIndicator(strokeWidth: 2, color: foreground))
        else if (icon != null)
          Icon(icon, size: 16, color: foreground),
        if ((loading || icon != null) && label.isNotEmpty) const SizedBox(width: 8),
        if (label.isNotEmpty) Flexible(child: Text(label, overflow: TextOverflow.ellipsis, style: TextStyle(fontSize: fontSize, fontWeight: FontWeight.w500, color: foreground))),
        if (trailingIcon != null) ...[const SizedBox(width: 8), Icon(trailingIcon, size: 16, color: foreground)],
      ],
    );
    return Opacity(
      opacity: disabled ? 0.5 : 1,
      child: Material(
        color: background,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8), side: border == null ? BorderSide.none : BorderSide(color: border)),
        elevation: 0,
        child: InkWell(
          onTap: disabled ? null : onPressed,
          borderRadius: BorderRadius.circular(8),
          child: Container(
            height: size,
            width: block ? double.infinity : null,
            padding: EdgeInsets.symmetric(horizontal: label.isEmpty ? 0 : (size >= 44 ? 20 : (size <= 32 ? 12 : 14))),
            constraints: label.isEmpty ? BoxConstraints.tightFor(width: size) : null,
            // No `alignment` here: an aligned Container grows to fill the row.
            child: content,
          ),
        ),
      ),
    );
  }
}

class Breadcrumb {
  const Breadcrumb(this.label, [this.path]);

  final String label;
  final String? path;
}

/// `<PageHeader>`: breadcrumb trail, 22px title, description, actions.
class WebPageHeader extends StatelessWidget {
  const WebPageHeader({super.key, required this.title, this.description, this.actions = const [], this.breadcrumbs = const []});

  final String title;
  final String? description;
  final List<Widget> actions;
  final List<Breadcrumb> breadcrumbs;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(bottom: 24),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          if (breadcrumbs.isNotEmpty) ...[
            Wrap(
              crossAxisAlignment: WrapCrossAlignment.center,
              spacing: 6,
              children: [
                for (var i = 0; i < breadcrumbs.length; i++) ...[
                  if (i > 0) const Text('/', style: TextStyle(fontSize: 13, color: AppColors.slate300)),
                  _Crumb(crumb: breadcrumbs[i], last: i == breadcrumbs.length - 1),
                ],
              ],
            ),
            const SizedBox(height: 6),
          ],
          Text(title, style: const TextStyle(fontSize: 22, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: AppColors.slate900)),
          if (description != null) ...[
            const SizedBox(height: 4),
            Text(description!, style: const TextStyle(fontSize: 14, height: 1.45, color: AppColors.slate500)),
          ],
          if (actions.isNotEmpty) ...[
            const SizedBox(height: 16),
            Wrap(spacing: 8, runSpacing: 8, children: actions),
          ],
        ],
      ),
    );
  }
}

class _Crumb extends StatelessWidget {
  const _Crumb({required this.crumb, required this.last});

  final Breadcrumb crumb;
  final bool last;

  @override
  Widget build(BuildContext context) {
    final text = Text(
      crumb.label,
      style: TextStyle(fontSize: 13, color: last ? AppColors.slate700 : AppColors.slate400, fontWeight: last ? FontWeight.w500 : FontWeight.w400),
    );
    if (last || crumb.path == null) return text;
    return GestureDetector(onTap: () => context.go(crumb.path!), child: text);
  }
}

/// A scrolling page body with the web's content padding (px-4 py-6) and pull to refresh.
class WebPage extends StatelessWidget {
  const WebPage({super.key, required this.children, this.onRefresh});

  final List<Widget> children;
  final Future<void> Function()? onRefresh;

  @override
  Widget build(BuildContext context) {
    final list = ListView(
      physics: const AlwaysScrollableScrollPhysics(),
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
      children: children,
    );
    return onRefresh == null ? list : RefreshIndicator(onRefresh: onRefresh!, child: list);
  }
}

/// Vertical gap between cards (`space-y-5`).
const webGap = SizedBox(height: 20);

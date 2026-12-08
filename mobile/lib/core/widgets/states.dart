import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';
import '../../app/theme/app_theme.dart';
import '../api/api_exception.dart';

/// A softly pulsing placeholder block.
class Skeleton extends StatefulWidget {
  const Skeleton({super.key, this.height = 16, this.width, this.radius = Radii.sm});

  final double height;
  final double? width;
  final double radius;

  @override
  State<Skeleton> createState() => _SkeletonState();
}

class _SkeletonState extends State<Skeleton> with SingleTickerProviderStateMixin {
  late final AnimationController _controller = AnimationController(vsync: this, duration: const Duration(milliseconds: 1100))
    ..repeat(reverse: true);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: Tween<double>(begin: 0.45, end: 1).animate(CurvedAnimation(parent: _controller, curve: Curves.easeInOut)),
      child: Container(
        height: widget.height,
        width: widget.width,
        decoration: BoxDecoration(color: AppColors.slate200, borderRadius: BorderRadius.circular(widget.radius)),
      ),
    );
  }
}

/// Placeholder cards shaped like list rows.
class SkeletonList extends StatelessWidget {
  const SkeletonList({super.key, this.count = 6, this.padding = const EdgeInsets.all(Space.page), this.itemHeight = 72});

  final int count;
  final EdgeInsetsGeometry padding;
  final double itemHeight;

  @override
  Widget build(BuildContext context) {
    return ListView.separated(
      padding: padding,
      physics: const NeverScrollableScrollPhysics(),
      itemCount: count,
      separatorBuilder: (_, _) => const SizedBox(height: Space.md),
      itemBuilder: (_, _) => Container(
        height: itemHeight,
        padding: const EdgeInsets.all(Space.lg),
        decoration: BoxDecoration(
          color: AppColors.white,
          borderRadius: BorderRadius.circular(Radii.lg),
          border: Border.all(color: AppColors.slate200),
        ),
        child: const Row(
          children: [
            Skeleton(height: 40, width: 40, radius: 12),
            SizedBox(width: Space.md),
            Expanded(
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [Skeleton(height: 13, width: 160), SizedBox(height: 8), Skeleton(height: 11, width: 100)],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class EmptyState extends StatelessWidget {
  const EmptyState({super.key, required this.icon, required this.title, this.message, this.action});

  final IconData icon;
  final String title;
  final String? message;
  final Widget? action;

  @override
  Widget build(BuildContext context) {
    return Center(
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.xxxl, vertical: Space.xxxl),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            Container(
              width: 64,
              height: 64,
              decoration: BoxDecoration(color: AppColors.slate100, borderRadius: BorderRadius.circular(20)),
              child: Icon(icon, size: 30, color: AppColors.slate400),
            ),
            const SizedBox(height: Space.lg),
            Text(title, textAlign: TextAlign.center, style: Theme.of(context).textTheme.titleMedium),
            if (message != null) ...[
              const SizedBox(height: Space.sm),
              Text(message!, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium?.copyWith(color: AppColors.slate500)),
            ],
            if (action != null) ...[const SizedBox(height: Space.xl), action!],
          ],
        ),
      ),
    );
  }
}

class ErrorState extends StatelessWidget {
  const ErrorState({super.key, required this.error, this.onRetry, this.compact = false});

  final Object? error;
  final VoidCallback? onRetry;
  final bool compact;

  @override
  Widget build(BuildContext context) {
    final failure = error is ApiException ? error as ApiException : null;
    final offline = failure?.isNetworkError ?? false;
    final forbidden = failure?.isForbidden ?? false;
    final icon = offline ? Icons.wifi_off_rounded : (forbidden ? Icons.lock_outline_rounded : Icons.error_outline_rounded);
    final title = offline ? 'You are offline' : (forbidden ? 'No access' : 'Could not load this');
    final message = ApiException.messageOf(error);

    if (compact) {
      return Padding(
        padding: const EdgeInsets.all(Space.lg),
        child: Row(
          children: [
            Icon(icon, size: 20, color: AppColors.amber600),
            const SizedBox(width: Space.md),
            Expanded(child: Text(message, style: const TextStyle(fontSize: 13.5, color: AppColors.slate600))),
            if (onRetry != null) TextButton(onPressed: onRetry, child: const Text('Retry')),
          ],
        ),
      );
    }

    return EmptyState(
      icon: icon,
      title: title,
      message: message,
      action: onRetry == null || forbidden
          ? null
          : OutlinedButton.icon(onPressed: onRetry, icon: const Icon(Icons.refresh_rounded, size: 18), label: const Text('Try again')),
    );
  }
}

/// Renders an [AsyncValue]: skeleton while loading, error with retry, data.
///
/// When a refresh fails but older data exists, the older data stays on
/// screen instead of being replaced by an error.
class AsyncBody<T> extends StatelessWidget {
  const AsyncBody({super.key, required this.value, required this.data, this.loading, this.onRetry});

  final AsyncValue<T> value;
  final Widget Function(T data) data;
  final Widget? loading;
  final VoidCallback? onRetry;

  @override
  Widget build(BuildContext context) {
    final current = value.value;
    if (value.hasValue && current is T) return data(current);
    if (value.hasError) return ErrorState(error: value.error, onRetry: onRetry);
    return loading ?? const SkeletonList();
  }
}

/// Full-screen spinner for blocking moments (signing in, restoring).
class LoadingScreen extends StatelessWidget {
  const LoadingScreen({super.key, this.message});

  final String? message;

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      body: Center(
        child: Column(
          mainAxisSize: MainAxisSize.min,
          children: [
            const SizedBox(width: 28, height: 28, child: CircularProgressIndicator(strokeWidth: 2.6)),
            if (message != null) ...[const SizedBox(height: Space.lg), Text(message!, style: Theme.of(context).textTheme.bodyMedium)],
          ],
        ),
      ),
    );
  }
}

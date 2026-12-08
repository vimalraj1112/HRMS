import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/widgets/brand_mark.dart';
import 'session_controller.dart';

/// Shown while the saved session is resumed, or when the server is unreachable.
class SplashScreen extends ConsumerWidget {
  const SplashScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(sessionControllerProvider);
    final unavailable = session is SessionUnavailable ? session : null;

    return Scaffold(
      backgroundColor: AppColors.white,
      body: SafeArea(
        child: Center(
          child: Padding(
            padding: const EdgeInsets.all(Space.xxxl),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: [
                const BrandMark(size: 64),
                const SizedBox(height: Space.xl),
                Text('SuperLink HRMS', style: Theme.of(context).textTheme.titleLarge),
                const SizedBox(height: Space.xxl),
                if (unavailable == null)
                  const SizedBox(width: 24, height: 24, child: CircularProgressIndicator(strokeWidth: 2.4))
                else ...[
                  const Icon(Icons.wifi_off_rounded, color: AppColors.slate400, size: 32),
                  const SizedBox(height: Space.md),
                  Text(unavailable.message, textAlign: TextAlign.center, style: Theme.of(context).textTheme.bodyMedium),
                  const SizedBox(height: Space.xl),
                  FilledButton.icon(
                    onPressed: () => ref.read(sessionControllerProvider.notifier).restore(),
                    icon: const Icon(Icons.refresh_rounded),
                    label: const Text('Try again'),
                  ),
                  TextButton(
                    onPressed: () => ref.read(sessionControllerProvider.notifier).signOut(),
                    child: const Text('Sign in with another account'),
                  ),
                ],
              ],
            ),
          ),
        ),
      ),
    );
  }
}

import 'package:flutter/foundation.dart' show kIsWeb;
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import 'config/app_config.dart';
import 'router/app_router.dart';
import 'theme/app_theme.dart';

class HrmsApp extends ConsumerWidget {
  const HrmsApp({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    return MaterialApp.router(
      title: AppConfig.appName,
      debugShowCheckedModeBanner: false,
      theme: AppTheme.light(),
      themeMode: ThemeMode.light,
      routerConfig: ref.watch(appRouterProvider),
      // Respect the system font size, within limits the layouts are designed for.
      builder: (context, child) {
        final app = MediaQuery.withClampedTextScaling(maxScaleFactor: 1.3, child: child ?? const SizedBox.shrink());
        return kIsWeb ? _PhoneFrame(child: app) : app;
      },
    );
  }
}

/// In a desktop browser, shows the app at phone width in the middle of the page.
class _PhoneFrame extends StatelessWidget {
  const _PhoneFrame({required this.child});

  final Widget child;

  @override
  Widget build(BuildContext context) {
    final size = MediaQuery.sizeOf(context);
    if (size.width <= 600) return child;
    const width = 430.0;
    final height = size.height > 940 ? 900.0 : size.height - 40;
    return ColoredBox(
      color: const Color(0xFFE2E8F0),
      child: Center(
        child: Container(
          width: width,
          height: height,
          clipBehavior: Clip.antiAlias,
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(28),
            boxShadow: const [BoxShadow(color: Color(0x330F172A), blurRadius: 40, offset: Offset(0, 16))],
          ),
          child: MediaQuery(
            data: MediaQuery.of(context).copyWith(size: Size(width, height)),
            child: child,
          ),
        ),
      ),
    );
  }
}

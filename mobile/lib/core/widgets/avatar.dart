import 'package:cached_network_image/cached_network_image.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';
import '../providers.dart';
import '../utils/format.dart';

/// A person's photo, or their initials on a tinted circle.
class PersonAvatar extends StatelessWidget {
  const PersonAvatar({super.key, required this.firstName, required this.lastName, this.photoUrl, this.size = 40});

  final String? firstName;
  final String? lastName;
  final String? photoUrl;
  final double size;

  static const _palette = [
    (AppColors.brand50, AppColors.brand700),
    (AppColors.sky50, AppColors.sky700),
    (AppColors.violet50, AppColors.violet700),
    (AppColors.amber50, AppColors.amber800),
    (AppColors.rose50, AppColors.rose700),
  ];

  @override
  Widget build(BuildContext context) {
    final initials = Fmt.initials(firstName, lastName);
    final colors = _palette[initials.codeUnits.fold<int>(0, (sum, unit) => sum + unit) % _palette.length];
    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: colors.$1, shape: BoxShape.circle),
      child: Text(initials, style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w600, color: colors.$2)),
    );
    final url = photoUrl;
    if (url == null || url.isEmpty) return fallback;
    return ClipOval(
      child: CachedNetworkImage(
        imageUrl: url,
        width: size,
        height: size,
        fit: BoxFit.cover,
        placeholder: (_, _) => fallback,
        errorWidget: (_, _, _) => fallback,
      ),
    );
  }
}

/// The company's own logo (served publicly by the API), or a monogram.
class CompanyLogo extends ConsumerWidget {
  const CompanyLogo({super.key, required this.name, this.logoPath, this.size = 40});

  final String name;
  final String? logoPath;
  final double size;

  static String monogram(String name) {
    final words = name.trim().split(RegExp(r'\s+')).where((word) => word.isNotEmpty).toList();
    if (words.isEmpty) return '?';
    if (words.length == 1) return words.first.substring(0, words.first.length >= 2 ? 2 : 1).toUpperCase();
    return (words[0][0] + words[1][0]).toUpperCase();
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final radius = BorderRadius.circular(size * 0.28);
    final fallback = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(color: AppColors.brand600, borderRadius: radius),
      child: Text(monogram(name), style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w700, color: AppColors.white)),
    );
    final url = ref.watch(apiClientProvider).assetUrl(logoPath);
    if (url == null) return fallback;
    return Container(
      width: size,
      height: size,
      padding: EdgeInsets.all(size * 0.08),
      decoration: BoxDecoration(color: AppColors.white, borderRadius: radius, border: Border.all(color: AppColors.slate200)),
      child: CachedNetworkImage(
        imageUrl: url,
        fit: BoxFit.contain,
        placeholder: (_, _) => const SizedBox.shrink(),
        errorWidget: (_, _, _) => Center(
          child: Text(monogram(name), style: TextStyle(fontSize: size * 0.32, fontWeight: FontWeight.w700, color: AppColors.brand700)),
        ),
      ),
    );
  }
}

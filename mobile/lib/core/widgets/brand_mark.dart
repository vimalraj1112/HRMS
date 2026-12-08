import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';

/// The "SL" badge used by the web app (green gradient, rounded square).
class BrandMark extends StatelessWidget {
  const BrandMark({super.key, this.size = 44, this.showName = false});

  final double size;
  final bool showName;

  @override
  Widget build(BuildContext context) {
    final mark = Container(
      width: size,
      height: size,
      alignment: Alignment.center,
      decoration: BoxDecoration(
        gradient: const LinearGradient(begin: Alignment.topLeft, end: Alignment.bottomRight, colors: [AppColors.brand500, AppColors.brand700]),
        borderRadius: BorderRadius.circular(size * 0.27),
        boxShadow: const [BoxShadow(color: Color(0x4D0E7D57), blurRadius: 15, offset: Offset(0, 8), spreadRadius: -4)],
      ),
      child: Text('SL', style: TextStyle(fontSize: size * 0.36, fontWeight: FontWeight.w700, color: AppColors.white, letterSpacing: 0.2)),
    );
    if (!showName) return mark;
    return Row(
      mainAxisSize: MainAxisSize.min,
      children: [
        mark,
        SizedBox(width: size * 0.3),
        Text('SuperLink HRMS', style: TextStyle(fontSize: size * 0.42, fontWeight: FontWeight.w600, color: AppColors.slate900, letterSpacing: -0.3)),
      ],
    );
  }
}

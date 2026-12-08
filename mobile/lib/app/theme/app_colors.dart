import 'package:material_ui/material_ui.dart';

/// The web app's palette: brand green on cool slate neutrals.
abstract final class AppColors {
  static const brand50 = Color(0xFFECF8F2);
  static const brand100 = Color(0xFFD2F0E1);
  static const brand200 = Color(0xFFA7E0C6);
  static const brand500 = Color(0xFF13976A);
  static const brand600 = Color(0xFF0E7D57);
  static const brand700 = Color(0xFF0C6849);
  static const brand800 = Color(0xFF0D533C);
  static const brand900 = Color(0xFF0C4432);

  static const slate900 = Color(0xFF0F172A);
  static const slate800 = Color(0xFF1E293B);
  static const slate700 = Color(0xFF334155);
  static const slate600 = Color(0xFF475569);
  static const slate500 = Color(0xFF64748B);
  static const slate400 = Color(0xFF94A3B8);
  static const slate300 = Color(0xFFCBD5E1);
  static const slate200 = Color(0xFFE2E8F0);
  static const slate100 = Color(0xFFF1F5F9);
  static const slate50 = Color(0xFFF8FAFC);

  static const white = Color(0xFFFFFFFF);
  static const background = Color(0xFFF6F8FA);

  static const amber50 = Color(0xFFFFFBEB);
  static const amber200 = Color(0xFFFDE68A);
  static const amber600 = Color(0xFFD97706);
  static const amber800 = Color(0xFF92400E);

  static const rose50 = Color(0xFFFFF1F2);
  static const rose200 = Color(0xFFFECDD3);
  static const rose600 = Color(0xFFE11D48);
  static const rose700 = Color(0xFFBE123C);

  static const sky50 = Color(0xFFF0F9FF);
  static const sky200 = Color(0xFFBAE6FD);
  static const sky700 = Color(0xFF0369A1);

  static const violet50 = Color(0xFFF5F3FF);
  static const violet200 = Color(0xFFDDD6FE);
  static const violet700 = Color(0xFF6D28D9);

  /// Parses `#RRGGBB` colours stored by the server (leave types, shifts).
  static Color? fromHex(String? hex) {
    if (hex == null) return null;
    final value = hex.replaceFirst('#', '');
    if (value.length != 6) return null;
    final parsed = int.tryParse(value, radix: 16);
    return parsed == null ? null : Color(0xFF000000 | parsed);
  }
}

/// A colour pair for badges, banners and icons.
class Tone {
  const Tone(this.foreground, this.background, this.border);

  final Color foreground;
  final Color background;
  final Color border;

  static const neutral = Tone(AppColors.slate700, AppColors.slate100, AppColors.slate200);
  static const success = Tone(AppColors.brand700, AppColors.brand50, AppColors.brand200);
  static const warning = Tone(AppColors.amber800, AppColors.amber50, AppColors.amber200);
  static const danger = Tone(AppColors.rose700, AppColors.rose50, AppColors.rose200);
  static const info = Tone(AppColors.sky700, AppColors.sky50, AppColors.sky200);
  static const accent = Tone(AppColors.violet700, AppColors.violet50, AppColors.violet200);
}

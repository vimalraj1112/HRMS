import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import 'app_colors.dart';

/// Spacing scale used everywhere, so screens line up.
abstract final class Space {
  static const xs = 4.0;
  static const sm = 8.0;
  static const md = 12.0;
  static const lg = 16.0;
  static const xl = 20.0;
  static const xxl = 24.0;
  static const xxxl = 32.0;

  /// Horizontal padding of screen content.
  static const page = 16.0;
}

abstract final class Radii {
  static const sm = 8.0;
  static const md = 8.0;
  static const lg = 12.0;
  static const xl = 20.0;
}

abstract final class AppTheme {
  static const _font = 'Inter';

  static ThemeData light() {
    final scheme = ColorScheme.fromSeed(
      seedColor: AppColors.brand600,
      brightness: Brightness.light,
    ).copyWith(
      primary: AppColors.brand600,
      onPrimary: AppColors.white,
      primaryContainer: AppColors.brand50,
      onPrimaryContainer: AppColors.brand900,
      secondary: AppColors.slate700,
      surface: AppColors.white,
      onSurface: AppColors.slate900,
      onSurfaceVariant: AppColors.slate500,
      surfaceContainerLowest: AppColors.white,
      surfaceContainerLow: AppColors.slate50,
      surfaceContainer: AppColors.slate100,
      surfaceContainerHigh: AppColors.slate100,
      outline: AppColors.slate300,
      outlineVariant: AppColors.slate200,
      error: AppColors.rose700,
      onError: AppColors.white,
    );

    const text = TextTheme(
      headlineLarge: TextStyle(fontSize: 30, fontWeight: FontWeight.w700, letterSpacing: -0.6, color: AppColors.slate900),
      headlineMedium: TextStyle(fontSize: 26, fontWeight: FontWeight.w700, letterSpacing: -0.5, color: AppColors.slate900),
      headlineSmall: TextStyle(fontSize: 22, fontWeight: FontWeight.w600, letterSpacing: -0.4, color: AppColors.slate900),
      titleLarge: TextStyle(fontSize: 18, fontWeight: FontWeight.w600, letterSpacing: -0.2, color: AppColors.slate900),
      titleMedium: TextStyle(fontSize: 16, fontWeight: FontWeight.w600, letterSpacing: -0.1, color: AppColors.slate900),
      titleSmall: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900),
      bodyLarge: TextStyle(fontSize: 16, fontWeight: FontWeight.w400, height: 1.45, color: AppColors.slate700),
      bodyMedium: TextStyle(fontSize: 14, fontWeight: FontWeight.w400, height: 1.45, color: AppColors.slate700),
      bodySmall: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w400, height: 1.4, color: AppColors.slate500),
      labelLarge: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900),
      labelMedium: TextStyle(fontSize: 12.5, fontWeight: FontWeight.w500, color: AppColors.slate600),
      labelSmall: TextStyle(fontSize: 11, fontWeight: FontWeight.w600, letterSpacing: 0.4, color: AppColors.slate500),
    );

    final roundedMd = RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.md));
    OutlineInputBorder border(Color color, [double width = 1]) => OutlineInputBorder(
      borderRadius: BorderRadius.circular(Radii.md),
      borderSide: BorderSide(color: color, width: width),
    );

    return ThemeData(
      useMaterial3: true,
      fontFamily: _font,
      colorScheme: scheme,
      textTheme: text,
      scaffoldBackgroundColor: AppColors.background,
      splashFactory: InkSparkle.splashFactory,
      visualDensity: VisualDensity.standard,
      appBarTheme: const AppBarThemeData(
        backgroundColor: AppColors.background,
        foregroundColor: AppColors.slate900,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        scrolledUnderElevation: 0.6,
        shadowColor: Color(0x1A0F172A),
        centerTitle: false,
        titleSpacing: Space.page,
        titleTextStyle: TextStyle(fontFamily: _font, fontSize: 18, fontWeight: FontWeight.w600, color: AppColors.slate900, letterSpacing: -0.2),
        systemOverlayStyle: SystemUiOverlayStyle(
          statusBarColor: Colors.transparent,
          statusBarIconBrightness: Brightness.dark,
          statusBarBrightness: Brightness.light,
        ),
      ),
      cardTheme: CardThemeData(
        color: AppColors.white,
        surfaceTintColor: Colors.transparent,
        elevation: 0,
        margin: EdgeInsets.zero,
        shape: RoundedRectangleBorder(
          borderRadius: BorderRadius.circular(Radii.lg),
          side: const BorderSide(color: AppColors.slate200),
        ),
      ),
      dividerTheme: const DividerThemeData(color: AppColors.slate100, thickness: 1, space: 1),
      inputDecorationTheme: InputDecorationThemeData(
        filled: true,
        fillColor: AppColors.white,
        isDense: false,
        contentPadding: const EdgeInsets.symmetric(horizontal: 14, vertical: 14),
        hintStyle: const TextStyle(color: AppColors.slate400, fontWeight: FontWeight.w400),
        labelStyle: const TextStyle(color: AppColors.slate500),
        floatingLabelStyle: const TextStyle(color: AppColors.brand700, fontWeight: FontWeight.w500),
        prefixIconColor: AppColors.slate400,
        suffixIconColor: AppColors.slate400,
        border: border(AppColors.slate300),
        enabledBorder: border(AppColors.slate300),
        focusedBorder: border(AppColors.brand600, 1.6),
        errorBorder: border(AppColors.rose600),
        focusedErrorBorder: border(AppColors.rose600, 1.6),
        disabledBorder: border(AppColors.slate200),
        errorStyle: const TextStyle(color: AppColors.rose700, fontSize: 12.5),
        errorMaxLines: 3,
      ),
      filledButtonTheme: FilledButtonThemeData(
        style: FilledButton.styleFrom(
          minimumSize: const Size(64, 46),
          shape: roundedMd,
          textStyle: const TextStyle(fontFamily: _font, fontSize: 14.5, fontWeight: FontWeight.w500),
          backgroundColor: AppColors.brand600,
          foregroundColor: AppColors.white,
          disabledBackgroundColor: AppColors.slate200,
          disabledForegroundColor: AppColors.slate400,
        ),
      ),
      outlinedButtonTheme: OutlinedButtonThemeData(
        style: OutlinedButton.styleFrom(
          minimumSize: const Size(64, 46),
          shape: roundedMd,
          foregroundColor: AppColors.slate800,
          side: const BorderSide(color: AppColors.slate300),
          textStyle: const TextStyle(fontFamily: _font, fontSize: 14.5, fontWeight: FontWeight.w500),
        ),
      ),
      textButtonTheme: TextButtonThemeData(
        style: TextButton.styleFrom(
          foregroundColor: AppColors.brand700,
          shape: roundedMd,
          textStyle: const TextStyle(fontFamily: _font, fontSize: 14, fontWeight: FontWeight.w600),
        ),
      ),
      floatingActionButtonTheme: const FloatingActionButtonThemeData(
        backgroundColor: AppColors.brand600,
        foregroundColor: AppColors.white,
        elevation: 2,
        highlightElevation: 4,
        extendedTextStyle: TextStyle(fontFamily: _font, fontSize: 14.5, fontWeight: FontWeight.w500),
      ),
      navigationBarTheme: NavigationBarThemeData(
        backgroundColor: AppColors.white,
        surfaceTintColor: Colors.transparent,
        indicatorColor: AppColors.brand50,
        elevation: 0,
        height: 68,
        labelBehavior: NavigationDestinationLabelBehavior.alwaysShow,
        labelTextStyle: WidgetStateProperty.resolveWith(
          (states) => TextStyle(
            fontFamily: _font,
            fontSize: 12,
            fontWeight: states.contains(WidgetState.selected) ? FontWeight.w600 : FontWeight.w500,
            color: states.contains(WidgetState.selected) ? AppColors.brand700 : AppColors.slate500,
          ),
        ),
        iconTheme: WidgetStateProperty.resolveWith(
          (states) => IconThemeData(size: 24, color: states.contains(WidgetState.selected) ? AppColors.brand700 : AppColors.slate500),
        ),
      ),
      tabBarTheme: const TabBarThemeData(
        labelColor: AppColors.brand700,
        unselectedLabelColor: AppColors.slate500,
        indicatorColor: AppColors.brand600,
        indicatorSize: TabBarIndicatorSize.label,
        dividerColor: AppColors.slate200,
        labelStyle: TextStyle(fontFamily: _font, fontSize: 14, fontWeight: FontWeight.w600),
        unselectedLabelStyle: TextStyle(fontFamily: _font, fontSize: 14, fontWeight: FontWeight.w500),
      ),
      chipTheme: ChipThemeData(
        backgroundColor: AppColors.white,
        selectedColor: AppColors.brand50,
        side: const BorderSide(color: AppColors.slate200),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(999)),
        labelStyle: const TextStyle(fontFamily: _font, fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate700),
        secondaryLabelStyle: const TextStyle(fontFamily: _font, fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.brand800),
        checkmarkColor: AppColors.brand700,
        padding: const EdgeInsets.symmetric(horizontal: 6, vertical: 4),
      ),
      bottomSheetTheme: const BottomSheetThemeData(
        backgroundColor: AppColors.white,
        surfaceTintColor: Colors.transparent,
        showDragHandle: true,
        dragHandleColor: AppColors.slate300,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.vertical(top: Radius.circular(Radii.xl))),
      ),
      dialogTheme: DialogThemeData(
        backgroundColor: AppColors.white,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.xl)),
        titleTextStyle: const TextStyle(fontFamily: _font, fontSize: 18, fontWeight: FontWeight.w600, color: AppColors.slate900),
        contentTextStyle: const TextStyle(fontFamily: _font, fontSize: 14, height: 1.5, color: AppColors.slate600),
      ),
      snackBarTheme: SnackBarThemeData(
        behavior: SnackBarBehavior.floating,
        backgroundColor: AppColors.slate900,
        contentTextStyle: const TextStyle(fontFamily: _font, fontSize: 14, color: AppColors.white),
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.md)),
        insetPadding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, Space.md),
      ),
      listTileTheme: const ListTileThemeData(
        contentPadding: EdgeInsets.symmetric(horizontal: Space.lg),
        iconColor: AppColors.slate500,
        titleTextStyle: TextStyle(fontFamily: _font, fontSize: 15, fontWeight: FontWeight.w500, color: AppColors.slate900),
        subtitleTextStyle: TextStyle(fontFamily: _font, fontSize: 13, color: AppColors.slate500),
      ),
      progressIndicatorTheme: const ProgressIndicatorThemeData(color: AppColors.brand600, linearTrackColor: AppColors.brand50),
      segmentedButtonTheme: SegmentedButtonThemeData(
        style: SegmentedButton.styleFrom(
          backgroundColor: AppColors.white,
          selectedBackgroundColor: AppColors.brand50,
          selectedForegroundColor: AppColors.brand800,
          foregroundColor: AppColors.slate600,
          side: const BorderSide(color: AppColors.slate200),
          textStyle: const TextStyle(fontFamily: _font, fontSize: 13, fontWeight: FontWeight.w600),
        ),
      ),
      popupMenuTheme: PopupMenuThemeData(
        color: AppColors.white,
        surfaceTintColor: Colors.transparent,
        shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(Radii.md)),
      ),
      datePickerTheme: const DatePickerThemeData(
        backgroundColor: AppColors.white,
        surfaceTintColor: Colors.transparent,
        headerBackgroundColor: AppColors.brand600,
        headerForegroundColor: AppColors.white,
        rangeSelectionBackgroundColor: AppColors.brand50,
      ),
    );
  }
}

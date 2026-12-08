import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';

/// A text field laid out like the web app's inputs: the label sits above the
/// box (13px, medium) and the box is a compact rounded rectangle.
class LabeledField extends StatelessWidget {
  const LabeledField({
    super.key,
    required this.label,
    this.controller,
    this.focusNode,
    this.hint,
    this.icon,
    this.suffix,
    this.obscureText = false,
    this.keyboardType,
    this.textInputAction,
    this.autofillHints,
    this.enabled = true,
    this.validator,
    this.onSubmitted,
  });

  final String label;
  final TextEditingController? controller;
  final FocusNode? focusNode;
  final String? hint;
  final IconData? icon;
  final Widget? suffix;
  final bool obscureText;
  final TextInputType? keyboardType;
  final TextInputAction? textInputAction;
  final Iterable<String>? autofillHints;
  final bool enabled;
  final String? Function(String?)? validator;
  final ValueChanged<String>? onSubmitted;

  static OutlineInputBorder _border(Color color, [double width = 1]) =>
      OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: BorderSide(color: color, width: width));

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Padding(
          padding: const EdgeInsets.only(bottom: 6),
          child: Text(label, style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.slate700)),
        ),
        TextFormField(
          controller: controller,
          focusNode: focusNode,
          obscureText: obscureText,
          keyboardType: keyboardType,
          textInputAction: textInputAction,
          autofillHints: autofillHints,
          autocorrect: false,
          enabled: enabled,
          validator: validator,
          onFieldSubmitted: onSubmitted,
          style: const TextStyle(fontSize: 14, color: AppColors.slate900),
          decoration: InputDecoration(
            hintText: hint,
            isDense: true,
            contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 13),
            prefixIcon: icon == null ? null : Icon(icon, size: 17, color: AppColors.slate400),
            prefixIconConstraints: const BoxConstraints(minWidth: 38, minHeight: 20),
            suffixIcon: suffix,
            border: _border(AppColors.slate300),
            enabledBorder: _border(AppColors.slate300),
            focusedBorder: _border(AppColors.brand500, 1.5),
            errorBorder: _border(const Color(0xFFFB7185)),
            focusedErrorBorder: _border(const Color(0xFFF43F5E), 1.5),
            errorStyle: const TextStyle(fontSize: 12, color: AppColors.rose600),
          ),
        ),
      ],
    );
  }
}

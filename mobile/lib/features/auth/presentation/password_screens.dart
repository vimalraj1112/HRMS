import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../data/auth_repository.dart';
import 'session_controller.dart';

/// Shared layout for the signed-out password screens.
class _AuthPage extends StatelessWidget {
  const _AuthPage({required this.title, required this.subtitle, required this.child});

  final String title;
  final String subtitle;
  final Widget child;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return Scaffold(
      backgroundColor: AppColors.white,
      appBar: AppBar(backgroundColor: AppColors.white),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.fromLTRB(Space.xxl, Space.sm, Space.xxl, Space.xxl),
          child: Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 420),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Text(title, style: theme.textTheme.headlineSmall),
                  const SizedBox(height: Space.sm),
                  Text(subtitle, style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.slate500)),
                  const SizedBox(height: Space.xxl),
                  child,
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}

Widget _buttonChild(bool busy, String label) => busy
    ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white))
    : Text(label);

// ───────────────────────────── Forgot password ─────────────────────────────

final _resetAvailableProvider = FutureProvider.autoDispose<bool>((ref) => ref.watch(authRepositoryProvider).passwordResetAvailable());

class ForgotPasswordScreen extends ConsumerStatefulWidget {
  const ForgotPasswordScreen({super.key, this.initialEmail});

  final String? initialEmail;

  @override
  ConsumerState<ForgotPasswordScreen> createState() => _ForgotPasswordScreenState();
}

class _ForgotPasswordScreenState extends ConsumerState<ForgotPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  late final _email = TextEditingController(text: widget.initialEmail);
  bool _busy = false;
  bool _sent = false;

  @override
  void dispose() {
    _email.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_busy || !(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).forgotPassword(_email.text.trim().toLowerCase());
      if (mounted) setState(() => _sent = true);
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final available = ref.watch(_resetAvailableProvider);

    if (_sent) {
      return _AuthPage(
        title: 'Check your email',
        subtitle: 'If an account exists for ${_email.text.trim()}, a reset link is on its way. It works once and expires soon.',
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            FilledButton(onPressed: () => context.push('/reset-password'), child: const Text('I have the reset link')),
            const SizedBox(height: Space.md),
            OutlinedButton(onPressed: () => context.go('/login'), child: const Text('Back to sign in')),
          ],
        ),
      );
    }

    return _AuthPage(
      title: 'Reset your password',
      subtitle: 'Enter your work email and we will send you a link to choose a new password.',
      child: available.when(
        loading: () => const Center(child: Padding(padding: EdgeInsets.all(Space.xxl), child: CircularProgressIndicator())),
        error: (error, _) => Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            InfoBanner(message: ApiException.messageOf(error), tone: Tone.danger, icon: Icons.error_outline_rounded),
            const SizedBox(height: Space.lg),
            OutlinedButton(onPressed: () => ref.invalidate(_resetAvailableProvider), child: const Text('Try again')),
          ],
        ),
        data: (enabled) => enabled
            ? Form(
                key: _formKey,
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    TextFormField(
                      controller: _email,
                      keyboardType: TextInputType.emailAddress,
                      autocorrect: false,
                      autofillHints: const [AutofillHints.email],
                      decoration: const InputDecoration(labelText: 'Work email', prefixIcon: Icon(Icons.mail_outline_rounded)),
                      validator: validateEmail,
                      onFieldSubmitted: (_) => _submit(),
                    ),
                    const SizedBox(height: Space.xl),
                    FilledButton(onPressed: _busy ? null : _submit, child: _buttonChild(_busy, 'Send reset link')),
                    const SizedBox(height: Space.md),
                    TextButton(onPressed: () => context.push('/reset-password'), child: const Text('I already have a reset link')),
                  ],
                ),
              )
            : const InfoBanner(
                message: 'Password reset by email is not set up yet. Ask your HR team to reset your password for you.',
                tone: Tone.warning,
                icon: Icons.support_agent_rounded,
              ),
      ),
    );
  }
}

// ───────────────────────────── Reset with link ─────────────────────────────

class ResetPasswordScreen extends ConsumerStatefulWidget {
  const ResetPasswordScreen({super.key, this.token});

  final String? token;

  @override
  ConsumerState<ResetPasswordScreen> createState() => _ResetPasswordScreenState();
}

class _ResetPasswordScreenState extends ConsumerState<ResetPasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  late final _link = TextEditingController(text: widget.token);
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _link.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  /// Accepts the whole link from the email or just its token.
  static String? tokenFrom(String input) {
    final text = input.trim();
    if (text.isEmpty) return null;
    final uri = Uri.tryParse(text);
    final fromQuery = uri?.queryParameters['token'];
    if (fromQuery != null && fromQuery.isNotEmpty) return fromQuery;
    return text.contains(' ') || text.contains('/') ? null : text;
  }

  Future<void> _submit() async {
    if (_busy || !(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).resetPassword(token: tokenFrom(_link.text)!, password: _password.text);
      if (!mounted) return;
      showSnack(context, 'Password updated. You can now sign in.');
      context.go('/login');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return _AuthPage(
      title: 'Choose a new password',
      subtitle: 'Paste the reset link from your email, then choose a new password.',
      child: Form(
        key: _formKey,
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            TextFormField(
              controller: _link,
              autocorrect: false,
              decoration: const InputDecoration(labelText: 'Reset link', prefixIcon: Icon(Icons.link_rounded)),
              validator: (value) => tokenFrom(value ?? '') == null ? 'Paste the link from the reset email' : null,
            ),
            const SizedBox(height: Space.lg),
            _NewPasswordFields(password: _password, confirm: _confirm),
            const SizedBox(height: Space.xl),
            FilledButton(onPressed: _busy ? null : _submit, child: _buttonChild(_busy, 'Set new password')),
          ],
        ),
      ),
    );
  }
}

class _NewPasswordFields extends StatefulWidget {
  const _NewPasswordFields({required this.password, required this.confirm});

  final TextEditingController password;
  final TextEditingController confirm;

  @override
  State<_NewPasswordFields> createState() => _NewPasswordFieldsState();
}

class _NewPasswordFieldsState extends State<_NewPasswordFields> {
  bool _obscure = true;

  @override
  Widget build(BuildContext context) {
    final toggle = IconButton(
      tooltip: _obscure ? 'Show passwords' : 'Hide passwords',
      icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
      onPressed: () => setState(() => _obscure = !_obscure),
    );
    return Column(
      children: [
        TextFormField(
          controller: widget.password,
          obscureText: _obscure,
          autofillHints: const [AutofillHints.newPassword],
          decoration: InputDecoration(
            labelText: 'New password',
            helperText: '8+ characters with upper and lower case letters and a number',
            helperMaxLines: 2,
            prefixIcon: const Icon(Icons.lock_outline_rounded),
            suffixIcon: toggle,
          ),
          validator: validateNewPassword,
        ),
        const SizedBox(height: Space.lg),
        TextFormField(
          controller: widget.confirm,
          obscureText: _obscure,
          autofillHints: const [AutofillHints.newPassword],
          decoration: const InputDecoration(labelText: 'Confirm new password', prefixIcon: Icon(Icons.lock_outline_rounded)),
          validator: (value) => value != widget.password.text ? 'The passwords do not match' : null,
        ),
      ],
    );
  }
}

// ───────────────────────────── Change password ─────────────────────────────

class ChangePasswordScreen extends ConsumerStatefulWidget {
  const ChangePasswordScreen({super.key});

  @override
  ConsumerState<ChangePasswordScreen> createState() => _ChangePasswordScreenState();
}

class _ChangePasswordScreenState extends ConsumerState<ChangePasswordScreen> {
  final _formKey = GlobalKey<FormState>();
  final _current = TextEditingController();
  final _password = TextEditingController();
  final _confirm = TextEditingController();
  bool _busy = false;
  String? _currentError;

  @override
  void dispose() {
    _current.dispose();
    _password.dispose();
    _confirm.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    setState(() => _currentError = null);
    if (_busy || !(_formKey.currentState?.validate() ?? false)) return;
    setState(() => _busy = true);
    try {
      await ref.read(authRepositoryProvider).changePassword(current: _current.text, next: _password.text);
      await ref.read(sessionControllerProvider.notifier).passwordChanged();
    } on ApiException catch (error) {
      if (!mounted) return;
      if (error.isUnauthorized) {
        setState(() => _currentError = error.message);
      } else {
        showErrorSnack(context, error);
      }
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final forced = user?.mustChangePassword ?? false;

    return Scaffold(
      appBar: AppBar(
        title: const Text('Change password'),
        automaticallyImplyLeading: !forced,
        actions: [
          if (forced)
            TextButton(
              onPressed: () => ref.read(sessionControllerProvider.notifier).signOut(),
              child: const Text('Sign out'),
            ),
        ],
      ),
      body: SafeArea(
        child: SingleChildScrollView(
          padding: const EdgeInsets.all(Space.page),
          child: Form(
            key: _formKey,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                InfoBanner(
                  message: forced
                      ? 'For your security, choose your own password before you continue.'
                      : 'Changing your password signs you out on every device, including this one.',
                  tone: forced ? Tone.warning : Tone.info,
                  icon: forced ? Icons.shield_outlined : Icons.info_outline_rounded,
                ),
                const SizedBox(height: Space.xl),
                TextFormField(
                  controller: _current,
                  obscureText: true,
                  autofillHints: const [AutofillHints.password],
                  decoration: InputDecoration(labelText: 'Current password', prefixIcon: const Icon(Icons.key_outlined), errorText: _currentError),
                  validator: (value) => (value ?? '').isEmpty ? 'Enter your current password' : null,
                ),
                const SizedBox(height: Space.lg),
                _NewPasswordFields(password: _password, confirm: _confirm),
                const SizedBox(height: Space.xxl),
                FilledButton(onPressed: _busy ? null : _submit, child: _buttonChild(_busy, 'Change password')),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

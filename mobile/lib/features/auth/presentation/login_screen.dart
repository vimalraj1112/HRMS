import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../app/config/app_config.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/providers.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/brand_mark.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/fields.dart';
import '../data/auth_repository.dart';
import 'session_controller.dart';

class LoginScreen extends ConsumerStatefulWidget {
  const LoginScreen({super.key});

  @override
  ConsumerState<LoginScreen> createState() => _LoginScreenState();
}

class _LoginScreenState extends ConsumerState<LoginScreen> {
  final _formKey = GlobalKey<FormState>();
  final _email = TextEditingController();
  final _password = TextEditingController();
  final _passwordFocus = FocusNode();
  bool _obscure = true;
  bool _submitting = false;
  String? _error;

  @override
  void dispose() {
    _email.dispose();
    _password.dispose();
    _passwordFocus.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (_submitting) return;
    FocusScope.of(context).unfocus();
    if (!(_formKey.currentState?.validate() ?? false)) return;
    setState(() {
      _submitting = true;
      _error = null;
    });
    try {
      await ref.read(sessionControllerProvider.notifier).signIn(_email.text, _password.text);
      TextInput.finishAutofillContext();
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _submitting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(sessionControllerProvider);
    final notice = session is SessionSignedOut ? session.notice : null;
    final resetAvailable = ref.watch(_resetAvailableProvider).value ?? false;

    // Same layout and wording as the web sign-in page on a narrow screen.
    return Scaffold(
      backgroundColor: AppColors.slate50,
      body: SafeArea(
        child: Center(
          child: SingleChildScrollView(
            padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: 48),
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 384),
              child: AutofillGroup(
                child: Form(
                  key: _formKey,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: [
                      const Align(alignment: Alignment.centerLeft, child: BrandMark(size: 44)),
                      const SizedBox(height: Space.xxl),
                      const Text(
                        'Welcome back',
                        style: TextStyle(fontSize: 24, fontWeight: FontWeight.w600, letterSpacing: -0.5, color: AppColors.slate900),
                      ),
                      const SizedBox(height: 6),
                      const Text('Sign in to SuperLink HRMS with your work email.', style: TextStyle(fontSize: 14, color: AppColors.slate500)),
                      const SizedBox(height: Space.xxxl),
                      if (notice != null) ...[InfoBanner(message: notice, tone: Tone.info), const SizedBox(height: Space.xl)],
                      if (_error != null) ...[
                        InfoBanner(message: _error!, tone: Tone.danger, icon: Icons.error_outline_rounded),
                        const SizedBox(height: Space.xl),
                      ],
                      LabeledField(
                        label: 'Work email',
                        controller: _email,
                        hint: 'you@company.com',
                        icon: Icons.mail_outline_rounded,
                        keyboardType: TextInputType.emailAddress,
                        textInputAction: TextInputAction.next,
                        autofillHints: const [AutofillHints.username, AutofillHints.email],
                        enabled: !_submitting,
                        validator: (value) => (value ?? '').trim().isEmpty ? 'Email is required' : validateEmail(value),
                        onSubmitted: (_) => _passwordFocus.requestFocus(),
                      ),
                      const SizedBox(height: Space.xl),
                      LabeledField(
                        label: 'Password',
                        controller: _password,
                        focusNode: _passwordFocus,
                        hint: 'Enter your password',
                        icon: Icons.lock_outline_rounded,
                        obscureText: _obscure,
                        textInputAction: TextInputAction.done,
                        autofillHints: const [AutofillHints.password],
                        enabled: !_submitting,
                        suffix: IconButton(
                          tooltip: _obscure ? 'Show password' : 'Hide password',
                          iconSize: 17,
                          color: AppColors.slate400,
                          icon: Icon(_obscure ? Icons.visibility_outlined : Icons.visibility_off_outlined),
                          onPressed: () => setState(() => _obscure = !_obscure),
                        ),
                        validator: (value) => (value ?? '').isEmpty ? 'Password is required' : null,
                        onSubmitted: (_) => _submit(),
                      ),
                      const SizedBox(height: Space.sm),
                      _ForgotPassword(
                        resetAvailable: resetAvailable,
                        onOpen: _submitting ? null : () => context.push('/forgot-password', extra: _email.text.trim()),
                      ),
                      const SizedBox(height: Space.xl),
                      FilledButton(
                        onPressed: _submitting ? null : _submit,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size.fromHeight(44),
                          shape: RoundedRectangleBorder(borderRadius: BorderRadius.circular(8)),
                          textStyle: const TextStyle(fontFamily: 'Inter', fontSize: 14, fontWeight: FontWeight.w500),
                        ),
                        child: _submitting
                            ? const SizedBox(width: 20, height: 20, child: CircularProgressIndicator(strokeWidth: 2.2, color: AppColors.white))
                            : const Row(
                                mainAxisAlignment: MainAxisAlignment.center,
                                children: [Text('Sign in'), SizedBox(width: 8), Icon(Icons.arrow_forward_rounded, size: 16)],
                              ),
                      ),
                      const SizedBox(height: Space.xxl),
                      const _Footer(),
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}

final _resetAvailableProvider = FutureProvider.autoDispose<bool>((ref) => ref.watch(authRepositoryProvider).passwordResetAvailable());

/// Matches the web: a link when email reset is set up, otherwise a hint to ask HR.
class _ForgotPassword extends StatefulWidget {
  const _ForgotPassword({required this.resetAvailable, required this.onOpen});

  final bool resetAvailable;
  final VoidCallback? onOpen;

  @override
  State<_ForgotPassword> createState() => _ForgotPasswordState();
}

class _ForgotPasswordState extends State<_ForgotPassword> {
  bool _showHint = false;

  @override
  Widget build(BuildContext context) {
    const linkStyle = TextStyle(fontSize: 12.5, fontWeight: FontWeight.w500, color: AppColors.brand600);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        GestureDetector(
          onTap: widget.resetAvailable ? widget.onOpen : () => setState(() => _showHint = !_showHint),
          behavior: HitTestBehavior.opaque,
          child: const Padding(padding: EdgeInsets.symmetric(vertical: 4), child: Text('Forgot password?', style: linkStyle)),
        ),
        if (!widget.resetAvailable && _showHint)
          Container(
            margin: const EdgeInsets.only(top: 6),
            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
            decoration: BoxDecoration(color: AppColors.slate100, borderRadius: BorderRadius.circular(8)),
            child: const Text(
              'Ask your HR Admin to issue a one-time password from Users & Roles. You will set your own password at your next sign-in.',
              style: TextStyle(fontSize: 12.5, height: 1.5, color: AppColors.slate600),
            ),
          ),
      ],
    );
  }
}

class _Footer extends ConsumerWidget {
  const _Footer();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final server = ref.watch(serverUrlProvider);
    const webUrl = AppConfig.webUrl;
    return Column(
      children: [
        Wrap(
          alignment: WrapAlignment.center,
          children: [
            const Text('New to SuperLink HRMS? ', style: TextStyle(fontSize: 14, color: AppColors.slate500)),
            GestureDetector(
              onTap: webUrl.isEmpty ? null : () => launchUrl(Uri.parse('$webUrl/register'), mode: LaunchMode.externalApplication),
              child: const Text('Register your company', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.brand700)),
            ),
          ],
        ),
        const SizedBox(height: Space.xxxl),
        const Row(
          mainAxisAlignment: MainAxisAlignment.center,
          children: [
            Icon(Icons.verified_user_outlined, size: 14, color: AppColors.slate400),
            SizedBox(width: 6),
            Flexible(
              child: Text('Protected sign-in · repeated failed attempts lock the account', style: TextStyle(fontSize: 12, color: AppColors.slate400)),
            ),
          ],
        ),
        if (AppConfig.allowServerOverride) ...[
          const SizedBox(height: Space.lg),
          TextButton.icon(
            onPressed: () => _editServer(context, ref, server),
            icon: const Icon(Icons.dns_outlined, size: 16),
            label: Text('Server: $server', overflow: TextOverflow.ellipsis),
            style: TextButton.styleFrom(foregroundColor: AppColors.slate500, textStyle: const TextStyle(fontSize: 12)),
          ),
        ],
      ],
    );
  }

  Future<void> _editServer(BuildContext context, WidgetRef ref, String current) async {
    final result = await showDialog<String>(context: context, builder: (_) => _ServerDialog(current: current));
    if (result == null) return;
    await ref.read(serverUrlProvider.notifier).set(result);
    if (context.mounted) showSnack(context, 'Server set to ${ref.read(serverUrlProvider)}');
  }
}

/// Owns its text controller, so it is only disposed after the closing animation.
class _ServerDialog extends StatefulWidget {
  const _ServerDialog({required this.current});

  final String current;

  @override
  State<_ServerDialog> createState() => _ServerDialogState();
}

class _ServerDialogState extends State<_ServerDialog> {
  late final _controller = TextEditingController(text: widget.current);

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: const Text('API server (debug builds only)'),
      content: TextField(
        controller: _controller,
        keyboardType: TextInputType.url,
        autocorrect: false,
        decoration: const InputDecoration(labelText: 'Base URL', hintText: 'http://192.168.1.10:4000/api/v1'),
      ),
      actions: [
        TextButton(onPressed: () => Navigator.of(context).pop(AppConfig.apiUrl), child: const Text('Reset')),
        FilledButton(
          style: FilledButton.styleFrom(minimumSize: const Size(88, 44)),
          onPressed: () => Navigator.of(context).pop(_controller.text),
          child: const Text('Save'),
        ),
      ],
    );
  }
}

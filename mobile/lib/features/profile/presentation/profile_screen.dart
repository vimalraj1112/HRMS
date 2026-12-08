import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:url_launcher/url_launcher.dart';

import '../../../app/config/app_config.dart';
import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../../employees/data/employee_repository.dart';
import '../../employees/presentation/employee_detail_screen.dart';
import '../data/company_repository.dart';

class ProfileScreen extends ConsumerWidget {
  const ProfileScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    if (user == null) return const LoadingScreen();
    final employeeId = user.employee?.id;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: employeeId == null
          ? ListView(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
              children: [const PageHeader(title: 'My profile'), _AccountHeader(user: user), const SizedBox(height: Space.lg), const AccountSettings()],
            )
          : _EmployeeProfile(employeeId: employeeId, user: user),
    );
  }
}

class _EmployeeProfile extends ConsumerWidget {
  const _EmployeeProfile({required this.employeeId, required this.user});

  final String employeeId;
  final AuthUser user;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detail = ref.watch(employeeDetailProvider(employeeId));
    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(myCompanyProvider);
        await ref.refresh(employeeDetailProvider(employeeId).future).then((_) {}, onError: (_) {});
      },
      child: detail.when(
        loading: () => const SkeletonList(count: 4, itemHeight: 120),
        error: (error, _) => ListView(
          padding: const EdgeInsets.all(Space.page),
          children: [
            _AccountHeader(user: user),
            const SizedBox(height: Space.lg),
            AppCard(padding: EdgeInsets.zero, child: ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(employeeDetailProvider(employeeId)))),
            const SizedBox(height: Space.lg),
            const AccountSettings(),
          ],
        ),
        data: (employee) => EmployeeProfileView(
          employee: employee,
          header: PageHeader(
            title: 'My profile',
            description: '${employee.employeeCode} · ${employee.email}',
            actions: [WebButton(label: 'Edit my details', icon: Icons.edit_outlined, variant: WebButtonVariant.secondary, onPressed: () => context.push('/profile/edit'))],
          ),
          footer: const Column(children: [SizedBox(height: Space.lg), _CompanyCard(), SizedBox(height: Space.lg), AccountSettings()]),
        ),
      ),
    );
  }
}

class _AccountHeader extends StatelessWidget {
  const _AccountHeader({required this.user});

  final AuthUser user;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: const EdgeInsets.all(Space.xl),
      child: Row(
        children: [
          PersonAvatar(firstName: user.employee?.firstName ?? user.email, lastName: user.employee?.lastName, size: 56),
          const SizedBox(width: Space.lg),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(user.displayName, style: Theme.of(context).textTheme.titleMedium),
                const SizedBox(height: 2),
                Text(user.email, style: Theme.of(context).textTheme.bodySmall),
                const SizedBox(height: Space.sm),
                StatusBadge('ROLE', label: user.isPlatformAdmin ? 'Platform administrator' : Fmt.humanize(user.role), tone: Tone.info),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _CompanyCard extends ConsumerWidget {
  const _CompanyCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final company = ref.watch(myCompanyProvider);
    final name = company.value?.name ?? user?.company?.name ?? '';
    final logo = company.value?.logoUrl ?? user?.company?.logoUrl;
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              CompanyLogo(name: name, logoPath: logo, size: 44),
              const SizedBox(width: Space.md),
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(name, style: Theme.of(context).textTheme.titleSmall),
                    Text('Your company', style: Theme.of(context).textTheme.bodySmall),
                  ],
                ),
              ),
            ],
          ),
          if (company.value != null) ...[
            const SizedBox(height: Space.sm),
            InfoRow('Email', company.value!.email),
            InfoRow('Phone', company.value!.phone),
            InfoRow('Address', company.value!.addressLines.join(', ')),
          ],
        ],
      ),
    );
  }
}

/// Password, sessions, legal links and sign-out. Shared with the platform console.
class AccountSettings extends ConsumerWidget {
  const AccountSettings({super.key});

  Future<void> _open(BuildContext context, String url) async {
    final uri = Uri.tryParse(url);
    if (uri == null || !await launchUrl(uri, mode: LaunchMode.externalApplication)) {
      if (context.mounted) showSnack(context, 'Could not open $url', error: true);
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    Widget tile(IconData icon, String title, VoidCallback onTap, {String? subtitle, Color? color}) => ListTile(
      leading: Icon(icon, color: color),
      title: Text(title, style: color == null ? null : TextStyle(color: color, fontWeight: FontWeight.w600)),
      subtitle: subtitle == null ? null : Text(subtitle),
      trailing: color == null ? const Icon(Icons.chevron_right_rounded, color: AppColors.slate400) : null,
      onTap: onTap,
    );

    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        AppCard(
          padding: const EdgeInsets.symmetric(vertical: Space.xs),
          child: Column(
            children: [
              tile(Icons.lock_reset_rounded, 'Change password', () => context.push('/change-password')),
              const Divider(indent: 56),
              tile(Icons.devices_other_rounded, 'Sign out of all devices', () async {
                final ok = await confirmAction(
                  context,
                  title: 'Sign out everywhere?',
                  message: 'This ends your session on every phone and browser, including this one.',
                  confirmLabel: 'Sign out everywhere',
                  destructive: true,
                );
                if (ok) await ref.read(sessionControllerProvider.notifier).signOut(everywhere: true, notice: 'You have been signed out of all devices.');
              }),
              if (AppConfig.privacyPolicyUrl.isNotEmpty) ...[
                const Divider(indent: 56),
                tile(Icons.privacy_tip_outlined, 'Privacy policy', () => _open(context, AppConfig.privacyPolicyUrl)),
              ],
              const Divider(indent: 56),
              tile(Icons.info_outline_rounded, 'About', () {
                showAboutDialog(
                  context: context,
                  applicationName: AppConfig.appName,
                  applicationVersion: AppConfig.appVersion,
                  applicationLegalese: 'Your company\'s HR workspace on SuperLink HRMS.',
                );
              }, subtitle: 'Version ${AppConfig.appVersion}'),
            ],
          ),
        ),
        const SizedBox(height: Space.lg),
        AppCard(
          padding: const EdgeInsets.symmetric(vertical: Space.xs),
          child: tile(Icons.logout_rounded, 'Sign out', () async {
            final ok = await confirmAction(context, title: 'Sign out?', message: 'You will need your password to sign in again.', confirmLabel: 'Sign out');
            if (ok) await ref.read(sessionControllerProvider.notifier).signOut();
          }, color: AppColors.rose700),
        ),
      ],
    );
  }
}

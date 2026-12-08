import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../data/platform_repository.dart';

const _statusLabels = {
  'PENDING_VERIFICATION': 'Awaiting email',
  'PENDING_APPROVAL': 'Awaiting approval',
  'ACTIVE': 'Active',
  'SUSPENDED': 'Suspended',
  'REJECTED': 'Rejected',
};

class PlatformOverviewScreen extends ConsumerWidget {
  const PlatformOverviewScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final stats = ref.watch(platformStatsProvider);
    final revision = ref.watch(platformRevisionProvider);
    final repository = ref.watch(platformRepositoryProvider);
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: PagedList<PlatformCompany>(
        key: ValueKey('pending-$revision'),
        fetch: (page) => repository.companies(page: page, status: 'PENDING_APPROVAL'),
        padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
        header: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const PageHeader(
              title: 'Platform overview',
              description: 'Companies using SuperLink HRMS and the ones waiting for you.',
              breadcrumbs: [Breadcrumb('Platform')],
            ),
            stats.when(
              loading: () => const SizedBox(height: 180, child: Center(child: CircularProgressIndicator())),
              error: (error, _) => AppCard(padding: EdgeInsets.zero, child: ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(platformStatsProvider))),
              data: (data) => GridView.count(
                crossAxisCount: 2,
                shrinkWrap: true,
                physics: const NeverScrollableScrollPhysics(),
                mainAxisSpacing: Space.md,
                crossAxisSpacing: Space.md,
                childAspectRatio: 1.7,
                children: [
                  _Tile('Companies', '${data.total}', '+${data.newLast30Days} in 30 days', Tone.success),
                  _Tile('Awaiting approval', '${data.pendingApproval}', '${data.pendingVerification} awaiting email', Tone.warning),
                  _Tile('Active', '${data.active}', '${data.suspended} suspended', Tone.info),
                  _Tile('People', Fmt.number(data.employees), '${Fmt.number(data.users)} accounts', Tone.accent),
                ],
              ),
            ),
            SectionHeader('Awaiting approval', actionLabel: 'All companies', onAction: () => context.go('/platform/companies')),
          ],
        ),
        empty: const Padding(
          padding: EdgeInsets.only(top: Space.xxl),
          child: EmptyState(icon: Icons.verified_outlined, title: 'Nothing to approve', message: 'New company registrations appear here.'),
        ),
        itemBuilder: (context, company) => CompanyTile(company: company),
      ),
    );
  }
}

class _Tile extends StatelessWidget {
  const _Tile(this.label, this.value, this.caption, this.tone);

  final String label;
  final String value;
  final String caption;
  final Tone tone;

  @override
  Widget build(BuildContext context) => AppCard(
    padding: const EdgeInsets.all(Space.md),
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisAlignment: MainAxisAlignment.spaceBetween,
      children: [
        Text(label, style: const TextStyle(fontSize: 12.5, color: AppColors.slate500)),
        Text(value, style: TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: tone.foreground)),
        Text(caption, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 11.5, color: AppColors.slate500)),
      ],
    ),
  );
}

class PlatformCompaniesScreen extends ConsumerStatefulWidget {
  const PlatformCompaniesScreen({super.key});

  @override
  ConsumerState<PlatformCompaniesScreen> createState() => _PlatformCompaniesScreenState();
}

class _PlatformCompaniesScreenState extends ConsumerState<PlatformCompaniesScreen> {
  String? _status;
  String _query = '';
  Timer? _debounce;

  @override
  void dispose() {
    _debounce?.cancel();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final revision = ref.watch(platformRevisionProvider);
    final repository = ref.watch(platformRepositoryProvider);
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Column(
        children: [
          const Padding(
            padding: EdgeInsets.fromLTRB(16, 24, 16, 0),
            child: PageHeader(
              title: 'Companies',
              description: 'Approve new registrations and manage access for every company.',
              breadcrumbs: [Breadcrumb('Home', '/platform'), Breadcrumb('Companies')],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, 0),
            child: TextField(
              decoration: const InputDecoration(hintText: 'Search companies', prefixIcon: Icon(Icons.search_rounded)),
              onChanged: (value) {
                _debounce?.cancel();
                _debounce = Timer(const Duration(milliseconds: 350), () => setState(() => _query = value.trim()));
              },
            ),
          ),
          SizedBox(
            height: 52,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.sm),
              children: [
                ChoiceChip(label: const Text('All'), selected: _status == null, onSelected: (_) => setState(() => _status = null)),
                for (final entry in _statusLabels.entries) ...[
                  const SizedBox(width: Space.sm),
                  ChoiceChip(label: Text(entry.value), selected: _status == entry.key, onSelected: (_) => setState(() => _status = entry.key)),
                ],
              ],
            ),
          ),
          Expanded(
            child: PagedList<PlatformCompany>(
              key: ValueKey('$_status|$_query|$revision'),
              fetch: (page) => repository.companies(page: page, status: _status, search: _query),
              empty: const EmptyState(icon: Icons.domain_disabled_outlined, title: 'No companies', message: 'No company matches this filter.'),
              itemBuilder: (context, company) => CompanyTile(company: company),
            ),
          ),
        ],
      ),
    );
  }
}

class CompanyTile extends StatelessWidget {
  const CompanyTile({super.key, required this.company});

  final PlatformCompany company;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: () => showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => _CompanySheet(company: company)),
      padding: const EdgeInsets.all(Space.md),
      child: Row(
        children: [
          CompanyLogo(name: company.name, logoPath: company.logoUrl, size: 44),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(company.name, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                const SizedBox(height: 2),
                Text(
                  '${company.adminEmail ?? company.email} · ${company.employeeCount} people',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                ),
              ],
            ),
          ),
          const SizedBox(width: Space.sm),
          StatusBadge(company.status),
        ],
      ),
    );
  }
}

class _CompanySheet extends ConsumerStatefulWidget {
  const _CompanySheet({required this.company});

  final PlatformCompany company;

  @override
  ConsumerState<_CompanySheet> createState() => _CompanySheetState();
}

class _CompanySheetState extends ConsumerState<_CompanySheet> {
  bool _busy = false;

  static String _verb(String status) => switch (status) {
    'ACTIVE' => 'Approve',
    'REJECTED' => 'Reject',
    'SUSPENDED' => 'Suspend',
    _ => Fmt.humanize(status),
  };

  Future<void> _change(String status) async {
    final company = widget.company;
    final verb = status == 'ACTIVE' && company.status != 'PENDING_APPROVAL' && company.status != 'PENDING_VERIFICATION' ? 'Reactivate' : _verb(status);
    String? reason;
    if (status == 'ACTIVE') {
      final ok = await confirmAction(
        context,
        title: '$verb ${company.name}?',
        message: 'Its people will be able to sign in and use their workspace.',
        confirmLabel: verb,
      );
      if (!ok) return;
    } else {
      reason = await askForText(
        context,
        title: '$verb ${company.name}?',
        label: 'Reason (optional)',
        message: status == 'SUSPENDED' ? 'Everyone in this company is signed out and cannot sign in until it is reactivated.' : 'The company admin is told it was not approved.',
        confirmLabel: verb,
        destructive: true,
      );
      if (reason == null) return;
    }
    if (!mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(platformRepositoryProvider).changeStatus(company.id, status, reason: reason);
      ref.read(platformRevisionProvider.notifier).bump();
      ref.invalidate(platformStatsProvider);
      if (!mounted) return;
      Navigator.of(context).pop();
      showSnack(context, '${company.name}: ${_statusLabels[status] ?? status}');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final company = widget.company;
    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              CompanyLogo(name: company.name, logoPath: company.logoUrl, size: 52),
              const SizedBox(width: Space.md),
              Expanded(child: Text(company.name, style: Theme.of(context).textTheme.titleLarge)),
              StatusBadge(company.status),
            ],
          ),
          const SizedBox(height: Space.lg),
          InfoRow('Admin', [company.adminName, company.adminEmail].whereType<String>().join('\n')),
          InfoRow('Company email', company.email),
          InfoRow('Phone', company.phone),
          InfoRow('Address', company.address),
          InfoRow('People', '${company.employeeCount} employees · ${company.userCount} accounts'),
          InfoRow('Registered', Fmt.instant(company.createdAt)),
          InfoRow('Email verified', company.emailVerifiedAt == null ? 'Not yet' : Fmt.instant(company.emailVerifiedAt)),
          if (company.approvedAt != null) InfoRow('Approved', Fmt.instant(company.approvedAt)),
          if (company.statusReason != null) InfoRow('Reason', company.statusReason),
          const SizedBox(height: Space.xl),
          for (final status in company.allowedChanges) ...[
            if (status == 'ACTIVE')
              FilledButton(onPressed: _busy ? null : () => _change(status), child: Text(company.status.startsWith('PENDING') ? 'Approve' : 'Reactivate'))
            else
              OutlinedButton(
                onPressed: _busy ? null : () => _change(status),
                style: OutlinedButton.styleFrom(foregroundColor: AppColors.rose700, side: const BorderSide(color: AppColors.rose200)),
                child: Text(_verb(status)),
              ),
            const SizedBox(height: Space.md),
          ],
        ],
      ),
    );
  }
}

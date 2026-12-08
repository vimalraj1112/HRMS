import 'package:flutter/services.dart';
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
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../data/employee_repository.dart';
import '../domain/employee.dart';

class EmployeeDetailScreen extends ConsumerWidget {
  const EmployeeDetailScreen({super.key, required this.id});

  final String id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final detail = ref.watch(employeeDetailProvider(id));
    final canEdit = user?.can(Perm.employeeUpdate) ?? false;
    final canStatus = user?.can(Perm.employeeStatus) ?? false;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(employeeDetailProvider(id).future).then((_) {}, onError: (_) {}),
        child: AsyncBody(
          value: detail,
          onRetry: () => ref.invalidate(employeeDetailProvider(id)),
          data: (employee) => EmployeeProfileView(
            employee: employee,
            header: PageHeader(
              title: employee.fullName,
              description: '${employee.employeeCode} · ${employee.email}',
              breadcrumbs: [const Breadcrumb('Home', '/dashboard'), const Breadcrumb('Employees'), const Breadcrumb('Directory', '/employees'), Breadcrumb(employee.fullName)],
              actions: [
                if (canEdit) WebButton(label: 'Edit', icon: Icons.edit_outlined, variant: WebButtonVariant.secondary, onPressed: () => context.push('/employees/$id/edit')),
                if (canStatus) WebButton(label: 'Change status', icon: Icons.manage_accounts_outlined, variant: WebButtonVariant.secondary, onPressed: () => showStatusSheet(context, employee)),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

/// Profile layout shared by the employee detail and "My profile".
class EmployeeProfileView extends StatelessWidget {
  const EmployeeProfileView({super.key, required this.employee, this.header, this.footer});

  final EmployeeDetail employee;
  final Widget? header;
  final Widget? footer;

  @override
  Widget build(BuildContext context) {
    final theme = Theme.of(context);
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
      children: [
        ?header,
        AppCard(
          padding: const EdgeInsets.all(Space.xl),
          child: Column(
            children: [
              PersonAvatar(firstName: employee.firstName, lastName: employee.lastName, photoUrl: employee.profilePhotoUrl, size: 76),
              const SizedBox(height: Space.md),
              Text(employee.fullName, textAlign: TextAlign.center, style: theme.textTheme.titleLarge),
              const SizedBox(height: 4),
              Text(
                [employee.designation?.name, employee.department?.name].whereType<String>().join(' · '),
                textAlign: TextAlign.center,
                style: theme.textTheme.bodyMedium?.copyWith(color: AppColors.slate500),
              ),
              const SizedBox(height: Space.md),
              Wrap(
                spacing: Space.sm,
                alignment: WrapAlignment.center,
                children: [
                  StatusBadge('NEUTRAL', label: employee.employeeCode),
                  StatusBadge(employee.status),
                  StatusBadge('NEUTRAL', label: Fmt.humanize(employee.employmentType)),
                ],
              ),
              const SizedBox(height: Space.lg),
              Row(
                children: [
                  Expanded(child: _ContactButton(icon: Icons.mail_outline_rounded, label: 'Email', value: employee.email)),
                  const SizedBox(width: Space.md),
                  Expanded(child: _ContactButton(icon: Icons.phone_outlined, label: 'Phone', value: employee.phone)),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: Space.lg),
        InfoSection(
          title: 'Employment',
          icon: Icons.work_outline_rounded,
          children: [
            InfoRow('Joined', Fmt.day(employee.joiningDate)),
            InfoRow('Department', employee.department?.name),
            InfoRow('Designation', employee.designation?.name),
            InfoRow('Reports to', employee.managerName),
            if (employee.exitDate != null) InfoRow('Exit date', Fmt.day(employee.exitDate)),
          ],
        ),
        const SizedBox(height: Space.lg),
        InfoSection(
          title: 'Personal',
          icon: Icons.person_outline_rounded,
          children: [
            InfoRow('Date of birth', employee.dateOfBirth == null ? null : Fmt.day(employee.dateOfBirth)),
            InfoRow('Gender', employee.gender == null ? null : Fmt.humanize(employee.gender)),
            InfoRow('Address', employee.address),
            InfoRow('Location', employee.location.isEmpty ? null : employee.location),
            InfoRow('Postal code', employee.postalCode),
          ],
        ),
        const SizedBox(height: Space.lg),
        InfoSection(
          title: 'Emergency contact',
          icon: Icons.health_and_safety_outlined,
          children: [InfoRow('Name', employee.emergencyContactName), InfoRow('Phone', employee.emergencyContactPhone)],
        ),
        if (employee.panNumber != null || employee.bankName != null || employee.uan != null) ...[
          const SizedBox(height: Space.lg),
          InfoSection(
            title: 'Statutory and bank',
            icon: Icons.account_balance_outlined,
            children: [
              InfoRow('PAN', employee.panNumber),
              InfoRow('UAN', employee.uan),
              InfoRow('Bank', employee.bankName),
              InfoRow('Account', _mask(employee.bankAccountNumber)),
              InfoRow('IFSC', employee.bankIfsc),
            ],
          ),
        ],
        if (employee.directReports.isNotEmpty) ...[
          const SizedBox(height: Space.lg),
          InfoSection(
            title: 'Direct reports (${employee.directReports.length})',
            icon: Icons.account_tree_outlined,
            children: [
              for (final report in employee.directReports)
                Padding(
                  padding: const EdgeInsets.symmetric(vertical: 6),
                  child: Row(
                    children: [
                      PersonAvatar(firstName: report.firstName, lastName: report.lastName, size: 30),
                      const SizedBox(width: Space.md),
                      Expanded(child: Text(report.fullName, style: const TextStyle(fontSize: 14, color: AppColors.slate900))),
                      Text(report.employeeCode, style: const TextStyle(fontSize: 12.5, color: AppColors.slate500)),
                    ],
                  ),
                ),
            ],
          ),
        ],
        ?footer,
      ],
    );
  }

  static String? _mask(String? account) {
    if (account == null || account.length <= 4) return account;
    return '•••• ${account.substring(account.length - 4)}';
  }
}

class _ContactButton extends StatelessWidget {
  const _ContactButton({required this.icon, required this.label, required this.value});

  final IconData icon;
  final String label;
  final String? value;

  @override
  Widget build(BuildContext context) {
    final text = value;
    return Material(
      color: AppColors.slate50,
      borderRadius: BorderRadius.circular(Radii.md),
      child: InkWell(
        borderRadius: BorderRadius.circular(Radii.md),
        onTap: text == null
            ? null
            : () async {
                await Clipboard.setData(ClipboardData(text: text));
                if (context.mounted) showSnack(context, '$label copied');
              },
        child: Padding(
          padding: const EdgeInsets.symmetric(horizontal: Space.md, vertical: Space.md),
          child: Row(
            children: [
              Icon(icon, size: 18, color: AppColors.slate500),
              const SizedBox(width: Space.sm),
              Expanded(
                child: Text(text ?? 'No $label'.toLowerCase(), maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: AppColors.slate700)),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

// ───────────────────────────── Status change ─────────────────────────────

Future<void> showStatusSheet(BuildContext context, EmployeeDetail employee) {
  return showModalBottomSheet<void>(context: context, isScrollControlled: true, useSafeArea: true, builder: (_) => _StatusSheet(employee: employee));
}

class _StatusSheet extends ConsumerStatefulWidget {
  const _StatusSheet({required this.employee});

  final EmployeeDetail employee;

  @override
  ConsumerState<_StatusSheet> createState() => _StatusSheetState();
}

class _StatusSheetState extends ConsumerState<_StatusSheet> {
  late String _status = widget.employee.status;
  DateTime? _exitDate;
  final _reason = TextEditingController();
  bool _busy = false;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  Future<void> _save() async {
    if (_status == widget.employee.status) return Navigator.of(context).pop();
    final exiting = EmployeeOptions.exits.contains(_status);
    if (exiting && _exitDate == null) return showSnack(context, 'Choose the exit date', error: true);
    final ok = await confirmAction(
      context,
      title: 'Change status to ${Fmt.humanize(_status)}?',
      message: exiting ? '${widget.employee.firstName} will lose access to the HRMS after the exit date.' : 'This updates ${widget.employee.firstName}\'s employment status.',
      confirmLabel: 'Change status',
      destructive: exiting || _status == 'SUSPENDED',
    );
    if (!ok || !mounted) return;
    setState(() => _busy = true);
    try {
      await ref.read(employeeRepositoryProvider).changeStatus(widget.employee.id, status: _status, exitDate: _exitDate, reason: _reason.text.trim());
      ref.invalidate(employeeDetailProvider(widget.employee.id));
      ref.read(employeeRevisionProvider.notifier).bump();
      if (!mounted) return;
      Navigator.of(context).pop();
      showSnack(context, 'Status updated');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final exiting = EmployeeOptions.exits.contains(_status);
    return Padding(
      padding: EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, MediaQuery.of(context).viewInsets.bottom + Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Employment status', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: Space.lg),
          Wrap(
            spacing: Space.sm,
            runSpacing: Space.sm,
            children: [
              for (final status in EmployeeOptions.statuses)
                ChoiceChip(label: Text(status == 'ON_NOTE' ? 'On notice' : Fmt.humanize(status)), selected: _status == status, onSelected: (_) => setState(() => _status = status)),
            ],
          ),
          if (exiting) ...[
            const SizedBox(height: Space.lg),
            OutlinedButton.icon(
              onPressed: () async {
                final picked = await showDatePicker(context: context, initialDate: DateTime.now(), firstDate: DateTime(2000), lastDate: DateTime(DateTime.now().year + 2));
                if (picked != null) setState(() => _exitDate = picked);
              },
              icon: const Icon(Icons.event_outlined),
              label: Text(_exitDate == null ? 'Choose exit date' : 'Exit date ${Fmt.apiDate(_exitDate!)}'),
            ),
          ],
          const SizedBox(height: Space.lg),
          TextField(controller: _reason, maxLength: 255, decoration: const InputDecoration(labelText: 'Reason (optional)')),
          FilledButton(
            onPressed: _busy ? null : _save,
            child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white)) : const Text('Save'),
          ),
        ],
      ),
    );
  }
}

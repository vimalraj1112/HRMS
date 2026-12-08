import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/status_badge.dart';
import '../../dashboard/data/dashboard_repository.dart';
import '../data/leave_repository.dart';
import '../domain/leave.dart';

enum LeaveDetailMode { mine, approver }

Future<void> showLeaveDetail(BuildContext context, LeaveRequest request, {required LeaveDetailMode mode}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _LeaveDetail(request: request, mode: mode),
  );
}

class _LeaveDetail extends ConsumerStatefulWidget {
  const _LeaveDetail({required this.request, required this.mode});

  final LeaveRequest request;
  final LeaveDetailMode mode;

  @override
  ConsumerState<_LeaveDetail> createState() => _LeaveDetailState();
}

class _LeaveDetailState extends ConsumerState<_LeaveDetail> {
  bool _busy = false;

  Future<void> _run(Future<LeaveRequest> Function() action, String success) async {
    setState(() => _busy = true);
    try {
      await action();
      ref.read(leaveRevisionProvider.notifier).bump();
      ref.invalidate(myLeaveBalancesProvider);
      ref.invalidate(dashboardProvider);
      if (!mounted) return;
      Navigator.of(context).pop();
      showSnack(context, success);
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _approve() async {
    final remark = await askForText(context, title: 'Approve leave?', label: 'Remark (optional)', confirmLabel: 'Approve');
    if (remark == null || !mounted) return;
    await _run(() => ref.read(leaveRepositoryProvider).decide(widget.request.id, approve: true, remark: remark), 'Leave approved');
  }

  Future<void> _reject() async {
    final remark = await askForText(
      context,
      title: 'Reject leave?',
      label: 'Reason',
      message: '${widget.request.employee.firstName} will see this reason.',
      confirmLabel: 'Reject',
      required: true,
      destructive: true,
    );
    if (remark == null || !mounted) return;
    await _run(() => ref.read(leaveRepositoryProvider).decide(widget.request.id, approve: false, remark: remark), 'Leave rejected');
  }

  Future<void> _cancel() async {
    final reason = await askForText(context, title: 'Cancel this leave?', label: 'Reason', confirmLabel: 'Cancel leave', required: true, destructive: true);
    if (reason == null || !mounted) return;
    await _run(() => ref.read(leaveRepositoryProvider).cancel(widget.request.id, reason), 'Leave cancelled');
  }

  @override
  Widget build(BuildContext context) {
    final request = widget.request;
    final theme = Theme.of(context);
    final unit = request.leaveType.unit == 'HOURS' ? 'hours' : (request.totalDays == 1 ? 'day' : 'days');
    final canCancel = widget.mode == LeaveDetailMode.mine && (request.status == 'PENDING' || request.status == 'APPROVED');
    final canDecide = widget.mode == LeaveDetailMode.approver && request.status == 'PENDING';

    return SingleChildScrollView(
      padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          if (widget.mode == LeaveDetailMode.approver) ...[
            Row(
              children: [
                PersonAvatar(firstName: request.employee.firstName, lastName: request.employee.lastName, size: 44),
                const SizedBox(width: Space.md),
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Text(request.employee.fullName, style: theme.textTheme.titleMedium),
                      Text(
                        [request.employee.employeeCode, ?request.employee.department].join(' · '),
                        style: theme.textTheme.bodySmall,
                      ),
                    ],
                  ),
                ),
              ],
            ),
            const SizedBox(height: Space.lg),
          ],
          Row(
            children: [
              Expanded(child: Text(request.leaveType.name, style: theme.textTheme.titleLarge)),
              StatusBadge(request.status),
            ],
          ),
          const SizedBox(height: Space.sm),
          Text('${Fmt.dayRange(request.startDate, request.endDate)} · ${Fmt.days(request.totalDays)} $unit', style: theme.textTheme.bodyMedium),
          const SizedBox(height: Space.lg),
          AppCard(
            padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.xs),
            child: Column(
              children: [
                InfoRow('Reason', request.reason),
                if (request.contactDuringLeave != null) InfoRow('Contact', request.contactDuringLeave),
                InfoRow('Applied', Fmt.instant(request.appliedAt)),
                InfoRow('Paid leave', request.leaveType.isPaid ? 'Yes' : 'No (loss of pay)'),
                if (request.cancellationReason != null) InfoRow('Cancelled because', request.cancellationReason),
              ],
            ),
          ),
          const SizedBox(height: Space.lg),
          Text('Approvals', style: theme.textTheme.titleSmall),
          const SizedBox(height: Space.sm),
          _Stage(title: 'Manager${request.managerName == null ? '' : ' · ${request.managerName}'}', stage: request.managerStage, remark: request.managerRemark, at: request.managerActionAt),
          const SizedBox(height: Space.sm),
          _Stage(title: 'HR', stage: request.hrStage, remark: request.hrRemark, at: request.hrActionAt),
          if (canDecide) ...[
            const SizedBox(height: Space.xl),
            Row(
              children: [
                Expanded(
                  child: OutlinedButton(
                    onPressed: _busy ? null : _reject,
                    style: OutlinedButton.styleFrom(foregroundColor: AppColors.rose700, side: const BorderSide(color: AppColors.rose200)),
                    child: const Text('Reject'),
                  ),
                ),
                const SizedBox(width: Space.md),
                Expanded(
                  child: FilledButton(
                    onPressed: _busy ? null : _approve,
                    child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white)) : const Text('Approve'),
                  ),
                ),
              ],
            ),
          ],
          if (canCancel) ...[
            const SizedBox(height: Space.xl),
            OutlinedButton(
              onPressed: _busy ? null : _cancel,
              style: OutlinedButton.styleFrom(foregroundColor: AppColors.rose700, side: const BorderSide(color: AppColors.rose200)),
              child: const Text('Cancel this leave'),
            ),
          ],
        ],
      ),
    );
  }
}

class _Stage extends StatelessWidget {
  const _Stage({required this.title, required this.stage, this.remark, this.at});

  final String title;
  final String stage;
  final String? remark;
  final DateTime? at;

  @override
  Widget build(BuildContext context) {
    final icon = switch (stage) {
      'APPROVED' => Icons.check_circle_rounded,
      'REJECTED' => Icons.cancel_rounded,
      'SKIPPED' => Icons.remove_circle_outline_rounded,
      _ => Icons.schedule_rounded,
    };
    final tone = StatusBadge.toneFor(stage);
    return Container(
      padding: const EdgeInsets.all(Space.md),
      decoration: BoxDecoration(color: AppColors.slate50, borderRadius: BorderRadius.circular(Radii.md), border: Border.all(color: AppColors.slate200)),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Icon(icon, size: 20, color: stage == 'SKIPPED' ? AppColors.slate400 : tone.foreground),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(title, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                Text(
                  [Fmt.humanize(stage), if (at != null) Fmt.instant(at)].join(' · '),
                  style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                ),
                if (remark != null) ...[const SizedBox(height: 4), Text('"$remark"', style: const TextStyle(fontSize: 13, color: AppColors.slate700))],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

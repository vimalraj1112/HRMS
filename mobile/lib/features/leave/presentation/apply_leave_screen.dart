import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/states.dart';
import '../../dashboard/data/dashboard_repository.dart';
import '../data/leave_repository.dart';
import '../domain/leave.dart';

class ApplyLeaveScreen extends ConsumerStatefulWidget {
  const ApplyLeaveScreen({super.key});

  @override
  ConsumerState<ApplyLeaveScreen> createState() => _ApplyLeaveScreenState();
}

class _ApplyLeaveScreenState extends ConsumerState<ApplyLeaveScreen> {
  final _formKey = GlobalKey<FormState>();
  final _reason = TextEditingController();
  final _contact = TextEditingController();
  String? _typeId;
  DateTimeRange? _range;
  bool _busy = false;
  ApiException? _error;

  @override
  void dispose() {
    _reason.dispose();
    _contact.dispose();
    super.dispose();
  }

  Future<void> _pickDates() async {
    final now = DateTime.now();
    final picked = await showDateRangePicker(
      context: context,
      firstDate: DateTime(now.year - 1, now.month, now.day),
      lastDate: DateTime(now.year + 1, 12, 31),
      initialDateRange: _range,
      helpText: 'Select leave dates',
      saveText: 'Done',
    );
    if (picked != null) setState(() => _range = picked);
  }

  Future<void> _submit() async {
    if (_busy) return;
    final valid = _formKey.currentState?.validate() ?? false;
    if (_range == null) {
      setState(() => _error = const ApiException('Choose the dates you will be away.'));
      return;
    }
    if (!valid) return;
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref.read(leaveRepositoryProvider).apply(
        leaveTypeId: _typeId!,
        start: _range!.start,
        end: _range!.end,
        reason: _reason.text.trim(),
        contact: _contact.text,
      );
      ref.read(leaveRevisionProvider.notifier).bump();
      ref.invalidate(myLeaveBalancesProvider);
      ref.invalidate(dashboardProvider);
      if (!mounted) return;
      showSnack(context, 'Leave request sent for approval');
      context.pop();
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final types = ref.watch(leaveTypesProvider);
    final balances = ref.watch(myLeaveBalancesProvider).value ?? const <LeaveBalance>[];
    LeaveBalance? balanceFor(String? id) => balances.where((balance) => balance.leaveType.id == id).firstOrNull;
    final selected = balanceFor(_typeId);
    final range = _range;
    final calendarDays = range == null ? 0 : range.end.difference(range.start).inDays + 1;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: AsyncBody<List<LeaveTypeRef>>(
        value: types,
        onRetry: () => ref.invalidate(leaveTypesProvider),
        data: (items) => Form(
          key: _formKey,
          child: ListView(
            padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
            children: [
              const PageHeader(
                title: 'Apply for leave',
                description: 'Choose the leave type and dates. Your manager and HR approve it.',
                breadcrumbs: [Breadcrumb('Home', '/dashboard'), Breadcrumb('Leave'), Breadcrumb('My leave', '/leaves/my'), Breadcrumb('Apply for leave')],
              ),
              if (_error != null) ...[
                InfoBanner(message: _error!.message, tone: Tone.danger, icon: Icons.error_outline_rounded),
                const SizedBox(height: Space.lg),
              ],
              DropdownButtonFormField<String>(
                initialValue: _typeId,
                isExpanded: true,
                decoration: const InputDecoration(labelText: 'Leave type', prefixIcon: Icon(Icons.category_outlined)),
                items: [
                  for (final type in items)
                    DropdownMenuItem(
                      value: type.id,
                      child: Row(
                        children: [
                          Container(width: 8, height: 8, decoration: BoxDecoration(color: AppColors.fromHex(type.color) ?? AppColors.brand600, shape: BoxShape.circle)),
                          const SizedBox(width: Space.sm),
                          Expanded(child: Text(type.name, overflow: TextOverflow.ellipsis)),
                          if (balanceFor(type.id) != null)
                            Text('${Fmt.days(balanceFor(type.id)!.available)} left', style: const TextStyle(fontSize: 12.5, color: AppColors.slate500)),
                        ],
                      ),
                    ),
                ],
                onChanged: _busy ? null : (value) => setState(() => _typeId = value),
                validator: (value) => value == null ? 'Choose a leave type' : null,
              ),
              if (selected != null || (_typeId != null && items.any((type) => type.id == _typeId && type.minDaysNotice > 0))) ...[
                const SizedBox(height: Space.sm),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Text(
                    [
                      if (selected != null) '${Fmt.days(selected.available)} ${selected.leaveType.unit == 'HOURS' ? 'hours' : 'days'} available',
                      for (final type in items.where((type) => type.id == _typeId && type.minDaysNotice > 0)) 'Apply ${type.minDaysNotice} days ahead',
                    ].join(' · '),
                    style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                  ),
                ),
              ],
              const SizedBox(height: Space.lg),
              InkWell(
                onTap: _busy ? null : _pickDates,
                borderRadius: BorderRadius.circular(Radii.md),
                child: InputDecorator(
                  decoration: const InputDecoration(labelText: 'Dates', prefixIcon: Icon(Icons.date_range_outlined), suffixIcon: Icon(Icons.expand_more_rounded)),
                  child: Text(
                    range == null ? 'Select dates' : Fmt.dayRange(DateTime.utc(range.start.year, range.start.month, range.start.day), DateTime.utc(range.end.year, range.end.month, range.end.day)),
                    style: TextStyle(color: range == null ? AppColors.slate400 : AppColors.slate900),
                  ),
                ),
              ),
              if (range != null) ...[
                const SizedBox(height: Space.sm),
                Padding(
                  padding: const EdgeInsets.symmetric(horizontal: 4),
                  child: Text(
                    '$calendarDays calendar ${calendarDays == 1 ? 'day' : 'days'}. Weekly offs and holidays are worked out by your company\'s leave rules when you submit.',
                    style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                  ),
                ),
              ],
              const SizedBox(height: Space.lg),
              TextFormField(
                controller: _reason,
                enabled: !_busy,
                minLines: 3,
                maxLines: 6,
                maxLength: 500,
                textCapitalization: TextCapitalization.sentences,
                decoration: const InputDecoration(labelText: 'Reason', alignLabelWithHint: true, hintText: 'Let your approver know why'),
                validator: (value) => (value ?? '').trim().length < 3 ? 'Give a short reason' : null,
              ),
              TextFormField(
                controller: _contact,
                enabled: !_busy,
                keyboardType: TextInputType.phone,
                decoration: const InputDecoration(labelText: 'Contact while away (optional)', prefixIcon: Icon(Icons.phone_outlined)),
              ),
              const SizedBox(height: Space.xxl),
              FilledButton(
                onPressed: _busy ? null : _submit,
                child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white)) : const Text('Submit request'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

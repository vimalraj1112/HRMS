import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/dialogs.dart';
import '../data/attendance_repository.dart';

/// Asks the approver to fix a day's times. Nothing changes until they approve.
Future<void> showCorrectionSheet(BuildContext context, {required DateTime date, TimeOfDay? checkIn, TimeOfDay? checkOut}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    builder: (_) => _CorrectionSheet(date: date, initialIn: checkIn, initialOut: checkOut),
  );
}

class _CorrectionSheet extends ConsumerStatefulWidget {
  const _CorrectionSheet({required this.date, this.initialIn, this.initialOut});

  final DateTime date;
  final TimeOfDay? initialIn;
  final TimeOfDay? initialOut;

  @override
  ConsumerState<_CorrectionSheet> createState() => _CorrectionSheetState();
}

class _CorrectionSheetState extends ConsumerState<_CorrectionSheet> {
  final _reason = TextEditingController();
  late TimeOfDay? _in = widget.initialIn;
  late TimeOfDay? _out = widget.initialOut;
  bool _busy = false;
  String? _error;

  @override
  void dispose() {
    _reason.dispose();
    super.dispose();
  }

  static String _hhmm(TimeOfDay time) => '${time.hour.toString().padLeft(2, '0')}:${time.minute.toString().padLeft(2, '0')}';

  Future<void> _pick(bool isIn) async {
    final picked = await showTimePicker(
      context: context,
      initialTime: (isIn ? _in : _out) ?? (isIn ? const TimeOfDay(hour: 9, minute: 30) : const TimeOfDay(hour: 18, minute: 30)),
      builder: (context, child) => MediaQuery(data: MediaQuery.of(context).copyWith(alwaysUse24HourFormat: true), child: child!),
    );
    if (picked == null) return;
    setState(() => isIn ? _in = picked : _out = picked);
  }

  Future<void> _submit() async {
    if (_busy) return;
    final reason = _reason.text.trim();
    if (_in == null && _out == null) return setState(() => _error = 'Give the check-in time, the check-out time, or both.');
    if (reason.length < 5) return setState(() => _error = 'Say briefly what happened (at least 5 characters).');
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      await ref
          .read(attendanceRepositoryProvider)
          .requestCorrection(date: widget.date, reason: reason, checkIn: _in == null ? null : _hhmm(_in!), checkOut: _out == null ? null : _hhmm(_out!));
      if (!mounted) return;
      Navigator.of(context).pop();
      showSnack(context, 'Correction sent for approval');
    } on ApiException catch (error) {
      if (mounted) setState(() => _error = error.message);
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, MediaQuery.of(context).viewInsets.bottom + Space.xl),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Text('Request a correction', style: Theme.of(context).textTheme.titleLarge),
          const SizedBox(height: 4),
          Text('For ${Fmt.longDay(widget.date)}. Your approver reviews it before anything changes.', style: Theme.of(context).textTheme.bodySmall),
          const SizedBox(height: Space.xl),
          Row(
            children: [
              Expanded(child: _TimeField(label: 'Check-in', value: _in == null ? null : _hhmm(_in!), onTap: () => _pick(true))),
              const SizedBox(width: Space.md),
              Expanded(child: _TimeField(label: 'Check-out', value: _out == null ? null : _hhmm(_out!), onTap: () => _pick(false))),
            ],
          ),
          const SizedBox(height: Space.lg),
          TextField(
            controller: _reason,
            minLines: 2,
            maxLines: 4,
            maxLength: 500,
            textCapitalization: TextCapitalization.sentences,
            decoration: const InputDecoration(labelText: 'What happened?', hintText: 'e.g. Forgot to clock out after a client call', alignLabelWithHint: true),
          ),
          if (_error != null) ...[
            Text(_error!, style: const TextStyle(color: AppColors.rose700, fontSize: 13)),
            const SizedBox(height: Space.md),
          ],
          FilledButton(
            onPressed: _busy ? null : _submit,
            child: _busy ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white)) : const Text('Send for approval'),
          ),
        ],
      ),
    );
  }
}

class _TimeField extends StatelessWidget {
  const _TimeField({required this.label, required this.value, required this.onTap});

  final String label;
  final String? value;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(Radii.md),
      child: InputDecorator(
        decoration: InputDecoration(labelText: label, suffixIcon: const Icon(Icons.schedule_rounded)),
        child: Text(value ?? 'Not changed', style: TextStyle(color: value == null ? AppColors.slate400 : AppColors.slate900)),
      ),
    );
  }
}

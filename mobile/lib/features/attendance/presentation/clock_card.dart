import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../core/widgets/web_ui.dart';
import '../../dashboard/data/dashboard_repository.dart';
import '../data/attendance_repository.dart';
import '../domain/attendance.dart';
import 'correction_sheet.dart';

const _locations = ['Office', 'Home', 'Client site'];

/// Clock in / clock out, driven entirely by `GET /attendance/my/today`.
///
/// The ticking clock is the office's wall clock (the server's `now` plus the
/// time since it was fetched), so it matches the web app and the server's
/// late-mark rules even when the phone is in another time zone.
class ClockCard extends ConsumerStatefulWidget {
  const ClockCard({super.key});

  @override
  ConsumerState<ClockCard> createState() => _ClockCardState();
}

class _ClockCardState extends ConsumerState<ClockCard> {
  Timer? _ticker;
  TodayAttendance? _data;
  DateTime _fetchedAt = DateTime.now();
  String _location = _locations.first;
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 1), (_) {
      if (mounted && _data != null) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  DateTime get _officeNow => (_data?.now ?? DateTime.now().toUtc()).add(DateTime.now().difference(_fetchedAt));

  void _refreshAll() {
    ref.invalidate(todayAttendanceProvider);
    ref.invalidate(myMonthAttendanceProvider);
    ref.invalidate(dashboardProvider);
  }

  Future<void> _clockIn() async {
    if (_busy) return;
    setState(() => _busy = true);
    try {
      final record = await ref.read(attendanceRepositoryProvider).clockIn(workFrom: _location);
      if (!mounted) return;
      final at = Fmt.wallTime(record.checkIn);
      showSnack(context, record.status == 'LATE' ? 'Clocked in at $at, marked late' : 'Clocked in at $at');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      _refreshAll();
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _clockOut(TodayAttendance data) async {
    if (_busy) return;
    final since = data.record?.checkIn;
    final elapsed = since == null ? 0 : _officeNow.difference(since).inMinutes;
    if (elapsed < data.policy.halfDayMinutes) {
      final ok = await confirmAction(
        context,
        title: 'Clock out early?',
        message:
            'You have worked ${Fmt.duration(elapsed)} today. Clocking out before ${Fmt.duration(data.policy.halfDayMinutes)} records today as a half day, and you cannot clock in again until tomorrow.',
        confirmLabel: 'Clock out',
      );
      if (!ok || !mounted) return;
    }
    setState(() => _busy = true);
    try {
      final record = await ref.read(attendanceRepositoryProvider).clockOut();
      if (mounted) showSnack(context, 'Clocked out at ${Fmt.wallTime(record.checkOut)} · ${Fmt.duration(record.totalMinutes)} worked');
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      _refreshAll();
      if (mounted) setState(() => _busy = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final today = ref.watch(todayAttendanceProvider);
    final data = today.value;
    if (data != null && !identical(data, _data)) {
      _data = data;
      _fetchedAt = DateTime.now();
    }

    if (data == null) {
      if (today.hasError) {
        return AppCard(padding: EdgeInsets.zero, child: ErrorState(error: today.error, compact: true, onRetry: () => ref.invalidate(todayAttendanceProvider)));
      }
      return const AppCard(
        child: Row(
          children: [
            Skeleton(height: 52, width: 52, radius: 16),
            SizedBox(width: Space.lg),
            Expanded(child: Column(crossAxisAlignment: CrossAxisAlignment.start, children: [Skeleton(height: 26, width: 110), SizedBox(height: 8), Skeleton(height: 12, width: 170)])),
          ],
        ),
      );
    }

    final record = data.record;
    final working = record?.checkIn != null && record?.checkOut == null;
    final done = record?.checkIn != null && record?.checkOut != null;
    final dayLabel = [
      Fmt.longDay(data.date),
      if (data.holiday != null) data.holiday!,
      if (data.holiday == null && data.isWeekend) 'Weekly off',
    ].join(' · ');

    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(
            padding: const EdgeInsets.all(Space.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                Row(
                  children: [
                    Container(
                      width: 52,
                      height: 52,
                      decoration: BoxDecoration(
                        color: working ? AppColors.brand50 : AppColors.slate50,
                        borderRadius: BorderRadius.circular(16),
                        border: Border.all(color: working ? AppColors.brand200 : AppColors.slate200),
                      ),
                      child: Icon(Icons.schedule_rounded, color: working ? AppColors.brand600 : AppColors.slate500),
                    ),
                    const SizedBox(width: Space.lg),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            Fmt.wallTime(_officeNow),
                            style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, letterSpacing: -0.8, color: AppColors.slate900, fontFeatures: [FontFeature.tabularFigures()]),
                          ),
                          Text(dayLabel, style: const TextStyle(fontSize: 13, color: AppColors.slate500)),
                        ],
                      ),
                    ),
                  ],
                ),
                const SizedBox(height: Space.lg),
                if (record == null && data.onLeave != null)
                  _StatusLine(icon: Icons.flight_takeoff_rounded, tone: Tone.accent, text: 'You are on approved ${data.onLeave!.toLowerCase()} today. Enjoy your time off.')
                else if (record == null)
                  _ReadyControls(
                    location: _location,
                    busy: _busy,
                    policyLine:
                        '${data.policy.shiftName} ${data.policy.officeStart}–${data.policy.officeEnd}${data.policy.overnight ? ' (ends next day)' : ''} · late after ${data.policy.lateAfter}',
                    onLocation: (value) => setState(() => _location = value),
                    onClockIn: _clockIn,
                  )
                else if (working)
                  _WorkingControls(data: data, officeNow: _officeNow, busy: _busy, onClockOut: () => _clockOut(data))
                else if (done)
                  _StatusLine(
                    icon: Icons.check_circle_rounded,
                    tone: Tone.success,
                    text: 'Done for today · ${Fmt.duration(record.totalMinutes)}',
                    detail: '${Fmt.wallTime(record.checkIn)} – ${Fmt.wallTime(record.checkOut)}',
                    badge: StatusBadge(record.status),
                  )
                else
                  _StatusLine(
                    icon: Icons.event_available_rounded,
                    tone: Tone.neutral,
                    text: 'Today is recorded by HR. Ask HR if this is wrong.',
                    badge: StatusBadge(record.status),
                  ),
              ],
            ),
          ),
          if (data.missedClockOut != null)
            Container(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
              decoration: const BoxDecoration(
                color: AppColors.amber50,
                border: Border(top: BorderSide(color: AppColors.amber200)),
                borderRadius: BorderRadius.vertical(bottom: Radius.circular(Radii.lg)),
              ),
              child: Row(
                children: [
                  const Icon(Icons.warning_amber_rounded, size: 18, color: AppColors.amber800),
                  const SizedBox(width: Space.sm),
                  Expanded(
                    child: Text('You did not clock out on ${Fmt.day(data.missedClockOut)}.', style: const TextStyle(fontSize: 13, color: AppColors.amber800)),
                  ),
                  TextButton(
                    onPressed: () => showCorrectionSheet(context, date: data.missedClockOut!),
                    style: TextButton.styleFrom(foregroundColor: AppColors.amber800, padding: const EdgeInsets.symmetric(horizontal: 8)),
                    child: const Text('Fix it'),
                  ),
                ],
              ),
            ),
        ],
      ),
    );
  }
}

class _ReadyControls extends StatelessWidget {
  const _ReadyControls({required this.location, required this.busy, required this.policyLine, required this.onLocation, required this.onClockIn});

  final String location;
  final bool busy;
  final String policyLine;
  final ValueChanged<String> onLocation;
  final VoidCallback onClockIn;

  @override
  Widget build(BuildContext context) {
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        SegmentedButton<String>(
          showSelectedIcon: false,
          segments: [for (final option in _locations) ButtonSegment(value: option, label: Text(option))],
          selected: {location},
          onSelectionChanged: busy ? null : (selection) => onLocation(selection.first),
        ),
        const SizedBox(height: Space.md),
        FilledButton.icon(
          onPressed: busy ? null : onClockIn,
          icon: busy
              ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2, color: AppColors.white))
              : const Icon(Icons.login_rounded),
          label: const Text('Clock in'),
        ),
        const SizedBox(height: Space.sm),
        Text(policyLine, textAlign: TextAlign.center, style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
      ],
    );
  }
}

class _WorkingControls extends StatelessWidget {
  const _WorkingControls({required this.data, required this.officeNow, required this.busy, required this.onClockOut});

  final TodayAttendance data;
  final DateTime officeNow;
  final bool busy;
  final VoidCallback onClockOut;

  @override
  Widget build(BuildContext context) {
    final record = data.record!;
    final elapsed = officeNow.difference(record.checkIn!).inMinutes;
    final expected = data.policy.expectedWorkMinutes;
    final progress = expected <= 0 ? 0.0 : (elapsed / expected).clamp(0.0, 1.0);
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        Row(
          children: [
            Container(width: 8, height: 8, decoration: const BoxDecoration(color: AppColors.brand500, shape: BoxShape.circle)),
            const SizedBox(width: Space.sm),
            Text(
              '${data.carriedOver ? 'Night shift since' : 'In since'} ${Fmt.wallTime(record.checkIn)}',
              style: const TextStyle(fontSize: 13.5, color: AppColors.slate600),
            ),
            const Spacer(),
            if (record.status == 'LATE') const StatusBadge('LATE'),
            if (record.workFrom != null) ...[const SizedBox(width: 6), StatusBadge('NEUTRAL', label: record.workFrom)],
          ],
        ),
        const SizedBox(height: Space.md),
        Row(
          crossAxisAlignment: CrossAxisAlignment.end,
          children: [
            Text(
              Fmt.duration(elapsed),
              style: const TextStyle(fontSize: 24, fontWeight: FontWeight.w700, color: AppColors.slate900, fontFeatures: [FontFeature.tabularFigures()]),
            ),
            const SizedBox(width: Space.sm),
            Padding(
              padding: const EdgeInsets.only(bottom: 4),
              child: Text(
                elapsed > expected ? '${Fmt.duration(elapsed - expected)} overtime' : 'of ${Fmt.duration(expected)}',
                style: const TextStyle(fontSize: 13, color: AppColors.slate500),
              ),
            ),
          ],
        ),
        const SizedBox(height: Space.sm),
        ClipRRect(borderRadius: BorderRadius.circular(99), child: LinearProgressIndicator(value: progress, minHeight: 6)),
        const SizedBox(height: Space.lg),
        OutlinedButton.icon(
          onPressed: busy ? null : onClockOut,
          icon: busy ? const SizedBox(width: 18, height: 18, child: CircularProgressIndicator(strokeWidth: 2.2)) : const Icon(Icons.logout_rounded),
          label: const Text('Clock out'),
        ),
      ],
    );
  }
}

class _StatusLine extends StatelessWidget {
  const _StatusLine({required this.icon, required this.tone, required this.text, this.detail, this.badge});

  final IconData icon;
  final Tone tone;
  final String text;
  final String? detail;
  final Widget? badge;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        IconTile(icon, tone: tone, size: 40),
        const SizedBox(width: Space.md),
        Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(text, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900)),
              if (detail != null) ...[const SizedBox(height: 2), Text(detail!, style: const TextStyle(fontSize: 13, color: AppColors.slate500))],
            ],
          ),
        ),
        ?badge,
      ],
    );
  }
}

/// The compact clock control in the web dashboard's header (`ClockButton`).
class ClockButton extends ConsumerStatefulWidget {
  const ClockButton({super.key});

  @override
  ConsumerState<ClockButton> createState() => _ClockButtonState();
}

class _ClockButtonState extends ConsumerState<ClockButton> {
  Timer? _ticker;
  TodayAttendance? _data;
  DateTime _fetchedAt = DateTime.now();
  bool _busy = false;

  @override
  void initState() {
    super.initState();
    _ticker = Timer.periodic(const Duration(seconds: 30), (_) {
      if (mounted) setState(() {});
    });
  }

  @override
  void dispose() {
    _ticker?.cancel();
    super.dispose();
  }

  DateTime get _officeNow => (_data?.now ?? DateTime.now().toUtc()).add(DateTime.now().difference(_fetchedAt));

  Future<void> _run(Future<AttendanceRecord> Function() action, String Function(AttendanceRecord record) message) async {
    setState(() => _busy = true);
    try {
      final record = await action();
      if (mounted) showSnack(context, message(record));
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      ref.invalidate(todayAttendanceProvider);
      ref.invalidate(myMonthAttendanceProvider);
      ref.invalidate(dashboardProvider);
      if (mounted) setState(() => _busy = false);
    }
  }

  Future<void> _clockOut(TodayAttendance data) async {
    final since = data.record?.checkIn;
    final elapsed = since == null ? 0 : _officeNow.difference(since).inMinutes;
    if (elapsed < data.policy.halfDayMinutes) {
      final ok = await confirmAction(
        context,
        title: 'Clock out early?',
        message:
            'You have worked ${Fmt.duration(elapsed)} today. Clocking out before ${Fmt.duration(data.policy.halfDayMinutes)} records today as a half day, and you cannot clock in again until tomorrow.',
        confirmLabel: 'Clock out',
      );
      if (!ok) return;
    }
    await _run(() => ref.read(attendanceRepositoryProvider).clockOut(), (r) => 'Clocked out at ${Fmt.wallTime(r.checkOut)} · ${Fmt.duration(r.totalMinutes)} worked');
  }

  @override
  Widget build(BuildContext context) {
    final data = ref.watch(todayAttendanceProvider).value;
    if (data != null && !identical(data, _data)) {
      _data = data;
      _fetchedAt = DateTime.now();
    }
    final record = data?.record;

    if (data == null) {
      return WebButton(label: 'My attendance', icon: Icons.schedule_rounded, onPressed: () => context.go('/attendance/my'));
    }
    if (record == null && data.onLeave == null) {
      return WebButton(
        label: 'Clock in',
        icon: Icons.login_rounded,
        loading: _busy,
        onPressed: () => _run(
          () => ref.read(attendanceRepositoryProvider).clockIn(workFrom: 'Office'),
          (r) => r.status == 'LATE' ? 'Clocked in at ${Fmt.wallTime(r.checkIn)}, marked late' : 'Clocked in at ${Fmt.wallTime(r.checkIn)}',
        ),
      );
    }
    if (record?.checkIn != null && record?.checkOut == null) {
      final elapsed = _officeNow.difference(record!.checkIn!).inMinutes;
      return Wrap(
        spacing: 8,
        runSpacing: 8,
        children: [
          Container(
            height: 36,
            padding: const EdgeInsets.symmetric(horizontal: 12),
            decoration: BoxDecoration(color: AppColors.brand50, borderRadius: BorderRadius.circular(8), border: Border.all(color: AppColors.brand200)),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              children: [
                Container(width: 8, height: 8, decoration: const BoxDecoration(color: AppColors.brand500, shape: BoxShape.circle)),
                const SizedBox(width: 8),
                Text('In since ${Fmt.wallTime(record.checkIn)} · ', style: const TextStyle(fontSize: 13, color: AppColors.brand800)),
                Text(Fmt.duration(elapsed), style: const TextStyle(fontSize: 13, fontWeight: FontWeight.w600, color: AppColors.brand800)),
              ],
            ),
          ),
          WebButton(label: 'Clock out', icon: Icons.logout_rounded, variant: WebButtonVariant.secondary, loading: _busy, onPressed: () => _clockOut(data)),
        ],
      );
    }
    final done = record?.checkIn != null && record?.checkOut != null;
    return WebButton(
      label: done ? '${Fmt.duration(record!.totalMinutes)} worked today' : 'My attendance',
      icon: done ? Icons.check_circle_outline_rounded : Icons.schedule_rounded,
      variant: WebButtonVariant.secondary,
      onPressed: () => context.go('/attendance/my'),
    );
  }
}

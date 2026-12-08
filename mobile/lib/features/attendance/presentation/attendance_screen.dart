import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../core/widgets/web_ui.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../data/attendance_repository.dart';
import '../domain/attendance.dart';
import 'clock_card.dart';
import 'correction_sheet.dart';

class AttendanceScreen extends ConsumerStatefulWidget {
  const AttendanceScreen({super.key});

  @override
  ConsumerState<AttendanceScreen> createState() => _AttendanceScreenState();
}

class _AttendanceScreenState extends ConsumerState<AttendanceScreen> {
  late Month _month = (year: DateTime.now().year, month: DateTime.now().month);

  bool get _isCurrentMonth => _month.year == DateTime.now().year && _month.month == DateTime.now().month;

  void _shift(int delta) {
    final next = DateTime(_month.year, _month.month + delta);
    setState(() => _month = (year: next.year, month: next.month));
  }

  Future<void> _refresh() async {
    ref.invalidate(todayAttendanceProvider);
    ref.invalidate(myMonthAttendanceProvider(_month));
    await ref.read(myMonthAttendanceProvider(_month).future).catchError((_) => <AttendanceRecord>[]);
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final records = ref.watch(myMonthAttendanceProvider(_month));
    final canSeeTeam = user?.canAny(Perm.attendanceReaders) ?? false;
    final canMark = user?.can(Perm.attendanceMark) ?? false;

    return WebPage(
      onRefresh: _refresh,
      children: [
        PageHeader(
          title: 'My Attendance',
          description: 'Clock in when you start and clock out when you finish. Your history is below.',
          actions: [
            if (canSeeTeam)
              WebButton(label: 'Team attendance', icon: Icons.groups_2_outlined, variant: WebButtonVariant.secondary, onPressed: () => context.go('/attendance/team')),
          ],
        ),
        Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            if (canMark) const ClockCard(),
            const SizedBox(height: Space.lg),
            _MonthBar(
              label: Fmt.monthYear(_month.month, _month.year),
              onPrevious: () => _shift(-1),
              onNext: _isCurrentMonth ? null : () => _shift(1),
            ),
            const SizedBox(height: Space.md),
            records.when(
              loading: () => const SizedBox(height: 320, child: SkeletonList(count: 4, padding: EdgeInsets.zero)),
              error: (error, _) => AppCard(child: ErrorState(error: error, compact: true, onRetry: () => ref.invalidate(myMonthAttendanceProvider(_month)))),
              data: (items) => Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  _MonthSummary(records: items),
                  const SizedBox(height: Space.lg),
                  if (items.isEmpty)
                    const AppCard(
                      child: EmptyState(icon: Icons.event_busy_outlined, title: 'No attendance this month', message: 'Days you clock in, or that HR records, appear here.'),
                    )
                  else
                    AppCard(
                      padding: EdgeInsets.zero,
                      child: Column(
                        children: [
                          for (var i = 0; i < items.length; i++) ...[
                            if (i > 0) const Divider(indent: Space.lg, endIndent: Space.lg),
                            _DayRow(record: items[i]),
                          ],
                        ],
                      ),
                    ),
                ],
              ),
            ),
          ],
        ),
      ],
    );
  }
}

class _MonthBar extends StatelessWidget {
  const _MonthBar({required this.label, required this.onPrevious, required this.onNext});

  final String label;
  final VoidCallback onPrevious;
  final VoidCallback? onNext;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Expanded(child: Text(label, style: Theme.of(context).textTheme.titleMedium)),
        IconButton.outlined(onPressed: onPrevious, tooltip: 'Previous month', icon: const Icon(Icons.chevron_left_rounded)),
        const SizedBox(width: Space.sm),
        IconButton.outlined(onPressed: onNext, tooltip: 'Next month', icon: const Icon(Icons.chevron_right_rounded)),
      ],
    );
  }
}

/// Counts of the statuses the server recorded this month.
class _MonthSummary extends StatelessWidget {
  const _MonthSummary({required this.records});

  final List<AttendanceRecord> records;

  @override
  Widget build(BuildContext context) {
    int count(Set<String> statuses) => records.where((record) => statuses.contains(record.status)).length;
    final worked = records.fold<int>(0, (sum, record) => sum + (record.totalMinutes ?? 0));
    final tiles = [
      ('Present', count({'PRESENT', 'LATE'}), Tone.success),
      ('Late', count({'LATE'}), Tone.warning),
      ('Half day', count({'HALF_DAY'}), Tone.warning),
      ('Absent', count({'ABSENT'}), Tone.danger),
      ('On leave', count({'ON_LEAVE'}), Tone.accent),
    ];
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(Icons.timer_outlined, size: 18, color: AppColors.slate400),
              const SizedBox(width: Space.sm),
              Text('Hours worked', style: Theme.of(context).textTheme.bodySmall),
              const Spacer(),
              Text(Fmt.duration(worked), style: Theme.of(context).textTheme.titleMedium),
            ],
          ),
          const SizedBox(height: Space.lg),
          Row(
            children: [
              for (final tile in tiles)
                Expanded(
                  child: Column(
                    children: [
                      Text('${tile.$2}', style: TextStyle(fontSize: 20, fontWeight: FontWeight.w700, color: tile.$2 == 0 ? AppColors.slate300 : tile.$3.foreground)),
                      const SizedBox(height: 2),
                      Text(tile.$1, style: const TextStyle(fontSize: 11.5, color: AppColors.slate500)),
                    ],
                  ),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _DayRow extends StatelessWidget {
  const _DayRow({required this.record});

  final AttendanceRecord record;

  @override
  Widget build(BuildContext context) {
    final date = record.date.toUtc();
    final hasTimes = record.checkIn != null;
    return InkWell(
      onTap: () => _showDay(context),
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
        child: Row(
          children: [
            SizedBox(
              width: 44,
              child: Column(
                children: [
                  Text('${date.day}', style: const TextStyle(fontSize: 18, fontWeight: FontWeight.w700, color: AppColors.slate900)),
                  Text(Fmt.weekdayDay(record.date).split(',').first, style: const TextStyle(fontSize: 11.5, color: AppColors.slate500)),
                ],
              ),
            ),
            const SizedBox(width: Space.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    hasTimes ? '${Fmt.wallTime(record.checkIn)} – ${record.checkOut == null ? 'now' : Fmt.wallTime(record.checkOut)}' : 'No clock times',
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    [
                      if (record.totalMinutes != null) Fmt.duration(record.totalMinutes),
                      if ((record.lateMinutes ?? 0) > 0) '${record.lateMinutes} min late',
                      if (record.workFrom != null) record.workFrom!,
                      if (record.isCorrected) 'Corrected',
                    ].join(' · '),
                    style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                  ),
                ],
              ),
            ),
            StatusBadge(record.status),
          ],
        ),
      ),
    );
  }

  void _showDay(BuildContext context) {
    TimeOfDay? time(DateTime? value) => value == null ? null : TimeOfDay(hour: value.toUtc().hour, minute: value.toUtc().minute);
    showModalBottomSheet<void>(
      context: context,
      builder: (sheetContext) => SafeArea(
        child: Padding(
          padding: const EdgeInsets.fromLTRB(Space.xl, 0, Space.xl, Space.xl),
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Row(
                children: [
                  Expanded(child: Text(Fmt.longDay(record.date), style: Theme.of(context).textTheme.titleLarge)),
                  StatusBadge(record.status),
                ],
              ),
              const SizedBox(height: Space.md),
              InfoRow('Check-in', Fmt.wallTime(record.checkIn)),
              InfoRow('Check-out', Fmt.wallTime(record.checkOut)),
              InfoRow('Worked', record.totalMinutes == null ? null : Fmt.duration(record.totalMinutes)),
              if ((record.lateMinutes ?? 0) > 0) InfoRow('Late by', '${record.lateMinutes} min'),
              if ((record.overtimeMinutes ?? 0) > 0) InfoRow('Overtime', Fmt.duration(record.overtimeMinutes)),
              InfoRow('Shift', record.shiftName),
              InfoRow('Working from', record.workFrom),
              InfoRow('Recorded by', Fmt.humanize(record.source)),
              if (record.notes != null) InfoRow('Notes', record.notes),
              const SizedBox(height: Space.lg),
              OutlinedButton.icon(
                onPressed: () {
                  Navigator.of(sheetContext).pop();
                  showCorrectionSheet(context, date: record.date, checkIn: time(record.checkIn), checkOut: time(record.checkOut));
                },
                icon: const Icon(Icons.edit_calendar_outlined),
                label: const Text('Request a correction'),
              ),
            ],
          ),
        ),
      ),
    );
  }
}

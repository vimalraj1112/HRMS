import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../core/widgets/web_ui.dart';
import '../data/attendance_repository.dart';
import '../domain/attendance.dart';

/// Team (managers) or company-wide (HR) attendance for one day.
class TeamAttendanceScreen extends ConsumerStatefulWidget {
  const TeamAttendanceScreen({super.key, required this.scope});

  /// `/attendance/team` (team) or `/attendance` (all), as on the web.
  final AttendanceScope scope;

  @override
  ConsumerState<TeamAttendanceScreen> createState() => _TeamAttendanceScreenState();
}

class _TeamAttendanceScreenState extends ConsumerState<TeamAttendanceScreen> {
  DateTime _day = DateTime.now();
  String? _status;

  static const _statuses = ['PRESENT', 'LATE', 'HALF_DAY', 'ABSENT', 'ON_LEAVE'];

  Future<void> _pickDay() async {
    final picked = await showDatePicker(context: context, initialDate: _day, firstDate: DateTime(2020), lastDate: DateTime.now());
    if (picked != null) setState(() => _day = picked);
  }

  @override
  Widget build(BuildContext context) {
    final scope = widget.scope;
    final repository = ref.watch(attendanceRepositoryProvider);
    final all = scope == AttendanceScope.all;

    final header = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        PageHeader(
          title: all ? 'Attendance' : 'Team Attendance',
          description: all ? 'Organisation wide attendance register with monthly summaries.' : 'Attendance for you and your direct reports.',
        ),
        WebCard(
          onTap: _pickDay,
          padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
          child: Row(
            children: [
              const Icon(Icons.calendar_today_outlined, size: 18, color: AppColors.slate500),
              const SizedBox(width: Space.md),
              Expanded(child: Text(Fmt.longDay(DateTime.utc(_day.year, _day.month, _day.day)), style: Theme.of(context).textTheme.titleSmall)),
              const Text('Change', style: TextStyle(fontSize: 13, fontWeight: FontWeight.w500, color: AppColors.brand700)),
            ],
          ),
        ),
        SizedBox(
          height: 52,
          child: ListView(
            scrollDirection: Axis.horizontal,
            padding: const EdgeInsets.symmetric(vertical: Space.sm),
            children: [
              ChoiceChip(label: const Text('All'), selected: _status == null, onSelected: (_) => setState(() => _status = null)),
              for (final status in _statuses) ...[
                const SizedBox(width: Space.sm),
                ChoiceChip(label: Text(Fmt.humanize(status)), selected: _status == status, onSelected: (_) => setState(() => _status = status)),
              ],
            ],
          ),
        ),
        const SizedBox(height: Space.sm),
      ],
    );

    return PagedList<AttendanceRecord>(
              key: ValueKey('${Fmt.apiDate(_day)}-$_status-$scope'),
              fetch: (page) => repository.list(scope, from: _day, to: _day, page: page, limit: 30, status: _status),
              header: header,
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
              empty: const EmptyState(icon: Icons.groups_2_outlined, title: 'No attendance recorded', message: 'Nobody matches this day and filter.'),
              itemBuilder: (context, record) => _PersonDay(record: record),
            );
  }
}

class _PersonDay extends StatelessWidget {
  const _PersonDay({required this.record});

  final AttendanceRecord record;

  @override
  Widget build(BuildContext context) {
    final person = record.employee;
    return AppCard(
      padding: const EdgeInsets.all(Space.md),
      child: Row(
        children: [
          PersonAvatar(firstName: person?.firstName, lastName: person?.lastName, size: 42),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(person?.fullName ?? '—', style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                const SizedBox(height: 2),
                Text(
                  [
                    if (person?.employeeCode.isNotEmpty == true) person!.employeeCode,
                    if (record.checkIn != null) '${Fmt.wallTime(record.checkIn)} – ${record.checkOut == null ? 'in' : Fmt.wallTime(record.checkOut)}',
                    if (record.totalMinutes != null) Fmt.duration(record.totalMinutes),
                  ].join(' · '),
                  style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                ),
              ],
            ),
          ),
          StatusBadge(record.status),
        ],
      ),
    );
  }
}

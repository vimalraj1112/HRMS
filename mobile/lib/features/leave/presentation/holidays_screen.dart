import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:intl/intl.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../data/leave_repository.dart';
import '../domain/leave.dart';

class HolidaysScreen extends ConsumerStatefulWidget {
  const HolidaysScreen({super.key});

  @override
  ConsumerState<HolidaysScreen> createState() => _HolidaysScreenState();
}

class _HolidaysScreenState extends ConsumerState<HolidaysScreen> {
  int _year = DateTime.now().year;

  Widget _header() => PageHeader(
    title: 'Holidays',
    description: 'Company holidays are excluded when working days are calculated for leave.',
    actions: [
      WebButton(label: '', icon: Icons.chevron_left_rounded, variant: WebButtonVariant.secondary, onPressed: () => setState(() => _year--)),
      Container(
        height: 36,
        padding: const EdgeInsets.symmetric(horizontal: 12),
        alignment: Alignment.center,
        child: Text('$_year', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900)),
      ),
      WebButton(label: '', icon: Icons.chevron_right_rounded, variant: WebButtonVariant.secondary, onPressed: () => setState(() => _year++)),
    ],
  );

  @override
  Widget build(BuildContext context) {
    final holidays = ref.watch(holidaysForYearProvider(_year));
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: RefreshIndicator(
        onRefresh: () => ref.refresh(holidaysForYearProvider(_year).future).catchError((_) => <Holiday>[]),
        child: AsyncBody(
          value: holidays,
          onRetry: () => ref.invalidate(holidaysForYearProvider(_year)),
          data: (items) {
            if (items.isEmpty) {
              return ListView(
                padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
                children: [_header(), const SizedBox(height: 40), EmptyState(icon: Icons.celebration_outlined, title: 'No holidays for $_year', message: 'HR has not published the $_year holiday list yet.')],
              );
            }
            final today = DateTime.now();
            final todayUtc = DateTime.utc(today.year, today.month, today.day);
            final byMonth = <int, List<Holiday>>{};
            for (final holiday in items) {
              byMonth.putIfAbsent(holiday.date.toUtc().month, () => []).add(holiday);
            }
            return ListView(
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
              children: [
                _header(),
                for (final entry in byMonth.entries) ...[
                  SectionHeader(DateFormat('MMMM').format(DateTime.utc(_year, entry.key)), padding: const EdgeInsets.fromLTRB(4, Space.lg, 4, Space.sm)),
                  AppCard(
                    padding: EdgeInsets.zero,
                    child: Column(
                      children: [
                        for (var i = 0; i < entry.value.length; i++) ...[
                          if (i > 0) const Divider(indent: Space.lg, endIndent: Space.lg),
                          HolidayRow(holiday: entry.value[i], past: entry.value[i].date.toUtc().isBefore(todayUtc)),
                        ],
                      ],
                    ),
                  ),
                ],
              ],
            );
          },
        ),
      ),
    );
  }
}

class HolidayRow extends StatelessWidget {
  const HolidayRow({super.key, required this.holiday, this.past = false});

  final Holiday holiday;
  final bool past;

  @override
  Widget build(BuildContext context) {
    final date = holiday.date.toUtc();
    return Opacity(
      opacity: past ? 0.55 : 1,
      child: Padding(
        padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
        child: Row(
          children: [
            Container(
              width: 46,
              padding: const EdgeInsets.symmetric(vertical: 6),
              decoration: BoxDecoration(color: AppColors.brand50, borderRadius: BorderRadius.circular(Radii.md)),
              child: Column(
                children: [
                  Text(DateFormat('MMM').format(date).toUpperCase(), style: const TextStyle(fontSize: 10.5, fontWeight: FontWeight.w700, color: AppColors.brand700)),
                  Text('${date.day}', style: const TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: AppColors.brand900)),
                ],
              ),
            ),
            const SizedBox(width: Space.md),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(holiday.name, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                  Text(DateFormat('EEEE').format(date), style: const TextStyle(fontSize: 12.5, color: AppColors.slate500)),
                ],
              ),
            ),
            if (holiday.type != 'PUBLIC') StatusBadge(holiday.type, tone: holiday.type == 'OPTIONAL' ? Tone.info : Tone.accent),
          ],
        ),
      ),
    );
  }
}

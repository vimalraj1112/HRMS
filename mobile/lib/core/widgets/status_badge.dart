import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_colors.dart';
import '../utils/format.dart';

/// Status pill with the same colours as the web app's badges.
class StatusBadge extends StatelessWidget {
  const StatusBadge(this.status, {super.key, this.label, this.tone});

  final String status;
  final String? label;
  final Tone? tone;

  static const _labels = <String, String>{
    'PENDING_VERIFICATION': 'Awaiting email',
    'PENDING_APPROVAL': 'Awaiting approval',
    'HALF_DAY': 'Half day',
    'ON_LEAVE': 'On leave',
    'WEEK_OFF': 'Week off',
    'ON_NOTE': 'On notice',
  };

  static Tone toneFor(String status) {
    switch (status) {
      case 'ACTIVE':
      case 'APPROVED':
      case 'PRESENT':
      case 'ACCEPTED':
      case 'LOCKED':
      case 'SUCCESS':
        return Tone.success;
      case 'PENDING':
      case 'PENDING_APPROVAL':
      case 'PENDING_VERIFICATION':
      case 'LATE':
      case 'HALF_DAY':
      case 'PROCESSED':
      case 'ON_NOTE':
      case 'WARNING':
        return Tone.warning;
      case 'REJECTED':
      case 'ABSENT':
      case 'SUSPENDED':
      case 'TERMINATED':
      case 'REVOKED':
      case 'EXPIRED':
      case 'ERROR':
        return Tone.danger;
      case 'ON_LEAVE':
        return Tone.accent;
      case 'HOLIDAY':
      case 'WEEK_OFF':
      case 'INFO':
      case 'DRAFT':
        return Tone.info;
      default:
        return Tone.neutral;
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = tone ?? toneFor(status);
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 3),
      decoration: BoxDecoration(
        color: colors.background,
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: colors.border),
      ),
      child: Text(
        label ?? _labels[status] ?? Fmt.humanize(status),
        style: TextStyle(fontSize: 11.5, fontWeight: FontWeight.w600, color: colors.foreground, height: 1.3),
      ),
    );
  }
}

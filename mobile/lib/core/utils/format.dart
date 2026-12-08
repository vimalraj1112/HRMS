import 'package:intl/intl.dart';

/// Formatting that matches the web app.
///
/// Two kinds of time come from the API and must not be mixed up:
/// * **Calendar dates** (attendance day, leave dates, holidays) are midnight
///   UTC values that stand for a date, so they are read in UTC.
/// * **Attendance clock times** are the office wall clock written as UTC, so
///   they are also read in UTC, never converted to the phone's time zone.
/// Everything else (applied at, published at...) is a real instant and is
/// shown in the phone's local time.
abstract final class Fmt {
  static final _date = DateFormat('d MMM yyyy');
  static final _dateShort = DateFormat('d MMM');
  static final _weekdayDate = DateFormat('EEE, d MMM');
  static final _longDay = DateFormat('EEEE, d MMMM');
  static final _time = DateFormat('HH:mm');
  static final _dateTime = DateFormat('d MMM yyyy, HH:mm');
  static final _monthYear = DateFormat('MMMM yyyy');
  static final _apiDate = DateFormat('yyyy-MM-dd');
  static final _currency = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 2);
  static final _currencyWhole = NumberFormat.currency(locale: 'en_IN', symbol: '₹', decimalDigits: 0);
  static final _number = NumberFormat.decimalPattern('en_IN');

  /// A calendar date from the API (stored as midnight UTC).
  static String day(DateTime? value, {String fallback = '—'}) => value == null ? fallback : _date.format(value.toUtc());

  static String dayShort(DateTime? value) => value == null ? '—' : _dateShort.format(value.toUtc());

  static String weekdayDay(DateTime? value) => value == null ? '—' : _weekdayDate.format(value.toUtc());

  static String longDay(DateTime? value) => value == null ? '—' : _longDay.format(value.toUtc());

  /// A date range such as "4 – 6 Dec 2026", or a single day when both match.
  static String dayRange(DateTime? start, DateTime? end) {
    if (start == null) return '—';
    if (end == null || isSameDay(start, end)) return day(start);
    final a = start.toUtc();
    final b = end.toUtc();
    if (a.year == b.year) return '${_dateShort.format(a)} – ${_date.format(b)}';
    return '${_date.format(a)} – ${_date.format(b)}';
  }

  static bool isSameDay(DateTime a, DateTime b) {
    final x = a.toUtc();
    final y = b.toUtc();
    return x.year == y.year && x.month == y.month && x.day == y.day;
  }

  /// An attendance clock time (office wall clock written as UTC).
  static String wallTime(DateTime? value) => value == null ? '—' : _time.format(value.toUtc());

  /// A real instant, shown in the phone's time zone.
  static String instant(DateTime? value, {String fallback = '—'}) => value == null ? fallback : _dateTime.format(value.toLocal());

  static String instantDay(DateTime? value) => value == null ? '—' : _date.format(value.toLocal());

  /// "Just now", "5 min ago", "Yesterday", or a date for older items.
  static String relative(DateTime? value, {DateTime? now}) {
    if (value == null) return '';
    final reference = now ?? DateTime.now();
    final diff = reference.difference(value.toLocal());
    if (diff.inSeconds < 60) return 'Just now';
    if (diff.inMinutes < 60) return '${diff.inMinutes} min ago';
    if (diff.inHours < 24) return '${diff.inHours} h ago';
    if (diff.inDays == 1) return 'Yesterday';
    if (diff.inDays < 7) return '${diff.inDays} days ago';
    return _date.format(value.toLocal());
  }

  static String monthYear(int month, int year) => _monthYear.format(DateTime.utc(year, month));

  /// `YYYY-MM-DD` for query strings and request bodies.
  static String apiDate(DateTime value) => _apiDate.format(DateTime(value.year, value.month, value.day));

  static String money(num? value) => _currency.format(value ?? 0);

  static String moneyWhole(num? value) => _currencyWhole.format(value ?? 0);

  static String number(num? value) => _number.format(value ?? 0);

  /// "1.5" stays "1.5", "2.0" becomes "2".
  static String days(num value) => value == value.roundToDouble() ? value.toInt().toString() : value.toStringAsFixed(1);

  /// Minutes as "7h 05m" (or "45m").
  static String duration(num? minutes) {
    final safe = (minutes ?? 0).floor().clamp(0, 1 << 31);
    final hours = safe ~/ 60;
    final rest = (safe % 60).toString().padLeft(2, '0');
    return hours > 0 ? '${hours}h ${rest}m' : '${safe}m';
  }

  /// "FULL_TIME" -> "Full time".
  static String humanize(String? value) {
    if (value == null || value.isEmpty) return '—';
    final words = value.replaceAll('_', ' ').toLowerCase();
    return words[0].toUpperCase() + words.substring(1);
  }

  static String initials(String? first, String? last) {
    final a = (first ?? '').trim();
    final b = (last ?? '').trim();
    final text = '${a.isEmpty ? '' : a[0]}${b.isEmpty ? '' : b[0]}'.toUpperCase();
    return text.isEmpty ? '?' : text;
  }

  static String greeting([DateTime? now]) {
    final hour = (now ?? DateTime.now()).hour;
    if (hour < 12) return 'Good morning';
    if (hour < 17) return 'Good afternoon';
    return 'Good evening';
  }
}

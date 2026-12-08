/// Small, forgiving readers for API JSON.
///
/// The API is typed on the server, but a mobile client must never crash on a
/// field that is unexpectedly null or arrives as a string (Prisma decimals are
/// sometimes serialised that way), so every read goes through these helpers.
library;

typedef Json = Map<String, dynamic>;

Json asJson(Object? value) => value is Map ? Map<String, dynamic>.from(value) : <String, dynamic>{};

Json? asJsonOrNull(Object? value) => value is Map ? Map<String, dynamic>.from(value) : null;

String asString(Object? value, [String fallback = '']) {
  if (value == null) return fallback;
  return value is String ? value : value.toString();
}

String? asStringOrNull(Object? value) {
  if (value == null) return null;
  final text = value is String ? value : value.toString();
  return text.isEmpty ? null : text;
}

double asDouble(Object? value, [double fallback = 0]) {
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value) ?? fallback;
  return fallback;
}

double? asDoubleOrNull(Object? value) {
  if (value == null) return null;
  if (value is num) return value.toDouble();
  if (value is String) return double.tryParse(value);
  return null;
}

int asInt(Object? value, [int fallback = 0]) {
  if (value is int) return value;
  if (value is num) return value.round();
  if (value is String) return int.tryParse(value) ?? double.tryParse(value)?.round() ?? fallback;
  return fallback;
}

int? asIntOrNull(Object? value) => value == null ? null : asInt(value);

bool asBool(Object? value, [bool fallback = false]) {
  if (value is bool) return value;
  if (value is String) return value == 'true';
  return fallback;
}

/// Parses an ISO timestamp. Returns null for missing or malformed values.
DateTime? asDateTime(Object? value) {
  if (value is! String || value.isEmpty) return null;
  return DateTime.tryParse(value);
}

List<T> asList<T>(Object? value, T Function(Json json) parse) {
  if (value is! List) return <T>[];
  return value.whereType<Map<dynamic, dynamic>>().map((item) => parse(Map<String, dynamic>.from(item))).toList();
}

List<String> asStringList(Object? value) {
  if (value is! List) return const <String>[];
  return value.map((item) => item.toString()).toList();
}

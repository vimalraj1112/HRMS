import '../utils/json.dart';

/// One page of a list endpoint: `data` holds the items and `meta` the paging.
class Paged<T> {
  const Paged({required this.items, required this.page, required this.totalPages, required this.total, this.extra = const {}});

  final List<T> items;
  final int page;
  final int totalPages;
  final int total;

  /// Anything else the endpoint put in `meta` (for example `unreadCount`).
  final Json extra;

  bool get hasNext => page < totalPages;

  factory Paged.fromEnvelope(Json envelope, T Function(Json json) parse) {
    final meta = asJson(envelope['meta']);
    final items = asList(envelope['data'], parse);
    return Paged(
      items: items,
      page: asInt(meta['page'], 1),
      totalPages: asInt(meta['totalPages'], 1),
      total: asInt(meta['total'], items.length),
      extra: meta,
    );
  }
}

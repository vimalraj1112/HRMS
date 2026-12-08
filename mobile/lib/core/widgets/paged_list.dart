import 'package:material_ui/material_ui.dart';

import '../../app/theme/app_theme.dart';
import '../api/paged.dart';
import 'states.dart';

/// An endless list backed by a paginated endpoint.
///
/// Loads page 1, then the next page as the end comes into view. Supports
/// pull-to-refresh, shows a skeleton first, an empty state when there is
/// nothing, and a retry row when a later page fails. Give it a new [Key] to
/// start over (for example when a search term changes).
class PagedList<T> extends StatefulWidget {
  const PagedList({
    super.key,
    required this.fetch,
    required this.itemBuilder,
    required this.empty,
    this.padding = const EdgeInsets.fromLTRB(Space.page, Space.md, Space.page, 96),
    this.separator = const SizedBox(height: Space.md),
    this.header,
    this.onLoaded,
  });

  final Future<Paged<T>> Function(int page) fetch;
  final Widget Function(BuildContext context, T item) itemBuilder;
  final Widget empty;
  final EdgeInsetsGeometry padding;
  final Widget separator;

  /// Scrolls with the list, above the first item.
  final Widget? header;

  /// Called after each page with the full page (to read extra meta).
  final void Function(Paged<T> page)? onLoaded;

  @override
  State<PagedList<T>> createState() => PagedListState<T>();
}

class PagedListState<T> extends State<PagedList<T>> {
  final _items = <T>[];
  int _page = 0;
  bool _hasNext = true;
  bool _loading = false;
  Object? _error;
  int _generation = 0;

  List<T> get items => List.unmodifiable(_items);

  @override
  void initState() {
    super.initState();
    _loadMore();
  }

  /// Reloads from the first page, keeping the current rows until it arrives.
  Future<void> refresh() async {
    final generation = ++_generation;
    try {
      final first = await widget.fetch(1);
      if (!mounted || generation != _generation) return;
      setState(() {
        _items
          ..clear()
          ..addAll(first.items);
        _page = first.page;
        _hasNext = first.hasNext;
        _error = null;
        _loading = false;
      });
      widget.onLoaded?.call(first);
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() => _error = error);
    }
  }

  /// Replaces one row in place (e.g. after marking it read).
  void replaceWhere(bool Function(T item) test, T replacement) {
    final index = _items.indexWhere(test);
    if (index >= 0) setState(() => _items[index] = replacement);
  }

  Future<void> _loadMore() async {
    if (_loading || !_hasNext) return;
    final generation = _generation;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final next = await widget.fetch(_page + 1);
      if (!mounted || generation != _generation) return;
      setState(() {
        _items.addAll(next.items);
        _page = next.page;
        _hasNext = next.hasNext && next.items.isNotEmpty;
        _loading = false;
      });
      widget.onLoaded?.call(next);
    } catch (error) {
      if (!mounted || generation != _generation) return;
      setState(() {
        _error = error;
        _loading = false;
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final firstLoad = _items.isEmpty && _page == 0;
    if (firstLoad && _error != null) {
      return LayoutBuilder(
        builder: (context, constraints) => RefreshIndicator(
          onRefresh: refresh,
          child: SingleChildScrollView(
            physics: const AlwaysScrollableScrollPhysics(),
            child: SizedBox(height: constraints.maxHeight, child: ErrorState(error: _error, onRetry: _loadMore)),
          ),
        ),
      );
    }
    if (firstLoad) return const SkeletonList();

    final header = widget.header;
    final showEmpty = _items.isEmpty && !_loading;
    final footerCount = (_hasNext || _error != null) ? 1 : 0;
    final headerCount = header == null ? 0 : 1;

    return RefreshIndicator(
      onRefresh: refresh,
      child: showEmpty
          ? LayoutBuilder(
              builder: (context, constraints) => SingleChildScrollView(
                physics: const AlwaysScrollableScrollPhysics(),
                child: ConstrainedBox(
                  constraints: BoxConstraints(minHeight: constraints.maxHeight),
                  child: Column(
                    children: [
                      if (header != null) Padding(padding: widget.padding.resolve(TextDirection.ltr).copyWith(bottom: 0), child: header),
                      widget.empty,
                    ],
                  ),
                ),
              ),
            )
          : ListView.separated(
              padding: widget.padding,
              physics: const AlwaysScrollableScrollPhysics(),
              itemCount: headerCount + _items.length + footerCount,
              separatorBuilder: (context, index) => index < headerCount ? const SizedBox.shrink() : widget.separator,
              itemBuilder: (context, index) {
                if (index < headerCount) return header!;
                final itemIndex = index - headerCount;
                if (itemIndex < _items.length) {
                  if (itemIndex >= _items.length - 4 && _hasNext && !_loading && _error == null) {
                    WidgetsBinding.instance.addPostFrameCallback((_) {
                      if (mounted) _loadMore();
                    });
                  }
                  return widget.itemBuilder(context, _items[itemIndex]);
                }
                if (_error != null) return ErrorState(error: _error, onRetry: _loadMore, compact: true);
                return const Padding(
                  padding: EdgeInsets.symmetric(vertical: Space.lg),
                  child: Center(child: SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4))),
                );
              },
            ),
    );
  }
}

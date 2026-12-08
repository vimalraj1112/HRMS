import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../app/theme/app_colors.dart';
import '../../../core/api/paged.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../../core/widgets/web_ui.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../data/leave_repository.dart';
import '../domain/leave.dart';
import 'leave_detail_sheet.dart';

const _statusOptions = [(null, 'All statuses'), ('PENDING', 'Pending'), ('APPROVED', 'Approved'), ('REJECTED', 'Rejected'), ('CANCELLED', 'Cancelled')];

/// Web `/leaves/my`: requests (with status filter) and balances.
class MyLeavesScreen extends ConsumerStatefulWidget {
  const MyLeavesScreen({super.key});

  @override
  ConsumerState<MyLeavesScreen> createState() => _MyLeavesScreenState();
}

class _MyLeavesScreenState extends ConsumerState<MyLeavesScreen> {
  String? _status;

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final revision = ref.watch(leaveRevisionProvider);
    final repository = ref.watch(leaveRepositoryProvider);
    final canApply = user?.can(Perm.leaveApply) ?? false;

    return WebPage(
      onRefresh: () async {
        ref.read(leaveRevisionProvider.notifier).bump();
        ref.invalidate(myLeaveBalancesProvider);
      },
      children: [
        PageHeader(
          title: 'My Leaves',
          description: 'Apply for leave, track approvals and review your balances.',
          actions: [if (canApply) WebButton(label: 'Apply for leave', icon: Icons.add_rounded, onPressed: () => context.push('/leaves/apply'))],
        ),
        WebCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: AppColors.slate200))),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    const Text('Requests', style: TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                    const SizedBox(height: 12),
                    _StatusSelect(value: _status, onChanged: (value) => setState(() => _status = value)),
                  ],
                ),
              ),
              _RequestRows(
                key: ValueKey('my-$_status-$revision'),
                fetch: (page) => repository.myRequests(page: page, status: _status),
                mode: LeaveDetailMode.mine,
                emptyTitle: 'No leave requests',
                emptyMessage: 'Apply for leave and it will show up here with its approval status.',
                emptyAction: canApply ? WebButton(label: 'Apply for leave', size: 32, onPressed: () => context.push('/leaves/apply')) : null,
              ),
            ],
          ),
        ),
        const SizedBox(height: 16),
        const _BalancesCard(),
      ],
    );
  }
}

/// Web `/leaves/requests`: "Awaiting my approval" and "All requests".
class LeaveRequestsScreen extends ConsumerStatefulWidget {
  const LeaveRequestsScreen({super.key});

  @override
  ConsumerState<LeaveRequestsScreen> createState() => _LeaveRequestsScreenState();
}

class _LeaveRequestsScreenState extends ConsumerState<LeaveRequestsScreen> {
  bool _register = false;
  String? _status;
  int _awaiting = 0;

  @override
  Widget build(BuildContext context) {
    final revision = ref.watch(leaveRevisionProvider);
    final repository = ref.watch(leaveRepositoryProvider);

    Widget tab(String label, bool selected, VoidCallback onTap) => Expanded(
      child: GestureDetector(
        onTap: onTap,
        child: Container(
          padding: const EdgeInsets.symmetric(vertical: 8),
          alignment: Alignment.center,
          decoration: BoxDecoration(
            color: selected ? AppColors.white : Colors.transparent,
            borderRadius: BorderRadius.circular(6),
            boxShadow: selected ? const [BoxShadow(color: Color(0x140F172A), blurRadius: 2, offset: Offset(0, 1))] : null,
          ),
          child: Text(label, style: TextStyle(fontSize: 13.5, fontWeight: FontWeight.w500, color: selected ? AppColors.slate900 : AppColors.slate600)),
        ),
      ),
    );

    return WebPage(
      onRefresh: () async => ref.read(leaveRevisionProvider.notifier).bump(),
      children: [
        const PageHeader(
          title: 'Leave Requests',
          description: 'Two stage approval: the assigned manager signs off first, then HR confirms the balance.',
        ),
        WebCard(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.stretch,
            children: [
              Container(
                padding: const EdgeInsets.all(16),
                decoration: const BoxDecoration(border: Border(bottom: BorderSide(color: AppColors.slate200))),
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: [
                    Container(
                      padding: const EdgeInsets.all(4),
                      decoration: BoxDecoration(color: AppColors.slate100, borderRadius: BorderRadius.circular(8)),
                      child: Row(
                        children: [
                          tab('Awaiting my approval${_awaiting > 0 ? ' ($_awaiting)' : ''}', !_register, () => setState(() => _register = false)),
                          tab('All requests', _register, () => setState(() => _register = true)),
                        ],
                      ),
                    ),
                    if (_register) ...[const SizedBox(height: 12), _StatusSelect(value: _status, onChanged: (value) => setState(() => _status = value))],
                  ],
                ),
              ),
              _RequestRows(
                key: ValueKey('requests-$_register-$_status-$revision'),
                fetch: (page) => _register ? repository.register(page: page, status: _status) : repository.approvals(page: page),
                onLoaded: _register ? null : (page) => WidgetsBinding.instance.addPostFrameCallback((_) {
                  if (mounted && page.total != _awaiting) setState(() => _awaiting = page.total);
                }),
                mode: LeaveDetailMode.approver,
                showEmployee: true,
                emptyTitle: _register ? 'No leave requests' : 'Nothing awaiting you',
                emptyMessage: _register ? 'No requests match this filter.' : 'Requests that need your approval appear here.',
              ),
            ],
          ),
        ),
      ],
    );
  }
}

class _StatusSelect extends StatelessWidget {
  const _StatusSelect({required this.value, required this.onChanged});

  final String? value;
  final ValueChanged<String?> onChanged;

  @override
  Widget build(BuildContext context) {
    return DropdownButtonFormField<String?>(
      initialValue: value,
      isDense: true,
      decoration: InputDecoration(
        isDense: true,
        contentPadding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
        border: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: AppColors.slate300)),
        enabledBorder: OutlineInputBorder(borderRadius: BorderRadius.circular(8), borderSide: const BorderSide(color: AppColors.slate300)),
      ),
      style: const TextStyle(fontSize: 14, color: AppColors.slate900, fontFamily: 'Inter'),
      items: [for (final option in _statusOptions) DropdownMenuItem<String?>(value: option.$1, child: Text(option.$2))],
      onChanged: onChanged,
    );
  }
}

/// Table-like rows of leave requests with "Load more", inside a card.
class _RequestRows extends StatefulWidget {
  const _RequestRows({
    super.key,
    required this.fetch,
    required this.mode,
    required this.emptyTitle,
    required this.emptyMessage,
    this.emptyAction,
    this.showEmployee = false,
    this.onLoaded,
  });

  final Future<Paged<LeaveRequest>> Function(int page) fetch;
  final LeaveDetailMode mode;
  final String emptyTitle;
  final String emptyMessage;
  final Widget? emptyAction;
  final bool showEmployee;
  final void Function(Paged<LeaveRequest> page)? onLoaded;

  @override
  State<_RequestRows> createState() => _RequestRowsState();
}

class _RequestRowsState extends State<_RequestRows> {
  final _items = <LeaveRequest>[];
  int _page = 0;
  bool _hasNext = true;
  bool _loading = false;
  Object? _error;

  @override
  void initState() {
    super.initState();
    _load();
  }

  Future<void> _load() async {
    if (_loading) return;
    setState(() {
      _loading = true;
      _error = null;
    });
    try {
      final next = await widget.fetch(_page + 1);
      if (!mounted) return;
      setState(() {
        _items.addAll(next.items);
        _page = next.page;
        _hasNext = next.hasNext;
      });
      widget.onLoaded?.call(next);
    } catch (error) {
      if (mounted) setState(() => _error = error);
    } finally {
      if (mounted) setState(() => _loading = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    if (_items.isEmpty && _loading) {
      return const Padding(padding: EdgeInsets.all(16), child: Column(children: [Skeleton(height: 44), SizedBox(height: 12), Skeleton(height: 44)]));
    }
    if (_items.isEmpty && _error != null) return ErrorState(error: _error, onRetry: _load);
    if (_items.isEmpty) {
      return Padding(
        padding: const EdgeInsets.symmetric(vertical: 24),
        child: EmptyState(icon: Icons.event_note_outlined, title: widget.emptyTitle, message: widget.emptyMessage, action: widget.emptyAction),
      );
    }
    return Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: [
        for (var i = 0; i < _items.length; i++)
          _RequestRow(request: _items[i], first: i == 0, showEmployee: widget.showEmployee, onTap: () => showLeaveDetail(context, _items[i], mode: widget.mode)),
        if (_error != null) ErrorState(error: _error, compact: true, onRetry: _load),
        if (_hasNext && _error == null)
          Padding(
            padding: const EdgeInsets.all(12),
            child: Center(child: WebButton(label: 'Load more', variant: WebButtonVariant.secondary, size: 32, loading: _loading, onPressed: _load)),
          ),
      ],
    );
  }
}

class _RequestRow extends StatelessWidget {
  const _RequestRow({required this.request, required this.first, required this.showEmployee, required this.onTap});

  final LeaveRequest request;
  final bool first;
  final bool showEmployee;
  final VoidCallback onTap;

  Widget _stage(String who, String stage) {
    final tone = stage == 'APPROVED' ? Tone.success : (stage == 'REJECTED' ? Tone.danger : Tone.warning);
    return StatusBadge(stage, label: '$who: ${stage.toLowerCase()}', tone: tone);
  }

  @override
  Widget build(BuildContext context) {
    final unit = request.leaveType.unit == 'HOURS' ? 'h' : (request.totalDays == 1 ? 'day' : 'days');
    return InkWell(
      onTap: onTap,
      child: Container(
        padding: const EdgeInsets.symmetric(horizontal: 16, vertical: 12),
        decoration: BoxDecoration(border: first ? null : const Border(top: BorderSide(color: AppColors.slate100))),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Row(
              children: [
                Expanded(
                  child: Text(
                    showEmployee ? request.employee.fullName : request.leaveType.name,
                    style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900),
                  ),
                ),
                StatusBadge(request.status),
              ],
            ),
            const SizedBox(height: 3),
            Text(
              [if (showEmployee) request.leaveType.name, Fmt.dayRange(request.startDate, request.endDate), '${Fmt.days(request.totalDays)} $unit'].join(' · '),
              style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
            ),
            const SizedBox(height: 8),
            Wrap(spacing: 4, runSpacing: 4, children: [_stage('Manager', request.managerStage), _stage('HR', request.hrStage)]),
            if (request.reason.isNotEmpty) ...[
              const SizedBox(height: 6),
              Text(request.reason, maxLines: 1, overflow: TextOverflow.ellipsis, style: const TextStyle(fontSize: 13, color: AppColors.slate600)),
            ],
          ],
        ),
      ),
    );
  }
}

/// The web's "Balances 2026" card.
class _BalancesCard extends ConsumerWidget {
  const _BalancesCard();

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final balances = ref.watch(myLeaveBalancesProvider);
    final items = balances.value ?? const <LeaveBalance>[];
    final year = items.isEmpty ? '' : '${items.first.year}';
    return WebCard(
      padding: const EdgeInsets.all(20),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              const Icon(Icons.calendar_month_outlined, size: 20, color: AppColors.brand600),
              const SizedBox(width: 8),
              Text('Balances $year', style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900)),
            ],
          ),
          const SizedBox(height: 12),
          if (balances.isLoading && !balances.hasValue) const Text('Loading balances…', style: TextStyle(fontSize: 14, color: AppColors.slate400)),
          if (balances.hasError) Text(balances.error.toString(), style: const TextStyle(fontSize: 14, color: AppColors.rose600)),
          if (balances.hasValue && items.isEmpty) const Text('No balances allocated yet.', style: TextStyle(fontSize: 14, color: AppColors.slate400)),
          for (final balance in items) ...[_BalanceItem(balance: balance), const SizedBox(height: 12)],
        ],
      ),
    );
  }
}

class _BalanceItem extends StatelessWidget {
  const _BalanceItem({required this.balance});

  final LeaveBalance balance;

  @override
  Widget build(BuildContext context) {
    final noLimit = balance.allocated == 0 && !balance.leaveType.code.contains('COMP') && balance.accrual != 'MONTHLY' && balance.available == 0 && balance.used == 0;
    final isCompOff = balance.leaveType.code == 'COMP';
    final description = [
      isCompOff
          ? 'Earned ${Fmt.days(balance.allocated)} by working holidays or weekly offs'
          : balance.accrual == 'MONTHLY'
          ? 'Earned ${Fmt.days(balance.earned)} of ${Fmt.days(balance.allocated)} so far (monthly)'
          : 'Allocated ${Fmt.days(balance.allocated)}',
      if (balance.carriedForward > 0) 'Carried in ${Fmt.days(balance.carriedForward)}',
      'Used ${Fmt.days(balance.used)}',
      'Pending ${Fmt.days(balance.pending)}',
    ].join(' · ');
    final total = [balance.allocated + balance.carriedForward, balance.used + balance.pending, 1.0].reduce((a, b) => a > b ? a : b);

    return Container(
      padding: const EdgeInsets.all(12),
      decoration: BoxDecoration(borderRadius: BorderRadius.circular(8), border: Border.all(color: AppColors.slate200)),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Row(
            children: [
              Expanded(child: Text(balance.leaveType.name, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900))),
              if (noLimit && !isCompOff)
                const StatusBadge('NEUTRAL', label: 'No fixed limit')
              else
                StatusBadge('BAL', label: '${Fmt.days(balance.available)} left', tone: balance.available > 0 ? Tone.success : Tone.danger),
            ],
          ),
          const SizedBox(height: 4),
          Text(description, style: const TextStyle(fontSize: 12, color: AppColors.slate500)),
          if (balance.usableFrom != null && balance.usableFrom!.isAfter(DateTime.now())) ...[
            const SizedBox(height: 4),
            Text('Can be used from ${Fmt.day(balance.usableFrom)}', style: const TextStyle(fontSize: 12, color: AppColors.amber800)),
          ],
          const SizedBox(height: 8),
          ClipRRect(
            borderRadius: BorderRadius.circular(99),
            child: SizedBox(
              height: 6,
              child: Row(
                children: [
                  Expanded(flex: (balance.used / total * 1000).round(), child: Container(color: const Color(0xFF10B981))),
                  Expanded(flex: (balance.pending / total * 1000).round(), child: Container(color: const Color(0xFFFBBF24))),
                  Expanded(flex: ((total - balance.used - balance.pending) / total * 1000).round().clamp(0, 1000), child: Container(color: AppColors.slate100)),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

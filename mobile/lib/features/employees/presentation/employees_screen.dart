import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/avatar.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../auth/domain/auth_user.dart';
import '../../auth/presentation/session_controller.dart';
import '../data/employee_repository.dart';
import '../domain/employee.dart';

class EmployeesScreen extends ConsumerStatefulWidget {
  const EmployeesScreen({super.key});

  @override
  ConsumerState<EmployeesScreen> createState() => _EmployeesScreenState();
}

class _EmployeesScreenState extends ConsumerState<EmployeesScreen> {
  final _search = TextEditingController();
  Timer? _debounce;
  String _query = '';
  String? _status = 'ACTIVE';

  @override
  void dispose() {
    _debounce?.cancel();
    _search.dispose();
    super.dispose();
  }

  void _onSearch(String value) {
    _debounce?.cancel();
    _debounce = Timer(const Duration(milliseconds: 350), () {
      if (mounted && value.trim() != _query) setState(() => _query = value.trim());
    });
  }

  @override
  Widget build(BuildContext context) {
    final user = ref.watch(currentUserProvider);
    final revision = ref.watch(employeeRevisionProvider);
    final repository = ref.watch(employeeRepositoryProvider);
    final canCreate = user?.can(Perm.employeeCreate) ?? false;
    final isTeam = !(user?.can(Perm.employeeReadAny) ?? false);

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Column(
        children: [
          Padding(
            padding: const EdgeInsets.fromLTRB(16, 24, 16, 0),
            child: PageHeader(
              title: 'Employees',
              description: isTeam ? 'Your direct reports.' : 'Search, filter and manage the people directory.',
              actions: [if (canCreate) WebButton(label: 'Add employee', icon: Icons.person_add_alt_1_outlined, onPressed: () => context.push('/employees/new'))],
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(Space.page, 0, Space.page, 0),
            child: TextField(
              controller: _search,
              onChanged: _onSearch,
              textInputAction: TextInputAction.search,
              decoration: InputDecoration(
                hintText: 'Search name, code or email',
                prefixIcon: const Icon(Icons.search_rounded),
                suffixIcon: _search.text.isEmpty
                    ? null
                    : IconButton(
                        tooltip: 'Clear search',
                        icon: const Icon(Icons.close_rounded),
                        onPressed: () {
                          _search.clear();
                          _onSearch('');
                          setState(() {});
                        },
                      ),
              ),
            ),
          ),
          SizedBox(
            height: 52,
            child: ListView(
              scrollDirection: Axis.horizontal,
              padding: const EdgeInsets.symmetric(horizontal: Space.page, vertical: Space.sm),
              children: [
                ChoiceChip(label: const Text('All'), selected: _status == null, onSelected: (_) => setState(() => _status = null)),
                for (final status in EmployeeOptions.statuses) ...[
                  const SizedBox(width: Space.sm),
                  ChoiceChip(label: StatusBadgeLabel(status), selected: _status == status, onSelected: (_) => setState(() => _status = status)),
                ],
              ],
            ),
          ),
          Expanded(
            child: PagedList<EmployeeSummary>(
              key: ValueKey('$_query|$_status|$revision'),
              fetch: (page) => repository.list(page: page, search: _query, status: _status),
              empty: EmptyState(
                icon: Icons.person_search_outlined,
                title: _query.isEmpty ? 'No employees' : 'No matches',
                message: _query.isEmpty ? 'Nobody matches this filter.' : 'Nobody matches "$_query". Try another name or code.',
              ),
              itemBuilder: (context, employee) => EmployeeTile(employee: employee, onTap: () => context.push('/employees/${employee.id}')),
            ),
          ),
        ],
      ),
    );
  }
}

/// The text of a status, as the badge would show it.
class StatusBadgeLabel extends StatelessWidget {
  const StatusBadgeLabel(this.status, {super.key});

  final String status;

  @override
  Widget build(BuildContext context) => Text(status == 'ON_NOTE' ? 'On notice' : Fmt.humanize(status));
}

class EmployeeTile extends StatelessWidget {
  const EmployeeTile({super.key, required this.employee, required this.onTap});

  final EmployeeSummary employee;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final subtitle = [employee.designation?.name, employee.department?.name].whereType<String>().join(' · ');
    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(Space.md),
      child: Row(
        children: [
          PersonAvatar(firstName: employee.firstName, lastName: employee.lastName, photoUrl: employee.profilePhotoUrl, size: 44),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(employee.fullName, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                const SizedBox(height: 2),
                Text(
                  subtitle.isEmpty ? employee.employeeCode : '${employee.employeeCode} · $subtitle',
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
                ),
              ],
            ),
          ),
          if (employee.status != 'ACTIVE') ...[const SizedBox(width: Space.sm), StatusBadge(employee.status)],
          const Icon(Icons.chevron_right_rounded, color: AppColors.slate400),
        ],
      ),
    );
  }
}

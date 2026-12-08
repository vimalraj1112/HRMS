import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/api/paged.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';
import '../domain/payroll.dart';

/// Pay data is never cached on disk: it is fetched when shown and kept in
/// memory only while the screen is open (all providers here auto-dispose).
class PayrollRepository {
  PayrollRepository(this._api);

  final ApiClient _api;

  /// The signed-in employee's own payslips. The server also enforces this:
  /// someone without `payslip:read:any` only ever gets their own.
  Future<Paged<Payslip>> myPayslips({required String employeeId, int page = 1}) => _api.getPage(
    '/payroll/payslips',
    query: {'employeeId': employeeId, 'page': page, 'limit': 24, 'sortBy': 'period', 'sortOrder': 'desc'},
    item: Payslip.fromJson,
  );

  Future<PayslipPrint> printable(String id) => _api.get('/payroll/payslips/$id/print', parse: (data) => PayslipPrint.fromJson(asJson(data)));

  Future<SalaryStructure?> currentSalary(String employeeId) async {
    final page = await _api.getPage('/payroll/salary-structures', query: {'employeeId': employeeId, 'limit': 10}, item: SalaryStructure.fromJson);
    final active = page.items.where((structure) => structure.isActive);
    return active.isNotEmpty ? active.first : (page.items.isEmpty ? null : page.items.first);
  }
}

final payrollRepositoryProvider = Provider<PayrollRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return PayrollRepository(ref.watch(apiClientProvider));
});

final payslipPrintProvider = FutureProvider.autoDispose.family<PayslipPrint, String>((ref, id) => ref.watch(payrollRepositoryProvider).printable(id));

final currentSalaryProvider = FutureProvider.autoDispose.family<SalaryStructure?, String>(
  (ref, employeeId) => ref.watch(payrollRepositoryProvider).currentSalary(employeeId),
);

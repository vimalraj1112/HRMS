import 'dart:typed_data';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:printing/printing.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/providers.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/paged_list.dart';
import '../../../core/widgets/states.dart';
import '../../../core/widgets/status_badge.dart';
import '../../auth/presentation/session_controller.dart';
import '../../profile/data/company_repository.dart';
import '../data/payroll_repository.dart';
import '../data/payslip_pdf.dart';
import '../domain/payroll.dart';

class PayslipsScreen extends ConsumerWidget {
  const PayslipsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final user = ref.watch(currentUserProvider);
    final employeeId = user?.employee?.id;
    final repository = ref.watch(payrollRepositoryProvider);

    const header = PageHeader(title: 'Payslips', description: 'Your payslips by month.');
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: employeeId == null
          ? const EmptyState(icon: Icons.badge_outlined, title: 'No employee record', message: 'Payslips are linked to an employee record. Ask HR to link your account.')
          : PagedList<Payslip>(
              key: ValueKey(employeeId),
              fetch: (page) => repository.myPayslips(employeeId: employeeId, page: page),
              header: Column(crossAxisAlignment: CrossAxisAlignment.stretch, children: [header, _SalaryCard(employeeId: employeeId)]),
              padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
              empty: const EmptyState(icon: Icons.receipt_long_outlined, title: 'No payslips yet', message: 'Your payslips appear here once payroll is processed.'),
              itemBuilder: (context, slip) => _PayslipTile(slip: slip),
            ),
    );
  }
}

/// Current salary structure, when the server shares one with this account.
class _SalaryCard extends ConsumerWidget {
  const _SalaryCard({required this.employeeId});

  final String employeeId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final salary = ref.watch(currentSalaryProvider(employeeId)).value;
    if (salary == null) return const SizedBox(height: Space.xs);
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.lg),
      child: Container(
        padding: const EdgeInsets.all(Space.xl),
        decoration: BoxDecoration(color: AppColors.brand700, borderRadius: BorderRadius.circular(Radii.lg)),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            const Text('Monthly take-home', style: TextStyle(fontSize: 13, color: AppColors.brand100)),
            const SizedBox(height: 4),
            Text(Fmt.money(salary.netSalary), style: const TextStyle(fontSize: 28, fontWeight: FontWeight.w700, color: AppColors.white, letterSpacing: -0.6)),
            const SizedBox(height: Space.lg),
            Row(
              children: [
                _SalaryFigure('Gross', Fmt.moneyWhole(salary.grossSalary)),
                _SalaryFigure('Basic', Fmt.moneyWhole(salary.basicSalary)),
                _SalaryFigure('Deductions', Fmt.moneyWhole(salary.deductions)),
              ],
            ),
            if (salary.effectiveFrom != null) ...[
              const SizedBox(height: Space.md),
              Text('Salary structure effective ${Fmt.day(salary.effectiveFrom)}', style: const TextStyle(fontSize: 12, color: AppColors.brand100)),
            ],
          ],
        ),
      ),
    );
  }
}

class _SalaryFigure extends StatelessWidget {
  const _SalaryFigure(this.label, this.value);

  final String label;
  final String value;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(label, style: const TextStyle(fontSize: 12, color: AppColors.brand100)),
        const SizedBox(height: 2),
        Text(value, style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.white)),
      ],
    ),
  );
}

class _PayslipTile extends StatelessWidget {
  const _PayslipTile({required this.slip});

  final Payslip slip;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: () => context.push('/payroll/payslips/${slip.id}'),
      padding: const EdgeInsets.all(Space.md),
      child: Row(
        children: [
          const IconTile(Icons.receipt_long_outlined),
          const SizedBox(width: Space.md),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(Fmt.monthYear(slip.month, slip.year), style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w600, color: AppColors.slate900)),
                const SizedBox(height: 2),
                Text('Gross ${Fmt.moneyWhole(slip.grossSalary)}', style: const TextStyle(fontSize: 12.5, color: AppColors.slate500)),
              ],
            ),
          ),
          Column(
            crossAxisAlignment: CrossAxisAlignment.end,
            children: [
              Text(Fmt.money(slip.netSalary), style: const TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: AppColors.slate900)),
              const SizedBox(height: 4),
              if (slip.status != 'LOCKED') StatusBadge(slip.status) else const Text('Net pay', style: TextStyle(fontSize: 12, color: AppColors.slate500)),
            ],
          ),
          const SizedBox(width: Space.xs),
          const Icon(Icons.chevron_right_rounded, color: AppColors.slate400),
        ],
      ),
    );
  }
}

// ───────────────────────────── Detail ─────────────────────────────

class PayslipDetailScreen extends ConsumerStatefulWidget {
  const PayslipDetailScreen({super.key, required this.id});

  final String id;

  @override
  ConsumerState<PayslipDetailScreen> createState() => _PayslipDetailScreenState();
}

class _PayslipDetailScreenState extends ConsumerState<PayslipDetailScreen> {
  bool _exporting = false;

  Future<void> _share(PayslipPrint slip) async {
    if (_exporting) return;
    setState(() => _exporting = true);
    try {
      final company = await ref.read(myCompanyProvider.future).then<CompanyProfile?>((value) => value, onError: (_) => null);
      final user = ref.read(currentUserProvider);
      Uint8List? logo;
      final logoPath = company?.logoUrl ?? user?.company?.logoUrl;
      if (logoPath != null) {
        try {
          logo = Uint8List.fromList(await ref.read(apiClientProvider).download(logoPath));
        } catch (_) {
          logo = null;
        }
      }
      final name = company?.name ?? user?.company?.name ?? '';
      Uint8List bytes;
      try {
        bytes = await buildPayslipPdf(slip: slip, companyName: name, companyAddress: company?.addressLines ?? const [], logo: logo);
      } catch (_) {
        // An unsupported logo format must not stop the payslip.
        bytes = await buildPayslipPdf(slip: slip, companyName: name, companyAddress: company?.addressLines ?? const []);
      }
      final fileName = 'Payslip-${slip.payslip.year}-${slip.payslip.month.toString().padLeft(2, '0')}-${slip.employeeCode}.pdf';
      await Printing.sharePdf(bytes: bytes, filename: fileName);
    } catch (error) {
      if (mounted) showErrorSnack(context, error);
    } finally {
      if (mounted) setState(() => _exporting = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final slip = ref.watch(payslipPrintProvider(widget.id));
    return Scaffold(
      backgroundColor: Colors.transparent,
      body: AsyncBody(
        value: slip,
        onRetry: () => ref.invalidate(payslipPrintProvider(widget.id)),
        data: (print) => _PayslipBody(slip: print, exporting: _exporting, onShare: () => _share(print)),
      ),
    );
  }
}

class _PayslipBody extends StatelessWidget {
  const _PayslipBody({required this.slip, required this.exporting, required this.onShare});

  final PayslipPrint slip;
  final bool exporting;
  final VoidCallback onShare;

  @override
  Widget build(BuildContext context) {
    final pay = slip.payslip;
    return ListView(
      padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
      children: [
        PageHeader(
          title: slip.monthLabel.isEmpty ? 'Payslip' : 'Payslip · ${slip.monthLabel}',
          description: '${slip.employeeName} · ${slip.employeeCode}',
          breadcrumbs: const [Breadcrumb('Home', '/dashboard'), Breadcrumb('Payroll'), Breadcrumb('My payslips', '/payroll/payslips'), Breadcrumb('Payslip')],
          actions: [WebButton(label: 'Download PDF', icon: Icons.download_rounded, variant: WebButtonVariant.secondary, loading: exporting, onPressed: onShare)],
        ),
        AppCard(
          padding: const EdgeInsets.all(Space.xl),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Row(
                children: [
                  const Expanded(child: Text('Net pay', style: TextStyle(fontSize: 13.5, color: AppColors.slate500))),
                  StatusBadge(pay.status),
                ],
              ),
              const SizedBox(height: 4),
              Text(Fmt.money(pay.netSalary), style: const TextStyle(fontSize: 30, fontWeight: FontWeight.w700, color: AppColors.slate900, letterSpacing: -0.8)),
              const SizedBox(height: Space.sm),
              Text(
                'Pay period ${Fmt.day(slip.fromDate)} – ${Fmt.day(slip.toDate)}',
                style: const TextStyle(fontSize: 12.5, color: AppColors.slate500),
              ),
              const SizedBox(height: Space.lg),
              Row(
                children: [
                  _DayFigure('Working days', Fmt.days(pay.workingDays)),
                  _DayFigure('Present', Fmt.days(pay.daysPresent)),
                  _DayFigure('Paid leave', Fmt.days(pay.daysPaidLeave)),
                  _DayFigure('LOP', Fmt.days(pay.lopDays), warn: pay.lopDays > 0),
                ],
              ),
            ],
          ),
        ),
        const SizedBox(height: Space.lg),
        _AmountsCard(title: 'Earnings', lines: pay.earnings, totalLabel: 'Gross earnings', total: pay.grossSalary),
        const SizedBox(height: Space.lg),
        _AmountsCard(title: 'Deductions', lines: pay.deductions, totalLabel: 'Total deductions', total: pay.totalDeductions, negative: true),
        if (slip.reimbursements > 0) ...[
          const SizedBox(height: Space.lg),
          InfoBanner(message: 'Reimbursements paid separately this month: ${Fmt.money(slip.reimbursements)}', tone: Tone.info),
        ],
        const SizedBox(height: Space.lg),
        InfoSection(
          title: 'Employee details',
          icon: Icons.badge_outlined,
          children: [
            InfoRow('Name', slip.employeeName),
            InfoRow('Employee code', slip.employeeCode),
            InfoRow('Designation', slip.designation),
            InfoRow('Department', slip.department),
            InfoRow('PAN', slip.panNumber),
            InfoRow('UAN', slip.uan),
            InfoRow('Bank', slip.bankName),
            InfoRow('Account', slip.maskedAccount),
          ],
        ),
        const SizedBox(height: Space.xl),
        FilledButton.icon(
          onPressed: exporting ? null : onShare,
          icon: const Icon(Icons.picture_as_pdf_outlined),
          label: Text(exporting ? 'Preparing PDF…' : 'Download PDF'),
        ),
      ],
    );
  }
}

class _DayFigure extends StatelessWidget {
  const _DayFigure(this.label, this.value, {this.warn = false});

  final String label;
  final String value;
  final bool warn;

  @override
  Widget build(BuildContext context) => Expanded(
    child: Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Text(value, style: TextStyle(fontSize: 17, fontWeight: FontWeight.w700, color: warn ? AppColors.rose700 : AppColors.slate900)),
        Text(label, style: const TextStyle(fontSize: 11.5, color: AppColors.slate500)),
      ],
    ),
  );
}

class _AmountsCard extends StatelessWidget {
  const _AmountsCard({required this.title, required this.lines, required this.totalLabel, required this.total, this.negative = false});

  final String title;
  final List<(String, double)> lines;
  final String totalLabel;
  final double total;
  final bool negative;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      padding: EdgeInsets.zero,
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [
          Padding(padding: const EdgeInsets.fromLTRB(Space.lg, Space.lg, Space.lg, Space.sm), child: Text(title, style: Theme.of(context).textTheme.titleSmall)),
          if (lines.isEmpty)
            const Padding(padding: EdgeInsets.fromLTRB(Space.lg, 0, Space.lg, Space.md), child: Text('None', style: TextStyle(color: AppColors.slate500))),
          for (final line in lines)
            Padding(
              padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: 7),
              child: Row(
                children: [
                  Expanded(child: Text(line.$1, style: const TextStyle(fontSize: 14, color: AppColors.slate600))),
                  Text(Fmt.money(line.$2), style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w500, color: AppColors.slate900)),
                ],
              ),
            ),
          Container(
            margin: const EdgeInsets.only(top: Space.sm),
            padding: const EdgeInsets.symmetric(horizontal: Space.lg, vertical: Space.md),
            decoration: const BoxDecoration(
              color: AppColors.slate50,
              border: Border(top: BorderSide(color: AppColors.slate200)),
              borderRadius: BorderRadius.vertical(bottom: Radius.circular(Radii.lg)),
            ),
            child: Row(
              children: [
                Expanded(child: Text(totalLabel, style: const TextStyle(fontSize: 14, fontWeight: FontWeight.w600, color: AppColors.slate900))),
                Text(
                  '${negative && total > 0 ? '− ' : ''}${Fmt.money(total)}',
                  style: TextStyle(fontSize: 14.5, fontWeight: FontWeight.w700, color: negative ? AppColors.rose700 : AppColors.slate900),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

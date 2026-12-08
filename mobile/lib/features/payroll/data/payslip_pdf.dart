import 'dart:typed_data';

import 'package:flutter/services.dart' show rootBundle;
import 'package:pdf/pdf.dart';
import 'package:pdf/widgets.dart' as pw;

import '../../../core/utils/format.dart';
import '../domain/payroll.dart';

/// Builds a payslip PDF on the device from the server's payslip data, the same
/// way the web app does (there is no server-side PDF endpoint). The file is
/// handed straight to the system share sheet and never written to app storage.
Future<Uint8List> buildPayslipPdf({required PayslipPrint slip, required String companyName, required List<String> companyAddress, Uint8List? logo}) async {
  final regular = pw.Font.ttf(await rootBundle.load('assets/fonts/Inter-Regular.ttf'));
  final semibold = pw.Font.ttf(await rootBundle.load('assets/fonts/Inter-SemiBold.ttf'));
  final bold = pw.Font.ttf(await rootBundle.load('assets/fonts/Inter-Bold.ttf'));
  final theme = pw.ThemeData.withFont(base: regular, bold: bold);
  final pay = slip.payslip;

  const brand = PdfColor.fromInt(0xFF0E7D57);
  const muted = PdfColor.fromInt(0xFF64748B);
  const line = PdfColor.fromInt(0xFFE2E8F0);
  const tint = PdfColor.fromInt(0xFFF1F5F9);

  pw.Widget label(String text) => pw.Text(text, style: const pw.TextStyle(fontSize: 8.5, color: muted));
  pw.Widget value(String? text) => pw.Text(text == null || text.isEmpty ? '—' : text, style: pw.TextStyle(font: semibold, fontSize: 9.5));
  // The Inter files embedded here include the rupee sign.
  String money(double amount) => Fmt.money(amount);

  pw.Widget detail(String name, String? text) => pw.Padding(
    padding: const pw.EdgeInsets.symmetric(vertical: 3),
    child: pw.Row(children: [pw.SizedBox(width: 92, child: label(name)), pw.Expanded(child: value(text))]),
  );

  pw.Widget amounts(String title, List<(String, double)> lines, String totalLabel, double total) => pw.Expanded(
    child: pw.Container(
      decoration: pw.BoxDecoration(border: pw.Border.all(color: line), borderRadius: pw.BorderRadius.circular(6)),
      child: pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.stretch,
        children: [
          pw.Container(
            color: tint,
            padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            child: pw.Text(title, style: pw.TextStyle(font: semibold, fontSize: 10)),
          ),
          for (final entry in lines)
            pw.Padding(
              padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 5),
              child: pw.Row(
                children: [
                  pw.Expanded(child: pw.Text(entry.$1, style: const pw.TextStyle(fontSize: 9.5))),
                  pw.Text(money(entry.$2), style: const pw.TextStyle(fontSize: 9.5)),
                ],
              ),
            ),
          if (lines.isEmpty)
            pw.Padding(padding: const pw.EdgeInsets.all(10), child: pw.Text('None', style: const pw.TextStyle(fontSize: 9.5, color: muted))),
          pw.Container(
            decoration: const pw.BoxDecoration(border: pw.Border(top: pw.BorderSide(color: line))),
            padding: const pw.EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            child: pw.Row(
              children: [
                pw.Expanded(child: pw.Text(totalLabel, style: pw.TextStyle(font: semibold, fontSize: 10))),
                pw.Text(money(total), style: pw.TextStyle(font: semibold, fontSize: 10)),
              ],
            ),
          ),
        ],
      ),
    ),
  );

  final doc = pw.Document(title: 'Payslip ${slip.monthLabel} - ${slip.employeeName}', author: companyName, creator: 'SuperLink HRMS');
  doc.addPage(
    pw.Page(
      pageFormat: PdfPageFormat.a4,
      theme: theme,
      margin: const pw.EdgeInsets.all(36),
      build: (context) => pw.Column(
        crossAxisAlignment: pw.CrossAxisAlignment.stretch,
        children: [
          pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              if (logo != null) ...[pw.SizedBox(width: 52, height: 52, child: pw.Image(pw.MemoryImage(logo), fit: pw.BoxFit.contain)), pw.SizedBox(width: 12)],
              pw.Expanded(
                child: pw.Column(
                  crossAxisAlignment: pw.CrossAxisAlignment.start,
                  children: [
                    pw.Text(companyName, style: pw.TextStyle(font: bold, fontSize: 15)),
                    for (final address in companyAddress.take(3)) pw.Text(address, style: const pw.TextStyle(fontSize: 9, color: muted)),
                  ],
                ),
              ),
              pw.Column(
                crossAxisAlignment: pw.CrossAxisAlignment.end,
                children: [
                  pw.Text('PAYSLIP', style: pw.TextStyle(font: bold, fontSize: 13, color: brand, letterSpacing: 1.5)),
                  pw.Text(slip.monthLabel, style: const pw.TextStyle(fontSize: 10)),
                ],
              ),
            ],
          ),
          pw.SizedBox(height: 14),
          pw.Divider(color: line),
          pw.SizedBox(height: 10),
          pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              pw.Expanded(
                child: pw.Column(
                  children: [
                    detail('Employee', slip.employeeName),
                    detail('Employee code', slip.employeeCode),
                    detail('Designation', slip.designation),
                    detail('Department', slip.department),
                    detail('Date of joining', Fmt.day(slip.joiningDate)),
                  ],
                ),
              ),
              pw.SizedBox(width: 20),
              pw.Expanded(
                child: pw.Column(
                  children: [
                    detail('PAN', slip.panNumber),
                    detail('UAN', slip.uan),
                    detail('Bank', slip.bankName),
                    detail('Account', slip.maskedAccount),
                    detail('Paid days', '${Fmt.days(pay.daysPresent + pay.daysPaidLeave)} of ${Fmt.days(pay.workingDays)}${pay.lopDays > 0 ? ' · LOP ${Fmt.days(pay.lopDays)}' : ''}'),
                  ],
                ),
              ),
            ],
          ),
          pw.SizedBox(height: 16),
          pw.Row(
            crossAxisAlignment: pw.CrossAxisAlignment.start,
            children: [
              amounts('Earnings', pay.earnings, 'Gross earnings', pay.grossSalary),
              pw.SizedBox(width: 12),
              amounts('Deductions', pay.deductions, 'Total deductions', pay.totalDeductions),
            ],
          ),
          pw.SizedBox(height: 16),
          pw.Container(
            padding: const pw.EdgeInsets.symmetric(horizontal: 14, vertical: 12),
            decoration: pw.BoxDecoration(color: const PdfColor.fromInt(0xFFECF8F2), borderRadius: pw.BorderRadius.circular(6)),
            child: pw.Row(
              children: [
                pw.Expanded(child: pw.Text('Net pay', style: pw.TextStyle(font: semibold, fontSize: 12))),
                pw.Text(money(pay.netSalary), style: pw.TextStyle(font: bold, fontSize: 15, color: brand)),
              ],
            ),
          ),
          if (slip.reimbursements > 0) ...[
            pw.SizedBox(height: 8),
            pw.Text('Reimbursements paid separately: ${money(slip.reimbursements)}', style: const pw.TextStyle(fontSize: 9, color: muted)),
          ],
          pw.Spacer(),
          pw.Divider(color: line),
          pw.Text(
            'This is a system-generated payslip and does not need a signature.',
            textAlign: pw.TextAlign.center,
            style: const pw.TextStyle(fontSize: 8.5, color: muted),
          ),
        ],
      ),
    ),
  );
  return doc.save();
}

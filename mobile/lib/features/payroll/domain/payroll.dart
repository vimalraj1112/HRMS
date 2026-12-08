import '../../../core/utils/json.dart';

/// A payslip as listed (`GET /payroll/payslips`).
class Payslip {
  const Payslip({
    required this.id,
    required this.month,
    required this.year,
    required this.basicSalary,
    required this.hra,
    required this.transportAllowance,
    required this.medicalAllowance,
    required this.otherAllowance,
    required this.leaveEncashment,
    required this.grossSalary,
    required this.pf,
    required this.esi,
    required this.professionalTax,
    required this.tds,
    required this.otherDeduction,
    required this.totalDeductions,
    required this.netSalary,
    required this.workingDays,
    required this.daysPresent,
    required this.daysPaidLeave,
    required this.lopDays,
    required this.status,
    required this.employeeName,
    required this.employeeCode,
    this.generatedAt,
  });

  final String id;
  final int month;
  final int year;
  final double basicSalary;
  final double hra;
  final double transportAllowance;
  final double medicalAllowance;
  final double otherAllowance;
  final double leaveEncashment;
  final double grossSalary;
  final double pf;
  final double esi;
  final double professionalTax;
  final double tds;
  final double otherDeduction;
  final double totalDeductions;
  final double netSalary;
  final double workingDays;
  final double daysPresent;
  final double daysPaidLeave;
  final double lopDays;
  final String status;
  final String employeeName;
  final String employeeCode;
  final DateTime? generatedAt;

  List<(String, double)> get earnings => [
    ('Basic salary', basicSalary),
    ('House rent allowance', hra),
    ('Transport allowance', transportAllowance),
    ('Medical allowance', medicalAllowance),
    ('Other allowance', otherAllowance),
    ('Leave encashment', leaveEncashment),
  ].where((line) => line.$2 != 0 || line.$1 == 'Basic salary').toList();

  List<(String, double)> get deductions => [
    ('Provident fund', pf),
    ('ESI', esi),
    ('Professional tax', professionalTax),
    ('Income tax (TDS)', tds),
    ('Other deductions', otherDeduction),
  ].where((line) => line.$2 != 0).toList();

  factory Payslip.fromJson(Json json) {
    final employee = asJson(json['employee']);
    return Payslip(
      id: asString(json['id']),
      month: asInt(json['month'], 1),
      year: asInt(json['year'], DateTime.now().year),
      basicSalary: asDouble(json['basicSalary']),
      hra: asDouble(json['hra']),
      transportAllowance: asDouble(json['transportAllowance']),
      medicalAllowance: asDouble(json['medicalAllowance']),
      otherAllowance: asDouble(json['otherAllowance']),
      leaveEncashment: asDouble(json['leaveEncashment']),
      grossSalary: asDouble(json['grossSalary']),
      pf: asDouble(json['pf']),
      esi: asDouble(json['esi']),
      professionalTax: asDouble(json['professionalTax']),
      tds: asDouble(json['tds']),
      otherDeduction: asDouble(json['otherDeduction']),
      totalDeductions: asDouble(json['totalDeductions']),
      netSalary: asDouble(json['netSalary']),
      workingDays: asDouble(json['workingDays']),
      daysPresent: asDouble(json['daysPresent']),
      daysPaidLeave: asDouble(json['daysPaidLeave']),
      lopDays: asDouble(json['lopDays']),
      status: asString(json['status'], 'PROCESSED'),
      employeeName: '${asString(employee['firstName'])} ${asString(employee['lastName'])}'.trim(),
      employeeCode: asString(employee['employeeCode']),
      generatedAt: asDateTime(json['generatedAt']),
    );
  }
}

/// The printable payslip (`GET /payroll/payslips/:id/print`): the payslip plus
/// the employee's statutory and bank details and the day counts.
class PayslipPrint {
  const PayslipPrint({
    required this.payslip,
    required this.monthLabel,
    required this.fromDate,
    required this.toDate,
    required this.employeeName,
    required this.employeeCode,
    required this.days,
    required this.reimbursements,
    this.designation,
    this.department,
    this.joiningDate,
    this.panNumber,
    this.uan,
    this.pfNumber,
    this.esiNumber,
    this.bankName,
    this.bankAccountNumber,
    this.payMode,
  });

  final Payslip payslip;
  final String monthLabel;
  final DateTime? fromDate;
  final DateTime? toDate;
  final String employeeName;
  final String employeeCode;
  final String? designation;
  final String? department;
  final DateTime? joiningDate;
  final String? panNumber;
  final String? uan;
  final String? pfNumber;
  final String? esiNumber;
  final String? bankName;
  final String? bankAccountNumber;
  final String? payMode;
  final Json days;
  final double reimbursements;

  /// Bank account shown with only the last four digits.
  String? get maskedAccount {
    final account = bankAccountNumber;
    if (account == null || account.length <= 4) return account;
    return '•••• ${account.substring(account.length - 4)}';
  }

  factory PayslipPrint.fromJson(Json json) {
    final employee = asJson(json['employee']);
    final period = asJson(json['period']);
    final name = [asString(employee['firstName']), asString(employee['middleName']), asString(employee['lastName'])].where((part) => part.isNotEmpty).join(' ');
    return PayslipPrint(
      payslip: Payslip.fromJson(json),
      monthLabel: asString(period['monthLabel']),
      fromDate: asDateTime(period['fromDate']),
      toDate: asDateTime(period['toDate']),
      employeeName: name,
      employeeCode: asString(employee['employeeCode']),
      designation: asStringOrNull(asJsonOrNull(employee['designation'])?['name']),
      department: asStringOrNull(asJsonOrNull(employee['department'])?['name']),
      joiningDate: asDateTime(employee['joiningDate']),
      panNumber: asStringOrNull(employee['panNumber']),
      uan: asStringOrNull(employee['uan']),
      pfNumber: asStringOrNull(employee['pfNumber']),
      esiNumber: asStringOrNull(employee['esiNumber']),
      bankName: asStringOrNull(employee['bankName']),
      bankAccountNumber: asStringOrNull(employee['bankAccountNumber']),
      payMode: asStringOrNull(employee['payMode']),
      days: asJson(json['days']),
      reimbursements: asDouble(asJson(json['reimbursements'])['total']),
    );
  }
}

class SalaryStructure {
  const SalaryStructure({
    required this.id,
    required this.effectiveFrom,
    required this.grossSalary,
    required this.netSalary,
    required this.basicSalary,
    required this.hra,
    required this.otherAllowances,
    required this.deductions,
    required this.isActive,
  });

  final String id;
  final DateTime? effectiveFrom;
  final double grossSalary;
  final double netSalary;
  final double basicSalary;
  final double hra;
  final double otherAllowances;
  final double deductions;
  final bool isActive;

  factory SalaryStructure.fromJson(Json json) => SalaryStructure(
    id: asString(json['id']),
    effectiveFrom: asDateTime(json['effectiveFrom']),
    grossSalary: asDouble(json['grossSalary']),
    netSalary: asDouble(json['netSalary']),
    basicSalary: asDouble(json['basicSalary']),
    hra: asDouble(json['hra']),
    otherAllowances: asDouble(json['transportAllowance']) + asDouble(json['medicalAllowance']) + asDouble(json['otherAllowance']),
    deductions: asDouble(json['pf']) + asDouble(json['esi']) + asDouble(json['professionalTax']) + asDouble(json['tds']) + asDouble(json['otherDeduction']),
    isActive: asBool(json['isActive']),
  );
}

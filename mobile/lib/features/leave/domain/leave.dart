import '../../../core/utils/json.dart';
import '../../attendance/domain/attendance.dart';

class LeaveTypeRef {
  const LeaveTypeRef({required this.id, required this.name, required this.code, required this.unit, this.color, this.isPaid = true, this.minDaysNotice = 0});

  final String id;
  final String name;
  final String code;
  final String unit;
  final String? color;
  final bool isPaid;
  final int minDaysNotice;

  factory LeaveTypeRef.fromJson(Json json) => LeaveTypeRef(
    id: asString(json['id']),
    name: asString(json['name']),
    code: asString(json['code']),
    unit: asString(json['unit'], 'DAYS'),
    color: asStringOrNull(json['color']),
    isPaid: asBool(json['isPaid'], true),
    minDaysNotice: asInt(json['minDaysNotice']),
  );
}

class LeaveBalance {
  const LeaveBalance({
    required this.id,
    required this.year,
    required this.leaveType,
    required this.isActive,
    required this.allocated,
    required this.earned,
    required this.used,
    required this.pending,
    required this.carriedForward,
    required this.available,
    required this.accrual,
    this.usableFrom,
  });

  final String id;
  final int year;
  final LeaveTypeRef leaveType;
  final bool isActive;
  final double allocated;
  final double earned;
  final double used;
  final double pending;
  final double carriedForward;
  final double available;
  final String accrual;
  final DateTime? usableFrom;

  /// What the bar is measured against: earned so far for monthly accrual.
  double get entitlement => (accrual == 'MONTHLY' ? earned : allocated) + carriedForward;

  factory LeaveBalance.fromJson(Json json) {
    final type = asJson(json['leaveType']);
    return LeaveBalance(
      id: asString(json['id']),
      year: asInt(json['year']),
      leaveType: LeaveTypeRef.fromJson(type),
      isActive: asBool(type['isActive'], true),
      accrual: asString(type['accrual'], 'UPFRONT'),
      allocated: asDouble(json['allocated']),
      earned: asDouble(json['earned']),
      used: asDouble(json['used']),
      pending: asDouble(json['pending']),
      carriedForward: asDouble(json['carriedForward']),
      available: asDouble(json['available']),
      usableFrom: asDateTime(json['usableFrom']),
    );
  }
}

class LeaveRequest {
  const LeaveRequest({
    required this.id,
    required this.startDate,
    required this.endDate,
    required this.totalDays,
    required this.reason,
    required this.status,
    required this.managerStage,
    required this.hrStage,
    required this.leaveType,
    required this.employee,
    this.appliedAt,
    this.contactDuringLeave,
    this.cancellationReason,
    this.managerRemark,
    this.managerActionAt,
    this.hrRemark,
    this.hrActionAt,
    this.managerName,
  });

  final String id;
  final DateTime startDate;
  final DateTime endDate;
  final double totalDays;
  final String reason;
  final String status;
  final String managerStage;
  final String hrStage;
  final LeaveTypeRef leaveType;
  final PersonRef employee;
  final DateTime? appliedAt;
  final String? contactDuringLeave;
  final String? cancellationReason;
  final String? managerRemark;
  final DateTime? managerActionAt;
  final String? hrRemark;
  final DateTime? hrActionAt;
  final String? managerName;

  factory LeaveRequest.fromJson(Json json) {
    final manager = asJsonOrNull(json['manager']);
    return LeaveRequest(
      id: asString(json['id']),
      startDate: asDateTime(json['startDate']) ?? DateTime.now().toUtc(),
      endDate: asDateTime(json['endDate']) ?? DateTime.now().toUtc(),
      totalDays: asDouble(json['totalDays']),
      reason: asString(json['reason']),
      status: asString(json['status'], 'PENDING'),
      managerStage: asString(json['managerStage'], 'PENDING'),
      hrStage: asString(json['hrStage'], 'PENDING'),
      leaveType: LeaveTypeRef.fromJson(asJson(json['leaveType'])),
      employee: PersonRef.fromJson(asJson(json['employee'])),
      appliedAt: asDateTime(json['appliedAt']),
      contactDuringLeave: asStringOrNull(json['contactDuringLeave']),
      cancellationReason: asStringOrNull(json['cancellationReason']),
      managerRemark: asStringOrNull(json['managerRemark']),
      managerActionAt: asDateTime(json['managerActionAt']),
      hrRemark: asStringOrNull(json['hrRemark']),
      hrActionAt: asDateTime(json['hrActionAt']),
      managerName: manager == null ? null : '${asString(manager['firstName'])} ${asString(manager['lastName'])}'.trim(),
    );
  }
}

class Holiday {
  const Holiday({required this.id, required this.name, required this.date, required this.type, this.description});

  final String id;
  final String name;
  final DateTime date;
  final String type;
  final String? description;

  factory Holiday.fromJson(Json json) => Holiday(
    id: asString(json['id']),
    name: asString(json['name']),
    date: asDateTime(json['date']) ?? DateTime.now().toUtc(),
    type: asString(json['type'], 'PUBLIC'),
    description: asStringOrNull(json['description']),
  );
}

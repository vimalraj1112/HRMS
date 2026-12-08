import '../../../core/utils/json.dart';

class PersonRef {
  const PersonRef({required this.id, required this.employeeCode, required this.firstName, required this.lastName, this.department});

  final String id;
  final String employeeCode;
  final String firstName;
  final String lastName;
  final String? department;

  String get fullName => '$firstName $lastName'.trim();

  factory PersonRef.fromJson(Json json) => PersonRef(
    id: asString(json['id']),
    employeeCode: asString(json['employeeCode']),
    firstName: asString(json['firstName']),
    lastName: asString(json['lastName']),
    department: asStringOrNull(asJsonOrNull(json['department'])?['name']),
  );
}

/// One day's attendance as the server recorded it.
class AttendanceRecord {
  const AttendanceRecord({
    required this.id,
    required this.date,
    required this.status,
    required this.source,
    this.checkIn,
    this.checkOut,
    this.totalMinutes,
    this.workFrom,
    this.notes,
    this.isCorrected = false,
    this.lateMinutes,
    this.overtimeMinutes,
    this.shiftName,
    this.employee,
  });

  final String id;
  final DateTime date;
  final String status;
  final String source;

  /// Office wall-clock times written as UTC (see `Fmt.wallTime`).
  final DateTime? checkIn;
  final DateTime? checkOut;
  final int? totalMinutes;
  final String? workFrom;
  final String? notes;
  final bool isCorrected;
  final int? lateMinutes;
  final int? overtimeMinutes;
  final String? shiftName;
  final PersonRef? employee;

  factory AttendanceRecord.fromJson(Json json) {
    final employee = asJsonOrNull(json['employee']);
    return AttendanceRecord(
      id: asString(json['id']),
      date: asDateTime(json['date']) ?? DateTime.now().toUtc(),
      status: asString(json['status'], 'PRESENT'),
      source: asString(json['source'], 'MANUAL'),
      checkIn: asDateTime(json['checkIn']),
      checkOut: asDateTime(json['checkOut']),
      totalMinutes: asIntOrNull(json['totalMinutes']),
      workFrom: asStringOrNull(json['workFrom']),
      notes: asStringOrNull(json['notes']),
      isCorrected: asBool(json['isCorrected']),
      lateMinutes: asIntOrNull(json['lateMinutes']),
      overtimeMinutes: asIntOrNull(json['overtimeMinutes']),
      shiftName: asStringOrNull(asJsonOrNull(json['shift'])?['name']),
      employee: employee == null ? null : PersonRef.fromJson(employee),
    );
  }
}

class AttendancePolicy {
  const AttendancePolicy({
    required this.shiftName,
    required this.officeStart,
    required this.officeEnd,
    required this.lateAfter,
    required this.halfDayMinutes,
    required this.expectedWorkMinutes,
    required this.overnight,
  });

  final String shiftName;
  final String officeStart;
  final String officeEnd;
  final String lateAfter;
  final int halfDayMinutes;
  final int expectedWorkMinutes;
  final bool overnight;

  factory AttendancePolicy.fromJson(Json json) => AttendancePolicy(
    shiftName: asString(json['shiftName'], 'General'),
    officeStart: asString(json['officeStart']),
    officeEnd: asString(json['officeEnd']),
    lateAfter: asString(json['lateAfter']),
    halfDayMinutes: asInt(json['halfDayMinutes']),
    expectedWorkMinutes: asInt(json['expectedWorkMinutes']),
    overnight: asBool(json['overnight']),
  );
}

/// `GET /attendance/my/today`: everything the clock card needs.
class TodayAttendance {
  const TodayAttendance({
    required this.date,
    required this.now,
    required this.policy,
    required this.carriedOver,
    required this.isWeekend,
    this.record,
    this.onLeave,
    this.holiday,
    this.missedClockOut,
  });

  /// The office's calendar date.
  final DateTime date;

  /// Office wall-clock time written as UTC, at the moment of the response.
  final DateTime now;
  final AttendancePolicy policy;
  final AttendanceRecord? record;
  final bool carriedOver;
  final String? onLeave;
  final String? holiday;
  final bool isWeekend;
  final DateTime? missedClockOut;

  factory TodayAttendance.fromJson(Json json) {
    final record = asJsonOrNull(json['record']);
    return TodayAttendance(
      date: asDateTime('${asString(json['date'])}T00:00:00Z') ?? DateTime.now().toUtc(),
      now: asDateTime(json['now']) ?? DateTime.now().toUtc(),
      policy: AttendancePolicy.fromJson(asJson(json['policy'])),
      record: record == null ? null : AttendanceRecord.fromJson(record),
      carriedOver: asBool(json['carriedOver']),
      onLeave: asStringOrNull(asJsonOrNull(json['onLeave'])?['name']),
      holiday: asStringOrNull(asJsonOrNull(json['holiday'])?['name']),
      isWeekend: asBool(json['isWeekend']),
      missedClockOut: asDateTime(json['missedClockOut'] == null ? null : '${asString(json['missedClockOut']).substring(0, 10)}T00:00:00Z'),
    );
  }
}

/// A request to fix a day's attendance (`/attendance-requests`).
class CorrectionRequest {
  const CorrectionRequest({
    required this.id,
    required this.date,
    required this.reason,
    required this.status,
    required this.createdAt,
    this.checkIn,
    this.checkOut,
    this.remark,
    this.employee,
  });

  final String id;
  final DateTime date;
  final DateTime? checkIn;
  final DateTime? checkOut;
  final String reason;
  final String status;
  final String? remark;
  final DateTime? createdAt;
  final PersonRef? employee;

  factory CorrectionRequest.fromJson(Json json) {
    final employee = asJsonOrNull(json['employee']);
    return CorrectionRequest(
      id: asString(json['id']),
      date: asDateTime(json['date']) ?? DateTime.now().toUtc(),
      checkIn: asDateTime(json['checkIn']),
      checkOut: asDateTime(json['checkOut']),
      reason: asString(json['reason']),
      status: asString(json['status'], 'PENDING'),
      remark: asStringOrNull(json['remark']),
      createdAt: asDateTime(json['createdAt']),
      employee: employee == null ? null : PersonRef.fromJson(employee),
    );
  }
}

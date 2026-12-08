import '../../../core/utils/json.dart';

class OrgRef {
  const OrgRef({required this.id, required this.name, this.code});

  final String id;
  final String name;
  final String? code;

  factory OrgRef.fromJson(Json json) => OrgRef(id: asString(json['id']), name: asString(json['name']), code: asStringOrNull(json['code']));
}

class EmployeeSummary {
  const EmployeeSummary({
    required this.id,
    required this.employeeCode,
    required this.firstName,
    required this.lastName,
    required this.email,
    required this.status,
    required this.employmentType,
    this.middleName,
    this.phone,
    this.profilePhotoUrl,
    this.joiningDate,
    this.department,
    this.designation,
    this.managerName,
    this.managerId,
  });

  final String id;
  final String employeeCode;
  final String firstName;
  final String? middleName;
  final String lastName;
  final String email;
  final String? phone;
  final String? profilePhotoUrl;
  final String status;
  final String employmentType;
  final DateTime? joiningDate;
  final OrgRef? department;
  final OrgRef? designation;
  final String? managerId;
  final String? managerName;

  String get fullName => [firstName, middleName, lastName].where((part) => part != null && part.isNotEmpty).join(' ');

  factory EmployeeSummary.fromJson(Json json) {
    final department = asJsonOrNull(json['department']);
    final designation = asJsonOrNull(json['designation']);
    final manager = asJsonOrNull(json['manager']);
    return EmployeeSummary(
      id: asString(json['id']),
      employeeCode: asString(json['employeeCode']),
      firstName: asString(json['firstName']),
      middleName: asStringOrNull(json['middleName']),
      lastName: asString(json['lastName']),
      email: asString(json['email']),
      phone: asStringOrNull(json['phone']),
      profilePhotoUrl: asStringOrNull(json['profilePhotoUrl']),
      status: asString(json['status'], 'ACTIVE'),
      employmentType: asString(json['employmentType'], 'FULL_TIME'),
      joiningDate: asDateTime(json['joiningDate']),
      department: department == null ? null : OrgRef.fromJson(department),
      designation: designation == null ? null : OrgRef.fromJson(designation),
      managerId: asStringOrNull(json['managerId']),
      managerName: manager == null ? null : '${asString(manager['firstName'])} ${asString(manager['lastName'])}'.trim(),
    );
  }
}

/// `GET /employees/:id`. Fields the account may not see arrive as null.
class EmployeeDetail extends EmployeeSummary {
  const EmployeeDetail({
    required super.id,
    required super.employeeCode,
    required super.firstName,
    required super.lastName,
    required super.email,
    required super.status,
    required super.employmentType,
    super.middleName,
    super.phone,
    super.profilePhotoUrl,
    super.joiningDate,
    super.department,
    super.designation,
    super.managerName,
    super.managerId,
    this.gender,
    this.dateOfBirth,
    this.address,
    this.city,
    this.state,
    this.postalCode,
    this.country,
    this.emergencyContactName,
    this.emergencyContactPhone,
    this.panNumber,
    this.bankName,
    this.bankAccountNumber,
    this.bankIfsc,
    this.uan,
    this.exitDate,
    this.directReports = const [],
  });

  final String? gender;
  final DateTime? dateOfBirth;
  final String? address;
  final String? city;
  final String? state;
  final String? postalCode;
  final String? country;
  final String? emergencyContactName;
  final String? emergencyContactPhone;
  final String? panNumber;
  final String? bankName;
  final String? bankAccountNumber;
  final String? bankIfsc;
  final String? uan;
  final DateTime? exitDate;
  final List<EmployeeSummary> directReports;

  String get location => [city, state, country].where((part) => part != null && part.isNotEmpty).join(', ');

  factory EmployeeDetail.fromJson(Json json) {
    final base = EmployeeSummary.fromJson(json);
    return EmployeeDetail(
      id: base.id,
      employeeCode: base.employeeCode,
      firstName: base.firstName,
      middleName: base.middleName,
      lastName: base.lastName,
      email: base.email,
      phone: base.phone,
      profilePhotoUrl: base.profilePhotoUrl,
      status: base.status,
      employmentType: base.employmentType,
      joiningDate: base.joiningDate,
      department: base.department,
      designation: base.designation,
      managerId: base.managerId,
      managerName: base.managerName,
      gender: asStringOrNull(json['gender']),
      dateOfBirth: asDateTime(json['dateOfBirth']),
      address: asStringOrNull(json['address']),
      city: asStringOrNull(json['city']),
      state: asStringOrNull(json['state']),
      postalCode: asStringOrNull(json['postalCode']),
      country: asStringOrNull(json['country']),
      emergencyContactName: asStringOrNull(json['emergencyContactName']),
      emergencyContactPhone: asStringOrNull(json['emergencyContactPhone']),
      panNumber: asStringOrNull(json['panNumber']),
      bankName: asStringOrNull(json['bankName']),
      bankAccountNumber: asStringOrNull(json['bankAccountNumber']),
      bankIfsc: asStringOrNull(json['bankIfsc']),
      uan: asStringOrNull(json['uan']),
      exitDate: asDateTime(json['exitDate']),
      directReports: asList(json['directReports'], EmployeeSummary.fromJson),
    );
  }
}

abstract final class EmployeeOptions {
  static const statuses = ['ACTIVE', 'ON_NOTE', 'ON_LEAVE', 'SUSPENDED', 'RESIGNED', 'TERMINATED'];
  static const employmentTypes = ['FULL_TIME', 'PART_TIME', 'CONTRACT', 'INTERN', 'CONSULTANT'];
  static const genders = ['MALE', 'FEMALE', 'OTHER'];

  /// Statuses that end employment and need an exit date.
  static const exits = {'RESIGNED', 'TERMINATED'};
}

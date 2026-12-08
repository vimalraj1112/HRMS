import '../../../core/utils/json.dart';

/// The company workspace an account belongs to.
class AuthCompany {
  const AuthCompany({required this.id, required this.name, required this.slug, this.logoUrl});

  final String id;
  final String name;
  final String slug;

  /// Path under the API prefix, or null when the company has no logo.
  final String? logoUrl;

  factory AuthCompany.fromJson(Json json) => AuthCompany(
    id: asString(json['id']),
    name: asString(json['name']),
    slug: asString(json['slug']),
    logoUrl: asStringOrNull(json['logoUrl']),
  );
}

class AuthEmployee {
  const AuthEmployee({
    required this.id,
    required this.employeeCode,
    required this.firstName,
    required this.lastName,
    this.profilePhotoUrl,
    this.department,
    this.designation,
  });

  final String id;
  final String employeeCode;
  final String firstName;
  final String lastName;
  final String? profilePhotoUrl;
  final String? department;
  final String? designation;

  String get fullName => '$firstName $lastName'.trim();

  factory AuthEmployee.fromJson(Json json) => AuthEmployee(
    id: asString(json['id']),
    employeeCode: asString(json['employeeCode']),
    firstName: asString(json['firstName']),
    lastName: asString(json['lastName']),
    profilePhotoUrl: asStringOrNull(json['profilePhotoUrl']),
    department: asStringOrNull(asJsonOrNull(json['department'])?['name']),
    designation: asStringOrNull(asJsonOrNull(json['designation'])?['name']),
  );
}

/// The signed-in account, exactly as `/auth/me` (and login/refresh) return it.
class AuthUser {
  const AuthUser({
    required this.id,
    required this.email,
    required this.role,
    required this.mustChangePassword,
    required this.isPlatformAdmin,
    required this.permissions,
    this.company,
    this.employee,
  });

  final String id;
  final String email;
  final String role;
  final bool mustChangePassword;

  /// Runs the platform (approves companies); belongs to no company.
  final bool isPlatformAdmin;
  final AuthCompany? company;
  final AuthEmployee? employee;

  /// Granted by the server for this account's role. Used only to hide what
  /// the server would refuse anyway; it never grants access by itself.
  final Set<String> permissions;

  bool can(String permission) => permissions.contains(permission);

  bool canAny(Iterable<String> list) => list.any(permissions.contains);

  String get displayName => employee?.fullName.isNotEmpty == true ? employee!.fullName : email;

  String get firstName => employee?.firstName ?? email.split('@').first;

  factory AuthUser.fromJson(Json json) {
    final company = asJsonOrNull(json['company']);
    final employee = asJsonOrNull(json['employee']);
    return AuthUser(
      id: asString(json['id']),
      email: asString(json['email']),
      role: asString(json['role'], 'EMPLOYEE'),
      mustChangePassword: asBool(json['mustChangePassword']),
      isPlatformAdmin: asBool(json['isPlatformAdmin']),
      company: company == null ? null : AuthCompany.fromJson(company),
      employee: employee == null ? null : AuthEmployee.fromJson(employee),
      permissions: asStringList(json['permissions']).toSet(),
    );
  }
}

/// Permission names, as defined by the server (`server/src/config/rbac.ts`).
abstract final class Perm {
  static const employeeCreate = 'employee:create';
  static const employeeReadAny = 'employee:read:any';
  static const employeeReadTeam = 'employee:read:team';
  static const employeeUpdate = 'employee:update';
  static const employeeStatus = 'employee:status';
  static const departmentRead = 'department:read';
  static const designationRead = 'designation:read';
  static const attendanceMark = 'attendance:mark';
  static const attendanceReadOwn = 'attendance:read:own';
  static const attendanceReadTeam = 'attendance:read:team';
  static const attendanceReadAny = 'attendance:read:any';
  static const leaveApply = 'leave:apply';
  static const leaveReadOwn = 'leave:read:own';
  static const leaveApproveManager = 'leave:approve:manager';
  static const leaveApproveHr = 'leave:approve:hr';
  static const leaveManage = 'leave:manage';
  static const holidayRead = 'holiday:read';
  static const salaryReadOwn = 'salary:read:own';
  static const payslipReadOwn = 'payslip:read:own';
  static const announcementRead = 'announcement:read';
  static const settingsManage = 'settings:manage';

  static const leaveApprovers = [leaveApproveManager, leaveApproveHr, leaveManage];
  static const employeeReaders = [employeeReadAny, employeeReadTeam];
  static const attendanceReaders = [attendanceReadAny, attendanceReadTeam];
}

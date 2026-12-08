import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../app/router/page.dart';
import '../../../core/widgets/web_ui.dart';
import '../../../app/theme/app_colors.dart';
import '../../../app/theme/app_theme.dart';
import '../../../core/api/api_exception.dart';
import '../../../core/utils/format.dart';
import '../../../core/widgets/app_card.dart';
import '../../../core/widgets/dialogs.dart';
import '../../../core/widgets/states.dart';
import '../../auth/data/auth_repository.dart';
import '../data/employee_repository.dart';
import '../domain/employee.dart';

enum EmployeeFormMode {
  create,
  edit,

  /// An employee editing their own contact details (the fields the server allows).
  self,
}

/// Fields the server lets employees change on their own record.
const _selfFields = {'phone', 'address', 'city', 'state', 'postalCode', 'emergencyContactName', 'emergencyContactPhone'};

class EmployeeFormScreen extends ConsumerWidget {
  const EmployeeFormScreen({super.key, required this.mode, this.id});

  final EmployeeFormMode mode;
  final String? id;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final title = switch (mode) {
      EmployeeFormMode.create => 'Add employee',
      EmployeeFormMode.edit => 'Edit employee',
      EmployeeFormMode.self => 'Edit my details',
    };
    if (mode == EmployeeFormMode.create) return _EmployeeForm(title: title, mode: mode);
    final detail = ref.watch(employeeDetailProvider(id!));
    return detail.when(
      loading: () => const SkeletonList(),
      error: (error, _) => ErrorState(error: error, onRetry: () => ref.invalidate(employeeDetailProvider(id!))),
      data: (employee) => _EmployeeForm(title: title, mode: mode, employee: employee),
    );
  }
}

class _EmployeeForm extends ConsumerStatefulWidget {
  const _EmployeeForm({required this.title, required this.mode, this.employee});

  final String title;
  final EmployeeFormMode mode;
  final EmployeeDetail? employee;

  @override
  ConsumerState<_EmployeeForm> createState() => _EmployeeFormState();
}

class _EmployeeFormState extends ConsumerState<_EmployeeForm> {
  final _formKey = GlobalKey<FormState>();
  late final Map<String, TextEditingController> _text;
  late final Map<String, String?> _original;
  String? _gender;
  String _employmentType = 'FULL_TIME';
  String? _departmentId;
  String? _designationId;
  DateTime? _joiningDate;
  DateTime? _dateOfBirth;
  bool _busy = false;
  ApiException? _error;

  bool get _isSelf => widget.mode == EmployeeFormMode.self;
  bool get _isCreate => widget.mode == EmployeeFormMode.create;

  @override
  void initState() {
    super.initState();
    final e = widget.employee;
    _original = {
      'firstName': e?.firstName,
      'middleName': e?.middleName,
      'lastName': e?.lastName,
      'email': e?.email,
      'phone': e?.phone,
      'address': e?.address,
      'city': e?.city,
      'state': e?.state,
      'postalCode': e?.postalCode,
      'emergencyContactName': e?.emergencyContactName,
      'emergencyContactPhone': e?.emergencyContactPhone,
      'panNumber': e?.panNumber,
      'uan': e?.uan,
      'bankName': e?.bankName,
      'bankAccountNumber': e?.bankAccountNumber,
      'bankIfsc': e?.bankIfsc,
    };
    _text = {for (final entry in _original.entries) entry.key: TextEditingController(text: entry.value ?? '')};
    _gender = e?.gender;
    _employmentType = e?.employmentType ?? 'FULL_TIME';
    _departmentId = e?.department?.id;
    _designationId = e?.designation?.id;
    _joiningDate = e?.joiningDate?.toUtc() ?? (_isCreate ? DateTime.now() : null);
    _dateOfBirth = e?.dateOfBirth?.toUtc();
  }

  @override
  void dispose() {
    for (final controller in _text.values) {
      controller.dispose();
    }
    super.dispose();
  }

  String _value(String key) => _text[key]!.text.trim();

  Map<String, Object?> _body() {
    final body = <String, Object?>{};
    final keys = _isSelf ? _selfFields : _text.keys.toSet();
    for (final key in keys) {
      final value = _value(key);
      if (value.isEmpty) continue; // The API has no "clear" for these fields; empty means unchanged.
      if (_isCreate || value != (_original[key] ?? '')) body[key] = value;
    }
    if (_isSelf) return body;

    void put(String key, Object? value, Object? original) {
      if (value == null) return;
      if (_isCreate || value != original) body[key] = value;
    }

    final e = widget.employee;
    put('gender', _gender, e?.gender);
    put('employmentType', _employmentType, e?.employmentType);
    put('departmentId', _departmentId, e?.department?.id);
    put('designationId', _designationId, e?.designation?.id);
    put('dateOfBirth', _dateOfBirth == null ? null : Fmt.apiDate(_dateOfBirth!), e?.dateOfBirth == null ? null : Fmt.apiDate(e!.dateOfBirth!.toUtc()));
    if (_isCreate && _joiningDate != null) body['joiningDate'] = Fmt.apiDate(_joiningDate!);
    if (body['email'] is String) body['email'] = (body['email']! as String).toLowerCase();
    if (body['panNumber'] is String) body['panNumber'] = (body['panNumber']! as String).toUpperCase();
    if (body['bankIfsc'] is String) body['bankIfsc'] = (body['bankIfsc']! as String).toUpperCase();
    return body;
  }

  Future<void> _save() async {
    if (_busy || !(_formKey.currentState?.validate() ?? false)) return;
    final body = _body();
    if (!_isCreate && body.isEmpty) {
      showSnack(context, 'Nothing has changed');
      return;
    }
    setState(() {
      _busy = true;
      _error = null;
    });
    try {
      final repository = ref.read(employeeRepositoryProvider);
      final saved = _isCreate ? await repository.create(body) : await repository.update(widget.employee!.id, body);
      ref.read(employeeRevisionProvider.notifier).bump();
      ref.invalidate(employeeDetailProvider(saved.id));
      if (!mounted) return;
      showSnack(context, _isCreate ? '${saved.fullName} added as ${saved.employeeCode}' : 'Changes saved');
      if (_isCreate) {
        context.pushReplacement('/employees/${saved.id}');
      } else {
        context.pop();
      }
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _error = error);
      _formKey.currentState?.validate();
    } finally {
      if (mounted) setState(() => _busy = false);
    }
  }

  Widget _field(String key, String label, {TextInputType? keyboard, bool required = false, String? Function(String?)? validator, int maxLines = 1, TextCapitalization capitalization = TextCapitalization.words}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.lg),
      child: TextFormField(
        controller: _text[key],
        enabled: !_busy,
        keyboardType: keyboard,
        maxLines: maxLines,
        textCapitalization: capitalization,
        decoration: InputDecoration(labelText: required ? '$label *' : label, alignLabelWithHint: maxLines > 1),
        validator: (value) {
          final server = _error?.fieldError(key);
          if (server != null) return server;
          if (required && (value ?? '').trim().isEmpty) return '$label is required';
          return validator?.call(value);
        },
      ),
    );
  }

  static String? _phone(String? value) {
    final text = (value ?? '').trim();
    if (text.isEmpty) return null;
    return RegExp(r'^[+]?[0-9\s()-]{7,20}$').hasMatch(text) ? null : 'Enter a valid phone number';
  }

  Future<void> _pickDate({required bool joining}) async {
    final initial = (joining ? _joiningDate : _dateOfBirth) ?? (joining ? DateTime.now() : DateTime(1995));
    final picked = await showDatePicker(
      context: context,
      initialDate: DateTime(initial.year, initial.month, initial.day),
      firstDate: DateTime(1940),
      lastDate: DateTime(DateTime.now().year + 1, 12, 31),
    );
    if (picked == null) return;
    setState(() => joining ? _joiningDate = picked : _dateOfBirth = picked);
  }

  Widget _dateField(String label, DateTime? value, VoidCallback onTap, {bool enabled = true}) {
    return Padding(
      padding: const EdgeInsets.only(bottom: Space.lg),
      child: InkWell(
        onTap: enabled && !_busy ? onTap : null,
        borderRadius: BorderRadius.circular(Radii.md),
        child: InputDecorator(
          decoration: InputDecoration(labelText: label, suffixIcon: const Icon(Icons.event_outlined), enabled: enabled),
          child: Text(value == null ? 'Not set' : Fmt.day(DateTime.utc(value.year, value.month, value.day)), style: TextStyle(color: value == null ? AppColors.slate400 : AppColors.slate900)),
        ),
      ),
    );
  }

  Widget _section(String title, List<Widget> children) => Padding(
    padding: const EdgeInsets.only(bottom: Space.lg),
    child: AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: [Text(title, style: Theme.of(context).textTheme.titleSmall), const SizedBox(height: Space.lg), ...children],
      ),
    ),
  );

  @override
  Widget build(BuildContext context) {
    final departments = _isSelf ? null : ref.watch(departmentsProvider).value;
    final designations = _isSelf ? null : ref.watch(designationsProvider).value;

    return Scaffold(
      backgroundColor: Colors.transparent,
      body: Form(
        key: _formKey,
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 24, 16, 40),
          children: [
            PageHeader(
              title: widget.title,
              breadcrumbs: switch (widget.mode) {
                EmployeeFormMode.self => [const Breadcrumb('Home', '/dashboard'), const Breadcrumb('My profile', '/profile'), Breadcrumb(widget.title)],
                EmployeeFormMode.create => [const Breadcrumb('Home', '/dashboard'), const Breadcrumb('Employees'), const Breadcrumb('Directory', '/employees'), Breadcrumb(widget.title)],
                EmployeeFormMode.edit => [
                  const Breadcrumb('Home', '/dashboard'),
                  const Breadcrumb('Employees'),
                  const Breadcrumb('Directory', '/employees'),
                  Breadcrumb(widget.employee?.fullName ?? 'Employee', '/employees/${widget.employee?.id}'),
                  const Breadcrumb('Edit'),
                ],
              },
            ),
            if (_error != null) ...[
              InfoBanner(message: _error!.message, tone: Tone.danger, icon: Icons.error_outline_rounded),
              const SizedBox(height: Space.lg),
            ],
            if (_isSelf)
              const Padding(
                padding: EdgeInsets.only(bottom: Space.lg),
                child: InfoBanner(message: 'You can update your phone, address and emergency contact. Ask HR to change anything else.'),
              ),
            if (!_isSelf)
              _section('Basic details', [
                _field('firstName', 'First name', required: true),
                _field('middleName', 'Middle name'),
                _field('lastName', 'Last name', required: true),
                _field('email', 'Work email', required: true, keyboard: TextInputType.emailAddress, capitalization: TextCapitalization.none, validator: validateEmail),
                DropdownButtonFormField<String>(
                  initialValue: _gender,
                  decoration: const InputDecoration(labelText: 'Gender'),
                  items: [for (final gender in EmployeeOptions.genders) DropdownMenuItem(value: gender, child: Text(Fmt.humanize(gender)))],
                  onChanged: _busy ? null : (value) => setState(() => _gender = value),
                ),
                const SizedBox(height: Space.lg),
                _dateField('Date of birth', _dateOfBirth, () => _pickDate(joining: false)),
              ]),
            if (!_isSelf)
              _section('Job', [
                _dateField(_isCreate ? 'Joining date *' : 'Joining date', _joiningDate, () => _pickDate(joining: true), enabled: _isCreate),
                DropdownButtonFormField<String>(
                  initialValue: _employmentType,
                  decoration: const InputDecoration(labelText: 'Employment type'),
                  items: [for (final type in EmployeeOptions.employmentTypes) DropdownMenuItem(value: type, child: Text(Fmt.humanize(type)))],
                  onChanged: _busy ? null : (value) => setState(() => _employmentType = value ?? _employmentType),
                ),
                const SizedBox(height: Space.lg),
                DropdownButtonFormField<String>(
                  initialValue: departments?.any((d) => d.id == _departmentId) == true ? _departmentId : null,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: 'Department', helperText: departments == null ? 'Loading…' : null),
                  items: [for (final d in departments ?? const <OrgRef>[]) DropdownMenuItem(value: d.id, child: Text(d.name, overflow: TextOverflow.ellipsis))],
                  onChanged: _busy ? null : (value) => setState(() => _departmentId = value),
                ),
                const SizedBox(height: Space.lg),
                DropdownButtonFormField<String>(
                  initialValue: designations?.any((d) => d.id == _designationId) == true ? _designationId : null,
                  isExpanded: true,
                  decoration: InputDecoration(labelText: 'Designation', helperText: designations == null ? 'Loading…' : null),
                  items: [for (final d in designations ?? const <OrgRef>[]) DropdownMenuItem(value: d.id, child: Text(d.name, overflow: TextOverflow.ellipsis))],
                  onChanged: _busy ? null : (value) => setState(() => _designationId = value),
                ),
              ]),
            _section('Contact', [
              _field('phone', 'Phone', keyboard: TextInputType.phone, validator: _phone),
              _field('address', 'Address', maxLines: 2, capitalization: TextCapitalization.sentences),
              _field('city', 'City'),
              _field('state', 'State'),
              _field('postalCode', 'Postal code', keyboard: TextInputType.number),
            ]),
            _section('Emergency contact', [
              _field('emergencyContactName', 'Name'),
              _field('emergencyContactPhone', 'Phone', keyboard: TextInputType.phone, validator: _phone),
            ]),
            if (!_isSelf)
              _section('Statutory and bank', [
                _field('panNumber', 'PAN', capitalization: TextCapitalization.characters),
                _field('uan', 'UAN', keyboard: TextInputType.number),
                _field('bankName', 'Bank name'),
                _field('bankAccountNumber', 'Account number', keyboard: TextInputType.number),
                _field('bankIfsc', 'IFSC', capitalization: TextCapitalization.characters),
              ]),
            const SizedBox(height: Space.sm),
            FilledButton(
              onPressed: _busy ? null : _save,
              child: _busy
                  ? const SizedBox(width: 22, height: 22, child: CircularProgressIndicator(strokeWidth: 2.4, color: AppColors.white))
                  : Text(_isCreate ? 'Add employee' : 'Save changes'),
            ),
            const SizedBox(height: Space.xxl),
          ],
        ),
      ),
    );
  }
}

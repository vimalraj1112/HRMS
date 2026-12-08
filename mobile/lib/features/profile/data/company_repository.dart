import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/api/api_client.dart';
import '../../../core/providers.dart';
import '../../../core/utils/json.dart';

/// The signed-in account's own company (`GET /company`). There is no way to
/// ask for another company: the server answers from the session alone.
class CompanyProfile {
  const CompanyProfile({required this.id, required this.name, required this.email, required this.employeeCodePrefix, this.phone, this.address, this.logoUrl});

  final String id;
  final String name;
  final String email;
  final String? phone;
  final String? address;
  final String employeeCodePrefix;
  final String? logoUrl;

  List<String> get addressLines => (address ?? '').split(RegExp(r'\r?\n')).map((line) => line.trim()).where((line) => line.isNotEmpty).toList();

  factory CompanyProfile.fromJson(Json json) => CompanyProfile(
    id: asString(json['id']),
    name: asString(json['name']),
    email: asString(json['email']),
    phone: asStringOrNull(json['phone']),
    address: asStringOrNull(json['address']),
    employeeCodePrefix: asString(json['employeeCodePrefix']),
    logoUrl: asStringOrNull(json['logoUrl']),
  );
}

class CompanyRepository {
  CompanyRepository(this._api);

  final ApiClient _api;

  Future<CompanyProfile> mine() => _api.get('/company', parse: (data) => CompanyProfile.fromJson(asJson(data)));
}

final companyRepositoryProvider = Provider<CompanyRepository>((ref) {
  ref.watch(sessionKeyProvider);
  return CompanyRepository(ref.watch(apiClientProvider));
});

final myCompanyProvider = FutureProvider.autoDispose<CompanyProfile>((ref) => ref.watch(companyRepositoryProvider).mine());

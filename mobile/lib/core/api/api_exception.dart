import 'package:dio/dio.dart';

import '../utils/json.dart';

class FieldError {
  const FieldError(this.field, this.message);

  final String field;
  final String message;
}

/// Every failed API call surfaces as one of these, with a message that is safe
/// to show: either the server's own message or a plain description of what
/// went wrong on the device (no connection, timeout).
class ApiException implements Exception {
  const ApiException(this.message, {this.status = 0, this.errors = const [], this.isNetworkError = false});

  final String message;
  final int status;
  final List<FieldError> errors;
  final bool isNetworkError;

  bool get isUnauthorized => status == 401;
  bool get isForbidden => status == 403;
  bool get isNotFound => status == 404;

  /// The server's validation message for one field, if any.
  String? fieldError(String field) {
    for (final error in errors) {
      if (error.field == field || error.field.endsWith('.$field')) return error.message;
    }
    return null;
  }

  factory ApiException.fromDio(DioException error) {
    switch (error.type) {
      case DioExceptionType.connectionTimeout:
      case DioExceptionType.sendTimeout:
      case DioExceptionType.receiveTimeout:
      case DioExceptionType.transformTimeout:
        return const ApiException('The server took too long to respond. Check your connection and try again.', isNetworkError: true);
      case DioExceptionType.connectionError:
        return const ApiException('Cannot reach the server. Check your connection and try again.', isNetworkError: true);
      case DioExceptionType.badCertificate:
        return const ApiException('The server\'s security certificate is not trusted.', isNetworkError: true);
      case DioExceptionType.cancel:
        return const ApiException('The request was cancelled.');
      case DioExceptionType.badResponse:
      case DioExceptionType.unknown:
        final response = error.response;
        if (response == null) {
          return const ApiException('Cannot reach the server. Check your connection and try again.', isNetworkError: true);
        }
        final body = asJson(response.data);
        final status = response.statusCode ?? 0;
        final errors = asList(body['errors'], (json) => FieldError(asString(json['field']), asString(json['message'])));
        return ApiException(asStringOrNull(body['message']) ?? _fallbackMessage(status), status: status, errors: errors);
    }
  }

  static String _fallbackMessage(int status) {
    if (status == 401) return 'Your session has expired. Please sign in again.';
    if (status == 403) return 'You do not have access to this.';
    if (status == 404) return 'This item could not be found.';
    if (status == 429) return 'Too many attempts. Please wait a moment and try again.';
    if (status >= 500) return 'The server ran into a problem. Please try again shortly.';
    return 'The request failed ($status).';
  }

  /// A readable message for any error, including ones that are not API errors.
  static String messageOf(Object? error) {
    if (error is ApiException) return error.message;
    if (error is DioException) return ApiException.fromDio(error).message;
    return 'Something went wrong. Please try again.';
  }

  @override
  String toString() => 'ApiException($status): $message';
}

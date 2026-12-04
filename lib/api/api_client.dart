import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models.dart';
import 'adapters.dart';

/// خطأ واضح للمستخدم عند فشل الاتصال بالخادم.
class ApiException implements Exception {
  const ApiException(this.message, {this.code, this.statusCode});

  final String message;
  final String? code;
  final int? statusCode;

  bool get isUnauthorized => statusCode == 401;

  @override
  String toString() => message;
}

/// عميل HTTP للمنصة: كتالوج عام، مصادقة، وحجوزات المريض.
class ApiClient {
  ApiClient({
    String? baseUrl,
    http.Client? client,
    this.timeout = const Duration(seconds: 12),
  })  : baseUrl = _normalizeBaseUrl(
          baseUrl ?? const String.fromEnvironment('API_BASE_URL', defaultValue: ''),
        ),
        _client = client ?? http.Client(),
        _ownsClient = client == null;

  final String baseUrl;
  final http.Client _client;
  final bool _ownsClient;
  final Duration timeout;

  bool get isConfigured => baseUrl.isNotEmpty;

  static String _normalizeBaseUrl(String value) {
    final trimmed = value.trim();
    if (trimmed.isEmpty) return '';
    return trimmed.endsWith('/')
        ? trimmed.substring(0, trimmed.length - 1)
        : trimmed;
  }

  Uri _uri(String path, [Map<String, String>? query]) {
    final uri = Uri.parse('$baseUrl$path');
    if (query == null || query.isEmpty) return uri;
    return uri.replace(queryParameters: {
      ...uri.queryParameters,
      ...query,
    });
  }

  Future<Map<String, dynamic>> _request(
    String method,
    String path, {
    Map<String, String>? query,
    Object? body,
    String? token,
  }) async {
    if (!isConfigured) {
      throw const ApiException('عنوان الخادم غير مضبوط.');
    }

    final http.Response response;
    try {
      final request = http.Request(method, _uri(path, query));
      request.headers['Accept'] = 'application/json';
      if (token != null && token.isNotEmpty) {
        request.headers['Authorization'] = 'Bearer $token';
      }
      if (body != null) {
        request.headers['Content-Type'] = 'application/json; charset=utf-8';
        request.body = json.encode(body);
      }

      final streamed = await _client.send(request).timeout(timeout);
      response = await http.Response.fromStream(streamed);
    } on TimeoutException {
      throw const ApiException('انتهت مهلة الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
    } on ApiException {
      rethrow;
    } catch (_) {
      throw const ApiException('تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
    }

    Object? decoded;
    if (response.bodyBytes.isNotEmpty) {
      try {
        decoded = json.decode(utf8.decode(response.bodyBytes));
      } catch (_) {
        decoded = null;
      }
    }

    if (response.statusCode < 200 || response.statusCode >= 300) {
      var message = 'تعذر إكمال الطلب من الخادم (${response.statusCode}).';
      String? code;
      if (decoded is Map<String, dynamic>) {
        final error = decoded['error'];
        if (error is Map<String, dynamic>) {
          final serverMessage = error['message']?.toString().trim();
          if (serverMessage != null && serverMessage.isNotEmpty) {
            message = serverMessage;
          }
          code = error['code']?.toString();
        }
      }
      throw ApiException(
        message,
        code: code,
        statusCode: response.statusCode,
      );
    }

    if (decoded is! Map<String, dynamic>) {
      throw const ApiException('رد الخادم غير متوقع.');
    }
    return decoded;
  }

  Map<String, dynamic> _dataMap(Map<String, dynamic> json) {
    final data = json['data'];
    if (data is! Map<String, dynamic>) {
      throw const ApiException('رد الخادم لا يحتوي على البيانات المطلوبة.');
    }
    return data;
  }

  List<dynamic> _dataList(Map<String, dynamic> json) {
    final data = json['data'];
    if (data is! List) {
      throw const ApiException('رد الخادم لا يحتوي على قائمة بيانات.');
    }
    return data;
  }

  // ---------------------------------------------------------------------------
  // كتالوج عام (قراءة فقط)
  // ---------------------------------------------------------------------------

  Future<List<Doctor>> fetchDoctors({
    String query = '',
    String specialty = allOption,
    String city = allOption,
  }) async {
    final params = <String, String>{
      'limit': '100',
      if (query.trim().isNotEmpty) 'q': query.trim(),
      if (specialty != allOption && specialty.trim().isNotEmpty)
        'specialty': specialty,
      if (city != allOption && city.trim().isNotEmpty) 'city': city,
    };

    final json = await _request('GET', '/api/public/doctors', query: params);
    return _dataList(json)
        .whereType<Map<String, dynamic>>()
        .map(doctorFromApi)
        .toList(growable: false);
  }

  Future<List<Medicine>> fetchMedicines({
    String query = '',
    String city = allOption,
  }) async {
    final params = <String, String>{
      'limit': '100',
      if (query.trim().isNotEmpty) 'q': query.trim(),
      if (city != allOption && city.trim().isNotEmpty) 'city': city,
    };

    final json = await _request('GET', '/api/public/medicines', query: params);
    return _dataList(json)
        .whereType<Map<String, dynamic>>()
        .map(medicineFromApi)
        .toList(growable: false);
  }

  Future<DoctorDetail> fetchDoctorDetail(String doctorId) async {
    final json = await _request('GET', '/api/public/doctors/$doctorId');
    return doctorDetailFromApi(_dataMap(json));
  }

  // ---------------------------------------------------------------------------
  // المصادقة
  // ---------------------------------------------------------------------------

  Future<AuthSession> login({
    required String phone,
    required String password,
  }) async {
    final json = await _request(
      'POST',
      '/api/auth/login',
      body: {'phone': phone.trim(), 'password': password},
    );
    return authSessionFromApi(json);
  }

  Future<AuthSession> registerPatient({
    required String name,
    required String phone,
    required String password,
  }) async {
    final json = await _request(
      'POST',
      '/api/auth/register/patient',
      body: {
        'name': name.trim(),
        'phone': phone.trim(),
        'password': password,
      },
    );
    return authSessionFromApi(json);
  }

  Future<AuthSession> fetchMe(String token) async {
    final json = await _request('GET', '/api/auth/me', token: token);
    return authSessionFromApi(json, token: token);
  }

  Future<void> logout(String token) async {
    await _request('POST', '/api/auth/logout', token: token);
  }

  // ---------------------------------------------------------------------------
  // حجوزات المريض
  // ---------------------------------------------------------------------------

  Future<List<Booking>> fetchBookings({required String token}) async {
    final json = await _request(
      'GET',
      '/api/patient/bookings',
      query: const {'limit': '50'},
      token: token,
    );
    return _dataList(json)
        .whereType<Map<String, dynamic>>()
        .map(bookingFromApi)
        .toList(growable: false);
  }

  Future<Booking> createBooking({
    required String token,
    required int slotId,
    required String patientName,
    required String phone,
    required String clientRequestId,
  }) async {
    final json = await _request(
      'POST',
      '/api/patient/bookings',
      token: token,
      body: {
        'slotId': slotId,
        'patientName': patientName.trim(),
        'phone': phone.trim(),
        'clientRequestId': clientRequestId,
      },
    );
    return bookingFromApi(_dataMap(json));
  }

  Future<Booking> cancelBooking({
    required String token,
    required String bookingId,
  }) async {
    final json = await _request(
      'POST',
      '/api/patient/bookings/$bookingId/cancel',
      token: token,
    );
    return bookingFromApi(_dataMap(json));
  }

  void close() {
    if (_ownsClient) _client.close();
  }
}

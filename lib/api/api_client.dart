import 'dart:async';
import 'dart:convert';

import 'package:http/http.dart' as http;

import '../models.dart';
import 'adapters.dart';

/// خطأ واضح للمستخدم عند فشل الاتصال بالخادم.
class ApiException implements Exception {
  const ApiException(this.message);

  final String message;

  @override
  String toString() => message;
}

/// عميل HTTP بسيط للمنصة. لا يخزّن أسراراً ولا يتعامل مع جلسات.
class ApiClient {
  ApiClient({
    String? baseUrl,
    http.Client? client,
    this.timeout = const Duration(seconds: 10),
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

  Future<Map<String, dynamic>> _getJson(String path,
      [Map<String, String>? query]) async {
    if (!isConfigured) {
      throw const ApiException('عنوان الخادم غير مضبوط.');
    }

    final http.Response response;
    try {
      response = await _client.get(
        _uri(path, query),
        headers: const {
          'Accept': 'application/json',
        },
      ).timeout(timeout);
    } on TimeoutException {
      throw const ApiException('انتهت مهلة الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
    } catch (_) {
      throw const ApiException('تعذر الاتصال بالخادم. تحقق من الشبكة ثم أعد المحاولة.');
    }

    if (response.statusCode != 200) {
      throw ApiException('تعذر تحميل البيانات من الخادم (${response.statusCode}).');
    }

    final Object? decoded;
    try {
      decoded = json.decode(utf8.decode(response.bodyBytes));
    } catch (_) {
      throw const ApiException('رد الخادم غير مفهوم.');
    }

    if (decoded is! Map<String, dynamic>) {
      throw const ApiException('رد الخادم غير متوقع.');
    }
    return decoded;
  }

  List<dynamic> _dataList(Map<String, dynamic> json) {
    final data = json['data'];
    if (data is! List) {
      throw const ApiException('رد الخادم لا يحتوي على قائمة بيانات.');
    }
    return data;
  }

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

    final json = await _getJson('/api/public/doctors', params);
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

    final json = await _getJson('/api/public/medicines', params);
    return _dataList(json)
        .whereType<Map<String, dynamic>>()
        .map(medicineFromApi)
        .toList(growable: false);
  }

  void close() {
    if (_ownsClient) _client.close();
  }
}

import 'package:shared_preferences/shared_preferences.dart';

import '../models.dart';

/// حفظ جلسة المريض محلياً بين مرات فتح التطبيق.
///
/// ملاحظة بيتا: نستخدم SharedPreferences لأنها مستقرة على أندرويد،
/// ويجب الترقية إلى تخزين مشفّر (Keystore) قبل الإصدار العام.
class SessionStore {
  static const _tokenKey = 'afiati.session.token';
  static const _expiresKey = 'afiati.session.expiresAt';
  static const _userIdKey = 'afiati.session.userId';
  static const _nameKey = 'afiati.session.name';
  static const _phoneKey = 'afiati.session.phone';
  static const _roleKey = 'afiati.session.role';

  Future<AuthSession?> load() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      final token = prefs.getString(_tokenKey);
      if (token == null || token.isEmpty) return null;

      final expiresAt = DateTime.tryParse(prefs.getString(_expiresKey) ?? '');
      if (expiresAt != null && expiresAt.isBefore(DateTime.now())) {
        await clear();
        return null;
      }

      return AuthSession(
        token: token,
        expiresAt: expiresAt ??
            DateTime.now().add(const Duration(days: 30)),
        user: AuthUser(
          id: prefs.getInt(_userIdKey) ?? 0,
          name: prefs.getString(_nameKey) ?? 'مستخدم',
          phone: prefs.getString(_phoneKey) ?? '',
          role: prefs.getString(_roleKey) ?? 'patient',
        ),
      );
    } catch (_) {
      return null;
    }
  }

  Future<void> save(AuthSession session) async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.setString(_tokenKey, session.token);
      await prefs.setString(
        _expiresKey,
        session.expiresAt.toUtc().toIso8601String(),
      );
      await prefs.setInt(_userIdKey, session.user.id);
      await prefs.setString(_nameKey, session.user.name);
      await prefs.setString(_phoneKey, session.user.phone);
      await prefs.setString(_roleKey, session.user.role);
    } catch (_) {
      // الجلسة تبقى في الذاكرة حتى لو تعذر الحفظ المحلي.
    }
  }

  Future<void> clear() async {
    try {
      final prefs = await SharedPreferences.getInstance();
      await prefs.remove(_tokenKey);
      await prefs.remove(_expiresKey);
      await prefs.remove(_userIdKey);
      await prefs.remove(_nameKey);
      await prefs.remove(_phoneKey);
      await prefs.remove(_roleKey);
    } catch (_) {
      // لا نعطّل تسجيل الخروج إذا فشل مسح التخزين.
    }
  }
}

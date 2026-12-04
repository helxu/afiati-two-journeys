import 'package:flutter/widgets.dart';

import 'api/api_client.dart';
import 'auth/session_store.dart';
import 'demo_data.dart';
import 'models.dart';

class AppState extends ChangeNotifier {
  AppState({ApiClient? apiClient, SessionStore? sessionStore})
      : _apiClient = apiClient ?? ApiClient(),
        _sessionStore = sessionStore ?? SessionStore(),
        _ownsApiClient = apiClient == null;

  final ApiClient _apiClient;
  final SessionStore _sessionStore;
  final bool _ownsApiClient;

  final List<Booking> _bookings = <Booking>[];
  final Set<String> _favoriteDoctorIds = <String>{};
  final Set<String> _savedMedicineIds = <String>{};

  List<Doctor> _doctors = demoDoctors;
  List<Medicine> _medicines = demoMedicines;
  bool _catalogLoading = false;
  bool _usingApi = false;
  String? _catalogError;
  bool _disposed = false;

  AuthSession? _session;
  bool _sessionLoading = true;
  bool _authLoading = false;
  String? _authError;
  bool _bookingsLoading = false;
  String? _bookingsError;

  Booking? _lastBooking;

  Booking? get lastBooking => _lastBooking;

  List<Doctor> get doctors => List<Doctor>.unmodifiable(_doctors);

  List<Medicine> get medicines => List<Medicine>.unmodifiable(_medicines);

  bool get catalogLoading => _catalogLoading;

  bool get usingApi => _usingApi;

  String? get catalogError => _catalogError;

  AuthSession? get session =>
      _session != null && !_session!.isExpired ? _session : null;

  bool get isLoggedIn => session != null;

  bool get sessionLoading => _sessionLoading;

  bool get authLoading => _authLoading;

  String? get authError => _authError;

  bool get bookingsLoading => _bookingsLoading;

  String? get bookingsError => _bookingsError;

  List<Booking> get bookings => List<Booking>.unmodifiable(_bookings);

  Set<String> get favoriteDoctorIds =>
      Set<String>.unmodifiable(_favoriteDoctorIds);

  Set<String> get savedMedicineIds =>
      Set<String>.unmodifiable(_savedMedicineIds);

  bool isDoctorFavorite(String doctorId) =>
      _favoriteDoctorIds.contains(doctorId);

  bool isMedicineSaved(String medicineId) =>
      _savedMedicineIds.contains(medicineId);

  /// يحمّل كتالوج الرحلتين من الخادم عند ضبط API_BASE_URL.
  /// عند غياب العنوان أو فشل الاتصال تبقى البيانات التجريبية كما هي.
  Future<void> loadCatalog() async {
    if (!_apiClient.isConfigured) return;

    _catalogLoading = true;
    _catalogError = null;
    _notifySafe();

    try {
      final results = await Future.wait<dynamic>([
        _apiClient.fetchDoctors(),
        _apiClient.fetchMedicines(),
      ]);
      final loadedDoctors = results[0] as List<Doctor>;
      final loadedMedicines = results[1] as List<Medicine>;

      _doctors = loadedDoctors;
      _medicines = loadedMedicines;
      _usingApi = true;
    } catch (error) {
      _catalogError = error is ApiException
          ? error.message
          : 'تعذر تحميل البيانات من الخادم.';
    } finally {
      _catalogLoading = false;
      _notifySafe();
    }
  }

  /// يستعيد جلسة محفوظة ثم يحدّث حجوزات المريض من الخادم.
  Future<void> restoreSession() async {
    _sessionLoading = true;
    _notifySafe();

    try {
      final saved = await _sessionStore.load();
      if (saved != null && !saved.isExpired) {
        _session = saved;
        _notifySafe();
        await refreshBookings(silent: true);
      }
    } finally {
      _sessionLoading = false;
      _notifySafe();
    }
  }

  Future<bool> login({required String phone, required String password}) async {
    _authLoading = true;
    _authError = null;
    _notifySafe();

    try {
      final session = await _apiClient.login(phone: phone, password: password);
      _session = session;
      await _sessionStore.save(session);
      await refreshBookings(silent: true);
      return true;
    } on ApiException catch (error) {
      _authError = error.message;
      return false;
    } catch (_) {
      _authError = 'تعذر تسجيل الدخول. تحقق من الشبكة ثم أعد المحاولة.';
      return false;
    } finally {
      _authLoading = false;
      _notifySafe();
    }
  }

  Future<bool> register({
    required String name,
    required String phone,
    required String password,
  }) async {
    _authLoading = true;
    _authError = null;
    _notifySafe();

    try {
      final session = await _apiClient.registerPatient(
        name: name,
        phone: phone,
        password: password,
      );
      _session = session;
      await _sessionStore.save(session);
      _bookings.clear();
      _lastBooking = null;
      return true;
    } on ApiException catch (error) {
      _authError = error.message;
      return false;
    } catch (_) {
      _authError = 'تعذر إنشاء الحساب. تحقق من الشبكة ثم أعد المحاولة.';
      return false;
    } finally {
      _authLoading = false;
      _notifySafe();
    }
  }

  Future<void> logout() async {
    final session = _session;
    _session = null;
    _bookings.clear();
    _lastBooking = null;
    _bookingsError = null;
    _notifySafe();
    await _sessionStore.clear();

    if (session != null) {
      try {
        await _apiClient.logout(session.token);
      } catch (_) {
        // تسجيل الخروج محلياً يكفي حتى لو تعذر إبلاغ الخادم.
      }
    }
  }

  Future<void> refreshBookings({bool silent = false}) async {
    final activeSession = session;
    if (activeSession == null) return;

    if (!silent) {
      _bookingsLoading = true;
      _bookingsError = null;
      _notifySafe();
    }

    try {
      final fetched = await _apiClient.fetchBookings(token: activeSession.token);
      _bookings
        ..clear()
        ..addAll(fetched);
      _lastBooking = fetched.isEmpty ? null : fetched.first;
      _bookingsError = null;
    } on ApiException catch (error) {
      if (error.isUnauthorized) {
        await _clearSession();
      }
      _bookingsError = error.message;
    } catch (_) {
      _bookingsError = 'تعذر تحميل الحجوزات. تحقق من الشبكة ثم أعد المحاولة.';
    } finally {
      _bookingsLoading = false;
      _notifySafe();
    }
  }

  Future<DoctorDetail> loadDoctorDetail(String doctorId) {
    return _apiClient.fetchDoctorDetail(doctorId);
  }

  Future<Booking> createBooking({
    required int slotId,
    required String patientName,
    required String phone,
  }) async {
    final activeSession = session;
    if (activeSession == null) {
      throw const ApiException('سجّل الدخول أولاً لحجز موعد.');
    }

    try {
      final booking = await _apiClient.createBooking(
        token: activeSession.token,
        slotId: slotId,
        patientName: patientName,
        phone: phone,
        clientRequestId: 'bk-${DateTime.now().microsecondsSinceEpoch}',
      );
      _bookings.insert(0, booking);
      _lastBooking = booking;
      _notifySafe();
      return booking;
    } on ApiException catch (error) {
      if (error.isUnauthorized) {
        await _clearSession();
      }
      rethrow;
    }
  }

  Future<void> cancelBooking(String bookingId) async {
    final index = _bookings.indexWhere((booking) => booking.id == bookingId);
    if (index == -1) return;

    final booking = _bookings[index];
    final activeSession = session;

    if (booking.serverId != null && activeSession != null) {
      try {
        final updated = await _apiClient.cancelBooking(
          token: activeSession.token,
          bookingId: booking.serverId!,
        );
        _bookings[index] = updated;
        if (_lastBooking?.id == booking.id) _lastBooking = updated;
        _notifySafe();
      } on ApiException catch (error) {
        if (error.isUnauthorized) {
          await _clearSession();
        }
        rethrow;
      }
      return;
    }

    if (!booking.isPending) return;

    _bookings[index] = booking.copyWith(status: BookingStatus.cancelled);
    _notifySafe();
  }

  Future<void> _clearSession() async {
    _session = null;
    _bookings.clear();
    _lastBooking = null;
    await _sessionStore.clear();
  }

  void _notifySafe() {
    if (!_disposed) notifyListeners();
  }

  void toggleFavoriteDoctor(String doctorId) {
    if (!_favoriteDoctorIds.add(doctorId)) {
      _favoriteDoctorIds.remove(doctorId);
    }
    notifyListeners();
  }

  void toggleSavedMedicine(String medicineId) {
    if (!_savedMedicineIds.add(medicineId)) {
      _savedMedicineIds.remove(medicineId);
    }
    notifyListeners();
  }

  void addBooking(Booking booking) {
    _bookings.insert(0, booking);
    _lastBooking = booking;
    notifyListeners();
  }

  @override
  void dispose() {
    _disposed = true;
    if (_ownsApiClient) _apiClient.close();
    super.dispose();
  }
}

class AppScope extends InheritedNotifier<AppState> {
  const AppScope({
    Key? key,
    required AppState state,
    required Widget child,
  }) : super(key: key, notifier: state, child: child);

  static AppState of(BuildContext context) {
    final scope = context.dependOnInheritedWidgetOfExactType<AppScope>();
    assert(scope != null, 'AppScope غير موجود في شجرة الواجهات.');
    return scope!.notifier!;
  }
}

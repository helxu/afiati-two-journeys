import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import 'api/api_client.dart';
import 'demo_data.dart';
import 'models.dart';

class AppState extends ChangeNotifier {
  AppState({ApiClient? apiClient})
      : _apiClient = apiClient ?? ApiClient(),
        _ownsApiClient = apiClient == null;

  final ApiClient _apiClient;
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

  Booking? _lastBooking;

  Booking? get lastBooking => _lastBooking;

  List<Doctor> get doctors => List<Doctor>.unmodifiable(_doctors);

  List<Medicine> get medicines => List<Medicine>.unmodifiable(_medicines);

  bool get catalogLoading => _catalogLoading;

  bool get usingApi => _usingApi;

  String? get catalogError => _catalogError;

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

  void cancelBooking(String bookingId) {
    final index = _bookings.indexWhere((booking) => booking.id == bookingId);
    if (index == -1) return;

    final booking = _bookings[index];
    if (!booking.isPending) return;

    _bookings[index] = booking.copyWith(status: BookingStatus.cancelled);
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

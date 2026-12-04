import 'package:flutter/foundation.dart';
import 'package:flutter/widgets.dart';

import 'models.dart';

class AppState extends ChangeNotifier {
  final List<Booking> _bookings = <Booking>[];
  final Set<String> _favoriteDoctorIds = <String>{};
  final Set<String> _savedMedicineIds = <String>{};

  Booking? _lastBooking;

  Booking? get lastBooking => _lastBooking;

  List<Booking> get bookings => List<Booking>.unmodifiable(_bookings);

  Set<String> get favoriteDoctorIds =>
      Set<String>.unmodifiable(_favoriteDoctorIds);

  Set<String> get savedMedicineIds => Set<String>.unmodifiable(_savedMedicineIds);

  bool isDoctorFavorite(String doctorId) =>
      _favoriteDoctorIds.contains(doctorId);

  bool isMedicineSaved(String medicineId) =>
      _savedMedicineIds.contains(medicineId);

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

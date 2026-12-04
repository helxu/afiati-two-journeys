import 'package:afiati_two_journeys/app_state.dart';
import 'package:afiati_two_journeys/demo_data.dart';
import 'package:afiati_two_journeys/logic.dart';
import 'package:afiati_two_journeys/models.dart';
import 'package:flutter_test/flutter_test.dart';

void main() {
  test('المفضلة والأدوية المحفوظة تتبدل محلياً', () {
    final state = AppState();

    expect(state.isDoctorFavorite('d1'), isFalse);
    expect(state.isMedicineSaved('m1'), isFalse);

    state.toggleFavoriteDoctor('d1');
    state.toggleSavedMedicine('m1');
    expect(state.isDoctorFavorite('d1'), isTrue);
    expect(state.isMedicineSaved('m1'), isTrue);
    expect(state.favoriteDoctorIds, <String>{'d1'});
    expect(state.savedMedicineIds, <String>{'m1'});

    state.toggleFavoriteDoctor('d1');
    state.toggleSavedMedicine('m1');
    expect(state.isDoctorFavorite('d1'), isFalse);
    expect(state.isMedicineSaved('m1'), isFalse);
  });

  test('إلغاء الحجز المعلّق فقط', () {
    final state = AppState();
    final doctor = demoDoctors.firstWhere((item) => item.id == 'd1');
    final booking = createBooking(
      doctor: doctor,
      date: 'غداً',
      time: '10:30 ص',
      patientName: 'أحمد علي',
      phone: '777123456',
      sequence: 1,
      now: DateTime(2026, 12, 2, 10),
    );

    state.addBooking(booking);
    expect(state.lastBooking?.id, booking.id);
    expect(state.bookings.single.isPending, isTrue);

    state.cancelBooking(booking.id);
    expect(state.bookings.single.isCancelled, isTrue);
    expect(state.bookings.single.isPending, isFalse);

    final cancelled = state.bookings.single;
    state.cancelBooking(cancelled.id);
    expect(state.bookings.single.status, BookingStatus.cancelled);
  });
}

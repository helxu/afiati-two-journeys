import 'dart:convert';

import 'package:afiati_two_journeys/api/adapters.dart';
import 'package:afiati_two_journeys/api/api_client.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:http/http.dart' as http;
import 'package:http/testing.dart';

void main() {
  group('doctorFromApi', () {
    test('يربط الحقول ويشتق أقرب موعد', () {
      final doctor = doctorFromApi(<String, dynamic>{
        'id': 7,
        'name': 'د. أحمد محمد',
        'specialty': 'قلب',
        'fee': 5000,
        'experience': 12,
        'rating': 4.8,
        'days': 'السبت – الأربعاء',
        'bio': 'وصف',
        'clinicId': 1,
        'clinicName': 'عيادة النور',
        'city': 'عدن',
        'area': 'المنصورة',
        'clinicAddress': 'العنوان',
        'nextSlot': <String, dynamic>{
          'id': 11,
          'slotDate': '2099-12-04',
          'slotTime': '10:30',
          'status': 'open',
        },
        'openSlotCount': 3,
      });

      expect(doctor.id, '7');
      expect(doctor.name, 'د. أحمد محمد');
      expect(doctor.fee, 5000);
      expect(doctor.rating, 4.8);
      expect(doctor.city, 'عدن');
      expect(doctor.area, 'المنصورة');
      expect(doctor.available, isTrue);
      expect(doctor.verified, isTrue);
      expect(doctor.acceptingNewPatients, isTrue);
      expect(doctor.nextAvailable, contains('10:30'));
      expect(doctor.reviewCount, 0);
      expect(doctor.reviews, isEmpty);
    });

    test('يتعامل مع nextSlot=null دون كسر', () {
      final doctor = doctorFromApi(<String, dynamic>{
        'id': 1,
        'name': 'د. اختبار',
        'specialty': 'باطنة',
        'fee': 3000,
        'experience': 5,
        'rating': 4.0,
        'days': 'الأحد',
        'bio': '',
        'city': 'عدن',
        'area': 'كريتر',
        'clinicId': 2,
        'clinicName': 'عيادة',
        'clinicAddress': 'عنوان',
        'nextSlot': null,
        'openSlotCount': 0,
      });

      expect(doctor.nextAvailable, 'حسب الدوام');
      expect(doctor.acceptingNewPatients, isFalse);
    });
  });

  group('doctorDetailFromApi', () {
    test('يحمّل مواعيد الطبيب وتفاصيل العيادة', () {
      final detail = doctorDetailFromApi(<String, dynamic>{
        'id': 7,
        'name': 'د. أحمد محمد',
        'specialty': 'قلب',
        'fee': 5000,
        'experience': 12,
        'rating': 4.8,
        'days': 'السبت – الأربعاء',
        'bio': 'وصف',
        'city': 'عدن',
        'area': 'المنصورة',
        'clinicId': 1,
        'clinicName': 'عيادة النور',
        'clinicAddress': 'العنوان',
        'clinicPhone': '733000000',
        'nextSlot': null,
        'openSlotCount': 2,
        'slots': <Map<String, dynamic>>[
          <String, dynamic>{
            'id': 31,
            'slotDate': '2099-12-04',
            'slotTime': '09:00',
            'status': 'open',
          },
          <String, dynamic>{
            'id': 32,
            'slotDate': '2099-12-05',
            'slotTime': '14:30',
            'status': 'open',
          },
        ],
      });

      expect(detail.clinicPhone, '733000000');
      expect(detail.slots, hasLength(2));
      expect(detail.slots.first.id, 31);
      expect(detail.slots.first.timeLabel, '9:00 ص');
      expect(detail.slots.last.timeLabel, '2:30 م');
      expect(detail.slots.first.isOpen, isTrue);
    });
  });

  group('bookingFromApi', () {
    test('يربط رقم الحجز العام ومعرّف الخادم وحالة الحجز', () {
      final booking = bookingFromApi(<String, dynamic>{
        'id': 12,
        'publicId': 'AF-261204-0002',
        'slotId': 31,
        'doctorId': 7,
        'doctorName': 'د. أحمد محمد',
        'specialty': 'قلب',
        'city': 'عدن',
        'fee': 5000,
        'slotDate': '2099-12-04',
        'slotTime': '14:30',
        'patientName': 'أحمد علي',
        'phone': '733333333',
        'status': 'pending',
        'createdAt': '2026-12-04T10:00:00Z',
      });

      expect(booking.id, 'AF-261204-0002');
      expect(booking.serverId, '12');
      expect(booking.slotId, 31);
      expect(booking.isPending, isTrue);
      expect(booking.time, '2:30 م');
      expect(booking.isServerBooking, isTrue);
    });
  });

  group('authSessionFromApi', () {
    test('يقرأ رمز الجلسة وبيانات المريض', () {
      final session = authSessionFromApi(<String, dynamic>{
        'token': 'token-1',
        'expiresAt': '2099-01-01T00:00:00Z',
        'user': <String, dynamic>{
          'id': 3,
          'name': 'أحمد علي',
          'phone': '733333333',
          'role': 'patient',
        },
      });

      expect(session.token, 'token-1');
      expect(session.user.name, 'أحمد علي');
      expect(session.user.phone, '733333333');
      expect(session.isExpired, isFalse);
    });
  });

  group('medicineFromApi', () {
    test('يربط العروض ويحسب الأسعار من العروض المتاحة', () {
      final medicine = medicineFromApi(<String, dynamic>{
        'id': 5,
        'name': 'باراسيتامول 500 مج',
        'generic': 'Paracetamol',
        'form': 'أقراص',
        'strength': '500 مج',
        'company': 'شركة',
        'offers': <Map<String, dynamic>>[
          <String, dynamic>{
            'id': 1,
            'price': 900,
            'quantity': 10,
            'status': 'in_stock',
            'updatedAt': '2026-12-04T00:00:00Z',
            'pharmacyId': 3,
            'pharmacyName': 'صيدلية النور',
            'city': 'عدن',
            'area': 'المنصورة',
            'pharmacyAddress': 'عنوان',
          },
          <String, dynamic>{
            'id': 2,
            'price': 800,
            'quantity': 0,
            'status': 'out_of_stock',
            'updatedAt': '2026-12-04T00:00:00Z',
            'pharmacyId': 4,
            'pharmacyName': 'صيدلية الشفاء',
            'city': 'عدن',
            'area': 'خورمكسر',
            'pharmacyAddress': 'عنوان',
          },
        ],
      });

      expect(medicine.id, '5');
      expect(medicine.offers, hasLength(2));
      expect(medicine.offers.first.pharmacy, 'صيدلية النور');
      expect(medicine.offers.first.available, isTrue);
      expect(medicine.offers.last.available, isFalse);
      expect(medicine.minPrice, 900); // العرض غير المتاح مستبعد من minPrice
      expect(medicine.maxPrice, 900);
      expect(medicine.offers.any((offer) => offer.available), isTrue);
    });

    test('يتعامل مع قائمة عروض فارغة', () {
      final medicine = medicineFromApi(<String, dynamic>{
        'id': 9,
        'name': 'دواء',
        'generic': '',
        'form': '',
        'strength': '',
        'company': '',
        'offers': <dynamic>[],
      });

      expect(medicine.offers, isEmpty);
      expect(medicine.minPrice, isNull);
      expect(medicine.priceLabel, 'غير متوفر');
    });
  });

  group('ApiClient', () {
    test('يقرأ قائمة الأدوية من رد ناجح', () async {
      final client = ApiClient(
        baseUrl: 'http://example.test',
        client: MockClient((request) async {
          expect(request.url.path, '/api/public/medicines');
          expect(request.url.queryParameters['limit'], '100');
          return http.Response.bytes(
            utf8.encode(jsonEncode(<String, dynamic>{
              'data': <Map<String, dynamic>>[
                <String, dynamic>{
                  'id': 1,
                  'name': 'باراسيتامول 500 مج',
                  'generic': 'Paracetamol',
                  'form': 'أقراص',
                  'strength': '500 مج',
                  'company': 'شركة',
                  'offers': <Map<String, dynamic>>[
                    <String, dynamic>{
                      'id': 10,
                      'price': 800,
                      'quantity': 5,
                      'status': 'in_stock',
                      'updatedAt': '2026-12-04T00:00:00Z',
                      'pharmacyId': 2,
                      'pharmacyName': 'صيدلية النور',
                      'city': 'عدن',
                      'area': 'المنصورة',
                      'pharmacyAddress': 'عنوان',
                    },
                  ],
                  'minPrice': 800,
                  'maxPrice': 800,
                  'inStock': true,
                },
              ],
              'total': 1,
            })),
            200,
            headers: const {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );

      final medicines = await client.fetchMedicines();
      expect(medicines, hasLength(1));
      expect(medicines.first.name, contains('باراسيتامول'));
      expect(medicines.first.minPrice, 800);
    });

    test('يرمي ApiException عند خطأ HTTP', () async {
      final client = ApiClient(
        baseUrl: 'http://example.test',
        client: MockClient((_) async => http.Response('oops', 500)),
      );

      await expectLater(
        client.fetchDoctors(),
        throwsA(isA<ApiException>()),
      );
    });

    test('يرسل حجزاً مع رمز الجلسة ويقرأ الاستجابة', () async {
      final client = ApiClient(
        baseUrl: 'http://example.test',
        client: MockClient((request) async {
          expect(request.method, 'POST');
          expect(request.url.path, '/api/patient/bookings');
          expect(request.headers['Authorization'], 'Bearer token-1');

          final body = jsonDecode(request.body) as Map<String, dynamic>;
          expect(body['slotId'], 31);
          expect(body['patientName'], 'أحمد علي');
          expect(body['clientRequestId'], startsWith('test-'));

          return http.Response.bytes(
            utf8.encode(jsonEncode(<String, dynamic>{
              'data': <String, dynamic>{
                'id': 12,
                'publicId': 'AF-261204-0002',
                'slotId': 31,
                'doctorId': 7,
                'doctorName': 'د. أحمد محمد',
                'specialty': 'قلب',
                'city': 'عدن',
                'fee': 5000,
                'slotDate': '2099-12-04',
                'slotTime': '14:30',
                'patientName': 'أحمد علي',
                'phone': '733333333',
                'status': 'pending',
                'createdAt': '2026-12-04T10:00:00Z',
              },
            })),
            201,
            headers: const {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );

      final booking = await client.createBooking(
        token: 'token-1',
        slotId: 31,
        patientName: 'أحمد علي',
        phone: '733333333',
        clientRequestId: 'test-1',
      );

      expect(booking.id, 'AF-261204-0002');
      expect(booking.serverId, '12');
      expect(booking.isPending, isTrue);
    });

    test('يحوّل 401 إلى ApiException قابلة لكشف انتهاء الجلسة', () async {
      final client = ApiClient(
        baseUrl: 'http://example.test',
        client: MockClient((_) async {
          return http.Response.bytes(
            utf8.encode(jsonEncode(<String, dynamic>{
              'error': <String, dynamic>{
                'code': 'UNAUTHORIZED',
                'message': 'انتهت الجلسة، سجّل الدخول من جديد.',
              },
            })),
            401,
            headers: const {'content-type': 'application/json; charset=utf-8'},
          );
        }),
      );

      await expectLater(
        client.fetchBookings(token: 'expired'),
        throwsA(
          isA<ApiException>()
              .having((error) => error.isUnauthorized, 'isUnauthorized', isTrue)
              .having(
                (error) => error.message,
                'message',
                contains('انتهت الجلسة'),
              ),
        ),
      );
    });
  });
}

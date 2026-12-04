import 'package:afiati_two_journeys/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> _openApp(WidgetTester tester) async {
  await tester.pumpWidget(const AfiatiTwoJourneysApp());
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 2800));
  await tester.pumpAndSettle();
}

void main() {
  testWidgets('شاشة الدخول تنتقل إلى الرحلتين الأساسيتين', (tester) async {
    await tester.pumpWidget(const AfiatiTwoJourneysApp());
    await tester.pump();

    expect(find.text('صحتك تبدأ من هنا'), findsOneWidget);

    await tester.pump(const Duration(milliseconds: 2800));
    await tester.pumpAndSettle();

    expect(find.text('احجز طبيب'), findsOneWidget);
    expect(find.text('ابحث عن علاج'), findsOneWidget);
    expect(find.textContaining('لا تمثل أطباء'), findsOneWidget);
  });

  testWidgets('رحلة حجز طبيب كاملة', (tester) async {
    await _openApp(tester);

    await tester.tap(find.text('احجز طبيب'));
    await tester.pumpAndSettle();
    expect(find.text('اختر طبيباً'), findsOneWidget);

    await tester.enterText(find.byKey(const Key('doctorSearchField')), 'احمد');
    await tester.pumpAndSettle();
    expect(find.text('د. أحمد محمد'), findsOneWidget);
    expect(find.text('1 طبيب متاح'), findsOneWidget);

    await tester.tap(find.text('عرض وحجز'));
    await tester.pumpAndSettle();
    expect(find.text('ملف الطبيب'), findsOneWidget);

    await tester.tap(find.text('احجز موعداً'));
    await tester.pumpAndSettle();
    expect(find.byKey(const Key('confirmBookingButton')), findsOneWidget);

    await tester.tap(find.text('غداً'));
    await tester.pumpAndSettle();
    await tester.tap(find.text('10:30 ص'));
    await tester.pumpAndSettle();

    await tester.enterText(find.byKey(const Key('patientNameField')), 'سارة أحمد');
    await tester.enterText(find.byKey(const Key('phoneField')), '770123456');

    await tester.tap(find.byKey(const Key('confirmBookingButton')));
    await tester.pumpAndSettle();

    expect(find.text('تم استلام طلبك'), findsOneWidget);
    expect(find.textContaining('AF-'), findsOneWidget);

    await tester.tap(find.text('عرض حجوزاتي'));
    await tester.pumpAndSettle();
    expect(find.text('حجوزاتي'), findsOneWidget);
    expect(find.text('د. أحمد محمد'), findsOneWidget);
  });

  testWidgets('رحلة البحث عن علاج كاملة', (tester) async {
    await _openApp(tester);

    await tester.tap(find.text('ابحث عن علاج'));
    await tester.pumpAndSettle();
    expect(find.text('ابحث عن علاج'), findsOneWidget);

    await tester.enterText(
      find.byKey(const Key('medicineSearchField')),
      'باراسيتامول',
    );
    await tester.pumpAndSettle();
    expect(find.text('باراسيتامول 500 مج'), findsOneWidget);

    await tester.tap(find.text('التفاصيل'));
    await tester.pumpAndSettle();
    expect(find.text('تفاصيل العلاج'), findsOneWidget);
    expect(find.text('صيدلية النور'), findsOneWidget);
    expect(find.text('800 ريال'), findsOneWidget);
  });
}

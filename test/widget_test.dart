import 'package:afiati_two_journeys/main.dart';
import 'package:flutter/material.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:shared_preferences/shared_preferences.dart';

/// يستخدم مقاس هاتف حقيقي حتى لا تسقط الأزرار خارج الشاشة الافتراضية 800×600.
void _usePhoneViewport(WidgetTester tester) {
  tester.view.physicalSize = const Size(1170, 2532);
  tester.view.devicePixelRatio = 3.0;
  addTearDown(tester.view.resetPhysicalSize);
  addTearDown(tester.view.resetDevicePixelRatio);
}

Future<void> _openApp(WidgetTester tester) async {
  _usePhoneViewport(tester);
  await tester.pumpWidget(const AfiatiTwoJourneysApp());
  await tester.pump();
  await tester.pump(const Duration(milliseconds: 2800));
  await tester.pumpAndSettle();
}

/// يضمن ظهور العنصر قبل الضغط عليه، ثم ينتظر انتهاء الحركة.
/// إن لم يكن العنصر مبنيّاً بعد داخل قائمة كسولة، يمرّر حتى يظهر.
Future<void> _reveal(WidgetTester tester, Finder finder) async {
  if (finder.evaluate().isEmpty) {
    await tester.scrollUntilVisible(
      finder,
      240,
      scrollable: find.byType(Scrollable).last,
    );
    await tester.pumpAndSettle();
  }
  await tester.ensureVisible(finder);
  await tester.pumpAndSettle();
}

Future<void> _tap(WidgetTester tester, Finder finder) async {
  await _reveal(tester, finder);
  await tester.tap(finder);
  await tester.pumpAndSettle();
}

Future<void> _enter(
  WidgetTester tester,
  Finder finder,
  String text,
) async {
  await _reveal(tester, finder);
  await tester.enterText(finder, text);
  await tester.pumpAndSettle();
}

void main() {
  setUp(() {
    SharedPreferences.setMockInitialValues(<String, Object>{});
  });

  testWidgets('شاشة الدخول تنتقل إلى الرحلتين الأساسيتين', (tester) async {
    _usePhoneViewport(tester);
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

    await _tap(tester, find.text('احجز طبيب'));
    expect(find.text('اختر طبيباً'), findsOneWidget);

    await _enter(
      tester,
      find.byKey(const Key('doctorSearchField')),
      'احمد',
    );
    expect(find.text('د. أحمد محمد'), findsOneWidget);
    expect(find.text('1 طبيب متاح'), findsOneWidget);

    await _tap(tester, find.text('عرض وحجز'));
    expect(find.text('ملف الطبيب'), findsOneWidget);

    await _tap(tester, find.text('احجز موعداً'));
    expect(find.byKey(const Key('confirmBookingButton')), findsOneWidget);

    await _tap(tester, find.text('غداً'));
    await _tap(tester, find.text('10:30 ص'));

    await _enter(
      tester,
      find.byKey(const Key('patientNameField')),
      'سارة أحمد',
    );
    await _enter(
      tester,
      find.byKey(const Key('phoneField')),
      '770123456',
    );

    await _tap(tester, find.byKey(const Key('confirmBookingButton')));

    expect(find.text('تم استلام طلبك'), findsOneWidget);
    expect(find.textContaining('AF-'), findsOneWidget);

    await _tap(tester, find.text('عرض حجوزاتي'));
    expect(find.text('حجوزاتي'), findsOneWidget);
    expect(find.text('د. أحمد محمد'), findsOneWidget);
  });

  testWidgets('رحلة البحث عن علاج كاملة', (tester) async {
    await _openApp(tester);

    await _tap(tester, find.text('ابحث عن علاج'));
    expect(find.text('ابحث عن علاج'), findsOneWidget);

    await _enter(
      tester,
      find.byKey(const Key('medicineSearchField')),
      'باراسيتامول',
    );
    expect(find.text('باراسيتامول 500 مج'), findsOneWidget);

    await _tap(tester, find.text('التفاصيل'));
    expect(find.text('تفاصيل العلاج'), findsOneWidget);
    expect(find.text('صيدلية النور'), findsOneWidget);
    expect(find.text('800 ريال'), findsOneWidget);
  });
}

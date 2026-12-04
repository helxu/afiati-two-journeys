import 'package:flutter/material.dart';

import 'app_state.dart';
import 'screens/home_screen.dart';
import 'screens/splash_screen.dart';
import 'theme.dart';

void main() {
  runApp(const AfiatiTwoJourneysApp());
}

class AfiatiTwoJourneysApp extends StatefulWidget {
  const AfiatiTwoJourneysApp({super.key});

  @override
  State<AfiatiTwoJourneysApp> createState() => _AfiatiTwoJourneysAppState();
}

class _AfiatiTwoJourneysAppState extends State<AfiatiTwoJourneysApp> {
  final AppState _state = AppState();

  @override
  void initState() {
    super.initState();
    // تحميل اختياري من الخادم. عند غياب API_BASE_URL تبقى البيانات التجريبية.
    _state.loadCatalog();
    _state.restoreSession();
  }

  @override
  void dispose() {
    _state.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AppScope(
      state: _state,
      child: MaterialApp(
        title: 'عافيتي',
        debugShowCheckedModeBanner: false,
        theme: AppTheme.light,
        builder: (context, child) {
          return Directionality(
            textDirection: TextDirection.rtl,
            child: child ?? const SizedBox.shrink(),
          );
        },
        home: const SplashScreen(next: HomeScreen()),
      ),
    );
  }
}

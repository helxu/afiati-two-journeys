import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';
import 'booking/bookings_screen.dart';

/// حساب المريض: يعرض الجلسة الحالية ويتيح تسجيل الخروج.
class AccountScreen extends StatelessWidget {
  const AccountScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final session = state.session;

    return Scaffold(
      appBar: AppBar(title: const Text('حسابي')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            if (session == null)
              EmptyState(
                icon: Icons.person_off_outlined,
                title: 'لا توجد جلسة نشطة',
                message: 'سجّل الدخول لتتمكن من حجز موعد ومتابعة حجوزاتك.',
                actionLabel: 'العودة',
                onAction: () => Navigator.of(context).pop(),
              )
            else ...[
              Container(
                padding: const EdgeInsets.all(18),
                decoration: BoxDecoration(
                  borderRadius: BorderRadius.circular(24),
                  gradient: const LinearGradient(
                    begin: Alignment.topRight,
                    end: Alignment.bottomLeft,
                    colors: [AppColors.primaryDeep, AppColors.primary],
                  ),
                ),
                child: Row(
                  children: [
                    Container(
                      width: 58,
                      height: 58,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Colors.white.withAlpha(30),
                        border: Border.all(color: Colors.white.withAlpha(80)),
                      ),
                      alignment: Alignment.center,
                      child: Text(
                        session.user.name.trim().isEmpty
                            ? '؟'
                            : session.user.name.trim().substring(0, 1),
                        style: const TextStyle(
                          color: Colors.white,
                          fontSize: 24,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(width: 13),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Text(
                            session.user.name,
                            style: const TextStyle(
                              color: Colors.white,
                              fontSize: 18,
                              fontWeight: FontWeight.w800,
                            ),
                          ),
                          const SizedBox(height: 3),
                          Text(
                            session.user.phone,
                            textDirection: TextDirection.ltr,
                            style: TextStyle(
                              color: Colors.white.withAlpha(210),
                              fontSize: 12,
                              fontWeight: FontWeight.w600,
                            ),
                          ),
                          const SizedBox(height: 5),
                          Container(
                            padding: const EdgeInsets.symmetric(
                              horizontal: 8,
                              vertical: 3,
                            ),
                            decoration: BoxDecoration(
                              color: Colors.white.withAlpha(30),
                              borderRadius: BorderRadius.circular(8),
                            ),
                            child: const Text(
                              'حساب مريض',
                              style: TextStyle(
                                color: Colors.white,
                                fontSize: 9,
                                fontWeight: FontWeight.w700,
                              ),
                            ),
                          ),
                        ],
                      ),
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              AppCard(
                child: Column(
                  children: [
                    _AccountRow(
                      icon: Icons.phone_iphone_rounded,
                      label: 'رقم الهاتف',
                      value: session.user.phone,
                    ),
                    const Divider(height: 20),
                    const _AccountRow(
                      icon: Icons.verified_user_outlined,
                      label: 'حالة الحساب',
                      value: 'نشط',
                    ),
                  ],
                ),
              ),
              const SizedBox(height: 14),
              FilledButton.icon(
                onPressed: () => Navigator.of(context).push(
                  MaterialPageRoute<void>(
                    builder: (_) => const BookingsScreen(),
                  ),
                ),
                icon: const Icon(Icons.event_note_rounded, size: 19),
                label: const Text('عرض حجوزاتي'),
              ),
              const SizedBox(height: 8),
              OutlinedButton.icon(
                onPressed: () => _logout(context, state),
                style: OutlinedButton.styleFrom(
                  foregroundColor: AppColors.danger,
                  side: const BorderSide(color: Color(0xFFFECACA)),
                ),
                icon: const Icon(Icons.logout_rounded, size: 18),
                label: const Text('تسجيل الخروج'),
              ),
              const SizedBox(height: 8),
              const Text(
                'لأي تعديل على بيانات الحساب تواصل مع فريق عافيتي.',
                textAlign: TextAlign.center,
                style: TextStyle(
                  color: AppColors.muted,
                  fontSize: 10,
                  height: 1.7,
                ),
              ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _logout(BuildContext context, AppState state) async {
    await state.logout();
    if (!context.mounted) return;
    Navigator.of(context).pop();
  }
}

class _AccountRow extends StatelessWidget {
  const _AccountRow({
    required this.icon,
    required this.label,
    required this.value,
  });

  final IconData icon;
  final String label;
  final String value;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(icon, size: 19, color: AppColors.primary),
        const SizedBox(width: 9),
        Expanded(
          child: Text(
            label,
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 11,
              fontWeight: FontWeight.w600,
            ),
          ),
        ),
        Text(
          value,
          textDirection: TextDirection.ltr,
          style: const TextStyle(
            color: AppColors.ink,
            fontSize: 12,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

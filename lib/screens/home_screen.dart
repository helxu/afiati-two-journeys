import 'package:flutter/material.dart';

import '../app_state.dart';
import '../models.dart';
import '../theme.dart';
import '../ui/motion.dart';
import '../widgets.dart';
import '../widgets/brand.dart';
import 'account_screen.dart';
import 'auth_screen.dart';
import 'booking_screens.dart';
import 'doctor_screens.dart';
import 'medicine_screens.dart';

class HomeScreen extends StatelessWidget {
  const HomeScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final activeCount =
        state.bookings.where((booking) => booking.isPending).length;
    final lastBooking = state.lastBooking;
    final favoriteDoctors = state.doctors
        .where((doctor) => state.isDoctorFavorite(doctor.id))
        .toList(growable: false);
    final savedMedicines = state.medicines
        .where((medicine) => state.isMedicineSaved(medicine.id))
        .toList(growable: false);
    final hasSaved = favoriteDoctors.isNotEmpty || savedMedicines.isNotEmpty;

    return Scaffold(
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 14, 16, 34),
          children: [
            Reveal(
              child: _BrandHeader(
                activeCount: activeCount,
                loggedIn: state.isLoggedIn,
                onBookings: () => _openBookings(context),
                onAccount: () => _openAccount(context),
              ),
            ),
            const SizedBox(height: 16),
            Reveal(
              index: 1,
              child: _WelcomeHero(
                totalBookings: state.bookings.length,
                activeCount: activeCount,
                doctorCount: state.doctors.length,
                medicineCount: state.medicines.length,
              ),
            ),
            const SizedBox(height: 14),
            const Reveal(
              index: 2,
              child: DemoBanner(),
            ),
            const SizedBox(height: 20),
            const Reveal(
              index: 3,
              child: SectionHeading(
                title: 'رحلتك تبدأ من هنا',
                subtitle: 'اختر الخدمة المناسبة، والباقي خطوات قصيرة وواضحة.',
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 4,
              child: LayoutBuilder(
                builder: (context, constraints) {
                  final first = FlowCard(
                    title: 'احجز طبيب',
                    description: 'ابحث بالتخصص أو المدينة، واختر موعداً يناسبك.',
                    icon: Icons.medical_services_outlined,
                    primary: true,
                    eyebrow: 'الرحلة الأولى',
                    onTap: () => _openDoctors(context),
                  );
                  final second = FlowCard(
                    title: 'ابحث عن علاج',
                    description:
                        'ابحث باسم الدواء أو المادة الفعالة، وشوف التفاصيل.',
                    icon: Icons.medication_outlined,
                    eyebrow: 'الرحلة الثانية',
                    onTap: () => _openMedicines(context),
                  );

                  if (constraints.maxWidth >= 620) {
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: first),
                        const SizedBox(width: 12),
                        Expanded(child: second),
                      ],
                    );
                  }

                  return Column(
                    children: [
                      first,
                      const SizedBox(height: 12),
                      second,
                    ],
                  );
                },
              ),
            ),
            if (hasSaved) ...[
              const SizedBox(height: 18),
              const Reveal(
                index: 5,
                child: SectionHeading(
                  title: 'محفوظاتي',
                  subtitle: 'أطباء وأدوية حفظتها لهذه الجلسة للمقارنة لاحقاً.',
                ),
              ),
              const SizedBox(height: 10),
              if (favoriteDoctors.isNotEmpty)
                Reveal(
                  index: 6,
                  child: TitledCard(
                    title: 'أطباء محفوظون',
                    child: Column(
                      children: [
                        for (final doctor in favoriteDoctors)
                          _SavedRow(
                            icon: Icons.medical_services_outlined,
                            title: doctor.name,
                            subtitle:
                                '${doctor.specialty} · ${doctor.city} · '
                                '${doctor.nextAvailable}',
                            onTap: () => _openDoctor(context, doctor),
                          ),
                      ],
                    ),
                  ),
                ),
              if (favoriteDoctors.isNotEmpty && savedMedicines.isNotEmpty)
                const SizedBox(height: 10),
              if (savedMedicines.isNotEmpty)
                Reveal(
                  index: 7,
                  child: TitledCard(
                    title: 'أدوية محفوظة',
                    child: Column(
                      children: [
                        for (final medicine in savedMedicines)
                          _SavedRow(
                            icon: Icons.medication_outlined,
                            title: medicine.name,
                            subtitle:
                                '${medicine.generic} · ${medicine.priceLabel}',
                            onTap: () => _openMedicine(context, medicine),
                          ),
                      ],
                    ),
                  ),
                ),
            ],
            if (lastBooking != null) ...[
              const SizedBox(height: 16),
              Reveal(
                index: 8,
                child: _RecentBookingCard(
                  booking: lastBooking,
                  onShowAll: () => _openBookings(context),
                ),
              ),
            ],
            const SizedBox(height: 16),
            const Reveal(
              index: 6,
              child: HintCard(
                title: 'ملاحظة مهمة',
                message:
                    'كل الأطباء والأسعار والمواعيد هنا بيانات تجريبية للعرض فقط، وليست نصيحة طبية أو حجزاً حقيقياً.',
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openBookings(BuildContext context) {
    Navigator.of(context).push(
      AppPageRoute<void>(builder: (_) => const BookingsScreen()),
    );
  }

  Future<void> _openAccount(BuildContext context) async {
    final state = AppScope.of(context);
    if (!state.isLoggedIn) {
      final loggedIn = await Navigator.of(context).push<bool>(
        AppPageRoute<bool>(builder: (_) => const AuthScreen()),
      );
      if (loggedIn == true) {
        await state.refreshBookings(silent: true);
      }
      return;
    }

    if (!context.mounted) return;
    Navigator.of(context).push(
      AppPageRoute<void>(builder: (_) => const AccountScreen()),
    );
  }

  void _openDoctors(BuildContext context) {
    Navigator.of(context).push(
      AppPageRoute<void>(builder: (_) => const DoctorSearchScreen()),
    );
  }

  void _openMedicines(BuildContext context) {
    Navigator.of(context).push(
      AppPageRoute<void>(builder: (_) => const MedicineSearchScreen()),
    );
  }

  void _openDoctor(BuildContext context, Doctor doctor) {
    Navigator.of(context).push(
      AppPageRoute<void>(
        builder: (_) => DoctorProfileScreen(doctor: doctor),
      ),
    );
  }

  void _openMedicine(BuildContext context, Medicine medicine) {
    Navigator.of(context).push(
      AppPageRoute<void>(
        builder: (_) => MedicineDetailScreen(medicine: medicine),
      ),
    );
  }
}

class _BrandHeader extends StatelessWidget {
  const _BrandHeader({
    required this.activeCount,
    required this.loggedIn,
    required this.onBookings,
    required this.onAccount,
  });

  final int activeCount;
  final bool loggedIn;
  final VoidCallback onBookings;
  final VoidCallback onAccount;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        const AfiatiMark(size: 52),
        const SizedBox(width: 11),
        const Expanded(
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: [
              Text(
                'عافيتي',
                style: TextStyle(
                  fontSize: 24,
                  fontWeight: FontWeight.w800,
                  letterSpacing: -0.5,
                ),
              ),
              Text(
                'رحلة المريض، بخطوتين فقط',
                style: TextStyle(color: AppColors.muted, fontSize: 10.5),
              ),
            ],
          ),
        ),
        Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onAccount,
            borderRadius: BorderRadius.circular(999),
            child: Container(
              width: 36,
              height: 36,
              decoration: BoxDecoration(
                color: loggedIn ? AppColors.primarySoft : Colors.white,
                shape: BoxShape.circle,
                border: Border.all(
                  color: loggedIn ? const Color(0xFFBCE4D8) : AppColors.line,
                ),
              ),
              alignment: Alignment.center,
              child: Icon(
                loggedIn
                    ? Icons.person_rounded
                    : Icons.person_outline_rounded,
                size: 19,
                color: AppColors.primary,
              ),
            ),
          ),
        ),
        const SizedBox(width: 6),
        Material(
          color: Colors.transparent,
          child: InkWell(
            onTap: onBookings,
            borderRadius: BorderRadius.circular(999),
            child: Container(
              padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 8),
              decoration: BoxDecoration(
                color: Colors.white,
                borderRadius: BorderRadius.circular(999),
                border: Border.all(color: AppColors.line),
              ),
              child: Row(
                mainAxisSize: MainAxisSize.min,
                children: [
                  const Icon(
                    Icons.event_note_rounded,
                    size: 17,
                    color: AppColors.primary,
                  ),
                  const SizedBox(width: 5),
                  AnimatedSwitcher(
                    duration: AppMotion.medium,
                    child: Text(
                      activeCount > 0 ? 'حجوزاتي ($activeCount)' : 'حجوزاتي',
                      key: ValueKey(activeCount),
                      style: const TextStyle(
                        color: AppColors.primaryDeep,
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ),
      ],
    );
  }
}

class _WelcomeHero extends StatelessWidget {
  const _WelcomeHero({
    required this.totalBookings,
    required this.activeCount,
    required this.doctorCount,
    required this.medicineCount,
  });

  final int totalBookings;
  final int activeCount;
  final int doctorCount;
  final int medicineCount;

  @override
  Widget build(BuildContext context) {
    return Container(
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(27),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [AppColors.primaryDeep, AppColors.primary, Color(0xFF149C90)],
        ),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withAlpha(52),
            blurRadius: 28,
            offset: const Offset(0, 14),
          ),
        ],
      ),
      clipBehavior: Clip.antiAlias,
      child: Stack(
        children: [
          Positioned(
            top: -36,
            right: -18,
            child: Container(
              width: 128,
              height: 128,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white.withAlpha(12),
              ),
            ),
          ),
          Positioned(
            bottom: -42,
            left: -26,
            child: Container(
              width: 132,
              height: 132,
              decoration: BoxDecoration(
                shape: BoxShape.circle,
                color: Colors.white.withAlpha(9),
              ),
            ),
          ),
          Padding(
            padding: const EdgeInsets.fromLTRB(20, 19, 14, 19),
            child: Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Container(
                            width: 7,
                            height: 7,
                            decoration: const BoxDecoration(
                              color: AppColors.mint,
                              shape: BoxShape.circle,
                            ),
                          ),
                          const SizedBox(width: 6),
                          Text(
                            'أهلاً بك في عافيتي',
                            style: TextStyle(
                              color: Colors.white.withAlpha(215),
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 8),
                      const Text(
                        'صحتك،\nبخطوتين فقط',
                        style: TextStyle(
                          color: Colors.white,
                          fontSize: 26,
                          fontWeight: FontWeight.w800,
                          height: 1.28,
                          letterSpacing: -0.7,
                        ),
                      ),
                      const SizedBox(height: 8),
                      Text(
                        'ابحث عن طبيب أو دواء، وقارن الخيارات بكل وضوح.',
                        style: TextStyle(
                          color: Colors.white.withAlpha(200),
                          fontSize: 10.5,
                          height: 1.75,
                        ),
                      ),
                      const SizedBox(height: 13),
                      Wrap(
                        spacing: 6,
                        runSpacing: 6,
                        children: [
                          StatPill(
                            icon: Icons.medical_services_outlined,
                            label: '$doctorCount أطباء',
                            light: true,
                          ),
                          StatPill(
                            icon: Icons.medication_outlined,
                            label: '$medicineCount علاجاً',
                            light: true,
                          ),
                          if (totalBookings > 0)
                            StatPill(
                              icon: Icons.bookmark_added_outlined,
                              label: activeCount > 0
                                  ? '$activeCount بانتظار التأكيد'
                                  : '$totalBookings حجز',
                              light: true,
                            ),
                        ],
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: 2),
                const SizedBox(
                  width: 106,
                  height: 150,
                  child: CareIllustration(size: 106),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _RecentBookingCard extends StatelessWidget {
  const _RecentBookingCard({
    required this.booking,
    required this.onShowAll,
  });

  final Booking booking;
  final VoidCallback onShowAll;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              const Icon(
                Icons.history_rounded,
                size: 17,
                color: AppColors.primary,
              ),
              const SizedBox(width: 5),
              const Text(
                'آخر حجز',
                style: TextStyle(fontSize: 15, fontWeight: FontWeight.w800),
              ),
              const Spacer(),
              TextButton(
                onPressed: onShowAll,
                child: const Text('عرض الكل'),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Row(
            children: [
              Expanded(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Text(
                      booking.doctorName,
                      style: const TextStyle(
                        fontSize: 14,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${booking.date} · ${booking.time} · ${booking.city}',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 11,
                      ),
                    ),
                  ],
                ),
              ),
              StatusBadge(status: booking.status),
            ],
          ),
        ],
      ),
    );
  }
}

class _SavedRow extends StatelessWidget {
  const _SavedRow({
    required this.icon,
    required this.title,
    required this.subtitle,
    required this.onTap,
  });

  final IconData icon;
  final String title;
  final String subtitle;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    return InkWell(
      onTap: onTap,
      borderRadius: BorderRadius.circular(10),
      child: Padding(
        padding: const EdgeInsets.symmetric(vertical: 8),
        child: Row(
          children: [
            Icon(icon, size: 18, color: AppColors.primary),
            const SizedBox(width: 8),
            Expanded(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text(
                    title,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                  const SizedBox(height: 1),
                  Text(
                    subtitle,
                    overflow: TextOverflow.ellipsis,
                    style: const TextStyle(
                      color: AppColors.muted,
                      fontSize: 10,
                    ),
                  ),
                ],
              ),
            ),
            const Icon(
              Icons.arrow_back_rounded,
              size: 15,
              color: AppColors.primary,
            ),
          ],
        ),
      ),
    );
  }
}

import 'package:flutter/material.dart';

import '../../models.dart';
import '../../theme.dart';
import '../../ui/motion.dart';
import '../../widgets.dart';
import 'bookings_screen.dart';

class BookingSuccessScreen extends StatelessWidget {
  const BookingSuccessScreen({super.key, required this.booking});

  final Booking booking;

  @override
  Widget build(BuildContext context) {
    final live = booking.isServerBooking;

    return Scaffold(
      appBar: AppBar(title: const Text('تم إرسال الحجز')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 8, 16, 32),
          children: [
            const Reveal(child: Center(child: _SuccessSeal())),
            const SizedBox(height: 12),
            const Reveal(
              index: 1,
              child: Text(
                'تم استلام طلبك',
                textAlign: TextAlign.center,
                style: TextStyle(fontSize: 22, fontWeight: FontWeight.w800),
              ),
            ),
            const SizedBox(height: 3),
            Reveal(
              index: 2,
              child: Text(
                live
                    ? 'احتفظ برقم الحجز. أرسلنا طلبك إلى العيادة، وسيظهر تحديث الحالة هنا.'
                    : 'احتفظ برقم الحجز التجريبي. لا يوجد إرسال حقيقي للعيادة في هذه النسخة.',
                textAlign: TextAlign.center,
                style: const TextStyle(
                  color: AppColors.muted,
                  fontSize: 11,
                  height: 1.7,
                ),
              ),
            ),
            const SizedBox(height: 16),
            Reveal(
              index: 3,
              child: AppCard(
                child: Column(
                  children: [
                    Container(
                      padding: const EdgeInsets.symmetric(
                        horizontal: 9,
                        vertical: 4,
                      ),
                      decoration: BoxDecoration(
                        color: AppColors.primarySoft,
                        borderRadius: BorderRadius.circular(8),
                      ),
                      child: Text(
                        booking.id,
                        style: const TextStyle(
                          color: AppColors.primaryDeep,
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                          letterSpacing: 0.4,
                        ),
                      ),
                    ),
                    const SizedBox(height: 10),
                    Text(
                      booking.doctorName,
                      style: const TextStyle(
                        fontSize: 18,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 2),
                    Text(
                      '${booking.specialty} · ${booking.city}',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 11,
                      ),
                    ),
                    const SizedBox(height: 12),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      alignment: WrapAlignment.center,
                      children: [
                        _TicketChip(text: booking.date),
                        _TicketChip(text: booking.time),
                        _TicketChip(text: formatMoney(booking.fee)),
                      ],
                    ),
                    const SizedBox(height: 10),
                    Text(
                      'المريض: ${booking.patientName}',
                      style: const TextStyle(
                        color: AppColors.muted,
                        fontSize: 11,
                      ),
                    ),
                    const SizedBox(height: 9),
                    StatusBadge(status: booking.status),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 4,
              child: TitledCard(
                title: 'ماذا بعد؟',
                subtitle: 'هذه هي الخطوات التي تظهر في تطبيقات الحجز الكبرى.',
                child: Column(
                  children: [
                    _TimelineRow(
                      icon: Icons.check_circle_rounded,
                      title: 'تم إرسال طلب الحجز',
                      message: live
                          ? 'احتفظ برقم الحجز لمتابعة حالته في «حجوزاتي».'
                          : 'احتفظ برقم الحجز التجريبي للمتابعة.',
                      done: true,
                    ),
                    _TimelineRow(
                      icon: Icons.hourglass_top_rounded,
                      title: 'بانتظار تأكيد العيادة',
                      message: live
                          ? 'ستظهر حالة الحجز هنا بعد أن تؤكده العيادة.'
                          : 'في النسخة الحقيقية يصلك تأكيد أو اعتذار من العيادة.',
                      active: true,
                    ),
                    _TimelineRow(
                      icon: Icons.notifications_active_outlined,
                      title: 'تذكير قبل الموعد',
                      message: live
                          ? 'سيصلك تذكير داخل التطبيق قبل الموعد عندما يفعّله فريق العيادة.'
                          : 'التطبيقات الكبرى ترسل تذكيراً قبل الموعد بـ 24 ساعة.',
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            Reveal(
              index: 5,
              child: FilledButton(
                onPressed: () => _openBookings(context),
                child: const Text('عرض حجوزاتي'),
              ),
            ),
            const SizedBox(height: 8),
            Reveal(
              index: 6,
              child: OutlinedButton(
                onPressed: () => Navigator.of(context).popUntil(
                  (route) => route.isFirst,
                ),
                child: const Text('العودة للرئيسية'),
              ),
            ),
          ],
        ),
      ),
    );
  }

  void _openBookings(BuildContext context) {
    Navigator.of(context).pushAndRemoveUntil(
      AppPageRoute<void>(builder: (_) => const BookingsScreen()),
      (route) => route.isFirst,
    );
  }
}

class _SuccessSeal extends StatelessWidget {
  const _SuccessSeal();

  @override
  Widget build(BuildContext context) {
    return TweenAnimationBuilder<double>(
      tween: Tween<double>(begin: 0.35, end: 1),
      duration: AppMotion.success,
      curve: Curves.elasticOut,
      builder: (context, value, child) {
        return Transform.scale(scale: value, child: child);
      },
      child: Container(
        width: 96,
        height: 96,
        decoration: BoxDecoration(
          shape: BoxShape.circle,
          color: AppColors.successSoft,
          border: Border.all(color: const Color(0xFFD9F5E7), width: 7),
        ),
        alignment: Alignment.center,
        child: Container(
          width: 58,
          height: 58,
          decoration: const BoxDecoration(
            shape: BoxShape.circle,
            gradient: LinearGradient(
              begin: Alignment.topLeft,
              end: Alignment.bottomRight,
              colors: [Color(0xFF22A35A), AppColors.success],
            ),
          ),
          child: const Icon(
            Icons.check_rounded,
            color: Colors.white,
            size: 31,
          ),
        ),
      ),
    );
  }
}

class _TicketChip extends StatelessWidget {
  const _TicketChip({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 9, vertical: 5),
      decoration: BoxDecoration(
        color: AppColors.primarySoft,
        borderRadius: BorderRadius.circular(8),
      ),
      child: Text(
        text,
        style: const TextStyle(
          color: AppColors.primaryDeep,
          fontSize: 11,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

class _TimelineRow extends StatelessWidget {
  const _TimelineRow({
    required this.icon,
    required this.title,
    required this.message,
    this.done = false,
    this.active = false,
  });

  final IconData icon;
  final String title;
  final String message;
  final bool done;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final color = done
        ? AppColors.success
        : active
            ? AppColors.primary
            : AppColors.muted;
    final background = done
        ? AppColors.successSoft
        : active
            ? AppColors.primarySoft
            : const Color(0xFFF3F6F5);

    return Padding(
      padding: const EdgeInsets.symmetric(vertical: 7),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            width: 30,
            height: 30,
            decoration: BoxDecoration(
              color: background,
              shape: BoxShape.circle,
            ),
            alignment: Alignment.center,
            child: Icon(icon, size: 16, color: color),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  title,
                  style: TextStyle(
                    color: done || active ? AppColors.ink : AppColors.muted,
                    fontSize: 12,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  message,
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 10.5,
                    height: 1.6,
                  ),
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

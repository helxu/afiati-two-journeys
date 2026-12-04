import 'package:flutter/material.dart';

import '../../app_state.dart';
import '../../demo_data.dart';
import '../../logic.dart';
import '../../models.dart';
import '../../theme.dart';
import '../../ui/motion.dart';
import '../../widgets.dart';
import 'booking_screen.dart';

class BookingsScreen extends StatelessWidget {
  const BookingsScreen({super.key});

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final bookings = state.bookings;

    return Scaffold(
      appBar: AppBar(title: const Text('حجوزاتي')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            if (bookings.isEmpty)
              EmptyState(
                icon: Icons.event_note_outlined,
                title: 'لا توجد حجوزات بعد',
                message: 'ابدأ بحجز طبيب، وسيظهر الحجز هنا.',
                actionLabel: 'العودة للرئيسية',
                onAction: () => Navigator.of(context).pop(),
              )
            else ...[
              Reveal(child: _BookingsSummary(bookings: bookings)),
              const SizedBox(height: 14),
              for (var index = 0; index < bookings.length; index++)
                Padding(
                  padding: const EdgeInsets.only(bottom: 10),
                  child: Reveal(
                    index: index,
                    child: _BookingCard(
                      booking: bookings[index],
                      onCancel: bookings[index].isPending
                          ? () => _cancel(context, state, bookings[index])
                          : null,
                      onRebook: bookings[index].isCancelled
                          ? () => _rebook(context, bookings[index])
                          : null,
                    ),
                  ),
                ),
            ],
          ],
        ),
      ),
    );
  }

  Future<void> _cancel(
    BuildContext context,
    AppState state,
    Booking booking,
  ) async {
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogContext) {
        return AlertDialog(
          shape: RoundedRectangleBorder(
            borderRadius: BorderRadius.circular(22),
          ),
          title: const Text(
            'إلغاء الحجز؟',
            style: TextStyle(fontWeight: FontWeight.w800),
          ),
          content: Text(
            'سيتم إلغاء حجز ${booking.doctorName} في ${booking.date} · ${booking.time}.',
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 12,
              height: 1.7,
            ),
          ),
          actions: [
            TextButton(
              onPressed: () => Navigator.of(dialogContext).pop(false),
              child: const Text('تراجع'),
            ),
            FilledButton(
              onPressed: () => Navigator.of(dialogContext).pop(true),
              style: FilledButton.styleFrom(
                backgroundColor: AppColors.danger,
                minimumSize: const Size(96, 44),
              ),
              child: const Text('إلغاء الحجز'),
            ),
          ],
        );
      },
    );

    if (confirmed != true || !context.mounted) return;

    state.cancelBooking(booking.id);
    showAppSnackBar(
      context,
      message: 'تم إلغاء الحجز التجريبي وإعادة الموعد.',
      success: true,
      icon: Icons.event_busy_rounded,
    );
  }

  void _rebook(BuildContext context, Booking booking) {
    final doctor = findDoctorById(demoDoctors, booking.doctorId);
    if (doctor == null) {
      showAppSnackBar(
        context,
        message: 'ملف الطبيب غير متاح في البيانات التجريبية.',
        icon: Icons.info_outline_rounded,
      );
      return;
    }

    Navigator.of(context).push(
      AppPageRoute<void>(builder: (_) => BookingScreen(doctor: doctor)),
    );
  }
}

class _BookingCard extends StatelessWidget {
  const _BookingCard({
    required this.booking,
    required this.onCancel,
    required this.onRebook,
  });

  final Booking booking;
  final VoidCallback? onCancel;
  final VoidCallback? onRebook;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Text(
                  booking.doctorName,
                  style: const TextStyle(
                    fontSize: 14,
                    fontWeight: FontWeight.w800,
                  ),
                ),
              ),
              AnimatedSwitcher(
                duration: AppMotion.medium,
                child: StatusBadge(
                  key: ValueKey(booking.status),
                  status: booking.status,
                ),
              ),
            ],
          ),
          const SizedBox(height: 2),
          Text(
            '${booking.specialty} · ${booking.city}',
            style: const TextStyle(fontSize: 11),
          ),
          const SizedBox(height: 2),
          Text(
            '${booking.date} · ${booking.time}',
            style: const TextStyle(color: AppColors.muted, fontSize: 10),
          ),
          const SizedBox(height: 8),
          Row(
            children: [
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 8,
                  vertical: 4,
                ),
                decoration: BoxDecoration(
                  color: AppColors.primarySoft,
                  borderRadius: BorderRadius.circular(7),
                ),
                child: Text(
                  booking.id,
                  style: const TextStyle(
                    color: AppColors.primaryDeep,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                    letterSpacing: 0.3,
                  ),
                ),
              ),
              const Spacer(),
              if (onRebook != null)
                TextButton.icon(
                  onPressed: onRebook,
                  icon: const Icon(Icons.replay_rounded, size: 16),
                  label: const Text('إعادة الحجز'),
                ),
              if (onCancel != null)
                TextButton.icon(
                  onPressed: onCancel,
                  style: TextButton.styleFrom(
                    foregroundColor: AppColors.danger,
                  ),
                  icon: const Icon(Icons.close_rounded, size: 16),
                  label: const Text('إلغاء'),
                ),
            ],
          ),
        ],
      ),
    );
  }
}

class _BookingsSummary extends StatelessWidget {
  const _BookingsSummary({required this.bookings});

  final List<Booking> bookings;

  @override
  Widget build(BuildContext context) {
    final active = bookings.where((booking) => booking.isPending).length;
    final cancelled = bookings.where((booking) => booking.isCancelled).length;

    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [AppColors.navy, Color(0xFF1D4B5A)],
        ),
      ),
      child: Row(
        children: [
          Expanded(
            child: _SummaryMetric(
              value: '${bookings.length}',
              label: 'كل الحجوزات',
            ),
          ),
          Container(
            width: 1,
            height: 30,
            color: Colors.white.withAlpha(30),
          ),
          Expanded(
            child: _SummaryMetric(
              value: '$active',
              label: 'بانتظار التأكيد',
            ),
          ),
          Container(
            width: 1,
            height: 30,
            color: Colors.white.withAlpha(30),
          ),
          Expanded(
            child: _SummaryMetric(
              value: '$cancelled',
              label: 'ملغاة',
            ),
          ),
        ],
      ),
    );
  }
}

class _SummaryMetric extends StatelessWidget {
  const _SummaryMetric({required this.value, required this.label});

  final String value;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        Text(
          value,
          style: const TextStyle(
            color: Colors.white,
            fontSize: 19,
            fontWeight: FontWeight.w800,
          ),
        ),
        const SizedBox(height: 1),
        Text(
          label,
          style: TextStyle(
            color: Colors.white.withAlpha(175),
            fontSize: 9,
            fontWeight: FontWeight.w600,
          ),
        ),
      ],
    );
  }
}

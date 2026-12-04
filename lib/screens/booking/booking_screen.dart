import 'package:flutter/material.dart';

import '../../api/api_client.dart';
import '../../app_state.dart';
import '../../demo_data.dart';
import '../../logic.dart';
import '../../models.dart';
import '../../theme.dart';
import '../../ui/motion.dart';
import '../../widgets.dart';
import '../auth_screen.dart';
import 'booking_success_screen.dart';

class BookingScreen extends StatefulWidget {
  const BookingScreen({super.key, required this.doctor, this.detail});

  final Doctor doctor;
  final DoctorDetail? detail;

  @override
  State<BookingScreen> createState() => _BookingScreenState();
}

class _BookingScreenState extends State<BookingScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _phoneController = TextEditingController();

  String _date = '';
  String _selectedDate = '';
  String _time = '';
  int? _slotId;
  Map<String, String> _errors = <String, String>{};
  bool _submitting = false;
  bool _prefilled = false;

  bool get _live => widget.detail != null && widget.detail!.slots.isNotEmpty;

  Map<String, String> get _dateOptions {
    final options = <String, String>{};
    for (final slot in widget.detail?.slots ?? const <DoctorSlot>[]) {
      options.putIfAbsent(formatSlotDateLabel(slot.date), () => slot.date);
    }
    return options;
  }

  List<DoctorSlot> get _timeSlots {
    if (!_live || _selectedDate.isEmpty) return const <DoctorSlot>[];
    return (widget.detail?.slots ?? const <DoctorSlot>[])
        .where((slot) => slot.date == _selectedDate)
        .toList(growable: false);
  }

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_prefilled) return;
    _prefilled = true;

    final session = AppScope.of(context).session;
    if (session == null) return;
    if (_nameController.text.trim().isEmpty) {
      _nameController.text = session.user.name;
    }
    if (_phoneController.text.trim().isEmpty) {
      _phoneController.text = session.user.phone;
    }
  }

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final doctor = widget.doctor;
    final live = _live;
    final detailsReady = isValidPatientName(_nameController.text) &&
        isValidPhone(_phoneController.text);
    final activeStep = _date.isEmpty || _time.isEmpty
        ? 0
        : detailsReady
            ? 2
            : 1;
    final dateOptions = live ? _dateOptions : const <String, String>{};
    final dateLabels = live ? dateOptions.keys.toList(growable: false) : bookingDates;

    return Scaffold(
      appBar: AppBar(title: const Text('تأكيد الحجز')),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            _BookingSteps(activeStep: activeStep),
            const SizedBox(height: 12),
            Reveal(child: _BookingDoctorCard(doctor: doctor)),
            const SizedBox(height: 16),
            const FieldLabel(text: 'اليوم'),
            const SizedBox(height: 7),
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: _dateChips(
                live: live,
                labels: dateLabels,
                options: dateOptions,
              ),
            ),
            if (_errors['date'] != null) _ErrorText(text: _errors['date']!),
            const SizedBox(height: 14),
            const FieldLabel(text: 'الوقت'),
            const SizedBox(height: 7),
            Wrap(
              spacing: 7,
              runSpacing: 7,
              children: _timeChips(live: live),
            ),
            if (_errors['time'] != null) _ErrorText(text: _errors['time']!),
            const SizedBox(height: 16),
            _SelectionSummary(date: _date, time: _time),
            const SizedBox(height: 16),
            TextField(
              key: const Key('patientNameField'),
              controller: _nameController,
              textInputAction: TextInputAction.next,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: 'اسم المريض',
                hintText: 'مثال: أحمد علي',
                errorText: _errors['patientName'],
              ),
            ),
            const SizedBox(height: 12),
            TextField(
              key: const Key('phoneField'),
              controller: _phoneController,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.done,
              onChanged: (_) => setState(() {}),
              decoration: InputDecoration(
                labelText: 'رقم الهاتف',
                hintText: '7XXXXXXXX',
                errorText: _errors['phone'],
              ),
            ),
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('confirmBookingButton'),
              onPressed: _submitting ? null : _submit,
              child: AnimatedSwitcher(
                duration: AppMotion.medium,
                child: _submitting
                    ? const Row(
                        key: ValueKey('booking-loading'),
                        mainAxisSize: MainAxisSize.min,
                        children: [
                          SizedBox(
                            width: 18,
                            height: 18,
                            child: CircularProgressIndicator(
                              strokeWidth: 2.2,
                              color: Colors.white,
                            ),
                          ),
                          SizedBox(width: 9),
                          Text('جارٍ تأكيد الحجز…'),
                        ],
                      )
                    : const Text(
                        'تأكيد الحجز',
                        key: ValueKey('booking-idle'),
                      ),
              ),
            ),
            const SizedBox(height: 8),
            Text(
              live
                  ? 'سيُرسل طلبك إلى العيادة عبر نظام عافيتي. يظهر الحجز في «حجوزاتي» وتصلك تحديثات حالته هنا.'
                  : 'لن يتم إرسال أي بيانات لجهة حقيقية. هذا العرض التجريبي يحفظ الحجز داخل جلسة التطبيق فقط.',
              textAlign: TextAlign.center,
              style: const TextStyle(
                color: AppColors.muted,
                fontSize: 10,
                height: 1.7,
              ),
            ),
          ],
        ),
      ),
    );
  }

  List<Widget> _dateChips({
    required bool live,
    required List<String> labels,
    required Map<String, String> options,
  }) {
    return labels.map((label) {
      final selected = _date == label;
      return ChoiceChip(
        label: Text(label),
        selected: selected,
        onSelected: (_) => setState(() {
          _date = label;
          _selectedDate = live ? (options[label] ?? '') : '';
          _time = '';
          _slotId = null;
          _errors.remove('date');
          _errors.remove('time');
        }),
        labelStyle: TextStyle(
          color: selected ? Colors.white : AppColors.muted,
          fontSize: 11,
          fontWeight: FontWeight.w700,
        ),
      );
    }).toList(growable: false);
  }

  List<Widget> _timeChips({required bool live}) {
    if (live) {
      if (_date.isEmpty) {
        return const [
          Text(
            'اختر اليوم أولاً لعرض الأوقات المتاحة.',
            style: TextStyle(
              color: AppColors.muted,
              fontSize: 10.5,
              height: 1.6,
            ),
          ),
        ];
      }

      final slots = _timeSlots;
      if (slots.isEmpty) {
        return const [
          Text(
            'لا توجد أوقات متاحة لهذا اليوم.',
            style: TextStyle(
              color: AppColors.muted,
              fontSize: 10.5,
              height: 1.6,
            ),
          ),
        ];
      }

      return slots.map((slot) {
        final selected = _slotId == slot.id;
        return ChoiceChip(
          label: Text(slot.timeLabel),
          selected: selected,
          onSelected: (_) => setState(() {
            _time = slot.timeLabel;
            _slotId = slot.id;
            _errors.remove('time');
          }),
          labelStyle: TextStyle(
            color: selected ? Colors.white : AppColors.muted,
            fontSize: 11,
            fontWeight: FontWeight.w700,
          ),
        );
      }).toList(growable: false);
    }

    return bookingTimes.map((time) {
      final selected = _time == time;
      return ChoiceChip(
        label: Text(time),
        selected: selected,
        onSelected: (_) => setState(() {
          _time = time;
          _errors.remove('time');
        }),
        labelStyle: TextStyle(
          color: selected ? Colors.white : AppColors.muted,
          fontSize: 11,
          fontWeight: FontWeight.w700,
        ),
      );
    }).toList(growable: false);
  }

  Future<void> _submit() async {
    if (_submitting) return;

    final live = _live;
    final state = AppScope.of(context);
    final errors = <String, String>{};

    if (live) {
      if (_date.isEmpty) {
        errors['date'] = 'اختر يوماً متاحاً.';
      } else if (_slotId == null) {
        errors['time'] = 'اختر وقتاً متاحاً.';
      }
    } else {
      errors.addAll(validateBooking(
        date: _date,
        time: _time,
        patientName: _nameController.text,
        phone: _phoneController.text,
      ));
    }

    if (!isValidPatientName(_nameController.text)) {
      errors.putIfAbsent(
        'patientName',
        () => 'اكتب اسم المريض كاملاً.',
      );
    }
    if (!isValidPhone(_phoneController.text)) {
      errors.putIfAbsent(
        'phone',
        () => 'أدخل رقم هاتف صحيحاً.',
      );
    }

    if (errors.isNotEmpty) {
      setState(() => _errors = errors);
      showAppSnackBar(
        context,
        message: 'راجع الحقول المطلوبة قبل التأكيد.',
        icon: Icons.error_outline_rounded,
      );
      return;
    }

    if (live && !state.isLoggedIn) {
      final loggedIn = await Navigator.of(context).push<bool>(
        AppPageRoute<bool>(builder: (_) => const AuthScreen()),
      );
      if (loggedIn != true || !mounted) return;
      if (!AppScope.of(context).isLoggedIn) return;
    }

    setState(() {
      _errors = <String, String>{};
      _submitting = true;
    });

    if (live) {
      try {
        final booking = await state.createBooking(
          slotId: _slotId!,
          patientName: _nameController.text,
          phone: _phoneController.text,
        );

        if (!mounted) return;
        Navigator.of(context).pushReplacement(
          AppPageRoute<void>(
            builder: (_) => BookingSuccessScreen(booking: booking),
          ),
        );
      } on ApiException catch (error) {
        if (!mounted) return;
        setState(() => _submitting = false);
        showAppSnackBar(
          context,
          message: error.message,
          icon: Icons.error_outline_rounded,
        );
      } catch (_) {
        if (!mounted) return;
        setState(() => _submitting = false);
        showAppSnackBar(
          context,
          message: 'تعذر إرسال الحجز. تحقق من الشبكة ثم أعد المحاولة.',
          icon: Icons.error_outline_rounded,
        );
      }
      return;
    }

    await Future<void>.delayed(AppMotion.submitDelay);
    if (!mounted) return;

    final booking = createBooking(
      doctor: widget.doctor,
      date: _date,
      time: _time,
      patientName: _nameController.text,
      phone: _phoneController.text,
      sequence: state.bookings.length + 1,
    );

    state.addBooking(booking);

    Navigator.of(context).pushReplacement(
      AppPageRoute<void>(
        builder: (_) => BookingSuccessScreen(booking: booking),
      ),
    );
  }
}

class _BookingSteps extends StatelessWidget {
  const _BookingSteps({required this.activeStep});

  final int activeStep;

  @override
  Widget build(BuildContext context) {
    const labels = ['الموعد', 'بياناتك', 'التأكيد'];

    return Row(
      children: [
        for (var index = 0; index < labels.length; index++) ...[
          if (index > 0)
            Expanded(
              child: Container(
                height: 2,
                margin: const EdgeInsets.only(bottom: 17),
                decoration: BoxDecoration(
                  color: index <= activeStep
                      ? AppColors.primary
                      : AppColors.line,
                  borderRadius: BorderRadius.circular(99),
                ),
              ),
            ),
          _StepDot(
            number: index + 1,
            label: labels[index],
            active: index == activeStep,
          ),
        ],
      ],
    );
  }
}

class _StepDot extends StatelessWidget {
  const _StepDot({
    required this.number,
    required this.label,
    required this.active,
  });

  final int number;
  final String label;
  final bool active;

  @override
  Widget build(BuildContext context) {
    return Column(
      children: [
        AnimatedContainer(
          duration: AppMotion.layout,
          width: 32,
          height: 32,
          decoration: BoxDecoration(
            shape: BoxShape.circle,
            color: active ? AppColors.primary : Colors.white,
            border: Border.all(
              color: active ? AppColors.primary : AppColors.line,
            ),
            boxShadow: active
                ? [
                    BoxShadow(
                      color: AppColors.primary.withAlpha(45),
                      blurRadius: 12,
                      offset: const Offset(0, 4),
                    ),
                  ]
                : null,
          ),
          alignment: Alignment.center,
          child: Text(
            '$number',
            style: TextStyle(
              color: active ? Colors.white : AppColors.muted,
              fontSize: 11,
              fontWeight: FontWeight.w800,
            ),
          ),
        ),
        const SizedBox(height: 4),
        Text(
          label,
          style: TextStyle(
            color: active ? AppColors.primaryDeep : AppColors.muted,
            fontSize: 9,
            fontWeight: FontWeight.w700,
          ),
        ),
      ],
    );
  }
}

class _BookingDoctorCard extends StatelessWidget {
  const _BookingDoctorCard({required this.doctor});

  final Doctor doctor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(16),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(22),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [AppColors.primaryDeep, AppColors.primary],
        ),
      ),
      child: Row(
        children: [
          Container(
            padding: const EdgeInsets.all(3),
            decoration: BoxDecoration(
              color: Colors.white.withAlpha(26),
              borderRadius: BorderRadius.circular(17),
            ),
            child: AvatarCircle(name: doctor.name, size: 52, image: doctor.image),
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  doctor.name,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${doctor.specialty} · ${doctor.city}',
                  style: TextStyle(
                    color: Colors.white.withAlpha(205),
                    fontSize: 11,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  doctor.days,
                  style: TextStyle(
                    color: Colors.white.withAlpha(165),
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            formatMoney(doctor.fee),
            style: const TextStyle(
              color: Colors.white,
              fontSize: 11,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

class _SelectionSummary extends StatelessWidget {
  const _SelectionSummary({required this.date, required this.time});

  final String date;
  final String time;

  @override
  Widget build(BuildContext context) {
    final ready = date.isNotEmpty && time.isNotEmpty;

    return AnimatedContainer(
      duration: AppMotion.layout,
      padding: const EdgeInsets.all(13),
      decoration: BoxDecoration(
        color: ready ? AppColors.primarySoft : Colors.white,
        borderRadius: BorderRadius.circular(15),
        border: Border.all(
          color: ready ? const Color(0xFFBCE4D8) : AppColors.line,
        ),
      ),
      child: Row(
        children: [
          Icon(
            ready ? Icons.event_available_rounded : Icons.touch_app_outlined,
            size: 20,
            color: ready ? AppColors.primary : AppColors.muted,
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                const Text(
                  'ملخص الموعد',
                  style: TextStyle(
                    color: AppColors.muted,
                    fontSize: 9.5,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 1),
                AnimatedSwitcher(
                  duration: AppMotion.quick,
                  child: Text(
                    ready ? '$date · $time' : 'اختر اليوم والوقت',
                    key: ValueKey('$date-$time'),
                    style: TextStyle(
                      color: ready ? AppColors.primaryDeep : AppColors.ink,
                      fontSize: 12,
                      fontWeight: FontWeight.w800,
                    ),
                  ),
                ),
              ],
            ),
          ),
          AnimatedSwitcher(
            duration: AppMotion.quick,
            child: Icon(
              ready ? Icons.check_circle_rounded : Icons.more_horiz_rounded,
              key: ValueKey(ready),
              color: ready ? AppColors.success : AppColors.muted,
              size: 18,
            ),
          ),
        ],
      ),
    );
  }
}

class _ErrorText extends StatelessWidget {
  const _ErrorText({required this.text});

  final String text;

  @override
  Widget build(BuildContext context) {
    return Padding(
      padding: const EdgeInsets.only(top: 5),
      child: Text(
        text,
        style: const TextStyle(
          color: AppColors.danger,
          fontSize: 10,
          fontWeight: FontWeight.w700,
        ),
      ),
    );
  }
}

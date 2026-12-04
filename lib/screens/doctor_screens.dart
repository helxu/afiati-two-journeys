import 'package:flutter/material.dart';

import '../api/api_client.dart';
import '../app_state.dart';
import '../demo_data.dart';
import '../logic.dart';
import '../models.dart';
import '../theme.dart';
import '../ui/motion.dart';
import '../widgets.dart';
import 'booking_screens.dart';

class DoctorSearchScreen extends StatefulWidget {
  const DoctorSearchScreen({super.key});

  @override
  State<DoctorSearchScreen> createState() => _DoctorSearchScreenState();
}

class _DoctorSearchScreenState extends State<DoctorSearchScreen> {
  final TextEditingController _searchController = TextEditingController();

  String _query = '';
  String _specialty = allOption;
  String _city = allOption;
  DoctorSort _sort = DoctorSort.bestMatch;
  bool _verifiedOnly = false;
  bool _acceptingNewOnly = false;

  bool get _hasFilters =>
      _query.isNotEmpty ||
      _specialty != allOption ||
      _city != allOption ||
      _sort != DoctorSort.bestMatch ||
      _verifiedOnly ||
      _acceptingNewOnly;

  List<Doctor> _results(List<Doctor> doctors) => searchDoctors(
        doctors,
        query: _query,
        specialty: _specialty,
        city: _city,
        sort: _sort,
        verifiedOnly: _verifiedOnly,
        acceptingNewOnly: _acceptingNewOnly,
      );

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _reset() {
    _searchController.clear();
    FocusScope.of(context).unfocus();
    setState(() {
      _query = '';
      _specialty = allOption;
      _city = allOption;
      _sort = DoctorSort.bestMatch;
      _verifiedOnly = false;
      _acceptingNewOnly = false;
    });
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final results = _results(state.doctors);

    return Scaffold(
      appBar: AppBar(
        title: const Text('اختر طبيباً'),
        actions: [
          if (_hasFilters)
            IconButton(
              tooltip: 'مسح البحث',
              onPressed: _reset,
              icon: const Icon(Icons.restart_alt_rounded),
            ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            Reveal(
              child: AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    TextField(
                      key: const Key('doctorSearchField'),
                      controller: _searchController,
                      onChanged: (value) => setState(() => _query = value),
                      textInputAction: TextInputAction.search,
                      decoration: InputDecoration(
                        hintText: 'ابحث بالاسم أو التخصص...',
                        prefixIcon: const Icon(Icons.search_rounded),
                        suffixIcon: _query.isEmpty
                            ? null
                            : IconButton(
                                tooltip: 'مسح',
                                onPressed: () {
                                  _searchController.clear();
                                  setState(() => _query = '');
                                },
                                icon: const Icon(Icons.close_rounded, size: 20),
                              ),
                      ),
                    ),
                    const SizedBox(height: 14),
                    const FieldLabel(text: 'التخصص'),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: demoSpecialties.map((specialty) {
                        final selected = _specialty == specialty;
                        return ChoiceChip(
                          label: Text(specialty),
                          selected: selected,
                          onSelected: (_) =>
                              setState(() => _specialty = specialty),
                          labelStyle: TextStyle(
                            color: selected ? Colors.white : AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        );
                      }).toList(growable: false),
                    ),
                    const SizedBox(height: 13),
                    const FieldLabel(text: 'المدينة'),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: <String>[allOption, ...demoCities].map((city) {
                        final selected = _city == city;
                        return ChoiceChip(
                          label: Text(city),
                          selected: selected,
                          onSelected: (_) => setState(() => _city = city),
                          labelStyle: TextStyle(
                            color: selected ? Colors.white : AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        );
                      }).toList(growable: false),
                    ),
                    const SizedBox(height: 13),
                    const FieldLabel(text: 'الترتيب'),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: DoctorSort.values.map((sort) {
                        final selected = _sort == sort;
                        return ChoiceChip(
                          label: Text(sort.label),
                          selected: selected,
                          onSelected: (_) => setState(() => _sort = sort),
                          labelStyle: TextStyle(
                            color: selected ? Colors.white : AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        );
                      }).toList(growable: false),
                    ),
                    const SizedBox(height: 13),
                    const FieldLabel(text: 'خيارات إضافية'),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: [
                        FilterChip(
                          label: const Text('موثّق'),
                          selected: _verifiedOnly,
                          onSelected: (value) =>
                              setState(() => _verifiedOnly = value),
                          selectedColor: AppColors.primary,
                          checkmarkColor: Colors.white,
                          labelStyle: TextStyle(
                            color: _verifiedOnly
                                ? Colors.white
                                : AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                        FilterChip(
                          label: const Text('يستقبل مرضى جدد'),
                          selected: _acceptingNewOnly,
                          onSelected: (value) =>
                              setState(() => _acceptingNewOnly = value),
                          selectedColor: AppColors.primary,
                          checkmarkColor: Colors.white,
                          labelStyle: TextStyle(
                            color: _acceptingNewOnly
                                ? Colors.white
                                : AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ],
                    ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            Reveal(
              index: 1,
              child: _ResultHeader(
                count: results.length,
                hasFilters: _hasFilters,
                onReset: _reset,
              ),
            ),
            const SizedBox(height: 8),
            AnimatedSwitcher(
              duration: AppMotion.normal,
              switchInCurve: Curves.easeOutCubic,
              switchOutCurve: Curves.easeInCubic,
              child: _buildResults(results, state),
            ),
            const SizedBox(height: 6),
            const HintCard(
              title: 'كيف تختار؟',
              message:
                  'يمكنك التصفية بالتخصص والمدينة، ثم فتح ملف الطبيب لمراجعة الدوام والكشفية قبل الحجز.',
              icon: Icons.tips_and_updates_outlined,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildResults(List<Doctor> results, AppState state) {
    if (results.isEmpty) {
      return EmptyState(
        key: ValueKey('doctors-empty-$_query-$_specialty-$_city'),
        icon: Icons.search_off_rounded,
        title: 'لا يوجد طبيب مطابق',
        message: 'جرّب تخصصاً آخر، مدينة أخرى، أو كلمة بحث أقصر.',
        actionLabel: 'إعادة ضبط البحث',
        onAction: _reset,
      );
    }

    return Column(
      key: ValueKey('doctors-list-$_query-$_specialty-$_city'),
      children: [
        for (var index = 0; index < results.length; index++)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Reveal(
              index: index,
              child: DoctorCard(
                doctor: results[index],
                isFavorite: state.isDoctorFavorite(results[index].id),
                onFavorite: () =>
                    state.toggleFavoriteDoctor(results[index].id),
                onTap: () => _openDoctor(context, results[index]),
              ),
            ),
          ),
      ],
    );
  }

  void _openDoctor(BuildContext context, Doctor doctor) {
    Navigator.of(context).push(
      AppPageRoute<void>(
        builder: (_) => DoctorProfileScreen(doctor: doctor),
      ),
    );
  }
}

class _ResultHeader extends StatelessWidget {
  const _ResultHeader({
    required this.count,
    required this.hasFilters,
    required this.onReset,
  });

  final int count;
  final bool hasFilters;
  final VoidCallback onReset;

  @override
  Widget build(BuildContext context) {
    return Row(
      children: [
        Icon(
          count > 0 ? Icons.verified_user_outlined : Icons.search_off_rounded,
          size: 17,
          color: count > 0 ? AppColors.primary : AppColors.muted,
        ),
        const SizedBox(width: 5),
        AnimatedSwitcher(
          duration: AppMotion.quick,
          child: Text(
            '$count طبيب متاح',
            key: ValueKey(count),
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 11,
              fontWeight: FontWeight.w700,
            ),
          ),
        ),
        const Spacer(),
        if (hasFilters)
          TextButton(
            onPressed: onReset,
            style: TextButton.styleFrom(
              padding: const EdgeInsets.symmetric(horizontal: 8),
              minimumSize: const Size(0, 32),
            ),
            child: const Text(
              'مسح الفلاتر',
              style: TextStyle(fontSize: 10),
            ),
          ),
      ],
    );
  }
}

class DoctorProfileScreen extends StatefulWidget {
  const DoctorProfileScreen({super.key, required this.doctor});

  final Doctor doctor;

  @override
  State<DoctorProfileScreen> createState() => _DoctorProfileScreenState();
}

class _DoctorProfileScreenState extends State<DoctorProfileScreen> {
  DoctorDetail? _detail;
  bool _loadingDetail = false;
  String? _detailError;
  bool _requestedDetail = false;

  Doctor get doctor => widget.doctor;

  bool get _hasLiveSlots => _detail != null && _detail!.slots.isNotEmpty;

  @override
  void didChangeDependencies() {
    super.didChangeDependencies();
    if (_requestedDetail) return;
    final state = AppScope.of(context);
    if (state.usingApi) {
      _requestedDetail = true;
      _loadDetail();
    }
  }

  Future<void> _loadDetail() async {
    final state = AppScope.of(context);
    setState(() {
      _loadingDetail = true;
      _detailError = null;
    });

    try {
      final detail = await state.loadDoctorDetail(doctor.id);
      if (!mounted) return;
      setState(() => _detail = detail);
    } on ApiException catch (error) {
      if (!mounted) return;
      setState(() => _detailError = error.message);
    } catch (_) {
      if (!mounted) return;
      setState(() => _detailError = 'تعذر تحميل مواعيد الطبيب.');
    } finally {
      if (mounted) setState(() => _loadingDetail = false);
    }
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final isFavorite = state.isDoctorFavorite(doctor.id);
    final live = state.usingApi;
    final canBook = !live || _hasLiveSlots;

    return Scaffold(
      appBar: AppBar(
        title: const Text('ملف الطبيب'),
        actions: [
          IconButton(
            tooltip: isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة',
            onPressed: () => state.toggleFavoriteDoctor(doctor.id),
            icon: Icon(
              isFavorite
                  ? Icons.favorite_rounded
                  : Icons.favorite_border_rounded,
              color: isFavorite ? AppColors.danger : null,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 24),
          children: [
            Reveal(child: _DoctorHero(doctor: doctor)),
            const SizedBox(height: 12),
            Reveal(
              index: 1,
              child: Row(
                children: [
                  Expanded(
                    child: InfoTile(
                      label: 'الكشفية',
                      value: formatMoney(doctor.fee),
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: InfoTile(
                      label: 'أيام الدوام',
                      value: doctor.days,
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 10),
            Reveal(
              index: 2,
              child: Row(
                children: [
                  Expanded(
                    child: InfoTile(
                      label: 'أقرب موعد متاح',
                      value: doctor.nextAvailable,
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: InfoTile(
                      label: 'مرضى جدد',
                      value: doctor.acceptingNewPatients ? 'يستقبل' : 'حسب الحالة',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 2,
              child: TitledCard(
                title: 'نبذة',
                child: Text(
                  doctor.bio,
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 12,
                    height: 1.8,
                  ),
                ),
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 3,
              child: TitledCard(
                title: 'تقييمات المرضى',
                subtitle: live
                    ? (doctor.reviewCount > 0
                        ? '${doctor.reviewCount} تقييم · '
                            'التقييم العام ${doctor.rating} من 5'
                        : 'لا توجد تقييمات منشورة بعد.')
                    : '${doctor.reviewCount} تقييم تجريبي · '
                        'التقييم العام ${doctor.rating} من 5',
                child: doctor.reviews.isEmpty
                    ? Text(
                        live
                            ? 'لا توجد مراجعات منشورة لهذا الطبيب بعد.'
                            : 'لا توجد مراجعات مكتوبة لهذا الطبيب في البيانات التجريبية.',
                        style: const TextStyle(
                          color: AppColors.muted,
                          fontSize: 11,
                          height: 1.7,
                        ),
                      )
                    : Column(
                        children: [
                          for (final review in doctor.reviews)
                            _ReviewRow(review: review),
                        ],
                      ),
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 3,
              child: TitledCard(
                title: 'أوقات متاحة',
                subtitle: live
                    ? 'مواعيد محدّثة من العيادة عبر خادم عافيتي.'
                    : 'أوقات تجريبية للاختيار داخل النموذج.',
                child: _availabilityContent(state),
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 4,
              child: HintCard(
                title: 'قبل الحجز',
                message: live
                    ? 'راجع التخصص والمدينة والمواعيد. عند التأكيد يُرسل طلبك إلى العيادة ويظهر في «حجوزاتي».'
                    : 'راجع التخصص والمدينة وأيام الدوام. الحجز هنا تجريبي ويُحفظ داخل جلسة التطبيق فقط.',
                icon: Icons.event_available_outlined,
              ),
            ),
          ],
        ),
      ),
      bottomNavigationBar: SafeArea(
        top: false,
        child: Container(
          padding: const EdgeInsets.fromLTRB(16, 10, 16, 12),
          decoration: const BoxDecoration(
            color: AppColors.background,
            border: Border(top: BorderSide(color: AppColors.line)),
          ),
          child: FilledButton(
            onPressed: _loadingDetail || !canBook
                ? null
                : () => _openBooking(context, doctor, _detail),
            child: Text(
              live && _detailError != null
                  ? 'تعذر تحميل المواعيد'
                  : live && !_hasLiveSlots
                      ? (_loadingDetail ? 'جارٍ تحميل المواعيد…' : 'لا توجد مواعيد متاحة')
                      : 'احجز موعداً',
            ),
          ),
        ),
      ),
    );
  }

  Widget _availabilityContent(AppState state) {
    if (!state.usingApi) {
      return Wrap(
        spacing: 7,
        runSpacing: 7,
        children: bookingTimes.map((time) {
          return Container(
            padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 7),
            decoration: BoxDecoration(
              color: AppColors.primarySoft,
              borderRadius: BorderRadius.circular(9),
              border: Border.all(color: const Color(0xFFCCE9E0)),
            ),
            child: Text(
              time,
              style: const TextStyle(
                color: AppColors.primaryDeep,
                fontSize: 11,
                fontWeight: FontWeight.w700,
              ),
            ),
          );
        }).toList(growable: false),
      );
    }

    if (_loadingDetail) {
      return const Padding(
        padding: EdgeInsets.symmetric(vertical: 12),
        child: Center(
          child: SizedBox(
            width: 22,
            height: 22,
            child: CircularProgressIndicator(strokeWidth: 2.2),
          ),
        ),
      );
    }

    if (_detailError != null) {
      return Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Text(
            _detailError!,
            style: const TextStyle(
              color: AppColors.danger,
              fontSize: 11,
              height: 1.6,
              fontWeight: FontWeight.w600,
            ),
          ),
          const SizedBox(height: 6),
          TextButton.icon(
            onPressed: _loadDetail,
            icon: const Icon(Icons.refresh_rounded, size: 17),
            label: const Text('إعادة المحاولة'),
          ),
        ],
      );
    }

    final slots = _detail?.slots ?? const <DoctorSlot>[];
    if (slots.isEmpty) {
      return const Text(
        'لا توجد مواعيد متاحة حالياً. جرّب لاحقاً أو اختر طبيباً آخر.',
        style: TextStyle(
          color: AppColors.muted,
          fontSize: 11,
          height: 1.7,
        ),
      );
    }

    final grouped = <String, List<DoctorSlot>>{};
    for (final slot in slots) {
      grouped.putIfAbsent(slot.date, () => <DoctorSlot>[]).add(slot);
    }
    final dates = grouped.keys.toList()..sort();

    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        Wrap(
          spacing: 7,
          runSpacing: 7,
          children: [
            for (final date in dates.take(7))
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: 10,
                  vertical: 7,
                ),
                decoration: BoxDecoration(
                  color: AppColors.primarySoft,
                  borderRadius: BorderRadius.circular(9),
                  border: Border.all(color: const Color(0xFFCCE9E0)),
                ),
                child: Text(
                  '${formatSlotDateLabel(date)} · '
                  '${grouped[date]!.length} مواعيد',
                  style: const TextStyle(
                    color: AppColors.primaryDeep,
                    fontSize: 11,
                    fontWeight: FontWeight.w700,
                  ),
                ),
              ),
          ],
        ),
        const SizedBox(height: 8),
        const Text(
          'اختر الموعد في الخطوة التالية. المواعيد بتوقيت عدن.',
          style: TextStyle(
            color: AppColors.muted,
            fontSize: 10,
            height: 1.6,
          ),
        ),
        if ((_detail?.clinicPhone ?? '').isNotEmpty) ...[
          const SizedBox(height: 4),
          Text(
            'للتواصل مع العيادة: ${_detail!.clinicPhone}',
            textDirection: TextDirection.rtl,
            style: const TextStyle(
              color: AppColors.muted,
              fontSize: 10,
              height: 1.6,
            ),
          ),
        ],
      ],
    );
  }

  void _openBooking(
    BuildContext context,
    Doctor doctor,
    DoctorDetail? detail,
  ) {
    Navigator.of(context).push(
      AppPageRoute<void>(
        builder: (_) => BookingScreen(doctor: doctor, detail: detail),
      ),
    );
  }
}

class _DoctorHero extends StatelessWidget {
  const _DoctorHero({required this.doctor});

  final Doctor doctor;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [AppColors.primaryDeep, AppColors.primary],
        ),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withAlpha(45),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Container(
            padding: const EdgeInsets.all(4),
            decoration: BoxDecoration(
              color: Colors.white.withAlpha(28),
              borderRadius: BorderRadius.circular(20),
            ),
            child: AvatarCircle(name: doctor.name, size: 64, image: doctor.image),
          ),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  doctor.name,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 21,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.35,
                  ),
                ),
                const SizedBox(height: 3),
                Text(
                  '${doctor.specialty} · ${doctor.city} · ${doctor.area}',
                  style: TextStyle(
                    color: Colors.white.withAlpha(210),
                    fontSize: 11.5,
                  ),
                ),
                const SizedBox(height: 8),
                Wrap(
                  spacing: 6,
                  runSpacing: 6,
                  children: [
                    _HeroChip(
                      icon: Icons.star_rounded,
                      label: '${doctor.rating} · ${doctor.reviewCount} تقييم',
                    ),
                    _HeroChip(
                      icon: Icons.timeline_rounded,
                      label: '${doctor.experience} سنة خبرة',
                    ),
                    _HeroChip(
                      icon: doctor.verified
                          ? Icons.verified_rounded
                          : Icons.info_outline_rounded,
                      label: doctor.verified ? 'موثّق' : 'غير موثّق',
                    ),
                  ],
                ),
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _HeroChip extends StatelessWidget {
  const _HeroChip({required this.icon, required this.label});

  final IconData icon;
  final String label;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 5),
      decoration: BoxDecoration(
        color: Colors.white.withAlpha(25),
        borderRadius: BorderRadius.circular(999),
        border: Border.all(color: Colors.white.withAlpha(30)),
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: [
          Icon(icon, size: 12, color: AppColors.gold),
          const SizedBox(width: 4),
          Text(
            label,
            style: const TextStyle(
              color: Colors.white,
              fontSize: 9.5,
              fontWeight: FontWeight.w700,
            ),
          ),
        ],
      ),
    );
  }
}

class _ReviewRow extends StatelessWidget {
  const _ReviewRow({required this.review});

  final DoctorReview review;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 9),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: AppColors.line)),
      ),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          Row(
            children: [
              Expanded(
                child: Row(
                  children: [
                    Flexible(
                      child: Text(
                        review.author,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (review.verified) ...[
                      const SizedBox(width: 4),
                      const Icon(
                        Icons.verified_rounded,
                        size: 12,
                        color: AppColors.primary,
                      ),
                    ],
                  ],
                ),
              ),
              Text(
                '★ ${review.rating}',
                style: const TextStyle(
                  color: AppColors.warn,
                  fontSize: 10,
                  fontWeight: FontWeight.w800,
                ),
              ),
            ],
          ),
          const SizedBox(height: 3),
          Text(
            review.comment,
            style: const TextStyle(
              color: AppColors.ink,
              fontSize: 11,
              height: 1.7,
            ),
          ),
          const SizedBox(height: 3),
          Text(
            review.dateLabel,
            style: const TextStyle(color: AppColors.muted, fontSize: 9.5),
          ),
        ],
      ),
    );
  }
}



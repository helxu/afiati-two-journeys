import 'package:flutter/material.dart';

import '../app_state.dart';
import '../demo_data.dart';
import '../logic.dart';
import '../models.dart';
import '../theme.dart';
import '../ui/motion.dart';
import '../widgets.dart';

class MedicineSearchScreen extends StatefulWidget {
  const MedicineSearchScreen({super.key});

  @override
  State<MedicineSearchScreen> createState() => _MedicineSearchScreenState();
}

class _MedicineSearchScreenState extends State<MedicineSearchScreen> {
  static const _suggestions = <String>['باراسيتامول', 'أموكسيسيلين', 'فيتامين'];

  final TextEditingController _searchController = TextEditingController();

  String _query = '';
  String _city = allOption;
  MedicineSort _sort = MedicineSort.bestMatch;

  bool get _hasFilters =>
      _query.isNotEmpty || _city != allOption || _sort != MedicineSort.bestMatch;

  List<Medicine> _results(List<Medicine> medicines) => searchMedicines(
        medicines,
        _query,
        city: _city,
        sort: _sort,
      );

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _useSuggestion(String value) {
    _searchController
      ..text = value
      ..selection = TextSelection.collapsed(offset: value.length);
    setState(() => _query = value);
  }

  void _reset() {
    _searchController.clear();
    FocusScope.of(context).unfocus();
    setState(() {
      _query = '';
      _city = allOption;
      _sort = MedicineSort.bestMatch;
    });
  }

  @override
  Widget build(BuildContext context) {
    final results = _results(AppScope.of(context).medicines);
    final state = AppScope.of(context);

    return Scaffold(
      appBar: AppBar(
        title: const Text('ابحث عن علاج'),
        actions: [
          if (_hasFilters)
            IconButton(
              tooltip: 'مسح البحث والفلاتر',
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
                      key: const Key('medicineSearchField'),
                      controller: _searchController,
                      onChanged: (value) => setState(() => _query = value),
                      textInputAction: TextInputAction.search,
                      decoration: InputDecoration(
                        hintText: 'مثال: باراسيتامول أو Paracetamol',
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
                    const SizedBox(height: 12),
                    const Text(
                      'بحث سريع',
                      style: TextStyle(
                        color: AppColors.muted,
                        fontSize: 10,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: _suggestions.map((value) {
                        final selected = _query == value;
                        return ActionChip(
                          avatar: Icon(
                            Icons.bolt_rounded,
                            size: 14,
                            color: selected
                                ? Colors.white
                                : AppColors.primary,
                          ),
                          label: Text(value),
                          onPressed: () => _useSuggestion(value),
                          backgroundColor:
                              selected ? AppColors.primary : null,
                          side: BorderSide(
                            color: selected
                                ? AppColors.primary
                                : AppColors.line,
                          ),
                          labelStyle: TextStyle(
                            color:
                                selected ? Colors.white : AppColors.primaryDeep,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                          ),
                        );
                      }).toList(growable: false),
                    ),
                    const SizedBox(height: 13),
                    const FieldLabel(text: 'ترتيب النتائج'),
                    const SizedBox(height: 7),
                    Wrap(
                      spacing: 7,
                      runSpacing: 7,
                      children: MedicineSort.values.map((sort) {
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
                  ],
                ),
              ),
            ),
            const SizedBox(height: 14),
            Reveal(
              index: 1,
              child: Row(
                children: [
                  const Icon(
                    Icons.medication_liquid_outlined,
                    size: 17,
                    color: AppColors.primary,
                  ),
                  const SizedBox(width: 5),
                  Expanded(
                    child: AnimatedSwitcher(
                      duration: AppMotion.quick,
                      child: Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: Text(
                          '${results.length} علاج في البيانات التجريبية',
                          key: ValueKey(results.length),
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: const TextStyle(
                            color: AppColors.muted,
                            fontSize: 11,
                            fontWeight: FontWeight.w700,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const SizedBox(width: 8),
                  if (_hasFilters)
                    TextButton(
                      onPressed: _reset,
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
              title: 'تنبيه',
              message:
                  'الأسعار والتوفر تجريبية. لا تبدأ أو توقف أي دواء دون استشارة مختص.',
              icon: Icons.health_and_safety_outlined,
            ),
          ],
        ),
      ),
    );
  }

  Widget _buildResults(List<Medicine> results, AppState state) {
    if (results.isEmpty) {
      return EmptyState(
        key: ValueKey('medicines-empty-$_query-$_city-$_sort'),
        icon: Icons.search_off_rounded,
        title: 'لا توجد نتيجة مطابقة',
        message: 'جرّب الاسم التجاري، المادة الفعالة، مدينة أخرى، أو جزءاً '
            'من الاسم.',
        actionLabel: 'مسح البحث والفلاتر',
        onAction: _reset,
      );
    }

    return Column(
      key: ValueKey('medicines-list-$_query-$_city-$_sort'),
      children: [
        for (var index = 0; index < results.length; index++)
          Padding(
            padding: const EdgeInsets.only(bottom: 10),
            child: Reveal(
              index: index,
              child: MedicineCard(
                medicine: results[index],
                isSaved: state.isMedicineSaved(results[index].id),
                onSave: () => state.toggleSavedMedicine(results[index].id),
                onTap: () => _openMedicine(context, results[index]),
              ),
            ),
          ),
      ],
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

class MedicineDetailScreen extends StatefulWidget {
  const MedicineDetailScreen({super.key, required this.medicine});

  final Medicine medicine;

  @override
  State<MedicineDetailScreen> createState() => _MedicineDetailScreenState();
}

class _MedicineDetailScreenState extends State<MedicineDetailScreen> {
  String _city = allOption;

  Medicine get _medicine => widget.medicine;

  List<PharmacyOffer> get _offers {
    final offers = _medicine.availableOffers
        .where((offer) => _city == allOption || offer.area == _city)
        .toList();
    offers.sort((a, b) => a.price.compareTo(b.price));
    return offers;
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);
    final medicine = _medicine;
    final offers = _offers;
    final isSaved = state.isMedicineSaved(medicine.id);

    return Scaffold(
      appBar: AppBar(
        title: const Text('تفاصيل العلاج'),
        actions: [
          IconButton(
            tooltip: isSaved ? 'إزالة من المحفوظات' : 'حفظ الدواء',
            onPressed: () => state.toggleSavedMedicine(medicine.id),
            icon: Icon(
              isSaved
                  ? Icons.bookmark_rounded
                  : Icons.bookmark_border_rounded,
              color: isSaved ? AppColors.primary : null,
            ),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(16, 4, 16, 32),
          children: [
            Reveal(child: _MedicineHero(medicine: medicine)),
            const SizedBox(height: 12),
            Reveal(
              index: 1,
              child: Row(
                children: [
                  Expanded(
                    child: InfoTile(label: 'الشكل', value: medicine.form),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: InfoTile(
                      label: 'التركيز',
                      value: medicine.strength,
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
                      label: 'أقل سعر',
                      value: medicine.minPrice == null
                          ? 'غير متوفر'
                          : 'من ${formatMoney(medicine.minPrice!)}',
                    ),
                  ),
                  const SizedBox(width: 10),
                  Expanded(
                    child: InfoTile(
                      label: 'صيدليات متاحة',
                      value: '${medicine.availableOffers.length}',
                    ),
                  ),
                ],
              ),
            ),
            const SizedBox(height: 12),
            Reveal(
              index: 3,
              child: TitledCard(
                title: 'الصيدليات المتاحة',
                subtitle: offers.isEmpty
                    ? 'لا توجد عروض متاحة حالياً في البيانات التجريبية.'
                    : 'مرتبة من الأقل سعراً. قارن السعر والمنطقة قبل '
                        'اختيار الصيدلية.',
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    if (medicine.savings != null)
                      Container(
                        width: double.infinity,
                        padding: const EdgeInsets.symmetric(
                          horizontal: 11,
                          vertical: 8,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.successSoft,
                          borderRadius: BorderRadius.circular(10),
                        ),
                        child: Text(
                          'وفّر حتى ${formatMoney(medicine.savings!)} بين '
                          'الصيدليات المتاحة.',
                          style: const TextStyle(
                            color: AppColors.success,
                            fontSize: 10.5,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    if (medicine.offerCities.length > 1) ...[
                      const SizedBox(height: 9),
                      Wrap(
                        spacing: 7,
                        runSpacing: 7,
                        children: <String>[
                          allOption,
                          ...medicine.offerCities,
                        ].map((city) {
                          final selected = _city == city;
                          return ChoiceChip(
                            label: Text(city),
                            selected: selected,
                            onSelected: (_) => setState(() => _city = city),
                            labelStyle: TextStyle(
                              color:
                                  selected ? Colors.white : AppColors.muted,
                              fontSize: 10,
                              fontWeight: FontWeight.w700,
                            ),
                          );
                        }).toList(growable: false),
                      ),
                    ],
                    if (offers.isEmpty)
                      const Padding(
                        padding: EdgeInsets.only(top: 6),
                        child: Text(
                          'غيّر المدينة أو ارجع إلى «الكل» لعرض العروض '
                          'المتاحة.',
                          style: TextStyle(
                            color: AppColors.muted,
                            fontSize: 11,
                            height: 1.7,
                          ),
                        ),
                      )
                    else
                      Column(
                        children: [
                          for (var index = 0; index < offers.length; index++)
                            _OfferRow(
                              offer: offers[index],
                              isBest: index == 0,
                            ),
                        ],
                      ),
                  ],
                ),
              ),
            ),
            const SizedBox(height: 12),
            const Reveal(
              index: 4,
              child: HintCard(
                title: 'تنبيه طبي',
                message:
                    'هذه معلومات تجريبية وليست بديلاً عن وصفة الطبيب أو '
                    'استشارة الصيدلي.',
                icon: Icons.health_and_safety_outlined,
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _MedicineHero extends StatelessWidget {
  const _MedicineHero({required this.medicine});

  final Medicine medicine;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(18),
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(24),
        gradient: const LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [Color(0xFF0B5E6B), AppColors.primary],
        ),
        boxShadow: [
          BoxShadow(
            color: AppColors.primary.withAlpha(42),
            blurRadius: 24,
            offset: const Offset(0, 12),
          ),
        ],
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          medicine.image.isEmpty
              ? Container(
                  width: 62,
                  height: 62,
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(26),
                    borderRadius: BorderRadius.circular(19),
                    border: Border.all(color: Colors.white.withAlpha(30)),
                  ),
                  child: const Icon(
                    Icons.medication_rounded,
                    color: Colors.white,
                    size: 31,
                  ),
                )
              : ClipRRect(
                  borderRadius: BorderRadius.circular(19),
                  child: Image.network(
                    medicine.image!,
                    width: 62,
                    height: 62,
                    fit: BoxFit.cover,
                    errorBuilder: (_, __, ___) => const Icon(
                      Icons.medication_rounded,
                      color: Colors.white,
                      size: 31,
                    ),
                  ),
                ),
          const SizedBox(width: 13),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  medicine.name,
                  style: const TextStyle(
                    color: Colors.white,
                    fontSize: 20,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  medicine.generic,
                  style: TextStyle(
                    color: Colors.white.withAlpha(205),
                    fontSize: 11.5,
                  ),
                ),
                const SizedBox(height: 1),
                Text(
                  '${medicine.form} · ${medicine.strength}',
                  style: TextStyle(
                    color: Colors.white.withAlpha(175),
                    fontSize: 10.5,
                  ),
                ),
                const SizedBox(height: 10),
                Container(
                  padding: const EdgeInsets.symmetric(
                    horizontal: 9,
                    vertical: 5,
                  ),
                  decoration: BoxDecoration(
                    color: Colors.white.withAlpha(22),
                    borderRadius: BorderRadius.circular(8),
                    border: Border.all(color: Colors.white.withAlpha(30)),
                  ),
                  child: Text(
                    medicine.availableOffers.isEmpty
                        ? 'غير متوفر حالياً'
                        : '${medicine.availableOffers.length} عرض متاح',
                    style: const TextStyle(
                      color: Colors.white,
                      fontSize: 10,
                      fontWeight: FontWeight.w800,
                    ),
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

class _OfferRow extends StatelessWidget {
  const _OfferRow({
    required this.offer,
    required this.isBest,
  });

  final PharmacyOffer offer;
  final bool isBest;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(vertical: 11),
      decoration: const BoxDecoration(
        border: Border(top: BorderSide(color: AppColors.line)),
      ),
      child: Row(
        children: [
          Container(
            width: 34,
            height: 34,
            decoration: BoxDecoration(
              color: isBest ? AppColors.successSoft : AppColors.primarySoft,
              borderRadius: BorderRadius.circular(11),
            ),
            child: Icon(
              isBest
                  ? Icons.workspace_premium_outlined
                  : Icons.local_pharmacy_outlined,
              size: 18,
              color: isBest ? AppColors.success : AppColors.primary,
            ),
          ),
          const SizedBox(width: 9),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        offer.pharmacy,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (isBest) ...[
                      const SizedBox(width: 5),
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 6,
                          vertical: 2,
                        ),
                        decoration: BoxDecoration(
                          color: AppColors.successSoft,
                          borderRadius: BorderRadius.circular(999),
                        ),
                        child: const Text(
                          'أفضل سعر',
                          style: TextStyle(
                            color: AppColors.success,
                            fontSize: 8,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 1),
                Text(
                  '${offer.area} · ${offer.updated}',
                  style: const TextStyle(
                    color: AppColors.muted,
                    fontSize: 10,
                  ),
                ),
              ],
            ),
          ),
          const SizedBox(width: 8),
          Text(
            formatMoney(offer.price),
            style: const TextStyle(
              color: AppColors.primaryDeep,
              fontSize: 12,
              fontWeight: FontWeight.w800,
            ),
          ),
        ],
      ),
    );
  }
}

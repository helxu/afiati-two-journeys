import 'package:flutter/material.dart';

import '../models.dart';
import '../theme.dart';
import 'layout.dart';

class DoctorCard extends StatelessWidget {
  const DoctorCard({
    super.key,
    required this.doctor,
    required this.onTap,
    this.isFavorite = false,
    this.onFavorite,
  });

  final Doctor doctor;
  final VoidCallback onTap;
  final bool isFavorite;
  final VoidCallback? onFavorite;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onTap,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _AvatarLabel(
            label: doctorInitial(doctor.name),
            image: doctor.image.isEmpty ? null : doctor.image,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Flexible(
                      child: Text(
                        doctor.name,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          fontSize: 15,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    if (doctor.verified) ...[
                      const SizedBox(width: 4),
                      const Tooltip(
                        message: 'طبيب موثّق',
                        child: Icon(
                          Icons.verified_rounded,
                          size: 15,
                          color: AppColors.primary,
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: 2),
                Text(
                  '${doctor.specialty} · ${doctor.city} · ${doctor.area}',
                  style: const TextStyle(fontSize: 11, color: AppColors.ink),
                ),
                const SizedBox(height: 2),
                Text(
                  'خبرة ${doctor.experience} سنة · ★ ${doctor.rating} '
                  '(${doctor.reviewCount} تقييم)',
                  style: const TextStyle(fontSize: 10, color: AppColors.muted),
                ),
                const SizedBox(height: 2),
                Text(
                  'أقرب موعد: ${doctor.nextAvailable}',
                  style: TextStyle(
                    color: doctor.acceptingNewPatients
                        ? AppColors.primaryDeep
                        : AppColors.warn,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                if (!doctor.acceptingNewPatients) ...[
                  const SizedBox(height: 2),
                  const Text(
                    'لا يستقبل مرضى جدد حالياً',
                    style: TextStyle(
                      color: AppColors.warn,
                      fontSize: 9.5,
                      fontWeight: FontWeight.w700,
                    ),
                  ),
                ],
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        formatMoney(doctor.fee),
                        maxLines: 1,
                        overflow: TextOverflow.ellipsis,
                        style: const TextStyle(
                          color: AppColors.primaryDeep,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const SizedBox(width: 6),
                    const Text(
                      'عرض وحجز',
                      style: TextStyle(
                        color: AppColors.primary,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(width: 2),
                    const Icon(
                      Icons.arrow_back_rounded,
                      color: AppColors.primary,
                      size: 16,
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (onFavorite != null) ...[
            const SizedBox(width: 2),
            IconButton(
              tooltip: isFavorite ? 'إزالة من المفضلة' : 'إضافة إلى المفضلة',
              onPressed: onFavorite,
              visualDensity: VisualDensity.compact,
              icon: Icon(
                isFavorite
                    ? Icons.favorite_rounded
                    : Icons.favorite_border_rounded,
                color: isFavorite ? AppColors.danger : AppColors.muted,
                size: 20,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class MedicineCard extends StatelessWidget {
  const MedicineCard({
    super.key,
    required this.medicine,
    required this.onTap,
    this.isSaved = false,
    this.onSave,
  });

  final Medicine medicine;
  final VoidCallback onTap;
  final bool isSaved;
  final VoidCallback? onSave;

  @override
  Widget build(BuildContext context) {
    return AppCard(
      onTap: onTap,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: [
          _AvatarLabel(
            label: '',
            icon: Icons.medication_outlined,
            image: medicine.image.isEmpty ? null : medicine.image,
          ),
          const SizedBox(width: 12),
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Text(
                  medicine.name,
                  style: const TextStyle(
                    fontSize: 15,
                    fontWeight: FontWeight.w800,
                  ),
                ),
                const SizedBox(height: 2),
                Text(
                  '${medicine.generic} · ${medicine.form} · ${medicine.strength}',
                  style: const TextStyle(fontSize: 11, color: AppColors.ink),
                ),
                const SizedBox(height: 2),
                Text(
                  medicine.company,
                  style: const TextStyle(fontSize: 10, color: AppColors.muted),
                ),
                const SizedBox(height: 2),
                Text(
                  '${medicine.availableOffers.length} صيدلية متاحة',
                  style: const TextStyle(
                    color: AppColors.primaryDeep,
                    fontSize: 10,
                    fontWeight: FontWeight.w700,
                  ),
                ),
                const SizedBox(height: 8),
                Row(
                  children: [
                    Expanded(
                      child: Text(
                        medicine.priceLabel,
                        style: const TextStyle(
                          color: AppColors.primaryDeep,
                          fontSize: 12,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
                    ),
                    const Text(
                      'التفاصيل',
                      style: TextStyle(
                        color: AppColors.primary,
                        fontSize: 11,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(width: 2),
                    const Icon(
                      Icons.arrow_back_rounded,
                      color: AppColors.primary,
                      size: 16,
                    ),
                  ],
                ),
              ],
            ),
          ),
          if (onSave != null) ...[
            const SizedBox(width: 2),
            IconButton(
              tooltip: isSaved ? 'إزالة من المحفوظات' : 'حفظ الدواء',
              onPressed: onSave,
              visualDensity: VisualDensity.compact,
              icon: Icon(
                isSaved
                    ? Icons.bookmark_rounded
                    : Icons.bookmark_border_rounded,
                color: isSaved ? AppColors.primary : AppColors.muted,
                size: 20,
              ),
            ),
          ],
        ],
      ),
    );
  }
}

class AvatarCircle extends StatelessWidget {
  const AvatarCircle({
    super.key,
    required this.name,
    this.size = 50,
    this.image = '',
  });

  final String name;
  final double size;
  final String image;

  @override
  Widget build(BuildContext context) {
    return _AvatarLabel(
      label: doctorInitial(name),
      image: image.isEmpty ? null : image,
      size: size,
    );
  }
}

class _AvatarLabel extends StatelessWidget {
  const _AvatarLabel({
    required this.label,
    this.icon,
    this.image,
    this.size = 50,
  });

  final String label;
  final IconData? icon;
  final String? image;
  final double size;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        color: AppColors.primarySoft,
        borderRadius: BorderRadius.circular(size * 0.3),
      ),
      alignment: Alignment.center,
      child: image != null && image!.isNotEmpty
          ? ClipRRect(
              borderRadius: BorderRadius.circular(size * 0.3),
              child: Image.network(
                image!,
                width: size,
                height: size,
                fit: BoxFit.cover,
                errorBuilder: (_, __, ___) => icon != null
                    ? Icon(icon, color: AppColors.primary, size: size * 0.44)
                    : Text(
                        label,
                        style: TextStyle(
                          color: AppColors.primary,
                          fontSize: size * 0.4,
                          fontWeight: FontWeight.w800,
                        ),
                      ),
              ),
            )
          : icon != null
              ? Icon(icon, color: AppColors.primary, size: size * 0.44)
              : Text(
                  label,
                  style: TextStyle(
                    color: AppColors.primary,
                    fontSize: size * 0.4,
                    fontWeight: FontWeight.w800,
                  ),
                ),
    );
  }
}

String doctorInitial(String name) {
  final stripped = name.replaceFirst(RegExp(r'^د\.\s*'), '');
  if (stripped.isEmpty) return 'ط';
  return stripped.substring(0, 1);
}

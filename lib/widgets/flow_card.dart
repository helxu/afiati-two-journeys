import 'package:flutter/material.dart';

import '../theme.dart';
import '../ui/motion.dart';

class FlowCard extends StatelessWidget {
  const FlowCard({
    super.key,
    required this.title,
    required this.description,
    required this.icon,
    required this.onTap,
    this.primary = false,
    this.eyebrow,
  });

  final String title;
  final String description;
  final IconData icon;
  final VoidCallback onTap;
  final bool primary;
  final String? eyebrow;

  @override
  Widget build(BuildContext context) {
    final foreground = primary ? Colors.white : AppColors.ink;
    final descriptionColor =
        primary ? Colors.white.withAlpha(214) : AppColors.muted;

    return Card(
      margin: EdgeInsets.zero,
      elevation: primary ? 6 : 0,
      shadowColor: primary ? AppColors.primary.withAlpha(64) : null,
      color: primary ? Colors.transparent : Colors.white,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(21),
        side: BorderSide(
          color: primary ? Colors.transparent : AppColors.line,
        ),
      ),
      clipBehavior: Clip.antiAlias,
      child: Ink(
        decoration: primary
            ? const BoxDecoration(
                gradient: LinearGradient(
                  begin: Alignment.topLeft,
                  end: Alignment.bottomRight,
                  colors: [AppColors.primaryDeep, AppColors.primary, AppColors.secondary],
                ),
              )
            : const BoxDecoration(color: Colors.white),
        child: PressableScale(
          onTap: onTap,
          child: Padding(
            padding: const EdgeInsets.all(19),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Row(
                  children: [
                    Container(
                      width: 44,
                      height: 44,
                      decoration: BoxDecoration(
                        color: primary
                            ? Colors.white.withAlpha(41)
                            : AppColors.primarySoft,
                        borderRadius: BorderRadius.circular(14),
                      ),
                      child: Icon(
                        icon,
                        color: primary ? Colors.white : AppColors.primary,
                        size: 24,
                      ),
                    ),
                    const Spacer(),
                    if (eyebrow != null)
                      Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 9,
                          vertical: 5,
                        ),
                        decoration: BoxDecoration(
                          color: primary
                              ? Colors.white.withAlpha(22)
                              : AppColors.background,
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: primary
                                ? Colors.white.withAlpha(35)
                                : AppColors.line,
                          ),
                        ),
                        child: Text(
                          eyebrow!,
                          style: TextStyle(
                            color: primary ? Colors.white : AppColors.muted,
                            fontSize: 9,
                            fontWeight: FontWeight.w800,
                          ),
                        ),
                      ),
                  ],
                ),
                const SizedBox(height: 12),
                Text(
                  title,
                  style: TextStyle(
                    color: foreground,
                    fontSize: 21,
                    fontWeight: FontWeight.w800,
                    letterSpacing: -0.3,
                  ),
                ),
                const SizedBox(height: 4),
                Text(
                  description,
                  style: TextStyle(
                    color: descriptionColor,
                    fontSize: 12,
                    height: 1.7,
                  ),
                ),
                const SizedBox(height: 18),
                Row(
                  children: [
                    Text(
                      'ابدأ الآن',
                      style: TextStyle(
                        color: primary ? Colors.white : AppColors.primary,
                        fontSize: 12,
                        fontWeight: FontWeight.w800,
                      ),
                    ),
                    const SizedBox(width: 4),
                    Icon(
                      Icons.arrow_back_rounded,
                      color: primary ? Colors.white : AppColors.primary,
                      size: 17,
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

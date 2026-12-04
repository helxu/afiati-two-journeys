import 'package:flutter/material.dart';

import '../theme.dart';

/// شعار عافيتي: قلب طبي داخل مساحة متدرجة، مرسوم بالكامل داخل التطبيق.
class AfiatiMark extends StatelessWidget {
  const AfiatiMark({
    super.key,
    this.size = 56,
    this.showShadow = true,
  });

  final double size;
  final bool showShadow;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        borderRadius: BorderRadius.circular(size * 0.29),
        boxShadow: showShadow
            ? [
                BoxShadow(
                  color: AppColors.primary.withAlpha(54),
                  blurRadius: size * 0.42,
                  offset: Offset(0, size * 0.16),
                ),
              ]
            : null,
      ),
      child: CustomPaint(
        painter: _MarkPainter(),
        size: Size.square(size),
      ),
    );
  }
}

/// رسم تعبيري يُستخدم في شاشة الدخول والرئيسية: قلب، نبض، وكبسولات دواء.
class CareIllustration extends StatelessWidget {
  const CareIllustration({
    super.key,
    this.size = 160,
    this.opacity = 1,
  });

  final double size;
  final double opacity;

  @override
  Widget build(BuildContext context) {
    return Opacity(
      opacity: opacity,
      child: SizedBox(
        width: size,
        height: size,
        child: CustomPaint(painter: _CarePainter()),
      ),
    );
  }
}

class _MarkPainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final rect = Offset.zero & size;
    final radius = Radius.circular(size.width * 0.29);
    final background = Paint()
      ..shader = const LinearGradient(
        begin: Alignment.topLeft,
        end: Alignment.bottomRight,
        colors: [AppColors.primaryDeep, AppColors.primary, AppColors.secondary],
      ).createShader(rect);

    canvas.drawRRect(RRect.fromRectAndRadius(rect, radius), background);

    canvas.drawCircle(
      Offset(size.width * 0.82, size.height * 0.17),
      size.width * 0.19,
      Paint()..color = Colors.white.withAlpha(20),
    );
    canvas.drawCircle(
      Offset(size.width * 0.17, size.height * 0.84),
      size.width * 0.11,
      Paint()..color = Colors.white.withAlpha(14),
    );

    final heartRect = Rect.fromLTWH(
      size.width * 0.18,
      size.height * 0.19,
      size.width * 0.64,
      size.height * 0.63,
    );
    canvas.drawPath(
      _heartPath(heartRect),
      Paint()..color = Colors.white,
    );

    final center = Offset(size.width * 0.5, size.height * 0.43);
    final horizontal = RRect.fromRectAndRadius(
      Rect.fromCenter(
        center: center,
        width: size.width * 0.18,
        height: size.height * 0.052,
      ),
      Radius.circular(size.height * 0.026),
    );
    final vertical = RRect.fromRectAndRadius(
      Rect.fromCenter(
        center: center,
        width: size.width * 0.052,
        height: size.height * 0.18,
      ),
      Radius.circular(size.width * 0.026),
    );
    final cross = Paint()..color = AppColors.primaryDeep;
    canvas.drawRRect(horizontal, cross);
    canvas.drawRRect(vertical, cross);
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

class _CarePainter extends CustomPainter {
  @override
  void paint(Canvas canvas, Size size) {
    final w = size.width;
    final h = size.height;
    final center = Offset(w / 2, h / 2);

    canvas.drawCircle(center, w * 0.46, Paint()..color = Colors.white.withAlpha(15));
    canvas.drawCircle(center, w * 0.34, Paint()..color = Colors.white.withAlpha(14));

    final heartRect = Rect.fromCenter(
      center: Offset(w * 0.5, h * 0.44),
      width: w * 0.55,
      height: h * 0.56,
    );
    final heart = _heartPath(heartRect);
    canvas.drawPath(heart, Paint()..color = Colors.white.withAlpha(238));

    final crossCenter = Offset(w * 0.5, h * 0.4);
    final crossPaint = Paint()..color = AppColors.primaryDeep;
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: crossCenter,
          width: w * 0.17,
          height: h * 0.05,
        ),
        Radius.circular(h * 0.025),
      ),
      crossPaint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: crossCenter,
          width: w * 0.05,
          height: h * 0.17,
        ),
        Radius.circular(w * 0.025),
      ),
      crossPaint,
    );

    final pulse = Path()
      ..moveTo(w * 0.08, h * 0.78)
      ..lineTo(w * 0.27, h * 0.78)
      ..lineTo(w * 0.34, h * 0.67)
      ..lineTo(w * 0.42, h * 0.88)
      ..lineTo(w * 0.5, h * 0.72)
      ..lineTo(w * 0.57, h * 0.78)
      ..lineTo(w * 0.92, h * 0.78);
    canvas.drawPath(
      pulse,
      Paint()
        ..color = Colors.white.withAlpha(175)
        ..style = PaintingStyle.stroke
        ..strokeWidth = w * 0.018
        ..strokeCap = StrokeCap.round
        ..strokeJoin = StrokeJoin.round,
    );

    _drawCapsule(
      canvas,
      center: Offset(w * 0.16, h * 0.2),
      length: w * 0.24,
      thickness: h * 0.085,
      angle: -0.55,
    );
    _drawCapsule(
      canvas,
      center: Offset(w * 0.85, h * 0.29),
      length: w * 0.19,
      thickness: h * 0.07,
      angle: 0.6,
    );

    _drawSparkle(canvas, Offset(w * 0.84, h * 0.72), w * 0.035);
    _drawSparkle(canvas, Offset(w * 0.12, h * 0.58), w * 0.022);
    canvas.drawCircle(
      Offset(w * 0.76, h * 0.9),
      w * 0.018,
      Paint()..color = Colors.white.withAlpha(150),
    );
  }

  void _drawCapsule(
    Canvas canvas, {
    required Offset center,
    required double length,
    required double thickness,
    required double angle,
  }) {
    canvas.save();
    canvas.translate(center.dx, center.dy);
    canvas.rotate(angle);

    final rect = Rect.fromCenter(
      center: Offset.zero,
      width: length,
      height: thickness,
    );
    final rrect = RRect.fromRectAndRadius(
      rect,
      Radius.circular(thickness / 2),
    );

    canvas.drawRRect(rrect, Paint()..color = Colors.white.withAlpha(230));
    canvas.save();
    canvas.clipRRect(rrect);
    canvas.drawRect(
      Rect.fromLTWH(-length / 2, -thickness / 2, length / 2, thickness),
      Paint()..color = AppColors.primary.withAlpha(190),
    );
    canvas.restore();
    canvas.drawRRect(
      rrect,
      Paint()
        ..color = Colors.white.withAlpha(120)
        ..style = PaintingStyle.stroke
        ..strokeWidth = 1.2,
    );
    canvas.restore();
  }

  void _drawSparkle(Canvas canvas, Offset center, double radius) {
    final paint = Paint()..color = Colors.white.withAlpha(190);
    canvas.drawCircle(center, radius * 0.38, paint);
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: center,
          width: radius * 2,
          height: radius * 0.4,
        ),
        Radius.circular(radius * 0.2),
      ),
      paint,
    );
    canvas.drawRRect(
      RRect.fromRectAndRadius(
        Rect.fromCenter(
          center: center,
          width: radius * 0.4,
          height: radius * 2,
        ),
        Radius.circular(radius * 0.2),
      ),
      paint,
    );
  }

  @override
  bool shouldRepaint(covariant CustomPainter oldDelegate) => false;
}

Path _heartPath(Rect rect) {
  final w = rect.width;
  final h = rect.height;
  final left = rect.left;
  final top = rect.top;

  return Path()
    ..moveTo(left + w * 0.5, top + h * 0.78)
    ..cubicTo(
      left + w * 0.42,
      top + h * 0.7,
      left + w * 0.16,
      top + h * 0.53,
      left + w * 0.16,
      top + h * 0.35,
    )
    ..cubicTo(
      left + w * 0.16,
      top + h * 0.23,
      left + w * 0.25,
      top + h * 0.17,
      left + w * 0.36,
      top + h * 0.17,
    )
    ..cubicTo(
      left + w * 0.44,
      top + h * 0.17,
      left + w * 0.49,
      top + h * 0.21,
      left + w * 0.5,
      top + h * 0.28,
    )
    ..cubicTo(
      left + w * 0.51,
      top + h * 0.21,
      left + w * 0.56,
      top + h * 0.17,
      left + w * 0.64,
      top + h * 0.17,
    )
    ..cubicTo(
      left + w * 0.75,
      top + h * 0.17,
      left + w * 0.84,
      top + h * 0.23,
      left + w * 0.84,
      top + h * 0.35,
    )
    ..cubicTo(
      left + w * 0.84,
      top + h * 0.53,
      left + w * 0.58,
      top + h * 0.7,
      left + w * 0.5,
      top + h * 0.78,
    )
    ..close();
}

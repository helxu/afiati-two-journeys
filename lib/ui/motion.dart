import 'dart:async';

import 'package:flutter/material.dart';

import '../theme.dart';

/// مدد الحركة المستخدمة في التطبيق، حتى لا تتكرر الأرقام في كل شاشة.
abstract final class AppMotion {
  static const fast = Duration(milliseconds: 150);
  static const quick = Duration(milliseconds: 180);
  static const medium = Duration(milliseconds: 220);
  static const layout = Duration(milliseconds: 240);
  static const normal = Duration(milliseconds: 260);
  static const route = Duration(milliseconds: 420);
  static const routeReverse = Duration(milliseconds: 300);
  static const reveal = Duration(milliseconds: 460);
  static const revealDelay = Duration(milliseconds: 70);
  static const splash = Duration(milliseconds: 2200);
  static const submitDelay = Duration(milliseconds: 600);
  static const success = Duration(milliseconds: 750);
  static const snackBar = Duration(seconds: 3);
}

/// انتقال موحّد بين شاشات التطبيق: ظهور تدريجي + انزلاق خفيف + تكبير بسيط.
class AppPageRoute<T> extends PageRouteBuilder<T> {
  AppPageRoute({
    required WidgetBuilder builder,
    RouteSettings? settings,
  }) : super(
          settings: settings,
          transitionDuration: AppMotion.route,
          reverseTransitionDuration: AppMotion.routeReverse,
          pageBuilder: (context, animation, secondaryAnimation) =>
              builder(context),
          transitionsBuilder: (context, animation, secondaryAnimation, child) {
            final curved = CurvedAnimation(
              parent: animation,
              curve: Curves.easeOutCubic,
              reverseCurve: Curves.easeInCubic,
            );
            final fade = CurvedAnimation(
              parent: animation,
              curve: const Interval(0, 0.85, curve: Curves.easeOut),
            );
            final slide = Tween<Offset>(
              begin: const Offset(0.035, 0.02),
              end: Offset.zero,
            ).animate(curved);
            final scale = Tween<double>(begin: 0.985, end: 1).animate(curved);

            return FadeTransition(
              opacity: fade,
              child: SlideTransition(
                position: slide,
                child: ScaleTransition(scale: scale, child: child),
              ),
            );
          },
        );
}

/// ظهور متتابع لعناصر الشاشة عند فتحها.
class Reveal extends StatefulWidget {
  const Reveal({
    super.key,
    required this.child,
    this.index = 0,
    this.delay = AppMotion.revealDelay,
    this.offset = const Offset(0, 0.055),
    this.duration = AppMotion.reveal,
  });

  final Widget child;
  final int index;
  final Duration delay;
  final Offset offset;
  final Duration duration;

  @override
  State<Reveal> createState() => _RevealState();
}

class _RevealState extends State<Reveal>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _fade;
  late final Animation<Offset> _slide;
  Timer? _timer;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(vsync: this, duration: widget.duration);
    final curve = CurvedAnimation(
      parent: _controller,
      curve: Curves.easeOutCubic,
    );
    _fade = curve;
    _slide = Tween<Offset>(begin: widget.offset, end: Offset.zero)
        .animate(curve);

    final wait = widget.delay * widget.index;
    if (wait == Duration.zero) {
      _controller.forward();
    } else {
      _timer = Timer(wait, () {
        if (mounted) _controller.forward();
      });
    }
  }

  @override
  void dispose() {
    _timer?.cancel();
    _controller.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return FadeTransition(
      opacity: _fade,
      child: SlideTransition(
        position: _slide,
        child: widget.child,
      ),
    );
  }
}

/// ضغط لطيف على البطاقة يعطي إحساساً ملموساً بالتفاعل.
class PressableScale extends StatefulWidget {
  const PressableScale({
    super.key,
    required this.child,
    required this.onTap,
    this.scale = 0.975,
  });

  final Widget child;
  final VoidCallback onTap;
  final double scale;

  @override
  State<PressableScale> createState() => _PressableScaleState();
}

class _PressableScaleState extends State<PressableScale> {
  bool _pressed = false;

  void _setPressed(bool value) {
    if (_pressed == value) return;
    setState(() => _pressed = value);
  }

  @override
  Widget build(BuildContext context) {
    return Semantics(
      button: true,
      onTap: widget.onTap,
      child: GestureDetector(
        behavior: HitTestBehavior.opaque,
        onTapDown: (_) => _setPressed(true),
        onTapCancel: () => _setPressed(false),
        onTapUp: (_) => _setPressed(false),
        onTap: widget.onTap,
        child: AnimatedScale(
          scale: _pressed ? widget.scale : 1,
          duration: AppMotion.fast,
          curve: Curves.easeOutCubic,
          child: widget.child,
        ),
      ),
    );
  }
}

/// رسالة قصيرة موحّدة بنبرة نجاح أو تنبيه.
void showAppSnackBar(
  BuildContext context, {
  required String message,
  bool success = false,
  IconData? icon,
}) {
  final messenger = ScaffoldMessenger.of(context);
  messenger
    ..hideCurrentSnackBar()
    ..showSnackBar(
      SnackBar(
        content: Row(
          children: [
            Icon(
              icon ??
                  (success
                      ? Icons.check_circle_rounded
                      : Icons.info_outline_rounded),
              color: success ? const Color(0xFF86EFAC) : Colors.white,
              size: 20,
            ),
            const SizedBox(width: 9),
            Expanded(child: Text(message)),
          ],
        ),
        backgroundColor: success ? AppColors.primaryDeep : AppColors.navy,
        duration: AppMotion.snackBar,
      ),
    );
}

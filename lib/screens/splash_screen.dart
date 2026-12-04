import 'package:flutter/material.dart';

import '../theme.dart';
import '../ui/motion.dart';
import '../widgets/brand.dart';

/// شاشة دخول قصيرة تعرّف بالهوية ثم تنتقل إلى الرئيسية.
class SplashScreen extends StatefulWidget {
  const SplashScreen({super.key, required this.next});

  final Widget next;

  @override
  State<SplashScreen> createState() => _SplashScreenState();
}

class _SplashScreenState extends State<SplashScreen>
    with SingleTickerProviderStateMixin {
  late final AnimationController _controller;
  late final Animation<double> _markScale;
  late final Animation<double> _markFade;
  late final Animation<double> _titleFade;
  late final Animation<double> _taglineFade;
  late final Animation<double> _footerFade;
  bool _navigated = false;

  @override
  void initState() {
    super.initState();
    _controller = AnimationController(
      vsync: this,
      duration: AppMotion.splash,
    );

    _markScale = Tween<double>(begin: 0.7, end: 1).animate(
      CurvedAnimation(
        parent: _controller,
        curve: const Interval(0, 0.62, curve: Curves.elasticOut),
      ),
    );
    _markFade = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0, 0.36, curve: Curves.easeOut),
    );
    _titleFade = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.16, 0.56, curve: Curves.easeOutCubic),
    );
    _taglineFade = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.3, 0.7, curve: Curves.easeOutCubic),
    );
    _footerFade = CurvedAnimation(
      parent: _controller,
      curve: const Interval(0.48, 0.92, curve: Curves.easeOut),
    );

    _controller.addStatusListener((status) {
      if (status == AnimationStatus.completed) _goNext();
    });
    _controller.forward();
  }

  @override
  void dispose() {
    _controller.dispose();
    super.dispose();
  }

  void _goNext() {
    if (_navigated || !mounted) return;
    _navigated = true;
    Navigator.of(context).pushReplacement(
      AppPageRoute<void>(builder: (_) => widget.next),
    );
  }

  @override
  Widget build(BuildContext context) {
    return Scaffold(
      backgroundColor: AppColors.primaryDeep,
      body: Stack(
        children: [
          const Positioned.fill(child: _SplashBackdrop()),
          const Positioned(
            top: -80,
            right: -54,
            child: _GlowOrb(size: 250, color: Color(0x1FFFFFFF)),
          ),
          const Positioned(
            bottom: -110,
            left: -70,
            child: _GlowOrb(size: 280, color: Color(0x1400E5C8)),
          ),
          SafeArea(
            child: Padding(
              padding: const EdgeInsets.fromLTRB(28, 18, 28, 20),
              child: Column(
                children: [
                  Align(
                    alignment: AlignmentDirectional.topStart,
                    child: FadeTransition(
                      opacity: _titleFade,
                      child: Container(
                        padding: const EdgeInsets.symmetric(
                          horizontal: 11,
                          vertical: 6,
                        ),
                        decoration: BoxDecoration(
                          color: Colors.white.withAlpha(18),
                          borderRadius: BorderRadius.circular(999),
                          border: Border.all(
                            color: Colors.white.withAlpha(30),
                          ),
                        ),
                        child: const Text(
                          'تجربة صحية أبسط',
                          style: TextStyle(
                            color: Colors.white,
                            fontSize: 10,
                            fontWeight: FontWeight.w700,
                            letterSpacing: 0.2,
                          ),
                        ),
                      ),
                    ),
                  ),
                  const Spacer(flex: 2),
                  ScaleTransition(
                    scale: _markScale,
                    child: FadeTransition(
                      opacity: _markFade,
                      child: const AfiatiMark(size: 126),
                    ),
                  ),
                  const SizedBox(height: 26),
                  FadeTransition(
                    opacity: _titleFade,
                    child: const Text(
                      'عافيتي',
                      style: TextStyle(
                        color: Colors.white,
                        fontSize: 40,
                        fontWeight: FontWeight.w800,
                        letterSpacing: -1.4,
                        height: 1.1,
                      ),
                    ),
                  ),
                  const SizedBox(height: 5),
                  FadeTransition(
                    opacity: _taglineFade,
                    child: const Text(
                      'صحتك تبدأ من هنا',
                      style: TextStyle(
                        color: Color(0xFFC8F3EB),
                        fontSize: 15,
                        fontWeight: FontWeight.w600,
                        letterSpacing: 0.3,
                      ),
                    ),
                  ),
                  const SizedBox(height: 16),
                  FadeTransition(
                    opacity: _taglineFade,
                    child: const SizedBox(
                      width: 220,
                      child: Text(
                        'طبيبك ودواؤك في رحلة واحدة، واضحة وسريعة.',
                        textAlign: TextAlign.center,
                        style: TextStyle(
                          color: Color(0xCCFFFFFF),
                          fontSize: 11.5,
                          height: 1.8,
                        ),
                      ),
                    ),
                  ),
                  const Spacer(flex: 3),
                  FadeTransition(
                    opacity: _footerFade,
                    child: Column(
                      children: [
                        AnimatedBuilder(
                          animation: _controller,
                          builder: (context, child) {
                            final progress = Curves.easeInOut.transform(
                              (_controller.value / 0.9)
                                  .clamp(0.0, 1.0)
                                  .toDouble(),
                            );
                            return ClipRRect(
                              borderRadius: BorderRadius.circular(99),
                              child: SizedBox(
                                width: 148,
                                height: 4,
                                child: Stack(
                                  children: [
                                    Container(color: Colors.white.withAlpha(36)),
                                    Align(
                                      alignment:
                                          AlignmentDirectional.centerStart,
                                      child: FractionallySizedBox(
                                        widthFactor: progress,
                                        heightFactor: 1,
                                        child: Container(
                                          decoration: const BoxDecoration(
                                            gradient: LinearGradient(
                                              colors: [
                                                Colors.white,
                                                Color(0xFF8DF5E5),
                                              ],
                                            ),
                                          ),
                                        ),
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                            );
                          },
                        ),
                        const SizedBox(height: 12),
                        const Text(
                          'نجهّز رحلتك…',
                          style: TextStyle(
                            color: Color(0xCCFFFFFF),
                            fontSize: 11,
                            fontWeight: FontWeight.w600,
                          ),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: 2),
                  FadeTransition(
                    opacity: _footerFade,
                    child: TextButton(
                      onPressed: _goNext,
                      style: TextButton.styleFrom(
                        foregroundColor: Colors.white.withAlpha(210),
                        padding: const EdgeInsets.symmetric(
                          horizontal: 18,
                          vertical: 8,
                        ),
                      ),
                      child: const Text(
                        'تخطي',
                        style: TextStyle(
                          fontSize: 11,
                          fontWeight: FontWeight.w700,
                        ),
                      ),
                    ),
                  ),
                ],
              ),
            ),
          ),
        ],
      ),
    );
  }
}

class _SplashBackdrop extends StatelessWidget {
  const _SplashBackdrop();

  @override
  Widget build(BuildContext context) {
    return const DecoratedBox(
      decoration: BoxDecoration(
        gradient: LinearGradient(
          begin: Alignment.topRight,
          end: Alignment.bottomLeft,
          colors: [
            Color(0xFF043E3B),
            AppColors.primaryDeep,
            Color(0xFF0A8F84),
          ],
          stops: [0, 0.48, 1],
        ),
      ),
    );
  }
}

class _GlowOrb extends StatelessWidget {
  const _GlowOrb({required this.size, required this.color});

  final double size;
  final Color color;

  @override
  Widget build(BuildContext context) {
    return Container(
      width: size,
      height: size,
      decoration: BoxDecoration(
        shape: BoxShape.circle,
        color: color,
      ),
    );
  }
}

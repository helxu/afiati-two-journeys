import 'package:flutter/material.dart';

import '../app_state.dart';
import '../theme.dart';
import '../widgets.dart';

/// تسجيل دخول/إنشاء حساب المريض. الحجز الحقيقي يتطلب جلسة.
class AuthScreen extends StatefulWidget {
  const AuthScreen({super.key, this.startInRegister = false});

  final bool startInRegister;

  @override
  State<AuthScreen> createState() => _AuthScreenState();
}

class _AuthScreenState extends State<AuthScreen> {
  final TextEditingController _nameController = TextEditingController();
  final TextEditingController _phoneController = TextEditingController();
  final TextEditingController _passwordController = TextEditingController();

  late bool _register = widget.startInRegister;
  bool _busy = false;
  bool _obscure = true;
  String? _error;

  @override
  void dispose() {
    _nameController.dispose();
    _phoneController.dispose();
    _passwordController.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    final state = AppScope.of(context);

    return Scaffold(
      appBar: AppBar(
        title: Text(_register ? 'إنشاء حساب' : 'تسجيل الدخول'),
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(20, 8, 20, 32),
          children: [
            Center(
              child: Container(
                width: 74,
                height: 74,
                decoration: BoxDecoration(
                  shape: BoxShape.circle,
                  color: AppColors.primarySoft,
                  border: Border.all(color: const Color(0xFFCCE9E0)),
                ),
                alignment: Alignment.center,
                child: const Icon(
                  Icons.person_outline_rounded,
                  color: AppColors.primary,
                  size: 36,
                ),
              ),
            ),
            const SizedBox(height: 14),
            Text(
              _register ? 'حساب جديد في عافيتي' : 'أهلاً بعودتك',
              textAlign: TextAlign.center,
              style: const TextStyle(
                fontSize: 21,
                fontWeight: FontWeight.w800,
              ),
            ),
            const SizedBox(height: 4),
            const Text(
              'سجّل الدخول لتأكيد حجزك ومتابعة حالته مع العيادة.',
              textAlign: TextAlign.center,
              style: TextStyle(
                color: AppColors.muted,
                fontSize: 11,
                height: 1.7,
              ),
            ),
            const SizedBox(height: 20),
            if (_register) ...[
              const FieldLabel(text: 'الاسم الكامل'),
              const SizedBox(height: 6),
              TextField(
                key: const Key('authNameField'),
                controller: _nameController,
                textInputAction: TextInputAction.next,
                decoration: const InputDecoration(
                  hintText: 'مثال: أحمد علي',
                ),
              ),
              const SizedBox(height: 13),
            ],
            const FieldLabel(text: 'رقم الهاتف'),
            const SizedBox(height: 6),
            TextField(
              key: const Key('authPhoneField'),
              controller: _phoneController,
              keyboardType: TextInputType.phone,
              textInputAction: TextInputAction.next,
              decoration: const InputDecoration(
                hintText: '7XXXXXXXX',
              ),
            ),
            const SizedBox(height: 13),
            const FieldLabel(text: 'كلمة المرور'),
            const SizedBox(height: 6),
            TextField(
              key: const Key('authPasswordField'),
              controller: _passwordController,
              obscureText: _obscure,
              textInputAction: TextInputAction.done,
              onSubmitted: (_) => _submit(state),
              decoration: InputDecoration(
                hintText: _register ? '8 أحرف على الأقل، حرف ورقم' : '••••••••',
                suffixIcon: IconButton(
                  tooltip: _obscure ? 'إظهار كلمة المرور' : 'إخفاء كلمة المرور',
                  onPressed: () => setState(() => _obscure = !_obscure),
                  icon: Icon(
                    _obscure
                        ? Icons.visibility_outlined
                        : Icons.visibility_off_outlined,
                  ),
                ),
              ),
            ),
            if (_error != null) ...[
              const SizedBox(height: 12),
              Container(
                padding: const EdgeInsets.all(11),
                decoration: BoxDecoration(
                  color: AppColors.dangerSoft,
                  borderRadius: BorderRadius.circular(12),
                  border: Border.all(color: const Color(0xFFFECACA)),
                ),
                child: Row(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    const Icon(
                      Icons.error_outline_rounded,
                      color: AppColors.danger,
                      size: 18,
                    ),
                    const SizedBox(width: 7),
                    Expanded(
                      child: Text(
                        _error!,
                        style: const TextStyle(
                          color: AppColors.danger,
                          fontSize: 11,
                          height: 1.6,
                          fontWeight: FontWeight.w600,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ],
            const SizedBox(height: 16),
            FilledButton(
              key: const Key('authSubmitButton'),
              onPressed: _busy ? null : () => _submit(state),
              child: _busy
                  ? const SizedBox(
                      width: 20,
                      height: 20,
                      child: CircularProgressIndicator(
                        strokeWidth: 2.2,
                        color: Colors.white,
                      ),
                    )
                  : Text(_register ? 'إنشاء الحساب' : 'دخول'),
            ),
            const SizedBox(height: 8),
            TextButton(
              onPressed: _busy
                  ? null
                  : () => setState(() {
                        _register = !_register;
                        _error = null;
                      }),
              child: Text(
                _register
                    ? 'لديك حساب بالفعل؟ تسجيل الدخول'
                    : 'ليس لديك حساب؟ أنشئ حساباً جديداً',
              ),
            ),
            const SizedBox(height: 8),
            const Text(
              'بياناتك تُستخدم لإدارة الحجز فقط. لا نشاركها مع جهات أخرى، ويمكنك طلب الحذف لاحقاً.',
              textAlign: TextAlign.center,
              style: TextStyle(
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

  Future<void> _submit(AppState state) async {
    if (_busy) return;

    final name = _nameController.text.trim();
    final phone = _phoneController.text.replaceAll(RegExp(r'\D'), '');
    final password = _passwordController.text;

    String? problem;
    if (_register && name.length < 2) {
      problem = 'اكتب اسمك الكامل.';
    } else if (phone.length < 7 || phone.length > 15) {
      problem = 'أدخل رقم هاتف صحيحاً.';
    } else if (password.length < 8) {
      problem = 'كلمة المرور يجب أن تكون 8 أحرف على الأقل.';
    } else if (_register &&
        (!RegExp(r'[A-Za-z\u0600-\u06FF]').hasMatch(password) ||
            !RegExp(r'\d').hasMatch(password))) {
      problem = 'كلمة المرور يجب أن تحتوي حرفاً ورقماً.';
    }

    if (problem != null) {
      setState(() => _error = problem);
      return;
    }

    setState(() {
      _busy = true;
      _error = null;
    });

    final ok = _register
        ? await state.register(name: name, phone: phone, password: password)
        : await state.login(phone: phone, password: password);

    if (!mounted) return;

    if (ok) {
      Navigator.of(context).pop(true);
      return;
    }

    setState(() {
      _busy = false;
      _error = state.authError ?? 'تعذر إكمال الطلب. أعد المحاولة.';
    });
  }
}

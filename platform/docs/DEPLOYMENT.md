# التشغيل والنشر

## خيارات التشغيل

| الخيار | مناسب لـ | ملاحظات |
| --- | --- | --- |
| تشغيل مباشر بـ Node | تطوير أو عرض على جهاز/هاتف | الأبسط |
| systemd | خادم Linux صغير | إعادة تشغيل تلقائية وسجلات |
| Docker Compose | عزل وتكرار النشر | يحتاج Docker |
| خلف Nginx/Caddy | HTTPS ونطاق | مطلوب لأي وصول غير محلي |

## المتطلبات

- Node.js **22.5+** (مُختبر على 24).
- ذاكرة كافية لهاتف/خادم صغير؛ لا تبعيات npm.
- منفذ محلي واحد، افتراضياً 9000.
- مساحة قابلة للكتابة لـ `server/data/`.

## 1. تشغيل مباشر

```bash
cd afiati_two_journeys/platform
npm run check
npm test
npm run reset          # للعرض فقط: ينشئ قاعدة جديدة
PORT=9000 HOST=127.0.0.1 npm start
```

فتح `http://127.0.0.1:9000`.

### باستخدام متغيرات بيئة

```bash
export NODE_ENV=production
export HOST=127.0.0.1
export PORT=9000
export DB_PATH=/srv/afiati/data/afiati.sqlite
export APP_TIMEZONE=Asia/Aden
export DEMO_MODE=false
export SEED_DEMO=false
export RATE_LIMIT_ENABLED=true
export TRUST_PROXY=false
export CORS_ORIGINS=https://health.example.com
node server/src/server.js
```

يقرأ المشروع `.env` من جذر `platform/` تلقائياً عند التشغيل، ولا يستبدل أي متغير موجود مسبقاً. يمكن تحديد ملف آخر عبر `AFIATI_ENV_FILE`. في systemd وCompose يُفضّل تمرير المتغيرات صراحةً كما في الأمثلة.

## 2. systemd

`/etc/systemd/system/afiati.service`:

```ini
[Unit]
Description=Afiati Platform
After=network.target

[Service]
Type=simple
User=afiati
Group=afiati
WorkingDirectory=/opt/afiati/platform
Environment=NODE_ENV=production
Environment=HOST=127.0.0.1
Environment=PORT=9000
Environment=DB_PATH=/var/lib/afiati/afiati.sqlite
Environment=APP_TIMEZONE=Asia/Aden
Environment=DEMO_MODE=false
Environment=SEED_DEMO=false
Environment=TRUST_PROXY=true
Environment=CORS_ORIGINS=https://health.example.com
ExecStart=/usr/bin/node server/src/server.js
Restart=on-failure
RestartSec=3
NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/afiati
LimitNOFILE=4096

[Install]
WantedBy=multi-user.target
```

```bash
sudo useradd --system --home /opt/afiati --shell /usr/sbin/nologin afiati
sudo mkdir -p /opt/afiati /var/lib/afiati
sudo chown -R afiati:afiati /opt/afiati /var/lib/afiati
# انسخ المشروع إلى /opt/afiati/platform
sudo systemctl daemon-reload
sudo systemctl enable --now afiati
sudo systemctl status afiati
journalctl -u afiati -f
```

`TRUST_PROXY=true` فقط لأن الخادم خلف Nginx محلي. إن كان الوصول مباشراً اجعله `false`.

## 3. Docker Compose

```bash
cd afiati_two_journeys/platform
docker compose build
docker compose up -d
docker compose logs -f afiati
curl -sS http://127.0.0.1:9000/api/health
```

- المنفذ مرتبط بـ `127.0.0.1` على المضيف فقط.
- البيانات في volume اسمه `afiati_data`.
- الحاوية read-only مع `/tmp` مؤقت و`no-new-privileges`.
- للتحديث: `docker compose build && docker compose up -d`.
- للإيقاف مع الاحتفاظ بالبيانات: `docker compose down`.
- لحذف البيانات أيضاً: `docker compose down -v` (**متلف**).

إعادة زرع بيانات العرض داخل الحاوية:

```bash
docker compose exec afiati node scripts/reset-demo.js
```

نسخة احتياطية من الحاوية:

```bash
docker compose exec afiati node scripts/backup.js
docker compose cp afiati:/app/server/data/backups ./backups
```

## 4. HTTPS خلف Nginx

لا تعرض Node مباشرة للإنترنت. استخدم Nginx أو Caddy مع شهادة.

```nginx
server {
    listen 443 ssl http2;
    server_name health.example.com;

    ssl_certificate     /etc/letsencrypt/live/health.example.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/health.example.com/privkey.pem;
    ssl_protocols TLSv1.2 TLSv1.3;

    client_max_body_size 1m;

    add_header X-Content-Type-Options nosniff always;
    add_header Referrer-Policy no-referrer always;

    location / {
        proxy_pass http://127.0.0.1:9000;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto https;
        proxy_read_timeout 30s;
    }
}

server {
    listen 80;
    server_name health.example.com;
    return 301 https://$host$request_uri;
}
```

مع هذا الإعداد:

```text
HOST=127.0.0.1
TRUST_PROXY=true
CORS_ORIGINS=https://health.example.com
NODE_ENV=production
```

- `TRUST_PROXY=true` ضروري ليقرأ الخادم IP الحقيقي من `X-Forwarded-For`.
- لا تفعّله إن كان المنفذ 9000 مكشوفاً مباشرة.
- `CSP` الحالي يمنع أي مصدر خارجي؛ لا تضف CDN.
- HSTS يفعّله الخادم عند `NODE_ENV=production`، لكن لا ترسله قبل التأكد من HTTPS.

## النسخ الاحتياطي

SQLite في وضع WAL. السكربت يوقف checkpoint ثم ينسخ الملف:

```bash
npm run backup
# server/data/backups/afiati-2026-12-02T21-00-00-000Z.sqlite
```

جدولة يومية:

```cron
15 2 * * * cd /opt/afiati/platform && /usr/bin/node scripts/backup.js >> /var/log/afiati-backup.log 2>&1
```

احتفظ بالنسخ خارج الخادم. اختبر الاستعادة دورياً. لا تنسخ ملف `.sqlite` أثناء الكتابة يدوياً؛ استخدم السكربت أو `sqlite3 .backup`.

### الاستعادة

```bash
sudo systemctl stop afiati
cp /path/to/afiati-YYYY.sqlite /var/lib/afiati/afiati.sqlite
rm -f /var/lib/afiati/afiati.sqlite-wal /var/lib/afiati/afiati.sqlite-shm
sudo chown afiati:afiati /var/lib/afiati/afiati.sqlite
sudo systemctl start afiati
curl -sS http://127.0.0.1:9000/api/health
```

## الترقية

1. خذ نسخة احتياطية.
2. أوقف الخدمة.
3. استبدل الملفات (لا تحذف `server/data`).
4. `npm run check` و`npm test` على نسخة الاختبار.
5. شغّل الخدمة.
6. تحقق من `/api/health` ولوحة الدخول.

المخطط `schema.sql` يستخدم `CREATE TABLE IF NOT EXISTS`، وهذا مناسب للعرض وليس بديلاً عن migrations. أي تغيير لاحق في الأعمدة يحتاج migration صريحاً.

## المراقبة

- سجل JSON لكل طلب مع `requestId` و`status` و`durationMs` و`ip`.
- `/api/health` للفحص.
- راقب: معدل 5xx، 429، فشل الدخول، نمو قاعدة البيانات، مساحة القرص، ونقص المخزون.
- لا تسجل رؤوس `Authorization` أو أجسام الطلبات الحساسة.

## الأداء

- SQLite + خادم واحد: مناسب لعرض وعشرات المستخدمين المتزامنين الخفيفين.
- WAL يسمح بقراءات متوازية، لكن الكتابة متسلسلة.
- كل حجز/طلب في معاملة `BEGIN IMMEDIATE` قصيرة.
- لا تضف `--watch` في الإنتاج.
- لا تشغّل نسختين على نفس ملف SQLite.
- عند الحاجة للتوسع: PostgreSQL، تجمع اتصالات، Redis للجلسات والحدود، وتقسيم المهام.

## استكشاف الأخطاء

| العرض | السبب المحتمل | الحل |
| --- | --- | --- |
| `EADDRINUSE` | منفذ مستخدم | غيّر `PORT` أو أوقف العملية |
| `SQLITE_CANTOPEN` | صلاحيات/مسار | تحقق من مالك `server/data` |
| `SQLITE_BUSY` | كتابة متزامنة طويلة | لا تشغّل نسخاً متعددة؛ راجع المعاملات |
| 401 بعد الدخول | توكن منتهٍ/جلسة ملغاة | سجّل الدخول من جديد |
| 403 للمزوّد | المنشأة `pending/rejected/suspended` | راجع الإدارة أو أعد إرسال الطلب |
| الواجهة بيضاء | خطأ JS أو CSP | افتح Console، تحقق من تحميل `app.js` والخطوط |
| الخطوط لا تظهر | `font/ttf` أو مسار | تحقق من `/fonts/cairo-400.ttf` |
| 429 | حد المعدل | انتظر `Retry-After` أو عدّل الإعداد |

## قائمة ما قبل الإنتاج

- [ ] HTTPS ونطاق وشهادة صالحة.
- [ ] `DEMO_MODE=false` و`SEED_DEMO=false` وحسابات العرض محذوفة.
- [ ] كلمات مرور قوية وفريدة، وMFA للمديرين.
- [ ] نسخ احتياطي مجدول ومختبر الاستعادة.
- [ ] `TRUST_PROXY` و`CORS_ORIGINS` مضبوطان بدقة.
- [ ] مراقبة وتنبيهات وسجلات مركزية.
- [ ] مراجعة `SECURITY.md` كاملة.
- [ ] اختبار متصفح واختبار حمل.
- [ ] خطة خصوصية واحتفاظ وحذف.
- [ ] عدم استخدام بيانات مرضى حقيقية قبل استكمال المتطلبات القانونية والأمنية.

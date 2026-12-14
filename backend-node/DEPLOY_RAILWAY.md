# Railway'ga joylash (Node backend)

## 1. Servis
1. Railway → **New Project → Deploy from GitHub repo** → shu repo.
2. Servis sozlamalari → **Root Directory**: `backend-node`. `railway.json` va `Dockerfile` avtomatik olinadi, health check `/health`.
3. **New → Database → PostgreSQL** qo'shing.

## 2. Variables (servisda)

| O'zgaruvchi | Qiymat |
| --- | --- |
| `DATABASE_URL` | `${{Postgres.DATABASE_URL}}` (Railway reference) |
| `ENVIRONMENT` | `production` |
| `SECRET_KEY` | uzun tasodifiy qator: `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"` |
| `CORS_ORIGINS` | `https://educomfort.uz,https://www.educomfort.uz` (frontend domen(lar)i) |
| `FRONTEND_URL` | `https://educomfort.uz` |
| `GEMINI_API_KEY` | Google AI Studio kaliti (AI tutor/yordamchi uchun) |
| `GEMINI_MODEL` | `gemini-flash-latest` |
| `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PASSWORD` | platforma egasi (bo'sh bazada birinchi ishga tushishda yaratiladi) |
| `MEDIA_ROOT` | `uploads` |

`PORT`ni Railway o'zi beradi — qo'lda yozmang.
Ixtiyoriy: `SMTP_*`, `ESKIZ_*`, `TELEGRAM_*`, `CLICK_*`, `UZUM_*`, `GOOGLE_CLIENT_ID`, `AWS_*`.

### Telegram bot (ota-onalar uchun)
Token bo'lmasa bot **o'chiq** turadi: davomat va to'lov xabarlari, cheklar, Telegram orqali kirish ishlamaydi.
Server logida buni `Telegram bot is OFF: TELEGRAM_BOT_TOKEN is not set` deb yozadi.

1. @BotFather → `/newbot` (yoki `/mybots` → bot → **API Token**) — tokenni nusxalang.
2. Railway → servis → **Variables** → `TELEGRAM_BOT_TOKEN` = token. Boshqasi shart emas: server ishga tushganda
   webhook'ni Railway domeniga (`RAILWAY_PUBLIC_DOMAIN`) o'zi ulaydi, bot nomini Telegram'dan oladi.
3. Servisda public domen bo'lishi kerak: Settings → Networking → **Generate Domain** (bor bo'lsa — tegmang).
4. Bot kodi GitHub'dagi `main` branchida bo'lishi kerak — Railway shu yerdan deploy qiladi.

Tekshirish:
- `https://<domen>/auth/telegram/config` → `{"enabled":true}`
- Deploy logida `Telegram bot @... is ready`, taxminan 1,5 daqiqadan keyin `Telegram bot: webhook OK`.
- Logda `Telegram bot is OFF`, `NOT connected` yoki `cannot deliver updates` chiqsa — sababi va nima qilish shu qatorning o'zida yozilgan.

Bot adminlari: `TELEGRAM_ADMIN_IDS` (standart: `6148632963,6644238666`); botda yashirin `/addadmin <id>` bilan yana qo'shiladi.

**O'z kompyuteringizda sinash:** @BotFather'da alohida *test* bot oching va uning tokenini `backend-node/.env` ga yozing —
server Telegram'dan xabarlarni o'zi so'rab turadi (polling). Jonli bot tokenini lokalda ishlatmang: u Railway'dagi webhook bilan to'qnashadi.
Tokensiz tekshirish: `npm run test:bot` (butun botni soxta Telegram bilan sinaydi).

## 3. Yuklangan fayllar
Railway diski har deployda tozalanadi. Ikki yo'l:
- **Volume**: servis → Settings → Volumes → mount path `/app/uploads`. Server fayllarni o'zi `/uploads/...` da beradi.
- yoki **S3**: `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET_NAME`, `AWS_S3_REGION`.

## 4. Baza
Server har ishga tushganda jadvallarni o'zi yaratadi/to'ldiradi (`ensureSchema`) — migratsiya buyrug'i kerak emas.
Local SQLite (`backend-node/educomfort.db`)dagi ma'lumotlar Postgres'ga **o'zi o'tmaydi**; production bo'sh bazadan boshlanadi.

## 5. Frontend
Vercel'da `VITE_API_URL` = Railway servis domeni (yoki `https://api.educomfort.uz`, agar custom domain ulansa: servis → Settings → Networking → Custom Domain, DNS'da CNAME).

## 6. Tekshirish
- `https://<domen>/health` → `{"status":"healthy",...,"environment":"production"}`
- `npm run test:smoke -- https://<domen> <owner-email> <parol>` — 77 ta end-to-end tekshiruv (o'z test muassasasini yaratadi).

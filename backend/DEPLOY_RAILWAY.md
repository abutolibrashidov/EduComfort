# Railway'ga joylash

Backend `backend/Dockerfile` bilan quriladi. Konteyner ishga tushganda avval `alembic upgrade head` (bazani yangilaydi), keyin API'ni ishga tushiradi. Railway `/health` orqali server tirikligini tekshiradi (`railway.json`).

## 1. Servis yaratish

1. Railway → **New Project** → **Deploy from GitHub repo** → shu repo.
2. Servis sozlamalari → **Root Directory**: `backend`. `railway.json` va `Dockerfile` shu yerdan o'qiladi.
3. **Variables** bo'limiga quyidagilarni kiriting.

## 2. O'zgaruvchilar

| Nomi | Qiymat |
| --- | --- |
| `DATABASE_URL` | Neon (yoki Railway Postgres) ulanish manzili |
| `SECRET_KEY` | Hozirgi prod qiymati. O'zgarsa hamma qayta kirishi kerak bo'ladi |
| `ENVIRONMENT` | `production` |
| `CORS_ORIGINS` | Frontend manzillari, vergul bilan: `https://educomfort.uz,https://www.educomfort.uz` |
| `SUPER_ADMIN_EMAIL`, `SUPER_ADMIN_PHONE`, `SUPER_ADMIN_PASSWORD` | Platforma egasi |
| `ESKIZ_EMAIL`, `ESKIZ_PASSWORD` | SMS. Bo'lmasa SMS yuborilmaydi |
| `REQUIRE_PHONE_VERIFICATION` | `true` — ro'yxatdan o'tishda SMS kod so'raladi (Eskiz kerak) |
| `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_S3_BUCKET_NAME`, `AWS_S3_REGION` | Fayllar uchun. Railway diski qayta ishga tushganda tozalanadi, shuning uchun prod'da S3 kerak |
| `GOOGLE_CLIENT_ID`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET`, `OPENAI_API_KEY`, `SENTRY_DSN` | Ixtiyoriy |

`PORT` ni Railway o'zi beradi.

### Redis (ixtiyoriy)

`REDIS_URL` bo'lmasa kitoblarni qayta ishlash va kunlik to'lov ishlari (eslatma SMS, muddati o'tganlarni bloklash) API ichida bajariladi. Bu holatda bitta nusxa (replica) ishlating. Ko'p nusxa kerak bo'lsa: Railway'da Redis qo'shing, `REDIS_URL` ni bering va alohida Celery worker + beat servislarini ishga tushiring:

```
celery -A app.core.celery_app worker -Q default,text_extraction,ocr,billing,gamification
celery -A app.core.celery_app beat
```

## 3. Domen va frontend

1. Servis → **Settings → Networking → Custom Domain**: `api.educomfort.uz`, so'ng DNS'ga Railway ko'rsatgan CNAME yozuvini qo'shing.
2. Frontend (`frontend/.env.production`) allaqachon `VITE_API_URL=https://api.educomfort.uz` ga qaraydi. Boshqa manzil ishlatilsa, Vercel'da `VITE_API_URL` ni o'zgartirib, qayta deploy qiling.

## 4. Tekshirish

```
curl https://api.educomfort.uz/health
curl https://api.educomfort.uz/auth/config
```

Prod'da Swagger (`/docs`) xavfsizlik uchun yopiq. Lokal: `http://localhost:8000/docs`.

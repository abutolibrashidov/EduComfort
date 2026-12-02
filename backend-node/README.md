# EduComfort API — Node.js (Express)

Python/FastAPI backendning (`../backend`) to'liq o'rnini bosuvchi Express versiyasi.

- **Xuddi shu API**: frontend chaqiradigan barcha yo'llar, so'rov/javob formatlari va xato matnlari (`{"detail": ...}`) saqlangan — frontendni o'zgartirish shart emas.
- **Xuddi shu ma'lumotlar bazasi**: jadvallar, ustunlar, enum qiymatlari, sana formatlari SQLAlchemy bilan bir xil. Mavjud PostgreSQL (yoki SQLite) bazaga to'g'ridan-to'g'ri ulanadi, ma'lumot ko'chirish kerak emas. Bcrypt parollar va JWT tokenlar ham mos (bir xil `SECRET_KEY` bilan foydalanuvchilar qayta kirishi shart emas).
- **Celery/Redis shart emas**: fon vazifalari (kitob qayta ishlash, AI) va rejali ishlar (to'lov eslatmalari, bloklash) server ichida ishlaydi. Redis faqat bir nechta server nusxasi ishlatilganda kerak.

## Ishga tushirish

```bash
cd backend-node
npm install
cp .env.example .env      # DATABASE_URL, SECRET_KEY va boshqalarni to'ldiring
npm run dev               # http://localhost:8000
```

Frontend `.env`dagi `VITE_API_URL=http://localhost:8000` o'zgarmaydi.

Server har safar ishga tushganda bazani tekshiradi: yetishmayotgan jadval va ustunlarni yaratadi, platforma egasini (`SUPER_ADMIN_*`) qo'shadi, eski o'quvchi/o'qituvchilarga kirish kodlarini beradi. Buni alohida bajarish ham mumkin: `npm run db:init`.

### Python backenddan o'tish

1. `../backend/.env`dagi `DATABASE_URL` va **`SECRET_KEY`** ni shu yerdagi `.env`ga ko'chiring.
2. Avval yuklangan fayllar uchun: `MEDIA_ROOT=../backend/uploads` (yoki `uploads` papkasini ko'chiring).
3. Python serverni to'xtatib, `npm start` bilan Node serverni xuddi shu portda ishga tushiring.
4. Celery worker/beat endi kerak emas.

Ikkala backend bir vaqtda bitta bazada ishlay oladi (sinov bosqichida foydali).

## Buyruqlar

| Buyruq | Vazifasi |
| --- | --- |
| `npm start` / `npm run dev` | Server (dev — fayl o'zgarsa qayta yuklanadi) |
| `npm run db:init` | Sxema, platforma egasi, kirish kodlari |
| `npm run job -- <nom>` | Rejali ishni hozir bajarish: `subscription-reminders`, `subscription-blocking`, `student-billing`, `leaderboard-close`, `teacher-rating-cycle` |
| `npm run telegram:webhook -- https://api.domen.uz` | Telegram botni shu serverga ulash |
| `npm run test:smoke -- http://localhost:8000 [owner-email] [parol]` | 77 ta tekshiruvli end-to-end test (o'z muassasasini yaratadi) |

## Rejali ishlar (Asia/Tashkent)

| Vaqt | Ish |
| --- | --- |
| 09:00 | Ertaga obuna to'lovi bo'lgan muassasalarga SMS |
| 09:05 | Muddati o'tgan obunalarni bloklash |
| 10:00 | Oyning 1/3/5-kunlari ota-onalarga to'lov eslatmasi (Telegram → SMS), 10-kuni to'lamaganlarni bloklash |
| 00:10 | Muddati tugagan reyting taxtalarini yopish |
| Dushanba 00:00 | O'qituvchilar reytingi tsikli (14 kunda bir marta mukofot) |

## Tuzilishi

```
src/
  server.js          ishga tushirish (sxema, seed, rejali ishlar)
  app.js             Express: CORS, helmet, rate limit, xatolar (FastAPI formatida)
  config.js          .env sozlamalari
  db/                Knex (PostgreSQL + SQLite), satr konvertatsiyasi, sxema
  middleware/        JWT autentifikatsiya, rate limit
  lib/               xatolar, ruxsatlar, xavfsizlik, fayl saqlash (lokal/S3)
  services/          biznes mantiq: foydalanuvchilar, to'lovlar, SMS, Google, Telegram, AI, kitoblar
  routes/            har bir API moduli (auth, admin/users, groups, exams, ...)
  jobs/              rejali ishlar
db/
  schema.*.sql       SQLAlchemy modellaridan generatsiya qilingan DDL
  columns.json       ustun turlari va default qiymatlar
  enums.json         enum nomi ↔ qiymat
  dump_*.py          modellar o'zgarsa qayta generatsiya (backend papkasida):
                       venv/Scripts/python ../backend-node/db/dump_schema.py ../backend-node/db
                       venv/Scripts/python ../backend-node/db/dump_enums.py ../backend-node/db/enums.json
```

## Python versiyadan farqlar

Javob formatlari bir xil; quyidagi nosozliklar tuzatildi:

- Registratsiya (muassasa + filiallar + maktab o'quv yili/sinflar/choraklar + egasi) bitta tranzaksiyada.
- Telefon raqamlari bitta formatda saqlanadi (`+998XXXXXXXXX`), qidiruvda har qanday yozilishi topiladi.
- O'chirilgan akkauntning telefoni PostgreSQL'dagi `VARCHAR(20)` chegarasiga sig'adi (Python versiyada Postgres'da o'chirish 500 qaytarardi).
- `/auth/me/children` (ota-ona paneli) — Python'da mavjud bo'lmagan ustun tufayli ishlamasdi.
- Kitob o'quvchi (`/book-reader`) — Python'da "Master book not found" qaytarardi.
- Interaktiv ish daftari yaratish — Python'da mavjud bo'lmagan ustun tufayli xato berardi.
- Obuna billing cron'i — Python'da mavjud bo'lmagan funksiyani chaqirardi.
- Imtihonlar ro'yxatida o'quvchi faqat o'z guruhi (yoki umumiy) imtihonlarini ko'radi.
- `/chat/conversations`, `/admin/approve/:id`, `/ielts/.../listening-answer`, `/ielts/.../finish` qo'shildi; learning-engine endpointlari to'liq ishlaydi (Python'da 501 edi).
- Sertifikatlar PNG o'rniga SVG (native kutubxonasiz).
- Vaqtlar UTC belgisi bilan qaytadi (`...Z`).

Ko'chirilmagan: skanerlangan PDF/rasm kitoblar uchun OCR (tesseract). Bunday fayllar uchun ish `failed` holatiga tushadi va sababi yoziladi; matnli PDF/DOCX to'liq ishlaydi.

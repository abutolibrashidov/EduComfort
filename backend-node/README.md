# EduComfort API — Node.js (Express)

EduComfort'ning yagona backendi. Avval Python/FastAPI'da yozilgan edi; to'liq shu Express versiyaga ko'chirildi
(API yo'llari, `{"detail": ...}` xato formati, baza sxemasi, bcrypt parollar va JWT tokenlar o'shandagidek).

- **Fon vazifalari server ichida**: kitob qayta ishlash, AI va rejali ishlar (to'lov eslatmalari, bloklash). Redis faqat bir nechta server nusxasi ishlatilganda kerak.
- **Sessiyalar**: kirishda 60 daqiqalik access token va 30 kunlik refresh token beriladi (`/auth/refresh` har safar yangisini beradi, eskisini qayta ishlatish butun sessiyani yopadi). Kirishlar, parol o'zgarishlari va impersonatsiya audit jurnaliga yoziladi (`/admin/audit-logs`).

## Ishga tushirish

```bash
cd backend-node
npm install
cp .env.example .env      # DATABASE_URL, SECRET_KEY va boshqalarni to'ldiring
npm run dev               # http://localhost:8000
```

Frontend `.env`dagi `VITE_API_URL=http://localhost:8000` o'zgarmaydi.

Server har safar ishga tushganda bazani tekshiradi: yetishmayotgan jadval va ustunlarni yaratadi, platforma egasini (`SUPER_ADMIN_*`) yaratadi yoki shu qiymatlarga moslaydi, eski o'quvchi/o'qituvchilarga kirish kodlarini beradi. Buni alohida bajarish ham mumkin: `npm run db:init`.

Lokal ma'lumotlar shu papkada (gitga kirmaydi): `educomfort.db`, `uploads/`, `backups/`.
Lokal bazani test akkauntlari bilan noldan yaratish: `node scripts/reset-local-db.js` (avval zaxira nusxa oladi).

## Buyruqlar

| Buyruq | Vazifasi |
| --- | --- |
| `npm start` / `npm run dev` | Server (dev — fayl o'zgarsa qayta yuklanadi) |
| `npm run db:init` | Sxema, platforma egasi, kirish kodlari |
| `npm run job -- <nom>` | Rejali ishni hozir bajarish: `subscription-reminders`, `subscription-blocking`, `student-billing`, `leaderboard-close`, `teacher-rating-cycle` |
| `npm run telegram:webhook -- https://api.domen.uz` | Telegram botni shu serverga ulash |
| `npm run test:smoke -- http://localhost:8000 [owner-email] [parol]` | 77 ta tekshiruvli end-to-end test (o'z muassasasini yaratadi) |
| `npm run test:bot` | Telegram botni soxta Telegram bilan boshidan oxirigacha sinash (haqiqiy token kerak emas; polling va webhook) |
| `node test/features.mjs http://localhost:8000 [owner-email] [parol]` | Qo'shimcha end-to-end tekshiruvlar (filiallar, kitoblar, AI, ...) |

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
  schema.*.sql       jadvallar (PostgreSQL va SQLite uchun) — yangi jadval/ustun shu ikkala faylga yoziladi
  columns.json       ustun turlari va default qiymatlar (yangi ustun shu yerga ham qo'shiladi)
  enums.json         enum nomi ↔ qiymat
  indexes.sql        qo'shimcha indekslar
```

## Python versiyadan farqlar (tarix)

Javob formatlari bir xil; ko'chirishda quyidagi nosozliklar tuzatildi:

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

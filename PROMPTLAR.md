# EduComfort — Backend va Dizayn uchun promptlar

Bu fayldagi promptlarni Claude Code (yoki boshqa AI kod agenti) ga **to'liq nusxalab** bering.
Har bir prompt alohida ishlatiladi. Loyiha ildizi: `EduComfort/`.

---

## 0. Loyiha qisqacha (har bir promptdan oldin kontekst sifatida qo'shsa bo'ladi)

```
EduComfort — o'quv markazlari va maktablar uchun multi-tenant LMS + CRM.
Monorepo:
  backend/       FastAPI + SQLAlchemy 2 + Alembic (Python 3.12) — HOZIRGI ishlaydigan API
  backend-node/  Express + Knex — FastAPI'ning "drop-in" o'rnini bosuvchisi (YARIM TAYYOR:
                 config, db, middleware, lib bor; server.js, routes/, services/ hali yo'q)
  frontend/      React 19 + Vite 7 + antd 6 + framer-motion + i18next (uz 2026-lotin, uz-Cyrl, ru, en)
Rollar: platform_owner, platform_admin, super_admin (markaz/maktab egasi), admin,
  institution_admin, school_owner/principal/registrar, teacher, school_teacher, student, parent, staff.
Tenant = Institution (CENTER yoki SCHOOL). Har bir user institution_id bilan bog'langan.
Auth: JWT (HS256) localStorage'da `sp_token`, user `sp_user`. Login: telefon/email + parol,
  o'quvchi/o'qituvchi uchun kod bilan kirish (/auth/login-code), Google, Telegram.
DB: lokalda SQLite (backend/educomfort.db), prodda PostgreSQL (Neon).
```

---

## 1. BACKEND PROMPT — backend-node (Express) ni FastAPI bilan to'liq tenglashtirish

```
Sen senior Node.js backend muhandisisan. EduComfort monoreposida ishlaysan.

MAQSAD
backend-node/ dagi Express + Knex API'ni backend/ dagi FastAPI bilan 100% mos (bir xil URL,
bir xil request/response JSON, bir xil status kodlar, bir xil DB) qilib tugatish. Frontend
(frontend/src) hech qanday o'zgarishsiz yangi backendga ulana olishi shart.

AVVAL O'QI (kod yozishdan oldin)
1. backend/app/main.py — barcha include_router'lar va prefikslar ro'yxati.
2. backend/app/**/routers/*.py — har bir endpoint: method, path, query/body, javob shakli.
3. backend-node/src/{config.js, db/index.js, db/schema.js, lib/*, middleware/*} — mavjud poydevor.
   db/index.js allaqachon SQLAlchemy defaultlari, boolean/JSON/enum konvertatsiyasini qiladi —
   undan foydalan, uni chetlab o'tma.
4. frontend/src/api/*.js va frontend/src/services/*.js — frontend aslida qaysi endpointlarni chaqiradi.

ISH TARTIBI
1. backend/app/main.py asosida `docs/ENDPOINTS.md` jadvalini yarat: modul | method | path |
   auth/rol | FastAPI fayli | frontend qayerda ishlatadi. Ishlatilmaydigan endpointlarni belgila.
2. backend-node/src/server.js: helmet, cors (settings.CORS_ORIGINS), json limit 10mb, morgan,
   express-rate-limit (global 200/min), /uploads static, markaziy error handler
   ({ detail } formatida — FastAPI bilan bir xil), /health endpoint.
3. Routerlarni modul bo'yicha yoz, shu tartibda (har biri alohida commit):
   a) auth   b) institutions/users/admin   c) branches, groups, enrollments
   d) school: academic_years, grade_levels, school_classes, timetables
   e) payments, monthly_fees, billing, expenses, teacher payments
   f) attendance, gradebook, exams, workbooks   g) messaging_v2, announcements, feed
   h) platform/*, public/*, waitlist   i) qolganlari (books, ielts, online-course, AI) — oxirida.
4. Har bir modul uchun node:test + supertest bilan testlar (test/<modul>.test.js):
   muvaffaqiyatli holat, 401/403 (rol va tenant izolyatsiyasi), 400 validatsiya, 404.
5. TENANT IZOLYATSIYASI — eng muhim qoida: platform rollaridan tashqari har bir so'rov
   faqat req.user.institution_id ma'lumotlarini ko'rsin/o'zgartirsin. Client yuborgan
   institution_id ga hech qachon ishonma.

AUTH MODULI — ANIQ SHARTNOMA (FastAPI backend/app/core/routers/auth.py bilan bir xil)
- POST /auth/login {login, password} → {access_token, token_type, user}. login = email yoki
  telefon har qanday formatda ("90 123 45 67", "998901234567", "+998 (90) 123-45-67").
  Xato: 401 "Invalid credentials", 403 "Account is inactive". Limit 30/min/IP.
- POST /auth/login-code {code} → shu javob. Limit 60/min (butun sinf bitta IP'dan kiradi).
- POST /auth/register/check {phone_number?, email?} → {phone?: "available"|"taken"|"invalid",
  email?: ...}. Limit 20/min.
- POST /auth/register — FAQAT role ∈ {student, super_admin}, boshqasi 403.
  Body: full_name, phone_number, email?, password (min 8, max 128), google_token?,
  role, institution_name, institution_type (CENTER|SCHOOL), region, branch_count (1..20).
  * Telefon "+998XXXXXXXXX" ga normallashtiriladi, noto'g'ri bo'lsa 400 "Invalid phone number".
  * Email kichik harfga o'tkaziladi; noto'g'ri bo'lsa 400 "Invalid email address".
  * Band bo'lsa 400 "Phone number already registered" / "Email already registered".
  * super_admin uchun BITTA TRANZAKSIYADA: institution (address=region, contact_phone,
    contact_email, unikal subdomain), branch_count ta filial ("Asosiy filial", "2-filial"...),
    SCHOOL bo'lsa: joriy o'quv yili (sentabrdan boshlanadi), "1-sinf".."11-sinf",
    4 ta chorak (1-chorak aktiv), keyin user. Xato bo'lsa hammasi rollback — yetim
    institution qolmasin.
  * student uchun 6 belgili unikal student_token.
  * 201 → {message, access_token, token_type, user} (login bilan bir xil user shakli).
  * Limit 5/min/IP.
- POST /auth/forgot-password, /auth/reset-password (purpose="reset" li token, parol hash
  fingerprinti bilan bir martalik), /auth/google, /auth/telegram/*, /auth/me,
  /auth/me/children, /auth/register-parent, /auth/impersonate/{id} — FastAPI'dagidek.
- JWT payload: sub, user_id, role, institution_id, branch_id, is_super_admin,
  is_platform_admin, exp. Parol hash: bcrypt (passlib bilan mos — mavjud hashlar ishlashi shart).

YANGI YAXSHILANISHLAR (FastAPI'da ham qo'sh, ikkala backend bir xil bo'lsin)
- Refresh token: POST /auth/refresh {refresh} → yangi access_token. Refresh token DB'da
  (jadval refresh_tokens: id, user_id, token_hash, expires_at, revoked_at, user_agent, ip),
  rotation bilan; logout'da revoke. Access token 60 daqiqa, refresh 30 kun.
  frontend/src/api/auth.js dagi refreshToken() va axiosClient 401 interceptori bilan ulash.
- Telefonni SMS-kod bilan tasdiqlash (Eskiz, settings.ESKIZ_*): POST /auth/phone/send-code,
  POST /auth/phone/verify. Kod 6 xonali, 5 daqiqa, 5 urinish, Redis yoki DB'da hash holida.
  Ro'yxatdan o'tishda ixtiyoriy flag bilan yoqiladi (REQUIRE_PHONE_VERIFICATION=false default).
- Audit log: login, register, parol o'zgarishi, impersonate → audit_logs jadvali.

QOIDALAR
- DB sxemasini o'zgartirsang: backend/alembic/versions ga Alembic migratsiya + backend-node/db
  dump'larni (dump_schema.py) yangila. Ikkala backend bir DB bilan ishlaydi.
- Har bir yangi endpoint uchun test. `npm test` va backend `pytest` yashil bo'lishi shart.
- Sirlarni kodga yozma; .env.example ni yangila.
- Har bir modul tugagach: nima qilinganini, qolgan farqlarni docs/ENDPOINTS.md da belgila.

TUGADI DEGANI: frontend `VITE_API_URL` ni backend-node'ga qaratganda login, markaz
ro'yxatdan o'tishi, admin paneli (users, groups, payments), o'qituvchi davomati va o'quvchi
paneli xatosiz ishlaydi; barcha testlar o'tadi.
```

---

## 2. DIZAYN PROMPT (A) — butun ilova uchun yagona dizayn tizimi

```
Sen senior product designer + frontend muhandisisan. EduComfort (frontend/) ilovasining
dizaynini yagona tizimga keltirasan.

HOZIRGI HOLAT
- Public sahifalar (landing, login, ro'yxatdan o'tish, legal) frontend/src/styles/tokens.css
  tokenlari bilan chiroyli va bir xil: brend #0061f2 → #3b82f6 → #7c3aed gradient,
  16px radiuslar, yumshoq ko'k soyalar, framer-motion animatsiyalar, light/dark.
- Panellar (layouts/AdminLayout, TeacherLayout, StudentLayout, StaffLayout,
  PlatformOwnerLayout va pages/*) — antd 6 default ko'rinishida, public qism bilan
  bog'lanmagan. Natijada foydalanuvchi kirgach "boshqa ilovaga" tushgandek bo'ladi.

VAZIFA
1. tokens.css dagi rang/radius/soya/shrift tokenlarini antd ConfigProvider theme'iga
   ko'chir (frontend/src/theme/index.js): colorPrimary, borderRadius, fontFamily,
   controlHeight, Card/Table/Menu/Button/Input komponent tokenlari. Dark mode antd
   darkAlgorithm + bizning tokenlar bilan.
2. Panel layoutlari uchun bitta umumiy `AppShell` komponent:
   - Chapda yig'iladigan sidebar (ikonka + matn, aktiv punkt gradient chiziq bilan),
     mobilda pastki navigatsiya (StudentBottomNav namunasi).
   - Tepada: sahifa nomi, qidiruv (Ctrl+K), til, tema, bildirishnomalar, profil menyusi.
   - Institution logosi va nomi (BrandingContext) sidebar tepasida.
   Hamma 5 ta layoutni shu shell'ga o'tkaz; menyu punktlari rol bo'yicha config'dan kelsin.
3. Dashboard sahifalari (admin/Dashboard, teachers/TeacherDashboard,
   students/CenterStudentDashboard, SchoolStudentDashboard, platform/PlatformDashboard):
   - Tepada 4 ta KPI kartochka (qiymat, o'zgarish %, mini sparkline).
   - Keyin "Bugun" bloki: bugungi darslar/davomat/to'lov muddatlari.
   - Bo'sh holatlar (empty state) — illustratsiya + bitta aniq harakat tugmasi.
   - Skeleton loaderlar (spinner o'rniga).
4. Jadvallar (Users, Groups, Payments, Sinflar...): bitta `DataTable` — qidiruv, filtrlar,
   ustun sozlash, CSV eksport, mobilda kartochka ko'rinishi.
5. Formalar: public'dagi TextField/PhoneField/PasswordField uslubini panel modallariga ham
   qo'lla (floating label, inline xato, yashil check).
6. Accessibility: kontrast WCAG AA, fokus halqasi, klaviatura bilan to'liq ishlash,
   prefers-reduced-motion.
7. i18n: hech qanday qattiq yozilgan matn qolmasin — locales/ui/{uz,uzCyrl,ru}.js va en.
   "uz" — 2026 lotin alifbosi (ö, ğ, ş, ç); mavjud tarjimalar uslubiga rioya qil.

CHEKLOVLAR
- Biznes mantiq va API chaqiruvlarini o'zgartirma — faqat ko'rinish va komponent tuzilishi.
- Har bir sahifani o'zgartirgach brauzerda 1440px va 390px da, light va dark'da tekshir.
- Bosqichma-bosqich: avval theme + AppShell, keyin dashboardlar, keyin jadvallar/formalar.
```

---

## 3. DIZAYN PROMPT (B) — Ro'yxatdan o'tish / kirish oqimi (keyingi bosqich)

```
EduComfort auth oqimini (frontend/src/layouts/AuthLayout.jsx, auth/*, pages/public/
CenterRegistration.jsx, LearnerRegistration.jsx, styles/auth.css) yanada yaxshila.
Hozirgi holat: 3 bosqichli wizard (Muassasa → Rahbar → Xavfsizlik), draft sessionStorage'da
saqlanadi, 2-bosqichda telefon/email bandligi /auth/register/check bilan tekshiriladi,
3-bosqichda "Ma'lumotlarni tekshiring" kartasi, muvaffaqiyat ekranida login va keyingi qadamlar.

QO'SHILADIGANLAR
1. Telefonni SMS-kod bilan tasdiqlash qadami (backend /auth/phone/send-code, /verify
   tayyor bo'lgach): 6 katakli OTP input (code-stack uslubida, auth.css da bor),
   60 soniyalik qayta yuborish taymeri, paste qo'llab-quvvatlash, avtomatik submit.
2. Muvaffaqiyatdan keyin /admin da "Onboarding checklist" vidjeti: filiallarni sozlash,
   o'qituvchi qo'shish, guruh/sinf yaratish, logo yuklash — progress bar bilan, har biri
   tegishli sahifaga olib boradi, bajarilgani avtomatik belgilanadi.
3. Login sahifasida "Oxirgi kirgan hisob" eslatmasi (faqat ism + qisman telefon).
4. Parol kuchi talablari bajarilganda tick animatsiyasi aniq ko'rinsin (hozir juda och).
5. Barcha holatlar uchun brauzerda 1440/390, light/dark skrinshot bilan tekshir.
API shartnomalarini o'zgartirma; yangi matnlar 4 tilda (uz, uz-Cyrl, ru, en).
```

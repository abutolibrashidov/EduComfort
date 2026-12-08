# EduComfort — Backend va Dizayn uchun promptlar

Bu fayldagi promptlarni Claude Code (yoki boshqa AI kod agenti) ga **to'liq nusxalab** bering.
Har bir prompt alohida ishlatiladi. Loyiha ildizi: `EduComfort/`.

---

## 0. Loyiha qisqacha (har bir promptdan oldin kontekst sifatida qo'shsa bo'ladi)

```
EduComfort — o'quv markazlari va maktablar uchun multi-tenant LMS + CRM.
Monorepo:
  backend-node/  Express + Knex — HOZIRGI ishlaydigan API (production, Railway)
  frontend/      React 19 + Vite 7 + antd 6 + framer-motion + i18next (uz 2026-lotin, uz-Cyrl, ru, en)
Rollar: platform_owner, platform_admin, super_admin (markaz/maktab egasi), admin,
  institution_admin, school_owner/principal/registrar, teacher, school_teacher, student, parent, staff.
Tenant = Institution (CENTER yoki SCHOOL). Har bir user institution_id bilan bog'langan.
Auth: JWT (HS256) localStorage'da `sp_token`, user `sp_user`. Login: telefon/email + parol,
  o'quvchi/o'qituvchi uchun kod bilan kirish (/auth/login-code), Google, Telegram.
DB: lokalda SQLite (backend-node/educomfort.db), prodda PostgreSQL (Railway).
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

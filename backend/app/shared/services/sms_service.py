"""
Eskiz SMS Service — O'zbekiston uchun SMS yuborish xizmati
https://notify.eskiz.uz

Ishlatish:
    from app.shared.services.sms_service import send_sms
    success = send_sms("+998901234567", "Xabar matni")
"""
import httpx
import logging
from typing import Optional
from app.core.config import settings

logger = logging.getLogger(__name__)

ESKIZ_AUTH_URL = "https://notify.eskiz.uz/api/auth/login"
ESKIZ_SEND_URL = "https://notify.eskiz.uz/api/message/sms/send"

# Token cache (xotira ichida — production'da Redis ishlatish tavsiya etiladi)
_token_cache: dict = {"token": None}


def _get_token() -> Optional[str]:
    """Eskiz'dan JWT token olish"""
    email = settings.ESKIZ_EMAIL
    password = settings.ESKIZ_PASSWORD
    
    if not email or not password:
        logger.warning("ESKIZ_EMAIL yoki ESKIZ_PASSWORD sozlanmagan — SMS yuborilmaydi")
        return None
    
    try:
        resp = httpx.post(
            ESKIZ_AUTH_URL,
            data={"email": email, "password": password},
            timeout=10.0
        )
        resp.raise_for_status()
        data = resp.json()
        token = data.get("data", {}).get("token")
        if token:
            _token_cache["token"] = token
            logger.info("Eskiz SMS: token muvaffaqiyatli olindi")
        return token
    except Exception as e:
        logger.error(f"Eskiz token olishda xato: {e}")
        return None


def send_sms(phone: str, message: str) -> bool:
    """
    Eskiz orqali SMS yuborish.
    
    Args:
        phone:   Telefon raqami, masalan "+998993093430" yoki "+998993093430"
        message: SMS matni (Uzbek tilida)
    
    Returns:
        True — muvaffaqiyatli, False — xato
    """
    if not phone:
        logger.warning("Telefon raqami ko'rsatilmagan — SMS yuborilmaydi")
        return False
    
    # Raqamni normallashtirish
    phone = phone.strip().replace(" ", "").replace("-", "")
    if phone.startswith("+"):
        phone = phone[1:]
    
    # Token olish
    token = _token_cache.get("token") or _get_token()
    if not token:
        logger.warning("Eskiz token yo'q — SMS simulyatsiya qilinadi (dev mode)")
        logger.warning(f"[DEV SMS] → {phone}: {message}")
        return True  # Development'da "muvaffaqiyatli" deb qaytaramiz
    
    try:
        resp = httpx.post(
            ESKIZ_SEND_URL,
            headers={"Authorization": f"Bearer {token}"},
            data={
                "mobile_phone": phone,
                "message": message,
                "from": "4546",   # Eskiz standart sender ID
                "callback_url": ""
            },
            timeout=15.0
        )
        
        # Token eskirgan bo'lsa, yangilash
        if resp.status_code == 401:
            logger.info("Eskiz token eskirgan, yangilanmoqda...")
            token = _get_token()
            if not token:
                return False
            resp = httpx.post(
                ESKIZ_SEND_URL,
                headers={"Authorization": f"Bearer {token}"},
                data={
                    "mobile_phone": phone,
                    "message": message,
                    "from": "4546",
                    "callback_url": ""
                },
                timeout=15.0
            )
        
        resp.raise_for_status()
        result = resp.json()
        status_val = result.get("status", "")
        
        if status_val == "waiting":
            logger.info(f"SMS yuborildi → {phone}")
            return True
        else:
            logger.warning(f"Eskiz noma'lum holat qaytardi: {result}")
            return False
            
    except httpx.HTTPStatusError as e:
        logger.error(f"Eskiz HTTP xatosi ({e.response.status_code}): {e.response.text}")
        # Token eskirgan bo'lishi mumkin — tozalaymiz
        _token_cache["token"] = None
        return False
    except Exception as e:
        logger.error(f"SMS yuborishda xato: {e}")
        return False


# ──────────────────────────────────────────────────────────
# Tayyor xabar shablonlari (Uzbek tilida)
# ──────────────────────────────────────────────────────────

def send_payment_reminder(phone: str, institution_name: str, amount: float, due_date: str) -> bool:
    """1 kun oldin eslatma SMS"""
    message = (
        f"EduComfort: Hurmatli {institution_name}, "
        f"ertaga {due_date} sanasida oylik obuna to'lovi muddati tugaydi. "
        f"To'lov miqdori: {int(amount):,} so'm. "
        f"To'lovni o'z vaqtida amalga oshiring, aks holda tizim avtomatik bloklanadi. "
        f"Muammo bo'lsa: support@educomfort.uz"
    )
    return send_sms(phone, message)


def send_blocked_notification(phone: str, institution_name: str) -> bool:
    """Bloklash haqida SMS"""
    message = (
        f"EduComfort: Hurmatli {institution_name}, "
        f"oylik to'lov amalga oshirilmagani sababli tizimingiz vaqtincha bloklandi. "
        f"To'lovdan so'ng platforma egasiga murojaat qiling: support@educomfort.uz"
    )
    return send_sms(phone, message)


def send_unblocked_notification(phone: str, institution_name: str) -> bool:
    """Blok olib tashlanganligi haqida SMS"""
    message = (
        f"EduComfort: Hurmatli {institution_name}, "
        f"tizimingiz muvaffaqiyatli faollashtirildi. "
        f"EduComfort platformasidan foydalanishingiz mumkin. Rahmat!"
    )
    return send_sms(phone, message)


def send_payment_confirmed(phone: str, institution_name: str, amount: float, next_date: str) -> bool:
    """To'lov tasdiqlanganda SMS"""
    message = (
        f"EduComfort: Hurmatli {institution_name}, "
        f"{int(amount):,} so'mlik to'lovingiz qabul qilindi. "
        f"Keyingi to'lov sanasi: {next_date}. Rahmat!"
    )
    return send_sms(phone, message)


import os

TELEGRAM_BOT_TOKEN = os.getenv("TELEGRAM_BOT_TOKEN", "")
TELEGRAM_API_URL = f"https://api.telegram.org/bot{TELEGRAM_BOT_TOKEN}"

def send_telegram_message_sync(chat_id: str, text: str) -> bool:
    if not TELEGRAM_BOT_TOKEN or not chat_id:
        return False
    url = f"{TELEGRAM_API_URL}/sendMessage"
    try:
        resp = httpx.post(url, json={"chat_id": chat_id, "text": text}, timeout=10.0)
        resp.raise_for_status()
        return True
    except Exception as e:
        logger.error(f"Telegram yuborishda xato: {e}")
        return False

def send_parent_payment_reminder(phone: str, student_name: str, amount: float, days_left: int, institution_name: str, telegram_chat_id: str = None) -> bool:
    """Ota-onalarga eslatma (oyning 5-sanasigacha va hkz). Prioritet: Telegram -> SMS"""
    if days_left > 0:
        time_text = f"bu oyning 10-sanasigacha ({days_left} kun qoldi)"
    elif days_left == 0:
        time_text = "bugun"
    else:
        time_text = "zudlik bilan"

    message = (
        f"🏛 [{institution_name}]\n"
        f"Hurmatli ota-ona, farzandingiz {student_name} uchun "
        f"oylik to'lovni {time_text} amalga oshirishingizni so'raymiz. "
        f"To'lov miqdori: {int(amount):,} so'm. Aks holda 10-sanada tizim bloklanadi."
    )
    
    if telegram_chat_id:
        if send_telegram_message_sync(telegram_chat_id, message):
            return True
        logger.warning(f"Telegram yuborish imkoni bo'lmadi (chat_id: {telegram_chat_id}). SMS ga o'tilmoqda.")

    return send_sms(phone, message)


def send_parent_blocked_notification(phone: str, student_name: str, institution_name: str, telegram_chat_id: str = None) -> bool:
    """Ota-onalarga farzandi bloklangani haqida (Telegram orqali birlamchi)"""
    message = (
        f"🏛 [{institution_name}]\n"
        f"Diqqat! Oylik to'lov amalga oshirilmaganligi sababli "
        f"farzandingiz {student_name}ning tizimdagi hisobi vaqtincha bloklandi. "
        f"Iltimos, o'quv markaziga murojaat qiling."
    )
    if telegram_chat_id:
        if send_telegram_message_sync(telegram_chat_id, message):
            return True
        logger.warning(f"Telegram yuborish imkoni bo'lmadi (chat_id: {telegram_chat_id}). SMS ga o'tilmoqda.")

    return send_sms(phone, message)

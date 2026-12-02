/** Click and Uzum Pay payment links and webhook signature checks. */
import crypto from "node:crypto";
import { settings } from "../config.js";
import { HttpError } from "../lib/errors.js";

const safeEqual = (a, b) => {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && crypto.timingSafeEqual(x, y);
};

export function clickUrl(institutionId, amountUzs) {
  if (!settings.CLICK_MERCHANT_ID || !settings.CLICK_SERVICE_ID) {
    throw new HttpError(503, "Click konfiguratsiyasi o'rnatilmagan");
  }
  const params = new URLSearchParams({
    service_id: settings.CLICK_SERVICE_ID,
    merchant_id: settings.CLICK_MERCHANT_ID,
    amount: String(amountUzs),
    transaction_param: String(institutionId),
  });
  return { url: `https://my.click.uz/services/pay?${params}` };
}

/** MD5(click_trans_id + service_id + secret + merchant_trans_id [+ merchant_prepare_id] + amount + action + sign_time) */
export function checkClickSignature(data) {
  if (!settings.CLICK_SECRET_KEY) return false;
  let raw = `${data.click_trans_id ?? ""}${data.service_id ?? ""}${settings.CLICK_SECRET_KEY}${data.merchant_trans_id ?? ""}`;
  if (parseInt(data.action ?? 0, 10) === 1) raw += `${data.merchant_prepare_id ?? ""}`;
  raw += `${data.amount ?? ""}${data.action ?? ""}${data.sign_time ?? ""}`;
  return safeEqual(crypto.createHash("md5").update(raw, "utf8").digest("hex"), data.sign_string ?? "");
}

export function uzumUrl(institutionId, amountUzs) {
  if (!settings.UZUM_TERMINAL_ID) throw new HttpError(503, "Uzum konfiguratsiyasi o'rnatilmagan");
  const amountTiyin = Math.trunc(Number(amountUzs) * 100);
  return { url: `https://www.uzumbank.uz/pay/${settings.UZUM_TERMINAL_ID}?amount=${amountTiyin}&transaction_id=${institutionId}` };
}

/** HMAC-SHA256("<transaction_id>:<amount>") */
export function checkUzumSignature(data, received) {
  if (!settings.UZUM_SECRET_KEY) return false;
  const message = `${data.transaction_id ?? ""}:${data.amount ?? ""}`;
  const expected = crypto.createHmac("sha256", settings.UZUM_SECRET_KEY).update(message, "utf8").digest("hex");
  return safeEqual(expected, received || "");
}

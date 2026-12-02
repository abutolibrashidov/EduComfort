import nodemailer from "nodemailer";
import { settings } from "../config.js";
import { logger } from "../lib/logger.js";

let transport = null;
function getTransport() {
  if (!transport) {
    transport = nodemailer.createTransport({
      host: settings.SMTP_HOST,
      port: settings.SMTP_PORT,
      secure: settings.SMTP_PORT === 465,
      auth: { user: settings.SMTP_USER, pass: settings.SMTP_PASSWORD },
      connectionTimeout: 10_000,
    });
  }
  return transport;
}

/** Send an HTML email over SMTP. Resolves true/false, never throws. */
export async function sendEmail(to, subject, html) {
  if (!settings.SMTP_USER || !settings.SMTP_PASSWORD) {
    logger.warn(`Email not configured. Set SMTP_USER and SMTP_PASSWORD in .env. Would have sent '${subject}' to ${to}`);
    return false;
  }
  try {
    await getTransport().sendMail({ from: settings.EMAIL_FROM, to, subject, html });
    logger.info(`Email sent to ${to}: ${subject}`);
    return true;
  } catch (err) {
    logger.error(`SMTP error sending to ${to}: ${err.message}`);
    return false;
  }
}

const HTML_ESCAPES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
export const escapeHtml = (s) => String(s).replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]);

/** Bilingual (Uzbek + English) password reset email. */
export function passwordResetEmail(resetUrl, userName) {
  const name = escapeHtml(userName);
  const url = escapeHtml(resetUrl);
  return `<!DOCTYPE html>
<html lang="uz">
<head><meta charset="UTF-8" /><meta name="viewport" content="width=device-width, initial-scale=1.0"/><title>Parolni tiklash</title></head>
<body style="margin:0;padding:0;background:#f4f6fb;font-family:'Segoe UI',Arial,sans-serif;">
  <table width="100%" cellpadding="0" cellspacing="0" style="background:#f4f6fb;padding:40px 0;"><tr><td align="center">
    <table width="560" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:12px;overflow:hidden;box-shadow:0 4px 20px rgba(0,0,0,0.08);max-width:560px;width:100%;">
      <tr><td style="background:linear-gradient(135deg,#0061f2 0%,#0284c7 100%);padding:32px 40px;text-align:center;">
        <h1 style="color:#ffffff;margin:0;font-size:26px;font-weight:800;">EduComfort</h1>
        <p style="color:rgba(255,255,255,0.85);margin:6px 0 0;font-size:14px;">Smart Learning Management Platform</p>
      </td></tr>
      <tr><td style="padding:40px 40px 32px;">
        <h2 style="color:#0f172a;font-size:20px;margin:0 0 8px;">Salom, ${name}!</h2>
        <p style="color:#475569;font-size:15px;line-height:1.6;margin:0 0 24px;">
          Siz EduComfort hisobingiz uchun parolni tiklash so'rovini yubordingiz.<br/>
          <em style="color:#94a3b8;font-size:13px;">You requested a password reset for your EduComfort account.</em>
        </p>
        <div style="text-align:center;margin:32px 0;">
          <a href="${url}" style="background:linear-gradient(135deg,#0061f2 0%,#0284c7 100%);color:#ffffff;text-decoration:none;padding:14px 36px;border-radius:8px;font-size:16px;font-weight:700;display:inline-block;">Parolni tiklash / Reset Password</a>
        </div>
        <div style="background:#fff8e1;border-left:4px solid #f59e0b;border-radius:6px;padding:14px 16px;margin:24px 0;">
          <p style="margin:0;color:#92400e;font-size:13px;line-height:1.5;">Bu havola 1 soat davomida amal qiladi.<br/><em>This link expires in 1 hour.</em></p>
        </div>
        <p style="color:#94a3b8;font-size:12px;margin:16px 0 0;">Agar tugma ishlamasa:<br/><a href="${url}" style="color:#0061f2;word-break:break-all;">${url}</a></p>
        <p style="color:#94a3b8;font-size:12px;margin:20px 0 0;padding-top:16px;border-top:1px solid #f1f5f9;">
          Agar siz bu so'rovni yubormagan bo'lsangiz, bu xabarni e'tiborsiz qoldiring.<br/><em>If you did not request this, you can safely ignore this email.</em>
        </p>
      </td></tr>
      <tr><td style="background:#f8fafc;padding:20px 40px;text-align:center;border-top:1px solid #e2e8f0;">
        <p style="color:#94a3b8;font-size:12px;margin:0;">${new Date().getFullYear()} EduComfort · educomfort.uz</p>
      </td></tr>
    </table>
  </td></tr></table>
</body>
</html>`;
}

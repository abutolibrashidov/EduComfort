/** Leaderboard winner certificates, rendered as SVG (no native image libraries needed). */
import crypto from "node:crypto";
import { saveUpload } from "../lib/storage.js";
import { escapeHtml } from "./email.js";

const RANKS = {
  1: { outer: "#d4af37", inner: "#ffeb6e", text: "#503205", label: "1-O'RIN" },
  2: { outer: "#a0a0af", inner: "#dcdceb", text: "#28283c", label: "2-O'RIN" },
  3: { outer: "#b46e3c", inner: "#e6a05a", text: "#411e05", label: "3-O'RIN" },
};

function star(cx, cy, rOut, rIn, points = 5) {
  const coords = [];
  for (let i = 0; i < points * 2; i++) {
    const angle = (Math.PI / points) * i - Math.PI / 2;
    const r = i % 2 === 0 ? rOut : rIn;
    coords.push(`${(cx + r * Math.cos(angle)).toFixed(1)},${(cy + r * Math.sin(angle)).toFixed(1)}`);
  }
  return coords.join(" ");
}

export function certificateSvg({ studentName, rank, groupName, totalPoints, date = new Date() }) {
  const r = RANKS[rank] || RANKS[3];
  const W = 1600;
  const H = 1130;
  const d = `${String(date.getUTCDate()).padStart(2, "0")}.${String(date.getUTCMonth() + 1).padStart(2, "0")}.${date.getUTCFullYear()}`;
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="Arial, Helvetica, sans-serif">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#0b1d3a"/><stop offset="1" stop-color="#16325c"/></linearGradient>
    <radialGradient id="medal"><stop offset="0" stop-color="${r.inner}"/><stop offset="1" stop-color="${r.outer}"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#bg)"/>
  <rect x="40" y="40" width="${W - 80}" height="${H - 80}" fill="none" stroke="${r.outer}" stroke-width="6"/>
  <rect x="62" y="62" width="${W - 124}" height="${H - 124}" fill="none" stroke="${r.outer}" stroke-width="2" opacity="0.6"/>
  <text x="${W / 2}" y="170" text-anchor="middle" font-size="72" font-weight="bold" fill="#ffffff">EduComfort</text>
  <text x="${W / 2}" y="215" text-anchor="middle" font-size="30" fill="#c8d4ea">Smart Learning Platform</text>
  <text x="${W / 2}" y="320" text-anchor="middle" font-size="44" font-weight="bold" fill="${r.inner}" letter-spacing="6">SERTIFIKAT</text>
  <text x="${W / 2}" y="385" text-anchor="middle" font-size="28" fill="#c8d4ea">Ushbu sertifikat quyidagi o'quvchiga topshiriladi</text>
  <text x="${W / 2}" y="490" text-anchor="middle" font-size="80" font-style="italic" font-weight="bold" fill="#ffffff">${escapeHtml(studentName)}</text>
  <line x1="${W / 2 - 360}" y1="525" x2="${W / 2 + 360}" y2="525" stroke="${r.outer}" stroke-width="2"/>
  <text x="${W / 2}" y="600" text-anchor="middle" font-size="36" fill="#e6ecf7">"${escapeHtml(groupName)}" guruhi reyting taxtasida</text>
  <text x="${W / 2}" y="650" text-anchor="middle" font-size="36" fill="#e6ecf7">${escapeHtml(r.label)}ni egalladi — ${Number(totalPoints) || 0} ball</text>
  <circle cx="${W / 2}" cy="830" r="120" fill="url(#medal)" stroke="${r.outer}" stroke-width="6"/>
  <polygon points="${star(W / 2, 830, 95, 40)}" fill="${r.inner}" opacity="0.35"/>
  <text x="${W / 2}" y="865" text-anchor="middle" font-size="100" font-weight="bold" fill="${r.text}">${rank}</text>
  <text x="${W / 2}" y="1000" text-anchor="middle" font-size="30" font-weight="bold" fill="${r.inner}">${escapeHtml(r.label)}</text>
  <text x="140" y="${H - 110}" font-size="26" fill="#c8d4ea">Sana: ${d}</text>
  <text x="${W - 140}" y="${H - 110}" text-anchor="end" font-size="26" fill="#c8d4ea">educomfort.uz</text>
</svg>`;
}

/** Render and store a certificate; returns its URL. */
export async function generateCertificate(opts) {
  const svg = certificateSvg(opts);
  return saveUpload({ buffer: Buffer.from(svg, "utf8"), mimetype: "image/svg+xml", originalname: "certificate.svg" }, "certificates", {
    filename: `cert_${crypto.randomUUID()}.svg`,
  });
}

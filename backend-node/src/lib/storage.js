/**
 * File storage: S3 when AWS credentials are configured, local MEDIA_ROOT otherwise.
 * Local files are served at /<basename of MEDIA_ROOT>/<folder>/<file>.
 */
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import multer from "multer";
import { S3Client, PutObjectCommand, DeleteObjectCommand } from "@aws-sdk/client-s3";
import { settings } from "../config.js";
import { HttpError } from "./errors.js";

export const mediaRoot = path.resolve(process.cwd(), settings.MEDIA_ROOT);
export const mountName = path.basename(mediaRoot);

export const s3Configured = () =>
  Boolean(settings.AWS_ACCESS_KEY_ID && settings.AWS_SECRET_ACCESS_KEY && settings.AWS_S3_BUCKET_NAME);

let s3 = null;
const s3Client = () =>
  (s3 ??= new S3Client({
    region: settings.AWS_S3_REGION,
    credentials: { accessKeyId: settings.AWS_ACCESS_KEY_ID, secretAccessKey: settings.AWS_SECRET_ACCESS_KEY },
  }));

/** Strip directory parts and unsafe characters from a client-supplied filename. */
export function safeFilename(name, fallback = "file") {
  const base = path.basename(String(name || "").replace(/\\/g, "/"));
  return base.replace(/[^\w.-]/g, "_").replace(/^\.+/, "").slice(0, 150) || fallback;
}

export const extOf = (name) => path.extname(String(name || "")).toLowerCase();

/**
 * Store a multer file (memory storage) and return its public URL.
 * `ext` overrides the client's extension (e.g. derived from the MIME type).
 */
export async function saveUpload(file, folder = "uploads", { ext, filename } = {}) {
  const extension = ext ?? (extOf(file.originalname) || ".bin");
  const name = filename || `${crypto.randomUUID()}${extension}`;

  if (s3Configured()) {
    const key = `${folder}/${name}`;
    try {
      await s3Client().send(
        new PutObjectCommand({
          Bucket: settings.AWS_S3_BUCKET_NAME,
          Key: key,
          Body: file.buffer,
          ContentType: file.mimetype || "application/octet-stream",
          ACL: "public-read",
        })
      );
    } catch (err) {
      throw new HttpError(500, "Upload failed");
    }
    return `https://${settings.AWS_S3_BUCKET_NAME}.s3.${settings.AWS_S3_REGION}.amazonaws.com/${key}`;
  }

  const dir = path.join(mediaRoot, folder);
  await fs.promises.mkdir(dir, { recursive: true });
  await fs.promises.writeFile(path.join(dir, name), file.buffer);
  return `/${mountName}/${folder}/${name}`;
}

/** Local filesystem path of a /uploads/... URL, or null when outside MEDIA_ROOT. */
export function localPath(fileUrl) {
  if (!fileUrl || /^https?:\/\//.test(fileUrl)) return null;
  let rel = String(fileUrl).replace(/^\/+/, "");
  if (rel.startsWith(`${mountName}/`)) rel = rel.slice(mountName.length + 1);
  const dest = path.resolve(mediaRoot, rel);
  return dest.startsWith(mediaRoot + path.sep) ? dest : null;
}

/** Best-effort delete of a stored file. Never throws. */
export async function deleteStored(fileUrl) {
  try {
    if (s3Configured() && String(fileUrl).startsWith("https://")) {
      const key = String(fileUrl).split("/").slice(3).join("/");
      await s3Client().send(new DeleteObjectCommand({ Bucket: settings.AWS_S3_BUCKET_NAME, Key: key }));
      return true;
    }
    const p = localPath(fileUrl);
    if (!p) return false;
    await fs.promises.rm(p, { force: true });
    return true;
  } catch {
    return false;
  }
}

/** Multer middleware keeping files in memory (size checks happen in the handler). */
export function uploader({ maxMb = 50 } = {}) {
  return multer({ storage: multer.memoryStorage(), limits: { fileSize: maxMb * 1024 * 1024 } });
}

export const IMAGE_TYPES = { "image/jpeg": ".jpg", "image/png": ".png", "image/gif": ".gif", "image/webp": ".webp" };

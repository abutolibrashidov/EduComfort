/** /api/upload — avatar upload (S3 in production, local disk otherwise). */
import { createRouter } from "../lib/router.js";
import { update } from "../db/index.js";
import { badRequest, validationError } from "../lib/errors.js";
import { requireUser } from "../middleware/auth.js";
import { saveUpload, deleteStored, uploader, IMAGE_TYPES } from "../lib/storage.js";

const router = createRouter();
const MAX_FILE_SIZE = 5 * 1024 * 1024;

router.post("/avatar", requireUser, uploader({ maxMb: 10 }).single("file"), async (req) => {
  const file = req.file;
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  // The stored extension comes from the MIME type, never from the client's filename
  const ext = IMAGE_TYPES[file.mimetype];
  if (!ext) throw badRequest("Invalid file type. Only JPEG, PNG, GIF, and WEBP are allowed.");
  if (file.size > MAX_FILE_SIZE) throw badRequest("File is too large. Maximum allowed size is 5 MB.");

  const url = await saveUpload(file, "avatars", { ext });
  if (req.user.avatar && !/^https?:\/\/(lh\d|.*googleusercontent)/.test(req.user.avatar)) await deleteStored(req.user.avatar);
  await update("users", { id: req.user.id }, { avatar: url });
  return { url };
});

export default router;

import { createRouter } from "../lib/router.js";
import { db, findById, insert, update } from "../db/index.js";
import { badRequest, forbidden, notFound, validationError } from "../lib/errors.js";
import { intParam, paging, validateBody } from "../lib/params.js";
import { requireUser } from "../middleware/auth.js";
import { isPlatformOwner } from "../lib/permissions.js";
import { saveUpload, deleteStored, uploader, IMAGE_TYPES, extOf } from "../lib/storage.js";

const router = createRouter();
router.use(requireUser);

const MANAGE_ROLES = ["super_admin", "admin", "institution_admin", "school_owner", "school_principal"];

function canManage(user) {
  return isPlatformOwner(user) || MANAGE_ROLES.includes(user.role);
}

async function getInstitution(user) {
  if (!user.institution_id) throw forbidden("Siz muassasaga biriktirilmagansiz");
  const inst = await findById("institutions", user.institution_id);
  if (!inst) throw notFound("Muassasa topilmadi");
  return inst;
}

function ensureEnabled(inst, user) {
  if (!inst.shop_enabled && !canManage(user)) throw forbidden("Edu Shop yoqilmagan");
}

const itemOut = (r) => ({
  id: r.id,
  institution_id: r.institution_id,
  name: r.name,
  description: r.description ?? null,
  image_url: r.image_url ?? null,
  price_coins: r.price_coins,
  stock: r.stock ?? null,
  is_active: Boolean(r.is_active),
  created_at: r.created_at,
});

const orderOut = (r) => ({
  id: r.id,
  item_id: r.item_id,
  item_name: r.item_name ?? null,
  image_url: r.image_url ?? null,
  student_id: r.student_id,
  student_name: r.first_name != null ? `${r.first_name} ${r.last_name || ""}`.trim() : null,
  price_coins: r.price_coins,
  status: r.status,
  created_at: r.created_at,
});

router.get("/status", async (req) => {
  const inst = await getInstitution(req.user);
  const me = await findById("users", req.user.id);
  return { enabled: Boolean(inst.shop_enabled), coins: me?.coins || 0, can_manage: canManage(req.user) };
});

router.put("/toggle", async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin o'zgartira oladi");
  const inst = await getInstitution(req.user);
  const enabled = Boolean(req.body?.enabled);
  await update("institutions", { id: inst.id }, { shop_enabled: enabled });
  return { enabled };
});

router.get("/items", async (req) => {
  const inst = await getInstitution(req.user);
  ensureEnabled(inst, req.user);
  let q = db("shop_items").where("institution_id", inst.id).orderBy("id", "desc");
  if (!canManage(req.user)) q = q.where("is_active", true);
  const rows = await q;
  return rows.map(itemOut);
});

router.post("/items", async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin qo'sha oladi");
  const inst = await getInstitution(req.user);
  const d = validateBody(req.body, { name: "string", description: "string?", image_url: "string?", price_coins: "int", stock: "int?" });
  const price = Number(d.price_coins);
  if (!Number.isFinite(price) || price < 1) throw badRequest("Coin narxi 1 dan kam bo'lmasin");
  const stock = d.stock == null || d.stock === "" ? null : Number(d.stock);
  if (stock != null && (!Number.isInteger(stock) || stock < 0)) throw badRequest("Soni noto'g'ri");
  const item = await insert("shop_items", {
    institution_id: inst.id,
    name: d.name.trim(),
    description: (d.description || "").trim() || null,
    image_url: d.image_url || null,
    price_coins: price,
    stock,
    is_active: true,
    created_by: req.user.id,
  });
  return itemOut(item);
});

router.put("/items/:id", async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin o'zgartira oladi");
  const inst = await getInstitution(req.user);
  const item = await findById("shop_items", intParam(req.params.id, "id"));
  if (!item || item.institution_id !== inst.id) throw notFound("Mahsulot topilmadi");
  const patch = {};
  if (req.body?.name !== undefined) patch.name = String(req.body.name).trim();
  if (req.body?.description !== undefined) patch.description = String(req.body.description || "").trim() || null;
  if (req.body?.image_url !== undefined) patch.image_url = req.body.image_url || null;
  if (req.body?.price_coins !== undefined) {
    const p = Number(req.body.price_coins);
    if (!Number.isFinite(p) || p < 1) throw badRequest("Coin narxi 1 dan kam bo'lmasin");
    patch.price_coins = p;
  }
  if (req.body?.stock !== undefined) {
    if (req.body.stock === null || req.body.stock === "") patch.stock = null;
    else {
      const s = Number(req.body.stock);
      if (!Number.isInteger(s) || s < 0) throw badRequest("Soni noto'g'ri");
      patch.stock = s;
    }
  }
  if (req.body?.is_active !== undefined) patch.is_active = Boolean(req.body.is_active);
  patch.updated_at = new Date();
  await update("shop_items", { id: item.id }, patch);
  return itemOut({ ...item, ...patch });
});

router.delete("/items/:id", async (req, res) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin o'chira oladi");
  const inst = await getInstitution(req.user);
  const item = await findById("shop_items", intParam(req.params.id, "id"));
  if (!item || item.institution_id !== inst.id) throw notFound("Mahsulot topilmadi");
  await db("shop_items").where("id", item.id).del();
  if (item.image_url) await deleteStored(item.image_url);
  res.status(204).end();
});

router.post("/upload", uploader({ maxMb: 10 }).single("file"), async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin yuklay oladi");
  await getInstitution(req.user);
  const file = req.file;
  if (!file) throw validationError([["file", "Field required", "missing"]]);
  const ext = IMAGE_TYPES[file.mimetype] || extOf(file.originalname);
  if (![".jpg", ".jpeg", ".png", ".webp", ".gif"].includes(ext)) throw badRequest("Faqat rasm yuklang (jpg/png/webp/gif)");
  if (file.size > 5 * 1024 * 1024) throw badRequest("Rasm 5 MB dan oshmasin");
  const url = await saveUpload(file, "shop", { ext });
  return { url };
});

router.post("/buy/:id", async (req) => {
  const inst = await getInstitution(req.user);
  ensureEnabled(inst, req.user);
  const item = await findById("shop_items", intParam(req.params.id, "id"));
  if (!item || item.institution_id !== inst.id || !item.is_active) throw notFound("Mahsulot topilmadi");

  const result = await db.transaction(async (trx) => {
    const freshItem = await trx("shop_items").where("id", item.id).forUpdate().first();
    if (!freshItem || !freshItem.is_active) throw notFound("Mahsulot topilmadi");
    if (freshItem.stock != null && freshItem.stock <= 0) throw badRequest("Bu mahsulot tugagan");

    const user = await trx("users").where("id", req.user.id).forUpdate().first();
    const coins = user?.coins || 0;
    if (coins < freshItem.price_coins) throw badRequest("Coin yetarli emas");

    await trx("users").where("id", req.user.id).update({ coins: coins - freshItem.price_coins });
    if (freshItem.stock != null) await trx("shop_items").where("id", freshItem.id).update({ stock: freshItem.stock - 1 });

    let orderId;
    try {
      const inserted = await trx("shop_orders").insert({
        institution_id: inst.id,
        item_id: freshItem.id,
        student_id: req.user.id,
        price_coins: freshItem.price_coins,
        status: "pending",
        created_at: new Date(),
      }).returning("id");
      orderId = Array.isArray(inserted) ? (inserted[0]?.id ?? inserted[0]) : inserted;
    } catch {
      const inserted = await trx("shop_orders").insert({
        institution_id: inst.id,
        item_id: freshItem.id,
        student_id: req.user.id,
        price_coins: freshItem.price_coins,
        status: "pending",
        created_at: new Date(),
      });
      orderId = Array.isArray(inserted) ? inserted[0] : inserted;
    }
    return { orderId, coins_left: coins - freshItem.price_coins, item_name: freshItem.name };
  });

  return { ok: true, ...result };
});

router.get("/orders", async (req) => {
  const inst = await getInstitution(req.user);
  ensureEnabled(inst, req.user);
  const { limit, offset } = paging(req.query);
  let q = db("shop_orders as o")
    .join("shop_items as i", "i.id", "o.item_id")
    .join("users as u", "u.id", "o.student_id")
    .where("o.institution_id", inst.id)
    .select("o.*", "i.name as item_name", "i.image_url", "u.first_name", "u.last_name")
    .orderBy("o.id", "desc")
    .limit(limit)
    .offset(offset);
  if (!canManage(req.user)) q = q.where("o.student_id", req.user.id);
  const rows = await q;
  return rows.map(orderOut);
});

router.patch("/orders/:id", async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin o'zgartira oladi");
  const inst = await getInstitution(req.user);
  const order = await findById("shop_orders", intParam(req.params.id, "id"));
  if (!order || order.institution_id !== inst.id) throw notFound("Buyurtma topilmadi");
  const st = String(req.body?.status || "");
  if (!["pending", "given", "cancelled"].includes(st)) throw badRequest("Noto'g'ri status");
  await update("shop_orders", { id: order.id }, { status: st });
  return { ok: true };
});

router.post("/award", async (req) => {
  if (!canManage(req.user)) throw forbidden("Faqat admin coin bera oladi");
  const inst = await getInstitution(req.user);
  const d = validateBody(req.body, { student_id: "int", amount: "int" });
  const amount = Number(d.amount);
  if (!Number.isFinite(amount) || amount === 0) throw badRequest("Miqdor noto'g'ri");
  const student = await findById("users", Number(d.student_id));
  if (!student || student.institution_id !== inst.id) throw notFound("O'quvchi topilmadi");
  const newCoins = Math.max(0, (student.coins || 0) + amount);
  await update("users", { id: student.id }, { coins: newCoins });
  return { ok: true, coins: newCoins };
});

export default router;

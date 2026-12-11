import { zValidator } from "@hono/zod-validator";
import type { Database } from "@leyrl/db";
import { and, count, desc, eq, inArray, ne, sum } from "drizzle-orm";
import { user as userTable } from "@leyrl/db/schema/auth";
import { order, product, productVariant, video } from "@leyrl/db/schema/commerce";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { ENV } from "../env.server";
import { requireSeller, type SellerEnv } from "../lib/context";
import { getDb } from "@/services";

// ─── Validation ──────────────────────────────────────────────────────────────

const shippingQuote = z.object({
  carrier: z.string().min(1),
  service: z.string().optional(),
  amountCents: z.number().int().min(0),
  currency: z.string().regex(/^[a-z]{3}$/),
  minDays: z.number().int().min(0),
  maxDays: z.number().int().min(0),
});

const variantInput = z.object({
  label: z.string().trim().min(1).max(60),
  priceCents: z.number().int().positive().nullable().default(null),
  stock: z.number().int().min(0).default(10),
});

// No defaults here, so PATCH never resets fields the client didn't send.
const productFields = z.object({
  title: z.string().trim().min(2).max(120),
  description: z.string().max(2000),
  priceCents: z.number().int().positive(),
  currency: z.string().regex(/^[a-z]{3}$/),
  shipsFromCity: z.string().trim().min(1),
  shipsFromCountry: z.string().trim().min(2).max(56),
  specs: z.record(z.string(), z.string()),
  shippingQuote: shippingQuote.nullable(),
  status: z.enum(["draft", "active"]),
  variants: z.array(variantInput).min(1).max(20),
});

const createProduct = productFields.extend({
  description: productFields.shape.description.default(""),
  currency: productFields.shape.currency.default("usd"),
  specs: productFields.shape.specs.default({}),
  shippingQuote: productFields.shape.shippingQuote.default(null),
  status: productFields.shape.status.default("active"),
});

const updateProduct = productFields.partial();

const segmentsInput = z
  .array(z.number().min(0))
  .max(10)
  .transform((s) => [...new Set([0, ...s])].sort((a, b) => a - b));

const videoUpdate = z.object({
  caption: z.string().max(300).optional(),
  segments: segmentsInput.optional(),
});

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function ownedProduct(db: Database, sellerId: string, id: string) {
  const row = await db.query.product.findFirst({ where: { id, sellerId } });
  if (!row) throw new HTTPException(404, { message: "Product not found" });
  return row;
}

async function productDetail(db: Database, sellerId: string, id: string) {
  const row = await db.query.product.findFirst({
    where: { id, sellerId },
    with: { variants: true, videos: { orderBy: { createdAt: "desc" } } },
  });
  if (!row) throw new HTTPException(404, { message: "Product not found" });
  return row;
}

async function ownedVideo(db: Database, sellerId: string, id: string) {
  const row = await db.query.video.findFirst({ where: { id, sellerId } });
  if (!row) throw new HTTPException(404, { message: "Video not found" });
  return row;
}

function videoStatus(details: { readyToStream: boolean; status: { state: string } }) {
  if (details.readyToStream) return "ready" as const;
  if (details.status.state === "error") return "error" as const;
  if (details.status.state === "pendingupload") return "uploading" as const;
  return "processing" as const;
}

function demoTrackingNumber() {
  return `LEY${Date.now().toString(36).toUpperCase()}${Math.floor(Math.random() * 900 + 100)}`;
}

// ─── Routes (chained so the hc client keeps their types) ─────────────────────

export const seller = new Hono<SellerEnv>()
  .use(requireSeller)

  // Overview: counts, revenue, recent orders
  .get("/overview", async (c) => {
    const db = c.get("db");
    const sellerId = c.get("user").id;

    const [productRows, videoRows, orderRows, recentOrders] = await db.batch([
      db.select({ count: count() }).from(product).where(eq(product.sellerId, sellerId)),
      db
        .select({ count: count(), likes: sum(video.likeCount) })
        .from(video)
        .where(eq(video.sellerId, sellerId)),
      db
        .select({ status: order.status, count: count(), totalCents: sum(order.totalCents) })
        .from(order)
        .where(eq(order.sellerId, sellerId))
        .groupBy(order.status),
      db
        .select({
          id: order.id,
          status: order.status,
          totalCents: order.totalCents,
          currency: order.currency,
          createdAt: order.createdAt,
          buyerName: userTable.name,
        })
        .from(order)
        .innerJoin(userTable, eq(order.buyerId, userTable.id))
        .where(and(eq(order.sellerId, sellerId), ne(order.status, "pending")))
        .orderBy(desc(order.createdAt))
        .limit(5),
    ]);

    const paid = orderRows.find((r) => r.status === "paid");
    const shipped = orderRows.find((r) => r.status === "shipped");

    return c.json({
      products: productRows[0]?.count ?? 0,
      videos: videoRows[0]?.count ?? 0,
      likes: Number(videoRows[0]?.likes ?? 0),
      toShip: paid?.count ?? 0,
      shipped: shipped?.count ?? 0,
      revenueCents: Number(paid?.totalCents ?? 0) + Number(shipped?.totalCents ?? 0),
      recentOrders,
    });
  })

  // Products
  .get("/products", async (c) => {
    const rows = await c.get("db").query.product.findMany({
      where: { sellerId: c.get("user").id },
      with: {
        variants: true,
        videos: { columns: { id: true, status: true, thumbnailUrl: true } },
      },
      orderBy: { createdAt: "desc" },
    });
    return c.json(rows);
  })

  .post("/products", zValidator("json", createProduct), async (c) => {
    const db = c.get("db");
    const sellerId = c.get("user").id;
    const { variants, ...fields } = c.req.valid("json");
    const id = crypto.randomUUID();

    await db.batch([
      db.insert(product).values({ ...fields, id, sellerId }),
      db.insert(productVariant).values(variants.map((v) => ({ ...v, productId: id }))),
    ]);

    return c.json(await productDetail(db, sellerId, id), 201);
  })

  .get("/products/:id", async (c) => {
    return c.json(await productDetail(c.get("db"), c.get("user").id, c.req.param("id")));
  })

  .patch("/products/:id", zValidator("json", updateProduct), async (c) => {
    const db = c.get("db");
    const sellerId = c.get("user").id;
    const id = c.req.param("id");
    const { variants, ...fields } = c.req.valid("json");

    await ownedProduct(db, sellerId, id);

    if (Object.keys(fields).length > 0) {
      await db.update(product).set(fields).where(eq(product.id, id));
    }
    // Sending `variants` replaces the whole set.
    if (variants) {
      await db.batch([
        db.delete(productVariant).where(eq(productVariant.productId, id)),
        db.insert(productVariant).values(variants.map((v) => ({ ...v, productId: id }))),
      ]);
    }

    return c.json(await productDetail(db, sellerId, id));
  })

  .delete("/products/:id", async (c) => {
    const db = c.get("db");
    const id = c.req.param("id");
    await ownedProduct(db, c.get("user").id, id);

    const videos = await db
      .select({ streamUid: video.streamUid })
      .from(video)
      .where(eq(video.productId, id));

    await db.delete(product).where(eq(product.id, id));

    // Clean up Stream after responding.
    c.executionCtx.waitUntil(
      Promise.allSettled(videos.map((v) => ENV.STREAM.video(v.streamUid).delete())),
    );
    return c.body(null, 204);
  })

  // Videos: 1) get an upload URL, 2) browser POSTs the file there, 3) poll /sync until ready
  .post(
    "/videos/upload-url",
    zValidator(
      "json",
      z.object({
        productId: z.string().min(1),
        caption: z.string().max(300).default(""),
        segments: segmentsInput.default([0]),
      }),
    ),
    async (c) => {
      const db = c.get("db");
      const sellerId = c.get("user").id;
      const { productId, caption, segments } = c.req.valid("json");

      await ownedProduct(db, sellerId, productId);

      let upload: { uploadURL: string; id: string };
      try {
        upload = await ENV.STREAM.createDirectUpload({
          maxDurationSeconds: 180,
          creator: sellerId,
          meta: { productId },
        });
      } catch (err) {
        console.error("Stream createDirectUpload failed", err);
        throw new HTTPException(502, { message: "Could not create a video upload" });
      }

      const [row] = await db
        .insert(video)
        .values({ productId, sellerId, caption, segments, streamUid: upload.id })
        .returning();

      return c.json({ uploadURL: upload.uploadURL, video: row }, 201);
    },
  )

  .post("/videos/:id/sync", async (c) => {
    const db = c.get("db");
    const row = await ownedVideo(db, c.get("user").id, c.req.param("id"));

    let details: Awaited<ReturnType<ReturnType<typeof ENV.STREAM.video>["details"]>>;
    try {
      details = await ENV.STREAM.video(row.streamUid).details();
    } catch {
      // Not uploaded yet; keep the current row.
      return c.json(row);
    }

    const [updated] = await db
      .update(video)
      .set({
        status: videoStatus(details),
        hlsUrl: details.hlsPlaybackUrl || null,
        thumbnailUrl: details.thumbnail || null,
        durationSec: details.duration > 0 ? details.duration : null,
      })
      .where(eq(video.id, row.id))
      .returning();

    return c.json(updated ?? row);
  })

  .patch("/videos/:id", zValidator("json", videoUpdate), async (c) => {
    const db = c.get("db");
    const row = await ownedVideo(db, c.get("user").id, c.req.param("id"));
    const changes = c.req.valid("json");

    if (Object.keys(changes).length === 0) return c.json(row);

    const [updated] = await db.update(video).set(changes).where(eq(video.id, row.id)).returning();
    return c.json(updated ?? row);
  })

  .delete("/videos/:id", async (c) => {
    const db = c.get("db");
    const row = await ownedVideo(db, c.get("user").id, c.req.param("id"));

    await db.delete(video).where(eq(video.id, row.id));
    c.executionCtx.waitUntil(ENV.STREAM.video(row.streamUid).delete().catch(() => {}));
    return c.body(null, 204);
  })

  // Orders (created by checkout on the shopper side)
  .get(
    "/orders",
    zValidator("query", z.object({ status: z.enum(["paid", "shipped", "cancelled"]).optional() })),
    async (c) => {
      const db = c.get("db");
      const sellerId = c.get("user").id;
      const { status } = c.req.valid("query");

      const rows = await db.query.order.findMany({
        where: status ? { sellerId, status } : { sellerId, status: { ne: "pending" } },
        with: { items: true },
        orderBy: { createdAt: "desc" },
        limit: 100,
      });

      const buyerIds = [...new Set(rows.map((o) => o.buyerId))];
      const buyers =
        buyerIds.length > 0
          ? await db
              .select({ id: userTable.id, name: userTable.name, email: userTable.email })
              .from(userTable)
              .where(inArray(userTable.id, buyerIds))
          : [];
      const buyerById = new Map(buyers.map((b) => [b.id, b]));

      return c.json(rows.map((o) => ({ ...o, buyer: buyerById.get(o.buyerId) ?? null })));
    },
  )

  .post(
    "/orders/:id/ship",
    zValidator(
      "json",
      z.object({
        carrier: z.string().trim().min(2).optional(),
        trackingNumber: z.string().trim().min(4).optional(),
      }),
    ),
    async (c) => {
      const db = c.get("db");
      const id = c.req.param("id");
      const row = await db.query.order.findFirst({ where: { id, sellerId: c.get("user").id } });

      if (!row) throw new HTTPException(404, { message: "Order not found" });
      if (row.status !== "paid") {
        throw new HTTPException(409, { message: `Order is ${row.status}; only paid orders can ship` });
      }

      const { carrier, trackingNumber } = c.req.valid("json");

      // TODO: swap the fallbacks for your shipment API's label call.
      const [updated] = await db
        .update(order)
        .set({
          status: "shipped",
          carrier: carrier ?? "DHL Express",
          trackingNumber: trackingNumber ?? demoTrackingNumber(),
          shippedAt: new Date(),
        })
        .where(eq(order.id, id))
        .returning();

      // TODO: notify the buyer (notification row + realtime push).
      return c.json(updated ?? row);
    },
  );

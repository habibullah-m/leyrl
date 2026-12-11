// apps/server/src/routes/shop.ts
import { zValidator } from "@hono/zod-validator";
import { user as userTable } from "@leyrl/db/schema/auth";
import { order, orderItem, product, video } from "@leyrl/db/schema/commerce";
import { and, desc, eq, lt } from "drizzle-orm";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { z } from "zod";

import { type AppEnv, withSession } from "../lib/context";
import { stripe } from "../lib/stripe";

const PAGE_SIZE = 20;

export const shop = new Hono<AppEnv>()
  .use(withSession)

  // Public feed of ready videos, newest first. Pass nextCursor back as ?cursor=
  .get("/feed", zValidator("query", z.object({ cursor: z.coerce.number().optional() })), async (c) => {
    const db = c.get("db");
    const { cursor } = c.req.valid("query");

    const items = await db
      .select({
        id: video.id,
        hlsUrl: video.hlsUrl,
        thumbnailUrl: video.thumbnailUrl,
        caption: video.caption,
        segments: video.segments,
        durationSec: video.durationSec,
        likeCount: video.likeCount,
        commentCount: video.commentCount,
        createdAt: video.createdAt,
        product: {
          id: product.id,
          title: product.title,
          priceCents: product.priceCents,
          currency: product.currency,
          shipsFromCity: product.shipsFromCity,
          shipsFromCountry: product.shipsFromCountry,
          shippingQuote: product.shippingQuote,
          ratingAvg: product.ratingAvg,
          soldCount: product.soldCount,
        },
        seller: { id: userTable.id, name: userTable.name, image: userTable.image },
      })
      .from(video)
      .innerJoin(product, eq(video.productId, product.id))
      .innerJoin(userTable, eq(video.sellerId, userTable.id))
      .where(
        and(
          eq(video.status, "ready"),
          eq(product.status, "active"),
          cursor ? lt(video.createdAt, new Date(cursor)) : undefined,
        ),
      )
      .orderBy(desc(video.createdAt))
      .limit(PAGE_SIZE);

    const last = items.at(-1);
    return c.json({
      items,
      nextCursor: items.length === PAGE_SIZE && last ? last.createdAt.getTime() : null,
    });
  })

  // Product sheet: variants, specs, seller, shipping quote
  .get("/products/:id", async (c) => {
    const db = c.get("db");
    const row = await db.query.product.findFirst({
      where: { id: c.req.param("id"), status: "active" },
      with: { variants: true },
    });
    if (!row) throw new HTTPException(404, { message: "Product not found" });

    const [seller] = await db
      .select({ id: userTable.id, name: userTable.name, image: userTable.image })
      .from(userTable)
      .where(eq(userTable.id, row.sellerId));

    return c.json({ ...row, seller: seller ?? null });
  })

  // Buy now: creates a pending order + PaymentIntent; the webhook marks it paid.
  .post(
    "/checkout",
    zValidator(
      "json",
      z.object({
        variantId: z.string().min(1),
        qty: z.number().int().min(1).max(10).default(1),
      }),
    ),
    async (c) => {
      const db = c.get("db");
      const buyer = c.get("user");
      if (!buyer) throw new HTTPException(401, { message: "Sign in to buy" });

      const { variantId, qty } = c.req.valid("json");
      const variant = await db.query.productVariant.findFirst({
        where: { id: variantId },
        with: { product: true },
      });
      const item = variant?.product;
      if (!variant || !item || item.status !== "active") {
        throw new HTTPException(404, { message: "Product not found" });
      }
      if (variant.stock < qty) throw new HTTPException(409, { message: "Out of stock" });

      // Prices always come from the database, never the client.
      const unitPriceCents = variant.priceCents ?? item.priceCents;
      const subtotalCents = unitPriceCents * qty;
      const shippingCents = item.shippingQuote?.amountCents ?? 0;
      const totalCents = subtotalCents + shippingCents;
      const orderId = crypto.randomUUID();

      await db.batch([
        db.insert(order).values({
          id: orderId,
          buyerId: buyer.id,
          sellerId: item.sellerId,
          subtotalCents,
          shippingCents,
          totalCents,
          currency: item.currency,
        }),
        db.insert(orderItem).values({
          orderId,
          productId: item.id,
          variantId: variant.id,
          title: item.title,
          variantLabel: variant.label,
          qty,
          unitPriceCents,
        }),
      ]);

      const intent = await stripe().paymentIntents.create({
        amount: totalCents,
        currency: item.currency,
        automatic_payment_methods: { enabled: true },
        description: `leyrl · ${item.title}`,
        receipt_email: buyer.email,
        metadata: { orderId },
      });

      await db.update(order).set({ stripePaymentIntentId: intent.id }).where(eq(order.id, orderId));

      return c.json(
        { orderId, clientSecret: intent.client_secret, totalCents, currency: item.currency },
        201,
      );
    },
  )

  // Order status for the buyer after paying
  .get("/orders/:id", async (c) => {
    const buyer = c.get("user");
    if (!buyer) throw new HTTPException(401, { message: "Sign in required" });

    const row = await c.get("db").query.order.findFirst({
      where: { id: c.req.param("id"), buyerId: buyer.id },
      with: { items: true },
    });
    if (!row) throw new HTTPException(404, { message: "Order not found" });
    return c.json(row);
  });

import { defineRelationsPart, sql } from "drizzle-orm";
import { index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

import { user } from "./auth";

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());

const now = sql`(cast(unixepoch('subsecond') * 1000 as integer))`;
const createdAt = () => integer("created_at", { mode: "timestamp_ms" }).default(now).notNull();
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .default(now)
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull();

export type ShippingQuote = {
  carrier: string;
  service?: string;
  amountCents: number;
  currency: string;
  minDays: number;
  maxDays: number;
};

export type ShipTo = {
  name: string;
  line1: string;
  city: string;
  country: string;
  postalCode?: string;
};

export const product = sqliteTable(
  "product",
  {
    id: id(),
    sellerId: text("seller_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    description: text("description").notNull().default(""),
    priceCents: integer("price_cents").notNull(),
    currency: text("currency").notNull().default("usd"),
    shipsFromCity: text("ships_from_city").notNull(),
    shipsFromCountry: text("ships_from_country").notNull(),
    specs: text("specs", { mode: "json" })
      .$type<Record<string, string>>()
      .notNull()
      .$defaultFn(() => ({})),
    // Cached from the shipment API so the app never waits on it.
    shippingQuote: text("shipping_quote", { mode: "json" }).$type<ShippingQuote>(),
    status: text("status", { enum: ["draft", "active"] }).notNull().default("active"),
    // Seeded for the demo.
    ratingAvg: real("rating_avg").notNull().default(0),
    soldCount: integer("sold_count").notNull().default(0),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("product_seller_idx").on(t.sellerId)],
);

export const productVariant = sqliteTable(
  "product_variant",
  {
    id: id(),
    productId: text("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    label: text("label").notNull(),
    // null = use the product price
    priceCents: integer("price_cents"),
    stock: integer("stock").notNull().default(0),
  },
  (t) => [index("variant_product_idx").on(t.productId)],
);

export const video = sqliteTable(
  "video",
  {
    id: id(),
    productId: text("product_id")
      .notNull()
      .references(() => product.id, { onDelete: "cascade" }),
    sellerId: text("seller_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    streamUid: text("stream_uid").notNull().unique(),
    status: text("status", { enum: ["uploading", "processing", "ready", "error"] })
      .notNull()
      .default("uploading"),
    hlsUrl: text("hls_url"),
    thumbnailUrl: text("thumbnail_url"),
    durationSec: real("duration_sec"),
    caption: text("caption").notNull().default(""),
    // Start time (seconds) of each segment in the progress bar.
    segments: text("segments", { mode: "json" })
      .$type<number[]>()
      .notNull()
      .$defaultFn(() => [0]),
    likeCount: integer("like_count").notNull().default(0),
    commentCount: integer("comment_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [
    index("video_product_idx").on(t.productId),
    index("video_seller_idx").on(t.sellerId),
    index("video_feed_idx").on(t.status, t.createdAt),
  ],
);

// "order" is an SQL keyword, so the table is "orders".
export const order = sqliteTable(
  "orders",
  {
    id: id(),
    buyerId: text("buyer_id")
      .notNull()
      .references(() => user.id),
    sellerId: text("seller_id")
      .notNull()
      .references(() => user.id),
    status: text("status", { enum: ["pending", "paid", "shipped", "cancelled"] })
      .notNull()
      .default("pending"),
    subtotalCents: integer("subtotal_cents").notNull(),
    shippingCents: integer("shipping_cents").notNull().default(0),
    totalCents: integer("total_cents").notNull(),
    currency: text("currency").notNull().default("usd"),
    stripePaymentIntentId: text("stripe_payment_intent_id").unique(),
    carrier: text("carrier"),
    trackingNumber: text("tracking_number"),
    shipTo: text("ship_to", { mode: "json" }).$type<ShipTo>(),
    createdAt: createdAt(),
    paidAt: integer("paid_at", { mode: "timestamp_ms" }),
    shippedAt: integer("shipped_at", { mode: "timestamp_ms" }),
  },
  (t) => [
    index("order_seller_idx").on(t.sellerId, t.createdAt),
    index("order_buyer_idx").on(t.buyerId),
  ],
);

export const orderItem = sqliteTable(
  "order_item",
  {
    id: id(),
    orderId: text("order_id")
      .notNull()
      .references(() => order.id, { onDelete: "cascade" }),
    productId: text("product_id").references(() => product.id, { onDelete: "set null" }),
    variantId: text("variant_id").references(() => productVariant.id, { onDelete: "set null" }),
    // Snapshot at purchase, so edits or deletes never change past orders.
    title: text("title").notNull(),
    variantLabel: text("variant_label"),
    qty: integer("qty").notNull(),
    unitPriceCents: integer("unit_price_cents").notNull(),
  },
  (t) => [index("order_item_order_idx").on(t.orderId)],
);

// Only commerce tables here, so this part never overwrites authRelations' `user` entry.
export const commerceRelations = defineRelationsPart(
  { product, productVariant, video, order, orderItem },
  (r) => ({
    product: {
      variants: r.many.productVariant({ from: r.product.id, to: r.productVariant.productId }),
      videos: r.many.video({ from: r.product.id, to: r.video.productId }),
    },
    productVariant: {
      product: r.one.product({ from: r.productVariant.productId, to: r.product.id }),
    },
    video: {
      product: r.one.product({ from: r.video.productId, to: r.product.id }),
    },
    order: {
      items: r.many.orderItem({ from: r.order.id, to: r.orderItem.orderId }),
    },
    orderItem: {
      order: r.one.order({ from: r.orderItem.orderId, to: r.order.id }),
    },
  }),
);

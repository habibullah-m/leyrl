// apps/server/src/lib/stripe.ts
import type { Database } from "@leyrl/db";
import { order, product, productVariant } from "@leyrl/db/schema/commerce";
import { and, eq, sql } from "drizzle-orm";
import Stripe from "stripe";

import { ENV } from "../env.server";

let client: Stripe | undefined;

export function stripe() {
  client ??= new Stripe(ENV.STRIPE_SECRET_KEY, {
    httpClient: Stripe.createFetchHttpClient(),
  });
  return client;
}

/** POST /api/stripe/webhook — verifies the signature, then marks the order paid. */
export async function handleStripeWebhook(request: Request, db: Database) {
  const signature = request.headers.get("stripe-signature");
  if (!signature) return new Response("Missing signature", { status: 400 });

  let event: Stripe.Event;
  try {
    // Workers need async verification (SubtleCrypto).
    event = await stripe().webhooks.constructEventAsync(
      await request.text(),
      signature,
      ENV.STRIPE_WEBHOOK_SECRET,
      undefined,
      Stripe.createSubtleCryptoProvider(),
    );
  } catch (err) {
    console.error("Stripe signature check failed", err);
    return new Response("Invalid signature", { status: 400 });
  }

  if (event.type === "payment_intent.succeeded") {
    const orderId = event.data.object.metadata.orderId;
    if (orderId) await markOrderPaid(db, orderId);
  }

  return Response.json({ received: true });
}

async function markOrderPaid(db: Database, orderId: string) {
  const row = await db.query.order.findFirst({ where: { id: orderId }, with: { items: true } });
  // Stripe can retry; only a pending order changes.
  if (!row || row.status !== "pending") return;

  const stockAndSales = row.items.flatMap((item) => [
    ...(item.productId
      ? [
          db
            .update(product)
            .set({ soldCount: sql`${product.soldCount} + ${item.qty}` })
            .where(eq(product.id, item.productId)),
        ]
      : []),
    ...(item.variantId
      ? [
          db
            .update(productVariant)
            .set({ stock: sql`max(${productVariant.stock} - ${item.qty}, 0)` })
            .where(eq(productVariant.id, item.variantId)),
        ]
      : []),
  ]);

  await db.batch([
    db
      .update(order)
      .set({ status: "paid", paidAt: new Date() })
      .where(and(eq(order.id, orderId), eq(order.status, "pending"))),
    ...stockAndSales,
  ]);
  // TODO: notify the seller (the dashboard already polls every 5s).
}

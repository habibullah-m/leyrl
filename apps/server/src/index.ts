// apps/server/src/index.ts
import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";

import { ENV } from "./env.server";
import { handleStripeWebhook } from "./lib/stripe";
import { seller } from "./routes/seller";
import { shop } from "./routes/shop";
import { createAuth, getDb } from "./services";

const app = new Hono();

app.use(logger());
app.use(
  "/*",
  cors({
    origin: ENV.CORS_ORIGIN,
    allowMethods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allowHeaders: ["Content-Type", "Authorization"],
    credentials: true,
  }),
);

app.on(["POST", "GET"], "/api/auth/*", async (c) => (await createAuth()).handler(c.req.raw));

// Stripe calls this directly; it needs the raw body, so it stays outside the typed routes.
app.post("/api/stripe/webhook", (c) => handleStripeWebhook(c.req.raw, getDb()));

app.get("/", (c) => c.text("OK"));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

// Typed routes for the hc clients (web and native).
const routes = app.route("/api/seller", seller).route("/api/shop", shop);

export type AppType = typeof routes;
export default app;

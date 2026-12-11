import { Hono } from "hono";
import { cors } from "hono/cors";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";

import { ENV } from "./env.server";
import { seller } from "./routes/seller";
import { createAuth } from "./services";

const app = new Hono<{Bindings: typeof ENV}>();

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

app.get("/", (c) => c.text("OK"));

app.onError((err, c) => {
  if (err instanceof HTTPException) {
    return c.json({ error: err.message }, err.status);
  }
  console.error(err);
  return c.json({ error: "Something went wrong" }, 500);
});

// Typed routes for the hc client. Add shopper routes with another .route() here.
const routes = app.route("/api/seller", seller);

export type AppType = typeof routes;
export default app;

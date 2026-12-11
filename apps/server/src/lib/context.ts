import type { Session } from "@leyrl/auth";
import type { Database } from "@leyrl/db";
import { createMiddleware } from "hono/factory";
import { HTTPException } from "hono/http-exception";

import { createAuth, getDb } from "../services";

type User = Session["user"];

/** Public and shopper routes: user may be null. */
export type AppEnv = { Variables: { db: Database; user: User | null } };

/** Seller routes: user is always a signed-in seller. */
export type SellerEnv = { Variables: { db: Database; user: User } };

async function loadSession(headers: Headers) {
  const db = getDb();
  const auth = await createAuth(db);
  const session = await auth.api.getSession({ headers });
  return { db, user: session?.user ?? null };
}

export const withSession = createMiddleware<AppEnv>(async (c, next) => {
  const { db, user } = await loadSession(c.req.raw.headers);
  c.set("db", db);
  c.set("user", user);
  await next();
});

export const requireSeller = createMiddleware<SellerEnv>(async (c, next) => {
  const { db, user } = await loadSession(c.req.raw.headers);
  if (!user) {
    throw new HTTPException(401, { message: "Sign in required" });
  }
  if (user.accountType !== "seller") {
    throw new HTTPException(403, { message: "Seller account required" });
  }
  c.set("db", db);
  c.set("user", user);
  await next();
});

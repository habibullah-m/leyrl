// apps/native/lib/shop-client.ts
import { initPaymentSheet, presentPaymentSheet } from "@stripe/stripe-react-native";
import * as Linking from "expo-linking";
import { type ClientResponse, hc } from "hono/client";

// Type-only import: nothing from the server is bundled into the app.
import type { AppType } from "../../server/src/index";
import { authClient } from "@/lib/auth-client";

const client = hc<AppType>(process.env.EXPO_PUBLIC_SERVER_URL as string, {
  // Better Auth's Expo client keeps the session cookie in SecureStore; send it by hand.
  fetch: async (input: RequestInfo | URL, init?: RequestInit) => {
    const headers = new Headers(init?.headers);
    // getCookie() is async in this Better Auth version.
    const cookie = await authClient.getCookie();
    if (cookie) headers.set("Cookie", cookie);
    return fetch(input, { ...init, headers, credentials: "omit" });
  },
});

/** Typed client for /api/shop/* — e.g. shop.feed.$get({ query: {} }) */
export const shop = client.api.shop;

type AnyResponse = ClientResponse<any, any, any>;
type SuccessJson<R> =
  Exclude<R, ClientResponse<any, 400, any>> extends ClientResponse<infer T, any, any> ? T : never;

export async function fetchJson<R extends AnyResponse>(request: Promise<R>): Promise<SuccessJson<R>> {
  const res = await request;
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
    throw new Error(typeof body?.error === "string" ? body.error : `${res.status} ${res.statusText}`);
  }
  return res.json() as Promise<SuccessJson<R>>;
}

export function formatMoney(cents: number, currency = "usd") {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** Buy now: create the order, open PaymentSheet, return the outcome. */
export async function buyNow(variantId: string, qty = 1) {
  const { orderId, clientSecret } = await fetchJson(
    shop.checkout.$post({ json: { variantId, qty } }),
  );
  if (!clientSecret) throw new Error("Payment could not start");

  const setup = await initPaymentSheet({
    paymentIntentClientSecret: clientSecret,
    merchantDisplayName: "leyrl",
    returnURL: Linking.createURL("stripe-redirect"),
  });
  if (setup.error) throw new Error(setup.error.message);

  const result = await presentPaymentSheet();
  if (result.error) {
    if (result.error.code === "Canceled") return { status: "canceled" as const, orderId };
    throw new Error(result.error.message);
  }
  return { status: "paid" as const, orderId };
}

// apps/web/src/lib/api.ts
import { useRouter } from "@tanstack/react-router";
import { type ClientResponse, hc } from "hono/client";
import { useEffect } from "react";

// Type-only import: nothing from the server is bundled into the web app.
import type { AppType } from "../../../server/src/index";

const client = hc<AppType>(import.meta.env.VITE_SERVER_URL as string, {
  fetch: (input: RequestInfo | URL, init?: RequestInit) =>
    fetch(input, { ...init, credentials: "include" }),
});

/** Typed client for /api/seller/* — e.g. seller.products.$get() */
export const seller = client.api.seller;

type AnyResponse = ClientResponse<any, any, any>;

// zValidator adds a typed 400 branch (the zod error); drop it so callers get the success body.
type SuccessJson<R> =
  Exclude<R, ClientResponse<any, 400, any>> extends ClientResponse<infer T, any, any> ? T : never;

async function toError(res: AnyResponse) {
  const body = (await res.json().catch(() => null)) as { error?: unknown } | null;
  if (typeof body?.error === "string") return new Error(body.error);
  if (res.status === 400) return new Error("Some fields are invalid. Check the form.");
  return new Error(`${res.status} ${res.statusText}`);
}

/** Await a client call, throw a readable error if it failed, return the success JSON. */
export async function fetchJson<R extends AnyResponse>(
  request: Promise<R>,
): Promise<SuccessJson<R>> {
  const res = await request;
  if (!res.ok) throw await toError(res);
  return res.json() as Promise<SuccessJson<R>>;
}

/** Same as fetchJson for calls with no body (204). */
export async function fetchOk(request: Promise<AnyResponse>): Promise<void> {
  const res = await request;
  if (!res.ok) throw await toError(res);
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : "Something went wrong";

export function formatMoney(cents: number, currency = "usd") {
  return new Intl.NumberFormat(undefined, {
    style: "currency",
    currency: currency.toUpperCase(),
  }).format(cents / 100);
}

/** POST a file to a Stream direct-upload URL, reporting progress (0–100). */
export function uploadToStream(uploadURL: string, file: File, onProgress?: (pct: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", uploadURL);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress?.(Math.round((event.loaded / event.total) * 100));
    };
    xhr.onload = () =>
      xhr.status >= 200 && xhr.status < 300
        ? resolve()
        : reject(new Error(`Video upload failed (${xhr.status})`));
    xhr.onerror = () => reject(new Error("Video upload failed"));

    const form = new FormData();
    form.append("file", file);
    xhr.send(form);
  });
}

/** Re-run one route's loader every `ms` — cheap stand-in for realtime. */
export function useAutoRefresh(routeId: string, ms = 5000) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => {
      router.invalidate({ filter: (match) => match.routeId === routeId });
    }, ms);
    return () => clearInterval(timer);
  }, [router, routeId, ms]);
}

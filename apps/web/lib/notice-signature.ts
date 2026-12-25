import { createHmac, timingSafeEqual } from "node:crypto";

const TOLERANCE_SECONDS = 300;

/** Stripe and RevenueCat sign the same way: `t=<seconds>,v1=<hex>` over "<t>.<raw body>". */
export function signatureOk(header: string | null, raw: string, secret: string, nowSeconds: number): boolean {
  if (!header || !secret) return false;
  const parts = header.split(",").map((part) => part.trim().split("=", 2) as [string, string | undefined]);
  const at = parts.find(([key]) => key === "t")?.[1];
  if (!at || !/^\d{1,12}$/.test(at) || Math.abs(nowSeconds - Number(at)) > TOLERANCE_SECONDS) return false;
  const wanted = createHmac("sha256", secret).update(`${at}.${raw}`, "utf8").digest();
  return parts.some(([key, value]) => {
    if (key !== "v1" || !value || !/^[0-9a-f]{64}$/i.test(value)) return false;
    return timingSafeEqual(Buffer.from(value, "hex"), wanted);
  });
}

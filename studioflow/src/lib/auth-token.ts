// Session token = HMAC-SHA256(APP_PASSWORD, "studioflow-session"). Works in the proxy (Web Crypto) and in routes.
export async function sessionToken(password: string) {
  const enc = new TextEncoder();
  const key = await crypto.subtle.importKey("raw", enc.encode(password), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("HMAC", key, enc.encode("studioflow-session"));
  return [...new Uint8Array(sig)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
export const COOKIE = "sf_session";

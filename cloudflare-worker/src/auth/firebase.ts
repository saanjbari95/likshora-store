/**
 * Firebase ID Token Verification for Cloudflare Workers (Web Crypto RS256).
 * Validates issuer, audience, expiry, signature, and subject strictly against
 * Google's public JWKS keys — zero Firebase Admin private key needed in Workers!
 */

export interface VerifiedFirebaseToken {
  uid: string;
  email: string;
  name?: string;
  emailVerified: boolean;
  claims: Record<string, unknown>;
}

interface JwkKey {
  kid: string;
  kty: string;
  alg?: string;
  n: string;
  e: string;
}

const JWKS_URL = "https://www.googleapis.com/service_accounts/v1/jwk/securetoken@system.gserviceaccount.com";

let cachedKeys: { keys: JwkKey[]; expiresAt: number } | null = null;

function base64UrlToUint8Array(input: string): Uint8Array {
  const pad = "=".repeat((4 - (input.length % 4)) % 4);
  const b64 = (input + pad).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const bytes = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

function decodeJwtPart(part: string): Record<string, unknown> {
  const bytes = base64UrlToUint8Array(part);
  return JSON.parse(new TextDecoder().decode(bytes));
}

async function getFirebaseJwks(): Promise<JwkKey[]> {
  if (cachedKeys && Date.now() < cachedKeys.expiresAt) {
    return cachedKeys.keys;
  }
  const res = await fetch(JWKS_URL);
  if (!res.ok) throw new Error("Unable to fetch Firebase public JWKS keys");
  const cacheControl = res.headers.get("cache-control") || "";
  const maxAgeMatch = cacheControl.match(/max-age=(\d+)/);
  const ttlMs = maxAgeMatch ? Math.max(60, Number(maxAgeMatch[1])) * 1000 : 3600_000;
  const body = (await res.json()) as { keys: JwkKey[] };
  cachedKeys = { keys: body.keys || [], expiresAt: Date.now() + ttlMs };
  return cachedKeys.keys;
}

export async function verifyFirebaseIdToken(
  token: string,
  projectId: string
): Promise<VerifiedFirebaseToken> {
  if (!projectId || projectId.startsWith("REPLACE_")) {
    throw new Error("FIREBASE_PROJECT_ID is not configured");
  }

  const parts = token.split(".");
  if (parts.length !== 3) throw new Error("Malformed JWT");

  const header = decodeJwtPart(parts[0]);
  const payload = decodeJwtPart(parts[1]);

  if (header.alg !== "RS256" || typeof header.kid !== "string") {
    throw new Error("Invalid token algorithm or key id");
  }

  const now = Math.floor(Date.now() / 1000);
  const expectedIssuer = `https://securetoken.google.com/${projectId}`;

  if (payload.aud !== projectId) throw new Error("Invalid token audience");
  if (payload.iss !== expectedIssuer) throw new Error("Invalid token issuer");
  if (typeof payload.exp !== "number" || payload.exp <= now) throw new Error("Token expired");
  if (typeof payload.iat !== "number" || payload.iat > now + 60) throw new Error("Invalid issued-at claim");
  if (typeof payload.sub !== "string" || !payload.sub) throw new Error("Missing subject UID");

  const jwks = await getFirebaseJwks();
  const jwk = jwks.find((k) => k.kid === header.kid);
  if (!jwk) throw new Error("Unknown signing key id");

  const cryptoKey = await crypto.subtle.importKey(
    "jwk",
    { kty: "RSA", n: jwk.n, e: jwk.e, alg: "RS256", ext: true },
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false,
    ["verify"]
  );

  const signingInput = new TextEncoder().encode(`${parts[0]}.${parts[1]}`);
  const signature = base64UrlToUint8Array(parts[2]);
  const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", cryptoKey, signature, signingInput);
  if (!valid) throw new Error("Invalid token signature");

  return {
    uid: payload.sub,
    email: typeof payload.email === "string" ? payload.email.toLowerCase() : "",
    name: typeof payload.name === "string" ? payload.name : undefined,
    emailVerified: payload.email_verified === true,
    claims: payload,
  };
}

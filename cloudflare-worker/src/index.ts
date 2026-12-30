/**
 * LIKSHORA STORE — Cloudflare Worker API Entrypoint (Starter Architecture)
 * Connects Firebase Authentication (RS256 ID token verification) ->
 * Cloudflare D1 Database (users, roles, catalog, orders, content) + R2 Media.
 *
 * NOTE: Do NOT cut over production traffic until Supabase data export,
 * Firebase user migration, remaining route ports (cart, wishlist, orders,
 * Razorpay, Shiprocket, reviews), and full end-to-end testing are complete.
 */

import { verifyFirebaseIdToken } from "./auth/firebase";

export interface Env {
  DB: D1Database;
  MEDIA: R2Bucket;
  FIREBASE_PROJECT_ID: string;
  CORS_ORIGINS: string;
  R2_PUBLIC_BASE_URL: string;
}

interface D1User {
  id: string;
  firebase_uid: string | null;
  name: string;
  email: string;
  phone: string;
  role: "customer" | "admin";
  status: "Active" | "Blocked";
  created_at: string;
  updated_at: string;
}

function buildCorsHeaders(req: Request, env: Env): Record<string, string> {
  const origin = req.headers.get("Origin") || "";
  const allowed = (env.CORS_ORIGINS || "").split(",").map((s) => s.trim()).filter(Boolean);
  const allowOrigin = allowed.includes(origin) ? origin : allowed[0] || "https://likshora.com";
  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization, Idempotency-Key, X-Idempotency-Key",
    "Access-Control-Allow-Credentials": "true",
    "Vary": "Origin",
  };
}

function json(data: unknown, status: number, cors: Record<string, string>, isPrivate = false): Response {
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    ...cors,
  };
  if (isPrivate) {
    headers["Cache-Control"] = "private, no-store, no-cache, must-revalidate";
    headers["Pragma"] = "no-cache";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

async function resolveAuthenticatedUser(req: Request, env: Env): Promise<D1User | null> {
  const auth = req.headers.get("Authorization") || "";
  if (!auth.startsWith("Bearer ")) return null;
  const token = auth.slice(7).trim();
  if (!token) return null;

  const decoded = await verifyFirebaseIdToken(token, env.FIREBASE_PROJECT_ID);

  // Look up user strictly in D1 (single source of truth for roles)
  let user = await env.DB.prepare(
    "SELECT id, firebase_uid, name, email, phone, role, status, created_at, updated_at FROM users WHERE firebase_uid = ?1 OR email = ?2 LIMIT 1"
  )
    .bind(decoded.uid, decoded.email)
    .first<D1User>();

  if (!user) {
    // First-time Firebase user always defaults strictly to 'customer'
    const newId = decoded.uid;
    const displayName = decoded.name || decoded.email.split("@")[0] || "Customer";
    await env.DB.prepare(
      "INSERT INTO users (id, firebase_uid, name, email, phone, role, status) VALUES (?1, ?2, ?3, ?4, '', 'customer', 'Active')"
    )
      .bind(newId, decoded.uid, displayName, decoded.email)
      .run();

    user = await env.DB.prepare(
      "SELECT id, firebase_uid, name, email, phone, role, status, created_at, updated_at FROM users WHERE id = ?1"
    )
      .bind(newId)
      .first<D1User>();
  } else if (!user.firebase_uid) {
    // Link existing migrated user profile to their Firebase UID on first login
    await env.DB.prepare("UPDATE users SET firebase_uid = ?1 WHERE id = ?2")
      .bind(decoded.uid, user.id)
      .run();
    user.firebase_uid = decoded.uid;
  }

  return user;
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const cors = buildCorsHeaders(req, env);
    if (req.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors });
    }

    const url = new URL(req.url);
    const path = url.pathname;

    try {
      if (path === "/api/v1/health" && req.method === "GET") {
        return json({ success: true, runtime: "cloudflare-workers", db: "d1" }, 200, cors);
      }

      // Verified profile & role endpoint (never trusts frontend roles)
      if (path === "/api/v1/auth/me" && req.method === "GET") {
        const user = await resolveAuthenticatedUser(req, env);
        if (!user) return json({ success: false, error: "Unauthorized" }, 401, cors, true);
        if (user.status !== "Active") return json({ success: false, error: "Account deactivated" }, 403, cors, true);
        return json({ success: true, data: { ...user, is_active: user.status === "Active" } }, 200, cors, true);
      }

      // Public catalog read
      if (path === "/api/v1/products" && req.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM products WHERE is_active = 1 ORDER BY created_at DESC LIMIT 100"
        ).all();
        return json({ success: true, data: results }, 200, cors);
      }

      // Public categories read
      if (path === "/api/v1/categories" && req.method === "GET") {
        const { results } = await env.DB.prepare(
          "SELECT * FROM categories WHERE is_active = 1 ORDER BY name ASC"
        ).all();
        return json({ success: true, data: results }, 200, cors);
      }

      // Admin-only guard example: /api/v1/admin/*
      if (path.startsWith("/api/v1/admin/")) {
        const user = await resolveAuthenticatedUser(req, env);
        if (!user) return json({ success: false, error: "Unauthorized" }, 401, cors, true);
        if (user.role !== "admin") return json({ success: false, error: "Admin privileges required" }, 403, cors, true);

        if (path === "/api/v1/admin/orders" && req.method === "GET") {
          const { results } = await env.DB.prepare(
            "SELECT * FROM orders ORDER BY created_at DESC LIMIT 100"
          ).all();
          return json({ success: true, data: results }, 200, cors, true);
        }

        if (path === "/api/v1/admin/upload" && req.method === "POST") {
          const form = await req.formData();
          const file = form.get("file");
          if (!(file instanceof File)) {
            return json({ success: false, error: "No file provided" }, 400, cors, true);
          }
          const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
          if (!["jpg", "jpeg", "png", "webp"].includes(ext)) {
            return json({ success: false, error: "Only JPG, JPEG, PNG, and WEBP allowed" }, 400, cors, true);
          }
          if (file.size > 5 * 1024 * 1024) {
            return json({ success: false, error: "File exceeds 5MB limit" }, 400, cors, true);
          }
          const key = `products/${crypto.randomUUID()}.${ext}`;
          await env.MEDIA.put(key, await file.arrayBuffer(), {
            httpMetadata: { contentType: file.type || "image/jpeg" },
          });
          return json(
            { success: true, data: { url: `${env.R2_PUBLIC_BASE_URL.replace(/\/+$/, "")}/${key}`, filename: key, storage: "r2" } },
            201,
            cors,
            true
          );
        }
      }

      return json({ success: false, error: "Endpoint not yet ported to Cloudflare Worker" }, 501, cors);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Internal server error";
      const isAuthErr = /token|jwt|issuer|audience|signature|expired|jwks/i.test(msg);
      return json({ success: false, error: isAuthErr ? "Unauthorized" : msg }, isAuthErr ? 401 : 500, cors, true);
    }
  },
};

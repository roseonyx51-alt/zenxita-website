const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const TABLES = {
  products: {
    columns: ["name", "slug", "description", "category", "price_label", "image_url", "status", "featured"],
    required: ["name", "slug"],
    order: "created_at.desc"
  },
  news: {
    columns: ["title", "slug", "excerpt", "content", "cover_image", "status", "published_at"],
    required: ["title", "slug"],
    order: "created_at.desc"
  },
  partners: {
    columns: ["name", "description", "logo_url", "website_url", "status"],
    required: ["name"],
    order: "created_at.desc"
  },
  administrators: {
    table: "admin_users", columns: [], required: [], order: "created_at.desc", readOnly: true
  },
  newsletter: {
    table: "newsletter_subscribers",
    columns: ["email", "is_active"],
    required: ["email"],
    order: "subscribed_at.desc",
    readOnly: true
  }
};

function send(res, status, body) {
  return res.status(status).json(body);
}

async function verifyAdmin(req) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return { error: 401, message: "Authentication required." };
  if (!SUPABASE_URL || !SERVICE_KEY) return { error: 500, message: "Admin service is not configured." };

  const auth = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!auth.ok) return { error: 401, message: "Your session is invalid or expired. Sign in again." };
  const user = await auth.json();
  if (!user?.id) return { error: 401, message: "Authentication required." };

  const url = new URL(`${SUPABASE_URL}/rest/v1/admin_users`);
  url.searchParams.set("select", "id,role");
  url.searchParams.set("id", `eq.${user.id}`);
  url.searchParams.set("limit", "1");
  const membership = await fetch(url, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!membership.ok) return { error: 500, message: "Could not verify administrator access." };
  const rows = await membership.json();
  if (!Array.isArray(rows) || rows.length !== 1 ||
      !["owner", "admin", "editor"].includes(rows[0].role)) {
    return { error: 403, message: "Administrator access required." };
  }
  return { user, role: rows[0].role };
}

function cleanRecord(input, config) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const result = {};
  for (const key of config.columns) {
    if (Object.prototype.hasOwnProperty.call(input, key)) result[key] = input[key];
  }
  return result;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  const auth = await verifyAdmin(req).catch(() => ({ error: 500, message: "Administrator verification failed." }));
  if (auth.error) return send(res, auth.error, { error: auth.message });

  const type = String(req.query.type || req.body?.type || "").toLowerCase();
  const config = TABLES[type];
  if (!config) return send(res, 400, { error: "Unknown content section." });

  const table = config.table || type;
  const base = `${SUPABASE_URL}/rest/v1/${table}`;
  const headers = {
    apikey: SERVICE_KEY,
    Authorization: `Bearer ${SERVICE_KEY}`,
    "Content-Type": "application/json"
  };

  try {
    if (req.method === "GET") {
      const url = new URL(base);
      url.searchParams.set("select", "*");
      url.searchParams.set("order", config.order);
      url.searchParams.set("limit", "200");
      const response = await fetch(url, { headers });
      if (!response.ok) {
        console.error("Admin content GET failed:", table, response.status);
        return send(res, 500, { error: "Could not load this section." });
      }
      return send(res, 200, { items: await response.json() });
    }

    if (req.method === "POST") {
      if (config.readOnly) return send(res, 405, { error: "This section cannot be edited here." });
      const record = cleanRecord(req.body?.record, config);
      if (!record || config.required.some(key => !String(record[key] ?? "").trim())) {
        return send(res, 400, { error: "Please complete all required fields." });
      }
      if (type === "news" && record.status === "published" && !record.published_at) {
        record.published_at = new Date().toISOString();
      }
      const response = await fetch(base, {
        method: "POST",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify(record)
      });
      if (!response.ok) {
        const detail = await response.text();
        console.error("Admin content INSERT failed:", table, response.status, detail);
        return send(res, response.status === 409 ? 409 : 500, { error: "Could not save this item. Check for a duplicate slug or email." });
      }
      return send(res, 201, { item: (await response.json())[0] });
    }

    if (req.method === "PATCH") {
      if (config.readOnly) return send(res, 405, { error: "This section cannot be edited here." });
      const id = req.body?.id;
      const record = cleanRecord(req.body?.record, config);
      if (!id || !record || !Object.keys(record).length) return send(res, 400, { error: "An item ID and changes are required." });
      if (type === "news" && record.status === "published" && !record.published_at) record.published_at = new Date().toISOString();
      const url = new URL(base);
      url.searchParams.set("id", `eq.${id}`);
      const response = await fetch(url, {
        method: "PATCH",
        headers: { ...headers, Prefer: "return=representation" },
        body: JSON.stringify({ ...record, updated_at: new Date().toISOString() })
      });
      if (!response.ok) {
        console.error("Admin content UPDATE failed:", table, response.status);
        return send(res, 500, { error: "Could not update this item." });
      }
      const rows = await response.json();
      if (!rows.length) return send(res, 404, { error: "Item not found." });
      return send(res, 200, { item: rows[0] });
    }

    if (req.method === "DELETE") {
      if (config.readOnly && !["owner", "admin"].includes(auth.role)) {
        return send(res, 403, { error: "Only an owner or administrator can remove subscribers." });
      }
      if (config.readOnly) {
        const id = req.query.id;
        if (!id) return send(res, 400, { error: "Subscriber ID is required." });
        const url = new URL(base);
        url.searchParams.set("id", `eq.${id}`);
        const response = await fetch(url, { method: "DELETE", headers });
        if (!response.ok) return send(res, 500, { error: "Could not remove subscriber." });
        return send(res, 200, { success: true });
      }
      if (!["owner", "admin"].includes(auth.role)) return send(res, 403, { error: "Only an owner or administrator can delete content." });
      const id = req.query.id;
      if (!id) return send(res, 400, { error: "Item ID is required." });
      const url = new URL(base);
      url.searchParams.set("id", `eq.${id}`);
      const response = await fetch(url, { method: "DELETE", headers });
      if (!response.ok) return send(res, 500, { error: "Could not delete this item." });
      return send(res, 200, { success: true });
    }

    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return send(res, 405, { error: "Method not allowed." });
  } catch (error) {
    console.error("Admin content API error:", error);
    return send(res, 500, { error: "An unexpected error occurred." });
  }
}

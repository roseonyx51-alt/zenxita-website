const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

function send(res, status, body) {
  return res.status(status).json(body);
}

async function verifyAdmin(req) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ") ? authorization.slice(7).trim() : "";
  if (!token) return { error: 401, message: "Authentication required." };
  if (!SUPABASE_URL || !SERVICE_KEY) return { error: 500, message: "Admin service is not configured." };

  const authResponse = await fetch(`${SUPABASE_URL}/auth/v1/user`, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${token}` }
  });
  if (!authResponse.ok) return { error: 401, message: "Your session is invalid or expired. Sign in again." };
  const user = await authResponse.json();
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

async function countRows(table, filter) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  url.searchParams.set("select", "id");
  if (filter) {
    for (const [key, value] of Object.entries(filter)) url.searchParams.set(key, value);
  }
  const response = await fetch(url, {
    method: "HEAD",
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      Prefer: "count=exact",
      "Range-Unit": "items",
      Range: "0-0"
    }
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Dashboard count failed:", table, response.status, detail);
    throw new Error("Could not load dashboard statistics.");
  }
  const contentRange = response.headers.get("content-range") || "";
  const total = contentRange.split("/")[1];
  const count = Number(total);
  if (!total || !Number.isFinite(count)) throw new Error("Dashboard statistics returned an invalid count.");
  return count;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return send(res, 405, { error: "Method not allowed." });
  }

  const auth = await verifyAdmin(req).catch(() => ({ error: 500, message: "Administrator verification failed." }));
  if (auth.error) return send(res, auth.error, { error: auth.message });

  try {
    const [enquiries, subscribers, products, publishedProducts, news, approvedPartners, administrators] =
      await Promise.all([
        countRows("contacts"),
        countRows("newsletter_subscribers", { is_active: "eq.true" }),
        countRows("products"),
        countRows("products", { status: "eq.published" }),
        countRows("news", { status: "eq.published" }),
        countRows("partners", { status: "eq.approved" }),
        countRows("admin_users")
      ]);

    return send(res, 200, {
      stats: { enquiries, subscribers, products, publishedProducts, news, approvedPartners, administrators },
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error("Admin overview API error:", error);
    return send(res, 500, { error: error.message || "Could not load dashboard statistics." });
  }
}

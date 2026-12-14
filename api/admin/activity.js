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

async function fetchRecent(table, select, orderColumn) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/${table}`);
  url.searchParams.set("select", select);
  url.searchParams.set("order", `${orderColumn}.desc`);
  url.searchParams.set("limit", "5");
  const response = await fetch(url, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!response.ok) {
    const detail = await response.text();
    console.error("Recent activity query failed:", table, response.status, detail);
    throw new Error("Could not load recent activity.");
  }
  return response.json();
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
    const [contacts, subscribers, products, news, partners] = await Promise.all([
      fetchRecent("contacts", "id,name,subject,created_at", "created_at"),
      fetchRecent("newsletter_subscribers", "id,email,subscribed_at", "subscribed_at"),
      fetchRecent("products", "id,name,created_at", "created_at"),
      fetchRecent("news", "id,title,status,created_at", "created_at"),
      fetchRecent("partners", "id,name,status,created_at", "created_at")
    ]);

    const activities = [
      ...contacts.map(item => ({
        type: "Contact enquiry",
        title: item.name || "Website visitor",
        detail: item.subject || "Submitted a contact enquiry",
        createdAt: item.created_at
      })),
      ...subscribers.map(item => ({
        type: "Newsletter subscriber",
        title: item.email || "New subscriber",
        detail: "Subscribed to the ZENXITA newsletter",
        createdAt: item.subscribed_at
      })),
      ...products.map(item => ({
        type: "Product",
        title: item.name || "Product record",
        detail: "Product record created",
        createdAt: item.created_at
      })),
      ...news.map(item => ({
        type: "News",
        title: item.title || "News article",
        detail: "News article added (" + (item.status || "draft") + ")",
        createdAt: item.created_at
      })),
      ...partners.map(item => ({
        type: "Partner",
        title: item.name || "Partner record",
        detail: "Partner record added (" + (item.status || "pending") + ")",
        createdAt: item.created_at
      }))
    ].filter(item => item.createdAt && !Number.isNaN(Date.parse(item.createdAt)))
     .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))
     .slice(0, 10);

    return send(res, 200, {
      activities,
      updatedAt: new Date().toISOString()
    });
  } catch (error) {
    console.error("Admin recent activity API error:", error);
    return send(res, 500, { error: error.message || "Could not load recent activity." });
  }
}

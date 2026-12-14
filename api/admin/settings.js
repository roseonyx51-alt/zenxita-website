const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const DEFAULTS = {
  company_name: "ZENXITA",
  tagline: "Innovating Today. Transforming Tomorrow.",
  contact_phone: "+234 904 233 4698",
  contact_email: "",
  linkedin_url: "",
  instagram_url: "",
  x_url: "",
  seo_title: "ZENXITA | Innovating Today. Transforming Tomorrow.",
  seo_description: "ZENXITA is an emerging technology company building innovative digital products and solutions for a connected world.",
  og_image_url: "",
  homepage_title: "Building the Future",
  homepage_title_accent: "Through Technology.",
  homepage_description: "We are creating innovative digital products, intelligent solutions and technology experiences designed to move businesses and people forward.",
  homepage_cta_text: "Discover ZENXITA",
  homepage_cta_url: "#about"
};
const FIELDS = Object.keys(DEFAULTS);

function send(res, status, body) { return res.status(status).json(body); }

async function verifyManager(req) {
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
  url.searchParams.set("select", "role");
  url.searchParams.set("id", `eq.${user.id}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!response.ok) return { error: 500, message: "Could not verify administrator access." };
  const rows = await response.json();
  if (!Array.isArray(rows) || rows.length !== 1 ||
      !["owner", "admin"].includes(rows[0].role)) {
    return { error: 403, message: "Only the Owner or an Admin can change website settings." };
  }
  return { user };
}

async function readSettings() {
  const url = new URL(`${SUPABASE_URL}/rest/v1/site_settings`);
  url.searchParams.set("select", "settings,updated_at");
  url.searchParams.set("id", "eq.true");
  url.searchParams.set("limit", "1");
  const response = await fetch(url, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!response.ok) throw new Error("Could not read website settings.");
  const rows = await response.json();
  return rows[0] || { settings: DEFAULTS, updated_at: null };
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "PUT"].includes(req.method)) {
    res.setHeader("Allow", "GET, PUT");
    return send(res, 405, { error: "Method not allowed." });
  }
  const auth = await verifyManager(req).catch(() => ({ error: 500, message: "Administrator verification failed." }));
  if (auth.error) return send(res, auth.error, { error: auth.message });

  try {
    if (req.method === "GET") {
      const row = await readSettings();
      return send(res, 200, { settings: { ...DEFAULTS, ...(row.settings || {}) }, updatedAt: row.updated_at });
    }

    const incoming = req.body?.settings;
    if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
      return send(res, 400, { error: "A settings object is required." });
    }
    const settings = {};
    for (const key of FIELDS) {
      const value = incoming[key] === undefined ? DEFAULTS[key] : incoming[key];
      if (typeof value !== "string" || value.length > 500) {
        return send(res, 400, { error: "Invalid value for " + key + "." });
      }
      settings[key] = value.trim();
    }
    if (!settings.company_name || !settings.tagline) {
      return send(res, 400, { error: "Company name and tagline are required." });
    }
    if (settings.contact_email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(settings.contact_email)) {
      return send(res, 400, { error: "Enter a valid contact email address." });
    }
    for (const key of ["linkedin_url", "instagram_url", "x_url", "og_image_url"]) {
      if (settings[key]) {
        let parsed;
        try { parsed = new URL(settings[key]); } catch { return send(res, 400, { error: "Enter a valid URL for " + key + "." }); }
        if (parsed.protocol !== "https:") return send(res, 400, { error: "Links and the social sharing image must use HTTPS." });
      }
    }

    const ctaUrl = settings.homepage_cta_url;
    if (ctaUrl && !ctaUrl.startsWith("#") && !ctaUrl.startsWith("/") && !/^https:\/\//i.test(ctaUrl)) {
      return send(res, 400, { error: "The homepage button destination must be a page anchor, a site path, or an HTTPS URL." });
    }
    const url = new URL(`${SUPABASE_URL}/rest/v1/site_settings`);
    url.searchParams.set("id", "eq.true");
    const response = await fetch(url, {
      method: "PATCH",
      headers: {
        apikey: SERVICE_KEY,
        Authorization: `Bearer ${SERVICE_KEY}`,
        "Content-Type": "application/json",
        Prefer: "return=representation"
      },
      body: JSON.stringify({ settings, updated_at: new Date().toISOString() })
    });
    if (!response.ok) {
      const detail = await response.text();
      console.error("Website settings update failed:", response.status, detail);
      throw new Error("Could not save website settings.");
    }
    const rows = await response.json();
    return send(res, 200, { settings, updatedAt: rows[0]?.updated_at || new Date().toISOString() });
  } catch (error) {
    console.error("Admin settings API error:", error);
    return send(res, 500, { error: error.message || "Could not process website settings." });
  }
}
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

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=300");
  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }
  if (!SUPABASE_URL || !SERVICE_KEY) {
    return res.status(500).json({ error: "Website settings are not configured." });
  }
  try {
    const url = new URL(`${SUPABASE_URL}/rest/v1/site_settings`);
    url.searchParams.set("select", "settings");
    url.searchParams.set("id", "eq.true");
    url.searchParams.set("limit", "1");
    const response = await fetch(url, {
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
    });
    if (!response.ok) throw new Error("Settings could not be loaded.");
    const rows = await response.json();
    const saved = rows[0]?.settings || {};
    const settings = {};
    for (const key of Object.keys(DEFAULTS)) {
      settings[key] = typeof saved[key] === "string" ? saved[key] : DEFAULTS[key];
    }
    return res.status(200).json({ settings });
  } catch (error) {
    console.error("Public website settings error:", error);
    return res.status(500).json({ error: "Website settings are temporarily unavailable." });
  }
}
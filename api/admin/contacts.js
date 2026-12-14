export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");

  if (req.method !== "GET") {
    res.setHeader("Allow", "GET");
    return res.status(405).json({ error: "Method not allowed." });
  }

  const authorization = req.headers.authorization || "";
  const accessToken = authorization.startsWith("Bearer ")
    ? authorization.slice(7).trim()
    : "";

  if (!accessToken) {
    return res.status(401).json({ error: "Authentication required." });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!supabaseUrl || !serviceKey) {
    console.error("Admin contacts API is missing server configuration.");
    return res.status(500).json({ error: "The contacts service is not configured." });
  }

  try {
    // Verify the access token with Supabase Auth; do not trust client session data.
    const authResponse = await fetch(`${supabaseUrl}/auth/v1/user`, {
      method: "GET",
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!authResponse.ok) {
      return res.status(401).json({ error: "Your session is invalid or expired. Please sign in again." });
    }

    const user = await authResponse.json();

    if (!user || !user.id) {
      return res.status(401).json({ error: "Authentication required." });
    }

    // Confirm this authenticated user is explicitly listed as an administrator.
    const adminUrl = new URL(`${supabaseUrl}/rest/v1/admin_users`);
    adminUrl.searchParams.set("select", "id,role");
    adminUrl.searchParams.set("id", `eq.${user.id}`);
    adminUrl.searchParams.set("limit", "1");

    const adminResponse = await fetch(adminUrl, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });

    if (!adminResponse.ok) {
      console.error("Admin membership lookup failed:", adminResponse.status);
      return res.status(500).json({ error: "Could not verify administrator access." });
    }

    const admins = await adminResponse.json();
    if (!Array.isArray(admins) || admins.length !== 1 ||
        !["owner", "admin", "editor"].includes(admins[0].role)) {
      return res.status(403).json({ error: "Administrator access required." });
    }

    // Only after authorization, retrieve the latest 100 contact enquiries.
    const contactsUrl = new URL(`${supabaseUrl}/rest/v1/contacts`);
    contactsUrl.searchParams.set("select", "id,name,email,subject,message,created_at");
    contactsUrl.searchParams.set("order", "created_at.desc");
    contactsUrl.searchParams.set("limit", "100");

    const contactsResponse = await fetch(contactsUrl, {
      headers: {
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      }
    });

    if (!contactsResponse.ok) {
      console.error("Contacts lookup failed:", contactsResponse.status);
      return res.status(500).json({ error: "Could not load contact enquiries." });
    }

    const contacts = await contactsResponse.json();
    return res.status(200).json({ contacts: Array.isArray(contacts) ? contacts : [] });

  } catch (error) {
    console.error("Admin contacts API error:", error);
    return res.status(500).json({ error: "An unexpected error occurred while loading enquiries." });
  }
}

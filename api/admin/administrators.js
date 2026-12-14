const SUPABASE_URL = process.env.SUPABASE_URL;
const SERVICE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;
const SITE_URL = "https://zenxita-website-amqm.vercel.app";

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
  url.searchParams.set("select", "id,role,email");
  url.searchParams.set("id", `eq.${user.id}`);
  url.searchParams.set("limit", "1");
  const membership = await fetch(url, {
    headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` }
  });
  if (!membership.ok) return { error: 500, message: "Could not verify administrator access." };
  const rows = await membership.json();
  if (!Array.isArray(rows) || rows.length !== 1 || !["owner", "admin", "editor"].includes(rows[0].role)) {
    return { error: 403, message: "Administrator access required." };
  }
  return { user, role: rows[0].role };
}

async function adminAuth(path, options = {}) {
  return fetch(`${SUPABASE_URL}/auth/v1/admin/${path}`, {
    ...options,
    headers: {
      apikey: SERVICE_KEY,
      Authorization: `Bearer ${SERVICE_KEY}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });
}

async function getTarget(id) {
  const url = new URL(`${SUPABASE_URL}/rest/v1/admin_users`);
  url.searchParams.set("select", "id,email,role");
  url.searchParams.set("id", `eq.${id}`);
  url.searchParams.set("limit", "1");
  const response = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
  if (!response.ok) throw new Error("Could not load the selected administrator.");
  const rows = await response.json();
  return rows[0] || null;
}

export default async function handler(req, res) {
  res.setHeader("Cache-Control", "no-store");
  if (!["GET", "POST", "PATCH", "DELETE"].includes(req.method)) {
    res.setHeader("Allow", "GET, POST, PATCH, DELETE");
    return send(res, 405, { error: "Method not allowed." });
  }

  const auth = await verifyAdmin(req).catch(() => ({ error: 500, message: "Administrator verification failed." }));
  if (auth.error) return send(res, auth.error, { error: auth.message });
  if (auth.role !== "owner") return send(res, 403, { error: "Only the account owner can manage administrators." });

  try {
    if (req.method === "GET") {
      const url = new URL(`${SUPABASE_URL}/rest/v1/admin_users`);
      url.searchParams.set("select", "id,email,role,created_at");
      url.searchParams.set("order", "created_at.asc");
      url.searchParams.set("limit", "200");
      const response = await fetch(url, { headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}` } });
      if (!response.ok) return send(res, 500, { error: "Could not load administrators." });
      return send(res, 200, { items: await response.json() });
    }

    if (req.method === "POST") {
      const email = String(req.body?.email || "").trim().toLowerCase();
      const role = String(req.body?.role || "editor").toLowerCase();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return send(res, 400, { error: "Enter a valid email address." });
      if (!["admin", "editor"].includes(role)) return send(res, 400, { error: "Choose Admin or Editor. The Owner role cannot be assigned." });

      const inviteUrl = new URL(`${SUPABASE_URL}/auth/v1/invite`);
      inviteUrl.searchParams.set("redirect_to", `${SITE_URL}/admin.html`);
      const invite = await fetch(inviteUrl, {
        method: "POST",
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ email, data: { invited_for: "ZENXITA admin" } })
      });
      const invited = await invite.json().catch(() => ({}));
      if (!invite.ok || !invited.id) {
        const message = String(invited.msg || invited.message || invited.error_description || invited.error || "Unknown invitation error");
        console.error("Supabase admin invite failed:", invite.status, message);
        let error = "Supabase could not send the invitation. Please try again later.";
        if (/already|registered|exists/i.test(message)) error = "This email already has a Supabase account. Check the administrator list or use the existing account.";
        else if (/rate.?limit|too many|after .* seconds/i.test(message)) error = "Supabase email rate limit reached. Wait before sending another invitation.";
        else if (/smtp|email provider|sending email/i.test(message)) error = "Supabase email delivery is not configured correctly. Check Auth email settings.";
        return send(res, invite.status === 422 || invite.status === 409 ? 409 : 400, { error });
      }

      const membership = await fetch(`${SUPABASE_URL}/rest/v1/admin_users`, {
        method: "POST",
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ id: invited.id, email, role })
      });
      if (!membership.ok) {
        await adminAuth(`users/${encodeURIComponent(invited.id)}`, { method: "DELETE" }).catch(() => {});
        const detail = await membership.text();
        console.error("Admin membership insert failed:", membership.status, detail);
        return send(res, 500, { error: "The invitation was created but administrator access could not be assigned. Please check the administrator list before retrying." });
      }
      return send(res, 201, { success: true, message: "Invitation sent.", item: (await membership.json())[0] });
    }

    const id = String(req.body?.id || req.query.id || "").trim();
    if (!id) return send(res, 400, { error: "Administrator ID is required." });
    if (id === auth.user.id) return send(res, 400, { error: "You cannot change or remove your own owner account." });
    const target = await getTarget(id);
    if (!target) return send(res, 404, { error: "Administrator not found." });
    if (target.role === "owner") return send(res, 403, { error: "The Owner account is protected." });

    if (req.method === "PATCH") {
      const role = String(req.body?.role || "").toLowerCase();
      if (!["admin", "editor"].includes(role)) return send(res, 400, { error: "Choose Admin or Editor." });
      const url = new URL(`${SUPABASE_URL}/rest/v1/admin_users`);
      url.searchParams.set("id", `eq.${id}`);
      const response = await fetch(url, {
        method: "PATCH",
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json", Prefer: "return=representation" },
        body: JSON.stringify({ role })
      });
      if (!response.ok) return send(res, 500, { error: "Could not update administrator role." });
      const rows = await response.json();
      if (!rows.length) return send(res, 404, { error: "Administrator not found." });
      return send(res, 200, { success: true, item: rows[0] });
    }

    const membershipUrl = new URL(`${SUPABASE_URL}/rest/v1/admin_users`);
    membershipUrl.searchParams.set("id", `eq.${id}`);
    const removeMembership = await fetch(membershipUrl, {
      method: "DELETE",
      headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" }
    });
    if (!removeMembership.ok) return send(res, 500, { error: "Could not revoke administrator access." });

    const removeUser = await adminAuth(`users/${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!removeUser.ok) {
      const restore = await fetch(`${SUPABASE_URL}/rest/v1/admin_users`, {
        method: "POST",
        headers: { apikey: SERVICE_KEY, Authorization: `Bearer ${SERVICE_KEY}`, "Content-Type": "application/json" },
        body: JSON.stringify({ id: target.id, email: target.email, role: target.role })
      });
      if (!restore.ok) console.error("Could not restore admin membership after Auth deletion failure.");
      return send(res, 500, { error: "Could not fully remove this administrator. Please refresh the list and check the account." });
    }
    return send(res, 200, { success: true });
  } catch (error) {
    console.error("Administrator management API error:", error);
    return send(res, 500, { error: "An unexpected administrator-management error occurred." });
  }
}

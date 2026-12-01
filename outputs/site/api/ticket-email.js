const SUPABASE_URL = "https://wtygvjmlhquzpunewpqb.supabase.co";
const SUPABASE_KEY = "sb_publishable_ADLkfJjZJwW4fnbzKNDjng_EugXwZBD";
const ADMIN_EMAIL = "kaleb.afework@hayatbrown.com";

const escapeHtml = (value = "") => String(value).replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#39;"}[c]));

async function supabase(path, accessToken, options = {}) {
  return fetch(`${SUPABASE_URL}${path}`, {
    ...options,
    headers: { apikey: SUPABASE_KEY, Authorization: `Bearer ${accessToken}`, ...(options.headers || {}) },
  });
}

async function sendEmail({ subject, text, html, idempotencyKey }) {
  const from = process.env.IT_SUPPORT_FROM_EMAIL;
  if (!from) throw new Error("Email sender is not configured in Vercel.");

  if (process.env.IT_EMAIL_PROVIDER === "resend" && process.env.RESEND_API_KEY) {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, "Content-Type": "application/json", "Idempotency-Key": idempotencyKey },
      body: JSON.stringify({ from, to: [ADMIN_EMAIL], subject, text, html }),
    });
    if (!response.ok) throw new Error(`Email provider returned ${response.status}.`);
    return;
  }

  if (process.env.IT_EMAIL_PROVIDER === "microsoft-graph") {
    const { MS_GRAPH_TENANT_ID: tenant, MS_GRAPH_CLIENT_ID: clientId, MS_GRAPH_CLIENT_SECRET: clientSecret } = process.env;
    if (!tenant || !clientId || !clientSecret) throw new Error("Microsoft Graph mail credentials are not configured in Vercel.");
    const tokenResponse = await fetch(`https://login.microsoftonline.com/${encodeURIComponent(tenant)}/oauth2/v2.0/token`, {
      method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, scope: "https://graph.microsoft.com/.default", grant_type: "client_credentials" }),
    });
    if (!tokenResponse.ok) throw new Error(`Microsoft Graph authentication returned ${tokenResponse.status}.`);
    const { access_token: token } = await tokenResponse.json();
    const graphResponse = await fetch(`https://graph.microsoft.com/v1.0/users/${encodeURIComponent(from)}/sendMail`, {
      method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", "client-request-id": idempotencyKey },
      body: JSON.stringify({ message: { subject, body: { contentType: "HTML", content: html }, toRecipients: [{ emailAddress: { address: ADMIN_EMAIL } }] }, saveToSentItems: true }),
    });
    if (!graphResponse.ok) throw new Error(`Microsoft Graph mail send returned ${graphResponse.status}.`);
    return;
  }

  throw new Error("Email sender is not configured in Vercel.");
}

module.exports = async function handler(req, res) {
  if (req.method !== "POST") return res.status(405).json({ error: "Method not allowed." });
  const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  if (!token) return res.status(401).json({ error: "Sign in is required." });

  try {
    const authResponse = await supabase("/auth/v1/user", token);
    if (!authResponse.ok) return res.status(401).json({ error: "Your secure session expired. Sign in again." });
    const user = await authResponse.json();
    const email = String(user.email || "").trim().toLowerCase();
    if (!user.id || user.is_anonymous || !/^[^@]+@hayatbrown\.com$/.test(email)) return res.status(403).json({ error: "An active Hayat Brown work account is required." });

    const body = typeof req.body === "string" ? JSON.parse(req.body) : (req.body || {});
    let subject, text, html, idempotencyKey;

    if (body.action === "test") {
      const adminResponse = await supabase("/rest/v1/rpc/is_it_support_admin", token, { method: "POST", headers: { "Content-Type": "application/json" }, body: "{}" });
      if (!adminResponse.ok || await adminResponse.json() !== true) return res.status(403).json({ error: "Only service desk admins can send a test email." });
      subject = "IT Service Desk email test";
      text = "This is a test notification from the Hayat Brown IT Service Desk. Email delivery is working.";
      html = "<div style=\"font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#202b3c\"><h2>IT Service Desk email test</h2><p>This is a test notification from the Hayat Brown IT Service Desk.</p><p>Email delivery is working.</p></div>";
      idempotencyKey = `test-${Date.now()}-${crypto.randomUUID()}`;
    } else if (body.action === "ticket" && /^[0-9a-f-]{36}$/i.test(String(body.ticketId || ""))) {
      const query = new URLSearchParams({ id: `eq.${body.ticketId}`, select: "id,ticket_number,summary,category,priority,requester_name,requester_email,created_by" });
      const ticketResponse = await supabase(`/rest/v1/it_support_tickets?${query}`, token);
      if (!ticketResponse.ok) return res.status(502).json({ error: "Could not verify the saved ticket." });
      const rows = await ticketResponse.json();
      const ticket = rows[0];
      if (!ticket || ticket.created_by !== user.id || String(ticket.requester_email).toLowerCase() !== email) return res.status(403).json({ error: "Ticket access could not be verified." });
      subject = `New IT request ${ticket.ticket_number}: ${ticket.summary}`;
      text = `A new IT request was submitted.\n\nTicket: ${ticket.ticket_number}\nSummary: ${ticket.summary}\nType: ${ticket.category}\nPriority: ${ticket.priority}\nRequester: ${ticket.requester_name} (${email})\n\nOpen the service desk: https://hayatbrown-it-support.vercel.app/`;
      html = `<div style="font-family:Arial,sans-serif;max-width:600px;margin:auto;color:#202b3c"><h2>New IT request</h2><p><b>Ticket:</b> ${escapeHtml(ticket.ticket_number)}</p><p><b>Summary:</b> ${escapeHtml(ticket.summary)}</p><p><b>Type:</b> ${escapeHtml(ticket.category)}</p><p><b>Priority:</b> ${escapeHtml(ticket.priority)}</p><p><b>Requester:</b> ${escapeHtml(ticket.requester_name)} (${escapeHtml(email)})</p><p><a href="https://hayatbrown-it-support.vercel.app/">Open the service desk</a></p></div>`;
      idempotencyKey = `ticket-${ticket.id}`;
    } else return res.status(400).json({ error: "Invalid email action." });

    await sendEmail({ subject, text, html, idempotencyKey });
    return res.status(200).json({ sent: true, to: ADMIN_EMAIL });
  } catch (error) {
    console.error("IT service desk email failed:", error);
    return res.status(503).json({ error: error.message || "Email delivery is unavailable." });
  }
};


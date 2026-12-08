// This gateway validates the caller with Auth before using the server-only Admin API.
const base = Deno.env.get("SUPABASE_URL")!;
const anonymousKey = Deno.env.get("SUPABASE_ANON_KEY")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store",
};

function reply(status: number, data: object) {
  return Response.json(data, {status, headers: cors});
}

const validId = (value: unknown) => typeof value === "string" &&
  /^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(value);

async function profileRole(id: string, token: string) {
  const response = await fetch(base + "/rest/v1/profiles?select=role,is_active,archived_at&id=eq." + id, {
    headers: {apikey: anonymousKey, Authorization: token},
  });
  if (!response.ok) throw new Error("profile_lookup");
  return (await response.json())[0];
}

async function handle(req: Request) {
  if (req.method === "OPTIONS") return new Response(null, {status:204, headers:cors});
  if (req.method !== "POST") return reply(405,{code:"method"});
  const token = req.headers.get("authorization") || "";
  if (!/^Bearer \S+$/i.test(token)) return reply(401,{code:"sign_in"});
  const checked = await fetch(base + "/auth/v1/user", {headers:{apikey:anonymousKey, Authorization:token}});
  if (!checked.ok) return reply(checked.status >= 500 ? 503 : 401,{code:"sign_in"});
  const actor = await checked.json();
  if (!validId(actor.id)) return reply(401,{code:"sign_in"});
  const profile = await profileRole(actor.id,token);
  if (!profile?.is_active || profile.role !== "admin") return reply(403,{code:"admin_only"});

  const data = await req.json().catch(() => null);
  if (!data || !["create","details","edit","block","restore","reset","remove","unarchive"].includes(data.action)) {
    return reply(400,{code:"invalid"});
  }
  const action = data.action;
  if (action !== "create") {
    if (!validId(data.id) || actor.id === data.id) return reply(400,{code:"employee_only"});
    const target = await profileRole(data.id,token);
    if (target?.role !== "employee") return reply(404,{code:"employee_only"});
    if (action === "remove" && target.archived_at) return reply(200,{id:data.id});
    if (Boolean(target.archived_at) !== (action === "unarchive")) {
      return reply(409,{code:"refresh_team"});
    }
    if (action === "remove") {
      const shifts = await fetch(base + "/rest/v1/shifts?select=id&ended_at=is.null&limit=1&employee_id=eq." + data.id, {
        headers:{apikey:anonymousKey, Authorization:token},
      });
      if (!shifts.ok) return reply(503,{code:"unavailable"});
      if ((await shifts.json()).length) return reply(409,{code:"open_shift"});
    }
  }

  const update: Record<string,unknown> = {};
  if (action === "create" || action === "edit") {
    const name = typeof data.name === "string" ? data.name.trim() : "";
    const email = typeof data.email === "string" ? data.email.trim() : "";
    if (!name || [...name].length > 80 || /[\u0000-\u001f]/.test(name) ||
        email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return reply(400,{code:"identity"});
    update.email = email;
    update.email_confirm = true;
    update.app_metadata = {takt_employee_name:name};
  }
  if (action === "create" || action === "reset") {
    if (typeof data.password !== "string" || data.password.length < 12 ||
        new TextEncoder().encode(data.password).length > 72) return reply(400,{code:"password"});
    update.password = data.password;
  }
  if (["block", "restore", "remove", "unarchive"].includes(action)) {
    update.ban_duration = ["block", "remove"].includes(action) ? "876000h" : "none";
    const metadata: Record<string,unknown> = {takt_access_revision:crypto.randomUUID()};
    if (action === "remove" || action === "unarchive") metadata.takt_removed = action === "remove";
    update.app_metadata = metadata;
  }

  const path = "/auth/v1/admin/users" + (action === "create" ? "" : "/" + data.id);
  const response = await fetch(base + path, {
    method:action === "details" ? "GET" : action === "create" ? "POST" : "PUT",
    headers:{apikey:serviceKey, Authorization:"Bearer " + serviceKey, "Content-Type":"application/json"},
    body:action === "details" ? undefined : JSON.stringify(update),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const code = result.error_code || result.code;
    if (["email_exists","user_already_exists","email_address_not_authorized"].includes(code)) return reply(409,{code:"email_unavailable"});
    if (code === "weak_password") return reply(422,{code:"password"});
    return reply(response.status >= 500 ? 503 : 400, {code:"auth_change"});
  }
  return reply(action === "create" ? 201 : 200, {id:result.id, ...(action === "details" ? {email:result.email} : {})});
}

Deno.serve(async req => {
  try { return await handle(req); }
  catch { return reply(503,{code:"unavailable"}); }
});

const API_VERSION = "2026-01-01";
const SITE = "https://allhospital.vercel.app";
const PLANS = {
  presence_month: { code: "presence_month", name: "Presence Care", amount: 1499, note: "One profile, up to two factual updates per month, quarterly contact recheck and monthly change summary." },
  website_month: { code: "website_month", name: "Website & Directory Care", amount: 4999, note: "Presence Care plus one small website/content update per month, technical profile checks and a monthly activity summary." }
};
const isEnabled = env => env.CASHFREE_ENABLED === "true" && !!env.CASHFREE_APP_ID && !!env.CASHFREE_SECRET_KEY && !!env.CASHFREE_WEBHOOK_SECRET;
const cashfreeBase = env => env.CASHFREE_ENV === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg";
const clean = (v, n = 160) => String(v ?? "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, n);
const validEmail = v => { const e = clean(v,254).toLowerCase(); return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e) ? e : null; };
const validPhone = v => { const d = String(v ?? "").replace(/\D/g,""); const p = d.length > 10 ? d.slice(-10) : d; return /^[6-9]\d{9}$/.test(p) ? p : null; };
function response(origin, data, status = 200) {
  const headers = { "Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", "X-Content-Type-Options":"nosniff", "Referrer-Policy":"no-referrer" };
  if (origin === SITE || (origin && /^https:\/\/allhospital-[a-z0-9-]+-avnis\.vercel\.app$/.test(origin))) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Vary"] = "Origin";
    headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
  }
  return new Response(JSON.stringify(data), { status, headers });
}
async function digest(text) {
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2,"0")).join("");
}
async function accessHash(request) {
  const h = request.headers.get("Authorization") || "";
  if (!h.startsWith("Bearer ")) return null;
  const token = h.slice(7).trim();
  return token.length >= 40 && token.length <= 180 ? digest(token) : null;
}
async function cf(env, path, options = {}) {
  const res = await fetch(cashfreeBase(env) + path, {
    ...options,
    headers: {
      "x-client-id": env.CASHFREE_APP_ID,
      "x-client-secret": env.CASHFREE_SECRET_KEY,
      "x-api-version": API_VERSION,
      "Content-Type": "application/json",
      "Accept": "application/json",
      ...(options.headers || {})
    }
  });
  const text = await res.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch {}
  if (!res.ok) throw new Error("Cashfree API returned " + res.status);
  return body;
}
async function owned(env, id, tokenHash) {
  return env.DB.prepare(
    "SELECT id,business_name,plan_code,plan_name,amount_minor,currency,provider_status,entitlement_status,next_schedule_date,last_payment_status,last_payment_at,cancelled_at,created_at,provider_subscription_ref FROM service_subscriptions WHERE id=? AND access_token_hash=?"
  ).bind(id, tokenHash).first();
}
function publicRecord(row) {
  return {
    id: row.id, businessName: row.business_name, planCode: row.plan_code, planName: row.plan_name,
    amount: row.amount_minor / 100, currency: row.currency, providerStatus: row.provider_status,
    entitlementStatus: row.entitlement_status, nextPaymentDate: row.next_schedule_date,
    lastPaymentStatus: row.last_payment_status, lastPaymentAt: row.last_payment_at,
    cancelledAt: row.cancelled_at, createdAt: row.created_at
  };
}
function entitlement(status, paymentStatus) {
  const s = String(status || "").toUpperCase();
  if (["CANCELLED","COMPLETED","EXPIRED","EXPIRED_CARD"].includes(s)) return "cancelled";
  if (["ON_HOLD","PAUSED"].includes(s)) return "past_due";
  return s === "ACTIVE" && ["SUCCESS","PAID"].includes(String(paymentStatus || "").toUpperCase()) ? "active" : "inactive";
}
async function verifyWebhook(raw, request, env) {
  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");
  if (!signature || !timestamp || !env.CASHFREE_WEBHOOK_SECRET) return false;
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(env.CASHFREE_WEBHOOK_SECRET), { name:"HMAC", hash:"SHA-256" }, false, ["sign"]);
  const expected = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(timestamp + raw)));
  let actual;
  try { actual = Uint8Array.from(atob(signature), c => c.charCodeAt(0)); } catch { return false; }
  if (actual.length !== expected.length) return false;
  let diff = 0; for (let i=0; i<actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}
async function webhook(request, env) {
  if (!isEnabled(env)) return response(null,{error:"Webhook is not configured."},503);
  const raw = await request.text();
  if (raw.length > 256000) return response(null,{error:"Payload too large."},413);
  if (!(await verifyWebhook(raw,request,env))) return response(null,{error:"Invalid webhook signature."},401);
  let event; try { event = JSON.parse(raw); } catch { return response(null,{error:"Invalid JSON."},400); }
  const type = clean(event.type || event.event_type || event.event || "UNKNOWN",100);
  const data = event.data || {};
  const details = data.subscription_details || data.subscription || {};
  const payment = data.payment_details || data.payment || {};
  const id = clean(details.subscription_id || event.subscription_id || "",100);
  const row = id ? await env.DB.prepare("SELECT id,provider_status,last_payment_status FROM service_subscriptions WHERE id=? OR provider_subscription_ref=?").bind(id,id).first() : null;
  const eventHash = await digest((request.headers.get("x-webhook-timestamp") || "") + raw);
  try {
    await env.DB.prepare("INSERT INTO service_subscription_events(event_hash,event_type,subscription_id,provider_subscription_ref,processed_at,processing_status) VALUES(?,?,?,?,CURRENT_TIMESTAMP,'processed')")
      .bind(eventHash,type,row?.id || null,id || null).run();
  } catch { return response(null,{received:true,duplicate:true}); }
  if (!row) return response(null,{received:true,matched:false});
  let pay = row.last_payment_status;
  let paidAt = null;
  if (type.toUpperCase().includes("PAYMENT_SUCCESS")) { pay = "SUCCESS"; paidAt = payment.payment_time || payment.event_time || new Date().toISOString(); }
  if (type.toUpperCase().includes("PAYMENT_FAILED")) pay = "FAILED";
  const status = clean(details.subscription_status || row.provider_status,60);
  await env.DB.prepare(
    "UPDATE service_subscriptions SET provider_status=?,entitlement_status=?,next_schedule_date=?,last_payment_status=?,last_payment_at=COALESCE(?,last_payment_at),cancelled_at=CASE WHEN ?='CANCELLED' THEN CURRENT_TIMESTAMP ELSE cancelled_at END,updated_at=CURRENT_TIMESTAMP WHERE id=?"
  ).bind(status,entitlement(status,pay),details.next_schedule_date || null,pay,paidAt,status.toUpperCase(),row.id).run();
  const paymentId = clean(payment.cf_payment_id || payment.payment_id || payment.paymentId || "",100);
  if (paymentId && ["SUCCESS","FAILED"].includes(pay)) {
    const amount = Number(payment.payment_amount ?? payment.amount ?? 0);
    await env.DB.prepare(
      "INSERT OR IGNORE INTO service_subscription_payments(subscription_id,provider_payment_id,payment_amount_minor,currency,payment_status,payment_message,event_time) VALUES(?,?,?,'INR',?,?,?)"
    ).bind(row.id,paymentId,Number.isFinite(amount) && amount > 0 ? Math.round(amount*100) : 0,pay,clean(payment.payment_message || payment.message || "",250),paidAt).run();
  }
  return response(null,{received:true});
}
async function createSubscription(request, env, origin) {
  if (!isEnabled(env)) return response(origin,{error:"Subscription checkout is not live. Cashfree merchant activation and credentials are pending.",code:"PAYMENTS_NOT_CONFIGURED"},503);
  let body; try { body = await request.json(); } catch { return response(origin,{error:"Invalid request."},400); }
  const plan = PLANS[clean(body.planCode,40)];
  const customerName = clean(body.customerName,100);
  const businessName = clean(body.businessName,140);
  const customerEmail = validEmail(body.customerEmail);
  const customerPhone = validPhone(body.customerPhone);
  if (!plan || !customerName || !businessName || !customerEmail || !customerPhone || body.consent !== true) {
    return response(origin,{error:"Enter valid business, contact and consent details."},400);
  }
  const id = "AH_" + Date.now().toString(36).toUpperCase() + "_" + crypto.randomUUID().replace(/-/g,"").slice(0,16).toUpperCase();
  const manageToken = "ahm_" + crypto.randomUUID().replace(/-/g,"") + crypto.randomUUID().replace(/-/g,"");
  const tokenHash = await digest(manageToken);
  const site = (env.SITE_ORIGIN || SITE).replace(/\/$/,"");
  const payload = {
    subscription_id:id,
    customer_details:{customer_name:customerName,customer_email:customerEmail,customer_phone:customerPhone},
    plan_details:{plan_name:plan.name,plan_type:"PERIODIC",plan_amount:plan.amount,plan_max_amount:plan.amount,plan_max_cycles:0,plan_intervals:1,plan_currency:"INR",plan_interval_type:"MONTH",plan_note:"AllHospital "+plan.name+" monthly service"},
    authorization_details:{authorization_amount:1,authorization_amount_refund:true,payment_methods:["upi","card","enach"]},
    subscription_meta:{return_url:site+"/api/subscriptions/return?sid="+encodeURIComponent(id),notification_channel:["EMAIL","SMS"],session_id_expiry:new Date(Date.now()+3600000).toISOString()},
    subscription_first_charge_time:new Date(Date.now()+86400000).toISOString(),
    subscription_expiry_time:new Date(Date.now()+3*365*86400000).toISOString(),
    subscription_tags:{service:"allhospital",plan:plan.code,internal_id:id}
  };
  await env.DB.prepare(
    "INSERT INTO service_subscriptions(id,business_name,customer_name,customer_email,customer_phone,plan_code,plan_name,billing_interval,amount_minor,currency,provider_status,entitlement_status,access_token_hash,terms_version,consent_at) VALUES(?,?,?,?,?,?,?,'month',?,'INR','CREATING','inactive',?,?,CURRENT_TIMESTAMP)"
  ).bind(id,businessName,customerName,customerEmail,customerPhone,plan.code,plan.name,plan.amount*100,tokenHash,"2026-12-26-v1").run();
  try {
    const result = await cf(env,"/subscriptions",{method:"POST",body:JSON.stringify(payload)});
    if (!result.subscription_session_id) throw new Error("Cashfree did not return a subscription session.");
    await env.DB.prepare("UPDATE service_subscriptions SET provider_subscription_ref=?,provider_session_id=?,provider_status=?,next_schedule_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
      .bind(id,result.subscription_session_id,result.subscription_status || "INITIALIZED",result.next_schedule_date || null,id).run();
    return response(origin,{subscriptionId:id,subscriptionSessionId:result.subscription_session_id,manageToken,mode:env.CASHFREE_ENV === "production" ? "production" : "sandbox"},201);
  } catch {
    await env.DB.prepare("UPDATE service_subscriptions SET provider_status='CREATE_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(id).run();
    return response(origin,{error:"Checkout could not be created. No subscription was activated."},502);
  }
}
async function getStatus(request, env, origin, url) {
  const id = clean(url.searchParams.get("id"),100);
  const tokenHash = await accessHash(request);
  if (!id || !tokenHash) return response(origin,{error:"A private subscription access token is required."},401);
  let row = await owned(env,id,tokenHash);
  if (!row) return response(origin,{error:"Subscription not found."},404);
  if (isEnabled(env) && row.provider_subscription_ref) {
    try {
      const remote = await cf(env,"/subscriptions/"+encodeURIComponent(id),{method:"GET"});
      const status = remote.subscription_status || row.provider_status;
      await env.DB.prepare("UPDATE service_subscriptions SET provider_status=?,next_schedule_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,remote.next_schedule_date || null,id).run();
      row.provider_status = status; row.next_schedule_date = remote.next_schedule_date || null;
    } catch {}
  }
  return response(origin,{subscription:publicRecord(row)});
}
async function cancelSubscription(request, env, origin) {
  if (!isEnabled(env)) return response(origin,{error:"Subscription management is not enabled."},503);
  const tokenHash = await accessHash(request);
  let body; try { body = await request.json(); } catch { return response(origin,{error:"Invalid request."},400); }
  const id = clean(body.id,100);
  const row = id && tokenHash ? await owned(env,id,tokenHash) : null;
  if (!row) return response(origin,{error:"Subscription not found."},404);
  if (["CANCELLED","COMPLETED","EXPIRED"].includes(String(row.provider_status).toUpperCase())) return response(origin,{subscription:publicRecord(row)});
  try {
    const result = await cf(env,"/subscriptions/"+encodeURIComponent(id)+"/manage",{method:"POST",body:JSON.stringify({subscription_id:id,action:"CANCEL"})});
    const status = result.subscription_status || "CANCEL_PENDING";
    await env.DB.prepare("UPDATE service_subscriptions SET provider_status=?,cancelled_at=CURRENT_TIMESTAMP,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(status,id).run();
    return response(origin,{subscription:publicRecord(await owned(env,id,tokenHash) || row),message:"Cancellation requested; provider confirmation updates the status."});
  } catch { return response(origin,{error:"Cancellation could not be confirmed. Retry, or cancel the mandate through your UPI app or bank."},502); }
}
async function providerReturn(env,url) {
  const id = clean(url.searchParams.get("sid"),100);
  if (id && isEnabled(env)) {
    try {
      const remote = await cf(env,"/subscriptions/"+encodeURIComponent(id),{method:"GET"});
      await env.DB.prepare("UPDATE service_subscriptions SET provider_status=?,next_schedule_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(remote.subscription_status || "INITIALIZED",remote.next_schedule_date || null,id).run();
    } catch {}
  }
  return Response.redirect((env.SITE_ORIGIN || SITE)+"/subscription-status/?id="+encodeURIComponent(id),303);
}
async function route(request,env,url) {
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") return new Response(null,{status:204,headers:headers(origin)});
  if (request.method === "GET" && path.endsWith("/health")) return response(origin,{ok:true,service:"AllHospital subscriptions API",paymentsConfigured:isEnabled(env)});
  if (request.method === "GET" && path.endsWith("/plans")) return response(origin,{
    currency:"INR",checkoutEnabled:isEnabled(env),provider:"Cashfree Subscriptions",
    plans:Object.values(PLANS).map(p=>({code:p.code,name:p.name,amount:p.amount,interval:"monthly",currency:"INR",description:p.note})),
    oneTime:{profileSetup:2999,currency:"INR"},custom:{networkFrom:14999,currency:"INR",checkout:false}
  });
  if (request.method === "POST" && path.endsWith("/create")) return createSubscription(request,env,origin);
  if (request.method === "POST" && path.endsWith("/webhook")) return webhook(request,env);
  if ((request.method === "POST" || request.method === "GET") && path.endsWith("/return")) return providerReturn(env,url);
  if (request.method === "GET" && path.endsWith("/status")) return getStatus(request,env,origin,url);
  if (request.method === "POST" && path.endsWith("/cancel")) return cancelSubscription(request,env,origin);
  return response(origin,{error:"Not found."},404);
}
export default {
  async fetch(request,env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && origin !== SITE && !/^https:\/\/allhospital-[a-z0-9-]+-avnis\.vercel\.app$/.test(origin)) return response(null,{error:"Origin not allowed."},403);
    try { return await route(request,env,url); }
    catch { return response(origin,{error:"Service temporarily unavailable."},500); }
  }
};
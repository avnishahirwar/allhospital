const API_VERSION = "2026-01-01";
const SITE_ORIGIN = "https://allhospital.vercel.app";
const TERMS_VERSION = "2026-12-26-v2";
const PLANS = {
  presence_month: {
    code: "presence_month",
    name: "Presence Care",
    amount: 1499,
    description: "One profile, up to two factual updates per month, quarterly contact recheck and monthly change summary."
  },
  website_month: {
    code: "website_month",
    name: "Website & Directory Care",
    amount: 4999,
    description: "Presence Care plus one small website/content update per month, technical profile checks and a monthly activity summary."
  }
};

function allowedOrigin(origin) {
  if (!origin) return true;
  try {
    const u = new URL(origin);
    return origin === SITE_ORIGIN ||
      (u.protocol === "https:" && /^allhospital-[a-z0-9-]+-avnis\.vercel\.app$/.test(u.hostname));
  } catch {
    return false;
  }
}

function responseHeaders(origin) {
  const h = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer"
  };
  if (origin && allowedOrigin(origin)) {
    h["Access-Control-Allow-Origin"] = origin;
    h["Vary"] = "Origin";
    h["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS";
    h["Access-Control-Allow-Headers"] = "Content-Type, Authorization";
  }
  return h;
}

function json(origin, data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: responseHeaders(origin) });
}

function configured(env) {
  return env.CASHFREE_ENABLED === "true" &&
    env.CASHFREE_WEBHOOKS_READY === "true" &&
    !!env.CASHFREE_APP_ID &&
    !!env.CASHFREE_SECRET_KEY;
}

function cashfreeBase(env) {
  return env.CASHFREE_ENV === "production"
    ? "https://api.cashfree.com/pg"
    : "https://sandbox.cashfree.com/pg";
}

async function cashfree(env, path, options = {}) {
  const result = await fetch(cashfreeBase(env) + path, {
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
  const text = await result.text();
  let body = {};
  try { body = text ? JSON.parse(text) : {}; } catch {}
  if (!result.ok) {
    throw new Error("Cashfree API request failed with status " + result.status);
  }
  return body;
}

function clean(value, max = 160) {
  return String(value ?? "").trim().replace(/[\u0000-\u001f\u007f]/g, "").slice(0, max);
}

function validEmail(value) {
  const email = clean(value, 254).toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ? email : null;
}

function validIndianPhone(value) {
  const digits = String(value ?? "").replace(/\D/g, "");
  const phone = digits.length > 10 ? digits.slice(-10) : digits;
  return /^[6-9]\d{9}$/.test(phone) ? phone : null;
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}

async function accessTokenHash(request) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (token.length < 40 || token.length > 180) return null;
  return sha256(token);
}

async function loadOwned(env, id, tokenHash) {
  return env.DB.prepare(
    `SELECT id,business_name,plan_code,plan_name,amount_minor,currency,
            provider_status,entitlement_status,next_schedule_date,last_payment_status,
            last_payment_at,cancelled_at,created_at,provider_subscription_ref
     FROM service_subscriptions
     WHERE id = ? AND access_token_hash = ?`
  ).bind(id, tokenHash).first();
}

function entitlementFor(providerStatus, paymentStatus) {
  const status = String(providerStatus || "").trim().toUpperCase();
  if (["CANCELLED", "CUSTOMER CANCELLED", "CUSTOMER_CANCELLED", "COMPLETED", "EXPIRED", "EXPIRED_CARD"].includes(status)) {
    return "cancelled";
  }
  if (["ON_HOLD", "PAUSED", "CUSTOMER PAUSED", "CUSTOMER_PAUSED"].includes(status)) {
    return "past_due";
  }
  if (status === "ACTIVE" && ["SUCCESS", "PAID"].includes(String(paymentStatus || "").toUpperCase())) {
    return "active";
  }
  return "inactive";
}

function publicSubscription(row, payments = []) {
  return {
    id: row.id,
    businessName: row.business_name,
    planCode: row.plan_code,
    planName: row.plan_name,
    amount: row.amount_minor / 100,
    currency: row.currency,
    providerStatus: row.provider_status,
    entitlementStatus: row.entitlement_status,
    nextPaymentDate: row.next_schedule_date,
    lastPaymentStatus: row.last_payment_status,
    lastPaymentAt: row.last_payment_at,
    cancellationRequestedAt: row.cancelled_at,
    createdAt: row.created_at,
    payments: payments.map(p => ({
      paymentId: p.provider_payment_id,
      amount: p.payment_amount_minor / 100,
      currency: p.currency,
      status: p.payment_status,
      message: p.payment_message,
      date: p.event_time || p.created_at
    }))
  };
}

async function rateLimitCheckout(request, env, emailAddress) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const ipKey = await sha256("allhospital:subscription:ip:" + ip);
  const emailKey = await sha256("allhospital:subscription:email:" + emailAddress.toLowerCase());
  const keys = [ipKey, emailKey];
  for (const key of keys) {
    await env.DB.prepare(
      `INSERT INTO subscription_checkout_limits(rate_key,window_started_at,request_count)
       VALUES(?,unixepoch(),1)
       ON CONFLICT(rate_key) DO UPDATE SET
         request_count = CASE
           WHEN window_started_at <= unixepoch() - 86400 THEN 1
           ELSE request_count + 1
         END,
         window_started_at = CASE
           WHEN window_started_at <= unixepoch() - 86400 THEN unixepoch()
           ELSE window_started_at
         END,
         updated_at = CURRENT_TIMESTAMP`
    ).bind(key).run();
    const row = await env.DB.prepare(
      "SELECT request_count FROM subscription_checkout_limits WHERE rate_key = ?"
    ).bind(key).first();
    if (Number(row?.request_count || 0) > 5) return false;
  }
  return true;
}

async function verifyWebhook(rawBody, request, env) {
  const signature = request.headers.get("x-webhook-signature");
  const timestamp = request.headers.get("x-webhook-timestamp");
  if (!signature || !timestamp || !env.CASHFREE_SECRET_KEY) return false;
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(env.CASHFREE_SECRET_KEY),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"]
  );
  const expected = new Uint8Array(await crypto.subtle.sign(
    "HMAC",
    key,
    new TextEncoder().encode(timestamp + rawBody)
  ));
  let actual;
  try {
    actual = Uint8Array.from(atob(signature), c => c.charCodeAt(0));
  } catch {
    return false;
  }
  if (actual.length !== expected.length) return false;
  let diff = 0;
  for (let i = 0; i < actual.length; i++) diff |= actual[i] ^ expected[i];
  return diff === 0;
}

async function handleWebhook(request, env) {
  if (!configured(env)) return json(null, { error: "Subscription webhook is not enabled." }, 503);
  const rawBody = await request.text();
  if (rawBody.length > 256000) return json(null, { error: "Payload too large." }, 413);
  if (!(await verifyWebhook(rawBody, request, env))) {
    return json(null, { error: "Invalid webhook signature." }, 401);
  }

  let event;
  try { event = JSON.parse(rawBody); } catch {
    return json(null, { error: "Invalid webhook JSON." }, 400);
  }

  const eventType = clean(event.type || event.event_type || event.event || "UNKNOWN", 100);
  const data = event.data || {};
  const details = data.subscription_details || data.subscription || {};
  const payment = data.payment_details || data.payment || {};
  const id = clean(details.subscription_id || data.subscription_id || event.subscription_id || "", 100);
  const row = id
    ? await env.DB.prepare(
        "SELECT id,amount_minor,currency,provider_status,last_payment_status FROM service_subscriptions WHERE id = ? OR provider_subscription_ref = ?"
      ).bind(id, id).first()
    : null;

  const providerIdempotency = request.headers.get("x-idempotency-header") || "";
  const eventHash = providerIdempotency
    ? await sha256("cashfree:idempotency:" + providerIdempotency)
    : await sha256((request.headers.get("x-webhook-timestamp") || "") + rawBody);

  const inserted = await env.DB.prepare(
    `INSERT OR IGNORE INTO service_subscription_events
     (event_hash,event_type,subscription_id,provider_subscription_ref,processing_status)
     VALUES(?,?,?,?,'received')`
  ).bind(eventHash, eventType, row?.id || null, id || null).run();

  if (inserted.meta && inserted.meta.changes === 0) {
    return json(null, { received: true, duplicate: true });
  }

  if (!row) {
    await env.DB.prepare(
      "UPDATE service_subscription_events SET processing_status='unmatched',processed_at=CURRENT_TIMESTAMP WHERE event_hash=?"
    ).bind(eventHash).run();
    return json(null, { received: true, matched: false });
  }

  const type = eventType.toUpperCase();
  let paymentStatus = row.last_payment_status;
  let paymentDate = null;
  const paymentId = clean(payment.cf_payment_id || payment.payment_id || payment.paymentId || "", 100);
  const incomingAmount = Number(payment.payment_amount ?? payment.amount ?? NaN);
  const amountMinor = Number.isFinite(incomingAmount) ? Math.round(incomingAmount * 100) : null;
  const currency = clean(payment.payment_currency || payment.currency || row.currency || "INR", 8).toUpperCase();
  const paymentSuccess = type.includes("PAYMENT_SUCCESS") ||
    String(payment.payment_status || "").toUpperCase() === "SUCCESS";
  const paymentFailed = type.includes("PAYMENT_FAILED") ||
    type.includes("PAYMENT_FAILURE") ||
    type.includes("PAYMENT_CANCELLED") ||
    String(payment.payment_status || "").toUpperCase() === "FAILED";

  if (paymentSuccess) {
    if (paymentId && amountMinor === Number(row.amount_minor) && currency === row.currency) {
      paymentStatus = "SUCCESS";
      paymentDate = payment.payment_time || payment.event_time || new Date().toISOString();
    } else {
      paymentStatus = "AMOUNT_MISMATCH";
    }
  } else if (paymentFailed) {
    paymentStatus = "FAILED";
  }

  const providerStatus = clean(details.subscription_status || details.status || row.provider_status, 80);
  const entitlement = entitlementFor(providerStatus, paymentStatus);
  await env.DB.prepare(
    `UPDATE service_subscriptions
     SET provider_status=?,entitlement_status=?,next_schedule_date=?,
         last_payment_status=?,last_payment_at=COALESCE(?,last_payment_at),
         cancelled_at=CASE
           WHEN UPPER(?) IN ('CANCELLED','CUSTOMER CANCELLED','CUSTOMER_CANCELLED')
           THEN COALESCE(cancelled_at,CURRENT_TIMESTAMP)
           ELSE cancelled_at
         END,
         updated_at=CURRENT_TIMESTAMP
     WHERE id=?`
  ).bind(
    providerStatus, entitlement, details.next_schedule_date || null,
    paymentStatus, paymentDate, providerStatus, row.id
  ).run();

  if (paymentId && (paymentSuccess || paymentFailed)) {
    await env.DB.prepare(
      `INSERT OR IGNORE INTO service_subscription_payments
       (subscription_id,provider_payment_id,payment_amount_minor,currency,payment_status,payment_message,event_time)
       VALUES(?,?,?,?,?,?,?)`
    ).bind(
      row.id,
      paymentId,
      amountMinor === null ? 0 : amountMinor,
      currency,
      paymentStatus || "UNKNOWN",
      clean(payment.payment_message || payment.message || "", 250),
      paymentDate
    ).run();
  }

  await env.DB.prepare(
    "UPDATE service_subscription_events SET processing_status='processed',processed_at=CURRENT_TIMESTAMP WHERE event_hash=?"
  ).bind(eventHash).run();

  return json(null, { received: true });
}

async function createSubscription(request, env, origin) {
  if (!configured(env)) {
    return json(origin, {
      error: "Online recurring checkout is not activated. Merchant approval, API credentials and subscription webhooks must be configured first.",
      code: "PAYMENTS_NOT_CONFIGURED"
    }, 503);
  }

  let body;
  try { body = await request.json(); } catch {
    return json(origin, { error: "Please submit a valid request." }, 400);
  }

  const plan = PLANS[clean(body.planCode, 40)];
  const customerName = clean(body.customerName, 100);
  const businessName = clean(body.businessName, 140);
  const customerEmail = validEmail(body.customerEmail);
  const customerPhone = validIndianPhone(body.customerPhone);

  if (clean(body.website, 180)) return json(origin, { error: "Request could not be accepted." }, 400);
  if (!plan || !customerName || !businessName || !customerEmail || !customerPhone || body.consent !== true) {
    return json(origin, { error: "Enter a valid plan, organisation, contact details and consent." }, 400);
  }
  if (!(await rateLimitCheckout(request, env, customerEmail))) {
    return json(origin, { error: "Too many checkout attempts. Please try again after the daily limit resets." }, 429);
  }

  const id = "AH_" + Date.now().toString(36).toUpperCase() + "_" + crypto.randomUUID().replace(/-/g, "").slice(0, 16).toUpperCase();
  const manageToken = "ahm_" + crypto.randomUUID().replace(/-/g, "") + crypto.randomUUID().replace(/-/g, "");
  const tokenHash = await sha256(manageToken);
  const site = (env.SITE_ORIGIN || SITE_ORIGIN).replace(/\/$/, "");
  const payload = {
    subscription_id: id,
    customer_details: {
      customer_name: customerName,
      customer_email: customerEmail,
      customer_phone: customerPhone
    },
    plan_details: {
      plan_name: plan.name,
      plan_type: "PERIODIC",
      plan_amount: plan.amount,
      plan_max_amount: plan.amount,
      plan_max_cycles: 0,
      plan_intervals: 1,
      plan_currency: "INR",
      plan_interval_type: "MONTH",
      plan_note: "AllHospital " + plan.name + " monthly service"
    },
    authorization_details: {
      authorization_amount: 1,
      authorization_amount_refund: true,
      payment_methods: ["enach", "upi", "card"]
    },
    subscription_meta: {
      return_url: site + "/api/subscriptions/return?sid=" + encodeURIComponent(id),
      notification_channel: ["EMAIL", "SMS"],
      session_id_expiry: new Date(Date.now() + 60 * 60 * 1000).toISOString()
    },
    subscription_first_charge_time: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
    subscription_expiry_time: new Date(Date.now() + 3 * 365 * 24 * 60 * 60 * 1000).toISOString(),
    subscription_tags: {
      service: "allhospital",
      plan: plan.code,
      internal_id: id
    }
  };

  await env.DB.prepare(
    `INSERT INTO service_subscriptions
     (id,business_name,customer_name,customer_email,customer_phone,plan_code,plan_name,
      billing_interval,amount_minor,currency,provider_status,entitlement_status,
      access_token_hash,terms_version,consent_at)
     VALUES(?,?,?,?,?,?,?,'month',?,'INR','CREATING','inactive',?,?,CURRENT_TIMESTAMP)`
  ).bind(
    id, businessName, customerName, customerEmail, customerPhone,
    plan.code, plan.name, plan.amount * 100, tokenHash, TERMS_VERSION
  ).run();

  try {
    const result = await cashfree(env, "/subscriptions", {
      method: "POST",
      body: JSON.stringify(payload)
    });
    if (!result.subscription_session_id) throw new Error("Cashfree session missing.");
    await env.DB.prepare(
      `UPDATE service_subscriptions
       SET provider_subscription_ref=?,provider_session_id=?,provider_status=?,
           next_schedule_date=?,updated_at=CURRENT_TIMESTAMP
       WHERE id=?`
    ).bind(
      id,
      result.subscription_session_id,
      result.subscription_status || "INITIALIZED",
      result.next_schedule_date || null,
      id
    ).run();

    return json(origin, {
      subscriptionId: id,
      subscriptionSessionId: result.subscription_session_id,
      manageToken,
      mode: env.CASHFREE_ENV === "production" ? "production" : "sandbox"
    }, 201);
  } catch {
    await env.DB.prepare(
      "UPDATE service_subscriptions SET provider_status='CREATE_FAILED',updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(id).run();
    return json(origin, { error: "Checkout could not be created. No subscription has been activated." }, 502);
  }
}

async function getSubscriptionStatus(request, env, origin, url) {
  const id = clean(url.searchParams.get("id"), 100);
  const tokenHash = await accessTokenHash(request);
  if (!id || !tokenHash) {
    return json(origin, { error: "A private subscription access token is required." }, 401);
  }
  let row = await loadOwned(env, id, tokenHash);
  if (!row) return json(origin, { error: "Subscription not found." }, 404);

  if (configured(env) && row.provider_subscription_ref) {
    try {
      const remote = await cashfree(env, "/subscriptions/" + encodeURIComponent(id), { method: "GET" });
      const providerStatus = remote.subscription_status || row.provider_status;
      await env.DB.prepare(
        "UPDATE service_subscriptions SET provider_status=?,next_schedule_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
      ).bind(providerStatus, remote.next_schedule_date || null, id).run();
      row.provider_status = providerStatus;
      row.next_schedule_date = remote.next_schedule_date || null;
      row.entitlement_status = entitlementFor(providerStatus, row.last_payment_status);
    } catch {}
  }

  const payments = await env.DB.prepare(
    `SELECT provider_payment_id,payment_amount_minor,currency,payment_status,payment_message,event_time,created_at
     FROM service_subscription_payments
     WHERE subscription_id=?
     ORDER BY id DESC LIMIT 12`
  ).bind(id).all();

  return json(origin, { subscription: publicSubscription(row, payments.results || []) });
}

async function cancelSubscription(request, env, origin) {
  if (!configured(env)) return json(origin, { error: "Subscription management is not activated." }, 503);
  const tokenHash = await accessTokenHash(request);
  let body;
  try { body = await request.json(); } catch {
    return json(origin, { error: "Invalid cancellation request." }, 400);
  }
  const id = clean(body.id, 100);
  const row = id && tokenHash ? await loadOwned(env, id, tokenHash) : null;
  if (!row) return json(origin, { error: "Subscription not found." }, 404);

  const status = String(row.provider_status || "").toUpperCase();
  if (["CANCELLED", "CUSTOMER CANCELLED", "CUSTOMER_CANCELLED", "COMPLETED", "EXPIRED"].includes(status)) {
    return json(origin, {
      subscription: publicSubscription(row),
      message: "The provider already shows this subscription as inactive."
    });
  }

  try {
    const result = await cashfree(env, "/subscriptions/" + encodeURIComponent(id) + "/manage", {
      method: "POST",
      body: JSON.stringify({ subscription_id: id, action: "CANCEL" })
    });
    const providerStatus = result.subscription_status || "CANCEL_REQUESTED";
    await env.DB.prepare(
      `UPDATE service_subscriptions
       SET provider_status=?,cancelled_at=COALESCE(cancelled_at,CURRENT_TIMESTAMP),updated_at=CURRENT_TIMESTAMP
       WHERE id=?`
    ).bind(providerStatus, id).run();
    const latest = await loadOwned(env, id, tokenHash);
    return json(origin, {
      subscription: publicSubscription(latest || row),
      message: "Cancellation request sent. The provider must confirm cancellation before this status becomes final."
    });
  } catch {
    return json(origin, {
      error: "Cancellation could not be confirmed. Please retry, or cancel the mandate directly in your UPI app or bank portal."
    }, 502);
  }
}

async function providerReturn(env, url) {
  const id = clean(url.searchParams.get("sid"), 100);
  if (id && configured(env)) {
    try {
      const remote = await cashfree(env, "/subscriptions/" + encodeURIComponent(id), { method: "GET" });
      const status = remote.subscription_status || "INITIALIZED";
      const nextDate = remote.next_schedule_date || null;
      await env.DB.prepare(
        "UPDATE service_subscriptions SET provider_status=?,next_schedule_date=?,updated_at=CURRENT_TIMESTAMP WHERE id=?"
      ).bind(status, nextDate, id).run();
    } catch {}
  }
  const site = (env.SITE_ORIGIN || SITE_ORIGIN).replace(/\/$/, "");
  return Response.redirect(site + "/subscription-status/?id=" + encodeURIComponent(id || ""), 303);
}

async function route(request, env, url) {
  const path = url.pathname;
  const origin = request.headers.get("Origin");
  if (request.method === "OPTIONS") {
    return new Response(null, { status: 204, headers: responseHeaders(origin) });
  }
  if (request.method === "GET" && path.endsWith("/health")) {
    return json(origin, { ok: true, service: "AllHospital subscription API", paymentsConfigured: configured(env) });
  }
  if (request.method === "GET" && path.endsWith("/plans")) {
    return json(origin, {
      currency: "INR",
      checkoutEnabled: configured(env),
      mode: env.CASHFREE_ENV === "production" ? "production" : "sandbox",
      provider: "Cashfree Subscriptions",
      plans: Object.values(PLANS).map(plan => ({
        code: plan.code,
        name: plan.name,
        amount: plan.amount,
        currency: "INR",
        interval: "monthly",
        description: plan.description
      })),
      invoiceLed: {
        oneTimeProfileSetup: 2999,
        annualPlans: true,
        internationalPlans: true,
        multiLocationPlans: true
      }
    });
  }
  if (request.method === "POST" && path.endsWith("/create")) return createSubscription(request, env, origin);
  if (request.method === "POST" && path.endsWith("/webhook")) return handleWebhook(request, env);
  if ((request.method === "GET" || request.method === "POST") && path.endsWith("/return")) {
    return providerReturn(env, url);
  }
  if (request.method === "GET" && path.endsWith("/status")) {
    return getSubscriptionStatus(request, env, origin, url);
  }
  if (request.method === "POST" && path.endsWith("/cancel")) return cancelSubscription(request, env, origin);
  return json(origin, { error: "Not found." }, 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");
    if (origin && !allowedOrigin(origin)) return json(null, { error: "Origin not allowed." }, 403);
    try {
      return await route(request, env, url);
    } catch {
      return json(origin, { error: "Service temporarily unavailable." }, 500);
    }
  }
};
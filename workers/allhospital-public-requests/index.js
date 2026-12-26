const ALLOWED_ORIGIN = "https://allhospital.vercel.app";
const CONSENT_VERSION = "2026-12-26-v1";

const PRICES = {
  profile_setup: {
    one_time: { INR: 299900, USD: 7900 }
  },
  presence_care: {
    monthly: { INR: 149900, USD: 4900 },
    yearly: { INR: 1499000, USD: 49000 }
  },
  website_directory_care: {
    monthly: { INR: 499900, USD: 14900 },
    yearly: { INR: 4999000, USD: 149000 }
  },
  healthcare_network: {
    monthly: { INR: 1499900, USD: 49900 },
    yearly: { INR: 14999000, USD: 499000 }
  }
};

const REQUEST_TYPES = new Set(["subscription", "claim", "correction", "cancel", "question"]);
const PLANS = new Set(Object.keys(PRICES));

function json(data, status = 200, origin = ALLOWED_ORIGIN) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Access-Control-Allow-Origin": origin,
      "Vary": "Origin"
    }
  });
}

function text(value, max = 200) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

function validPhone(value) {
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}


async function recordPublicRateLimit(db, request) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
  const dayKey = new Date().toISOString().slice(0, 10);
  await db.prepare(
    "INSERT INTO intake_rate_limits (ip_hash, day_key, request_count) VALUES (?, ?, 1) ON CONFLICT(ip_hash, day_key) DO UPDATE SET request_count = request_count + 1"
  ).bind(ipHash, dayKey).run();
  const row = await db.prepare(
    "SELECT request_count FROM intake_rate_limits WHERE ip_hash = ? AND day_key = ?"
  ).bind(ipHash, dayKey).first();
  return Number(row?.request_count || 0) <= 10;
}

async function addAdminEvent(db, eventType, requestId, subscriptionId, details = {}) {
  await db.prepare(
    "INSERT INTO subscription_admin_events (request_id, subscription_id, event_type, details_json) VALUES (?, ?, ?, ?)"
  ).bind(requestId || null, subscriptionId || null, eventType, JSON.stringify(details)).run();
}

async function requestStatus(request, env) {
  const body = await request.json();
  const reference = text(body.referenceCode || body.requestId, 80).trim();
  const email = text(body.email, 254).toLowerCase();
  if (!reference || !validEmail(email)) return json({ ok: false, error: "Enter the reference and the same email used on the request." }, 400);
  if (!await recordPublicRateLimit(env.DB, request)) return json({ ok: false, error: "Daily lookup limit reached. Please try again tomorrow." }, 429);

  const req = await env.DB.prepare(
    "SELECT request_id, request_type, plan_code, billing_cycle, currency, amount_minor, status, payment_status, created_at FROM subscription_requests WHERE request_id = ? AND lower(email) = ?"
  ).bind(reference, email).first();
  if (req) {
    const subscription = await env.DB.prepare(
      "SELECT subscription_code, subscription_status, payment_status, period_ends_at, next_renewal_at, cancel_at_period_end FROM hospital_subscriptions WHERE request_id = ? ORDER BY created_at DESC LIMIT 1"
    ).bind(req.request_id).first();
    return json({
      ok: true, type: "request", referenceCode: req.request_id,
      requestType: req.request_type, planCode: req.plan_code,
      billingCycle: req.billing_cycle, requestStatus: req.status,
      paymentStatus: req.payment_status, currency: req.currency,
      amount: req.amount_minor === null ? null : req.amount_minor / 100,
      subscription: subscription ? {
        referenceCode: subscription.subscription_code,
        status: subscription.subscription_status,
        paymentStatus: subscription.payment_status,
        paidThrough: subscription.period_ends_at,
        nextRenewalAt: subscription.next_renewal_at,
        cancelAtPeriodEnd: Boolean(subscription.cancel_at_period_end)
      } : null
    });
  }

  const cancellation = await env.DB.prepare(
    "SELECT reference_code, subscription_code, reason, status, created_at FROM subscription_cancellation_requests WHERE reference_code = ? AND lower(email) = ?"
  ).bind(reference, email).first();
  if (cancellation) return json({ ok: true, type: "cancellation", referenceCode: cancellation.reference_code, subscriptionCode: cancellation.subscription_code, status: cancellation.status, createdAt: cancellation.created_at });

  const privacy = await env.DB.prepare(
    "SELECT reference_code, request_type, status, created_at FROM privacy_data_requests WHERE reference_code = ? AND lower(email) = ?"
  ).bind(reference, email).first();
  if (privacy) return json({ ok: true, type: "privacy", referenceCode: privacy.reference_code, requestType: privacy.request_type, status: privacy.status, createdAt: privacy.created_at });

  return json({ ok: false, error: "No request matched that reference and email. Check both fields." }, 404);
}

async function submitCancellation(request, env) {
  const body = await request.json();
  const subscriptionCode = text(body.subscriptionCode, 32).toUpperCase();
  const email = text(body.email, 254).toLowerCase();
  const reason = text(body.reason, 700);
  if (!subscriptionCode || !validEmail(email) || !reason || body.consent !== true) {
    return json({ ok: false, error: "Enter the subscription reference, billing email, reason and consent." }, 400);
  }
  if (!await recordPublicRateLimit(env.DB, request)) return json({ ok: false, error: "Daily request limit reached. Please try again tomorrow." }, 429);
  const subscription = await env.DB.prepare(
    "SELECT s.subscription_id, s.subscription_code, s.subscription_status, r.email FROM hospital_subscriptions s JOIN subscription_requests r ON r.request_id = s.request_id WHERE s.subscription_code = ? AND lower(r.email) = ?"
  ).bind(subscriptionCode, email).first();
  if (!subscription || !["active","paused"].includes(subscription.subscription_status)) {
    return json({ ok: false, error: "No active subscription matched these details." }, 404);
  }
  const id = crypto.randomUUID();
  const reference = makeReference("AHX");
  await env.DB.prepare(
    "INSERT INTO subscription_cancellation_requests (cancellation_id, reference_code, subscription_id, subscription_code, email, reason) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(id, reference, subscription.subscription_id, subscriptionCode, email, reason).run();
  await addAdminEvent(env.DB, "customer_cancellation_requested", null, subscription.subscription_id, { referenceCode: reference });
  return json({ ok: true, referenceCode: reference, message: "Cancellation request received. Future manual renewals stop after approval; no automatic debit is active." }, 201);
}

async function submitPrivacyRequest(request, env) {
  const body = await request.json();
  const email = text(body.email, 254).toLowerCase();
  const type = text(body.requestType, 24);
  const details = text(body.details, 1200);
  if (!validEmail(email) || !["access","correction","deletion","other"].includes(type)) {
    return json({ ok: false, error: "Enter a valid email and choose a privacy request type." }, 400);
  }
  if (!await recordPublicRateLimit(env.DB, request)) return json({ ok: false, error: "Daily request limit reached. Please try again tomorrow." }, 429);
  const id = crypto.randomUUID();
  const reference = makeReference("AHP");
  await env.DB.prepare(
    "INSERT INTO privacy_data_requests (privacy_request_id, reference_code, email, request_type, details) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, reference, email, type, details || null).run();
  await addAdminEvent(env.DB, "privacy_request_received", null, null, { referenceCode: reference, type });
  return json({ ok: true, referenceCode: reference, message: "Privacy request received for review." }, 201);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    if (request.method === "OPTIONS") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
          "Access-Control-Allow-Methods": "GET, POST, PATCH, OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type, Authorization",
          "Access-Control-Max-Age": "86400",
          "Vary": "Origin"
        }
      });
    }

    if (request.method === "GET" && url.pathname === "/health") {
      try {
        await env.DB.prepare("SELECT 1 AS healthy").first();
        return json({ ok: true, service: "allhospital-public-requests", database: "connected" });
      } catch {
        return json({ ok: false, error: "Service temporarily unavailable." }, 503);
      }
    }

    if (request.method === "GET" && url.pathname === "/api/health") {
      try {
        await env.DB.prepare("SELECT 1 AS healthy").first();
        return json({ ok: true, service: "AllHospital request management", database: "connected", paymentMode: "manual_invoice_bank_or_merchant_upi", automaticCharges: false });
      } catch {
        return json({ ok: false, error: "Service temporarily unavailable." }, 503);
      }
    }
    if (request.method === "POST" && url.pathname === "/api/request-status") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      try { return await requestStatus(request, env); } catch { return json({ ok: false, error: "Status lookup could not be completed." }, 503); }
    }
    if (request.method === "POST" && url.pathname === "/api/cancel-subscription") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      try { return await submitCancellation(request, env); } catch { return json({ ok: false, error: "Cancellation request could not be saved." }, 503); }
    }
    if (request.method === "POST" && url.pathname === "/api/privacy-request") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      try { return await submitPrivacyRequest(request, env); } catch { return json({ ok: false, error: "Privacy request could not be saved." }, 503); }
    }
    if (url.pathname !== "/api/public-requests" || request.method !== "POST") {
      return json({ ok: false, error: "Not found." }, 404);
    }
    if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);

    const contentLength = Number(request.headers.get("Content-Length") || 0);
    if (contentLength > 12000) return json({ ok: false, error: "Request is too large." }, 413);

    let body;
    try {
      body = await request.json();
    } catch {
      return json({ ok: false, error: "Invalid form submission." }, 400);
    }

    // Honeypot: make automated submissions look successful without storing them.
    if (text(body.website, 200)) {
      return json({ ok: true, message: "Your request was received." }, 201);
    }

    // Basic free-tier abuse protection is applied below without storing raw IP addresses.

    const requestType = text(body.requestType, 30).toLowerCase();
    const organizationName = text(body.organizationName, 180);
    const facilityName = text(body.facilityName, 180);
    const facilityUrl = text(body.facilityUrl, 500);
    const contactName = text(body.contactName, 120);
    const contactRole = text(body.contactRole, 100);
    const email = text(body.email, 254).toLowerCase();
    const phone = text(body.phone, 32);
    const country = text(body.country, 80);
    const state = text(body.state, 80);
    const district = text(body.district, 100);
    const message = text(body.message, 2000);
    const consent = body.consent === true;

    if (!REQUEST_TYPES.has(requestType)) return json({ ok: false, error: "Choose a valid request type." }, 400);
    if (!organizationName || !contactName || !contactRole || !country || !validEmail(email) || !validPhone(phone)) {
      return json({ ok: false, error: "Please check the required organisation and contact details." }, 400);
    }
    if (facilityUrl && !/^https:\/\//i.test(facilityUrl)) {
      return json({ ok: false, error: "Use an https:// address for the listing link." }, 400);
    }
    if (!consent) return json({ ok: false, error: "Please agree to the privacy notice before submitting." }, 400);

    let planCode = null;
    let billingCycle = null;
    let currency = text(body.currency, 3).toUpperCase();
    let amountMinor = null;

    if (requestType === "subscription") {
      planCode = text(body.planCode, 50);
      billingCycle = text(body.billingCycle, 20);
      if (!PLANS.has(planCode) || !["INR", "USD"].includes(currency)) {
        return json({ ok: false, error: "Choose a valid service plan and currency." }, 400);
      }
      const price = PRICES[planCode][billingCycle]?.[currency];
      if (!Number.isInteger(price) || price < 0) {
        return json({ ok: false, error: "That billing interval is not available for the selected plan." }, 400);
      }
      amountMinor = price;
    }

    // Store only a daily SHA-256 hash of the connecting IP; never store the raw network address.
    const clientIp = request.headers.get("CF-Connecting-IP") || "unknown";
    const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(clientIp));
    const ipHash = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
    const dayKey = new Date().toISOString().slice(0, 10);
    await env.DB.prepare(
      "INSERT INTO intake_rate_limits (ip_hash, day_key, request_count) VALUES (?, ?, 1) ON CONFLICT(ip_hash, day_key) DO UPDATE SET request_count = request_count + 1"
    ).bind(ipHash, dayKey).run();
    const ipLimit = await env.DB.prepare(
      "SELECT request_count FROM intake_rate_limits WHERE ip_hash = ? AND day_key = ?"
    ).bind(ipHash, dayKey).first();
    if (Number(ipLimit?.request_count || 0) > 10) {
      return json({ ok: false, error: "Daily request limit reached for this network. Please try again tomorrow." }, 429);
    }

    // Limit repeated submissions from the same email address without storing IP addresses.
    const recent = await env.DB.prepare(
      "SELECT COUNT(*) AS n FROM subscription_requests WHERE lower(email) = ? AND created_at >= datetime('now', '-10 minutes')"
    ).bind(email).first();
    if (Number(recent?.n || 0) >= 3) {
      return json({ ok: false, error: "Too many recent requests for this email. Please try again later." }, 429);
    }

    const requestId = crypto.randomUUID();
    const consentedAt = new Date().toISOString();

    try {
      await env.DB.prepare(
        `INSERT INTO subscription_requests (
          request_id, request_type, organization_name, facility_name, facility_url,
          contact_name, contact_role, email, phone, country, state, district,
          plan_code, billing_cycle, currency, amount_minor, message,
          consent_version, consented_at, status, payment_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'not_due')`
      ).bind(
        requestId, requestType, organizationName, facilityName || null, facilityUrl || null,
        contactName, contactRole, email, phone, country, state || null, district || null,
        planCode, billingCycle, currency || "INR", amountMinor, message || null,
        CONSENT_VERSION, consentedAt
      ).run();

      return json({
        ok: true,
        requestId,
        status: "received",
        paymentStatus: "not_due",
        amountMinor,
        currency: currency || "INR",
        message: "Your request was received. No payment has been charged. The AllHospital team will review the request and issue an invoice if the scope is accepted."
      }, 201);
    } catch (error) {
      console.error(JSON.stringify({ event: "public_request_write_failed", error: error instanceof Error ? error.message : "unknown" }));
      return json({ ok: false, error: "We could not save your request. Please try again later." }, 503);
    }
  }
};
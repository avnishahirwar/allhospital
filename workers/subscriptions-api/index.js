const ALLOWED_ORIGINS = new Set([
  "https://allhospital.vercel.app",
  "https://allhospital.in"
]);

const PLANS = {
  presence_care: {
    code: "presence_care",
    name: "Presence Care",
    monthly: { INR: 149900, USD: 4900 },
    locationsMin: 1,
    description: "One listing, up to two factual updates/month, quarterly contact recheck and monthly change summary."
  },
  website_directory_care: {
    code: "website_directory_care",
    name: "Website & Directory Care",
    monthly: { INR: 499900, USD: 14900 },
    locationsMin: 1,
    description: "Presence Care plus one small website/content update/month, technical profile checks and monthly activity summary."
  },
  healthcare_network: {
    code: "healthcare_network",
    name: "Healthcare Network",
    monthly: { INR: null, USD: null },
    quoteRequired: true,
    locationsMin: 5,
    description: "Custom monthly quote for five or more locations."
  }
};

const JSON_HEADERS = {
  "Content-Type": "application/json; charset=utf-8",
  "Cache-Control": "no-store",
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer"
};

function json(data, status = 200, origin = "") {
  const headers = new Headers(JSON_HEADERS);
  if (origin && ALLOWED_ORIGINS.has(origin)) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Vary", "Origin");
    headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Authorization,Content-Type");
    headers.set("Access-Control-Max-Age", "600");
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function clean(value, max = 240) {
  return String(value ?? "").replace(/[\u0000-\u001f\u007f]/g, " ").trim().slice(0, max);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value) && value.length <= 254;
}

function validPhone(value) {
  const compact = value.replace(/[\s().-]/g, "");
  return /^\+?[0-9]{7,18}$/.test(compact);
}

function validUrl(value) {
  if (!value) return true;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:";
  } catch {
    return false;
  }
}

function makeRef(prefix) {
  return prefix + "-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
}

function addOneMonth(iso) {
  const d = new Date(iso);
  const originalDay = d.getUTCDate();
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth() + 1;
  const targetYear = year + Math.floor(month / 12);
  const targetMonth = month % 12;
  const lastDay = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  return new Date(Date.UTC(targetYear, targetMonth, Math.min(originalDay, lastDay),
    d.getUTCHours(), d.getUTCMinutes(), d.getUTCSeconds(), d.getUTCMilliseconds())).toISOString();
}

function safeEqual(a, b) {
  const left = String(a || "");
  const right = String(b || "");
  let diff = left.length ^ right.length;
  const max = Math.max(left.length, right.length);
  for (let i = 0; i < max; i++) {
    diff |= (left.charCodeAt(i) || 0) ^ (right.charCodeAt(i) || 0);
  }
  return diff === 0;
}

async function parseJson(request) {
  const length = Number(request.headers.get("content-length") || 0);
  if (length > 8192) throw new Error("Request is too large.");
  const raw = await request.text();
  if (raw.length > 8192) throw new Error("Request is too large.");
  try {
    return JSON.parse(raw || "{}");
  } catch {
    throw new Error("Please send valid form data.");
  }
}

async function rateLimit(db, request, endpoint) {
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(ip));
  const ipHash = Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2, "0")).join("");
  const row = await db.prepare(
    "SELECT COUNT(*) AS n FROM subscription_rate_limits WHERE ip_hash = ? AND endpoint = ? AND created_at >= datetime('now','-1 hour')"
  ).bind(ipHash, endpoint).first();
  if (Number(row?.n || 0) >= 5) return false;
  await db.prepare(
    "INSERT INTO subscription_rate_limits (ip_hash, endpoint) VALUES (?, ?)"
  ).bind(ipHash, endpoint).run();
  await db.prepare(
    "DELETE FROM subscription_rate_limits WHERE created_at < datetime('now','-2 day')"
  ).run();
  return true;
}

async function addAudit(db, action, entityType, entityId, details = {}) {
  await db.prepare(
    "INSERT INTO audit_events (actor_id, action, entity_type, entity_id, details_json) VALUES ('allhospital-admin', ?, ?, ?, ?)"
  ).bind(action, entityType, String(entityId || ""), JSON.stringify(details)).run();
}

async function addEvent(db, subscriptionId, requestId, eventType, details = {}) {
  await db.prepare(
    "INSERT INTO subscription_events (subscription_id, request_id, event_type, actor_id, details_json) VALUES (?, ?, ?, 'allhospital-admin', ?)"
  ).bind(subscriptionId || null, requestId || null, eventType, JSON.stringify(details)).run();
}

async function adminOnly(request, env) {
  const expected = env.ADMIN_TOKEN;
  const header = request.headers.get("Authorization") || "";
  const supplied = header.startsWith("Bearer ") ? header.slice(7) : "";
  return Boolean(expected && supplied && safeEqual(expected, supplied));
}

function publicPlanList() {
  return Object.values(PLANS).map(p => ({
    code: p.code,
    name: p.name,
    description: p.description,
    quoteRequired: Boolean(p.quoteRequired),
    monthly: p.quoteRequired ? null : {
      INR: p.monthly.INR / 100,
      USD: p.monthly.USD / 100
    }
  }));
}

async function submitSubscriptionRequest(request, env, origin) {
  const body = await parseJson(request);
  if (clean(body.website, 100)) return json({ ok: true, message: "Thank you. Your request has been received." }, 200, origin);
  if (!await rateLimit(env.DB, request, "subscription")) {
    return json({ ok: false, error: "Too many requests. Please try again later." }, 429, origin);
  }

  const organisation = clean(body.organisation, 160);
  const contactName = clean(body.contactName, 100);
  const role = clean(body.role, 80);
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 32);
  const countryCode = clean(body.countryCode, 3).toUpperCase();
  const planCode = clean(body.planCode, 60);
  const locations = Math.max(1, Math.min(10000, Number.parseInt(body.locationsCount, 10) || 1));
  const message = clean(body.message, 500);
  const plan = PLANS[planCode];

  if (!organisation || !contactName || !role || !validEmail(email) || !validPhone(phone)) {
    return json({ ok: false, error: "Please complete the organisation and valid contact details." }, 400, origin);
  }
  if (!/^[A-Z]{2,3}$/.test(countryCode) || !plan) {
    return json({ ok: false, error: "Please select a valid country and subscription plan." }, 400, origin);
  }
  if (locations < plan.locationsMin) {
    return json({ ok: false, error: "This plan requires at least " + plan.locationsMin + " location(s)." }, 400, origin);
  }
  if (body.consent !== true) {
    return json({ ok: false, error: "Please accept the privacy notice to submit the request." }, 400, origin);
  }

  const currency = countryCode === "IN" ? "INR" : "USD";
  const amountMinor = plan.quoteRequired ? null : plan.monthly[currency];
  const id = crypto.randomUUID();
  const referenceCode = makeRef("AHQ");
  const now = new Date().toISOString();

  await env.DB.prepare(
    "INSERT INTO subscription_requests (id, reference_code, organisation_name, contact_name, contact_role, email, phone, country_code, plan_code, plan_name, currency, amount_minor, billing_cycle, locations_count, request_message, status, consent_at, privacy_policy_version, source_path) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'monthly', ?, ?, 'submitted', ?, '2026-12-26', '/listing-claim/')"
  ).bind(id, referenceCode, organisation, contactName, role, email, phone, countryCode, planCode,
    plan.name, currency, amountMinor, locations, message, now).run();

  console.log(JSON.stringify({ event: "subscription_request_created", requestId: id, planCode }));
  return json({
    ok: true,
    referenceCode,
    status: "submitted",
    planName: plan.name,
    currency,
    amount: amountMinor === null ? null : amountMinor / 100,
    quoteRequired: Boolean(plan.quoteRequired),
    message: "Your request has been saved. Keep this reference code to check its status. A subscription becomes active only after an invoice is issued and the payment is confirmed in the receiving bank account."
  }, 201, origin);
}

async function submitClaimRequest(request, env, origin) {
  const body = await parseJson(request);
  if (clean(body.website, 100)) return json({ ok: true, message: "Thank you. Your request has been received." }, 200, origin);
  if (!await rateLimit(env.DB, request, "claim")) {
    return json({ ok: false, error: "Too many requests. Please try again later." }, 429, origin);
  }
  const facilityName = clean(body.facilityName, 160);
  const state = clean(body.state, 80);
  const district = clean(body.district, 80);
  const profileUrl = clean(body.profileUrl, 500);
  const claimantName = clean(body.claimantName, 100);
  const claimantRole = clean(body.claimantRole, 80);
  const email = clean(body.email, 254).toLowerCase();
  const phone = clean(body.phone, 32);
  const authorityNote = clean(body.authorityNote, 500);
  const evidenceUrl = clean(body.evidenceUrl, 500);
  const correctionDetails = clean(body.correctionDetails, 800);
  if (!facilityName || !state || !district || !claimantName || !claimantRole || !validEmail(email) || !validPhone(phone)) {
    return json({ ok: false, error: "Please complete the facility and authorised contact fields." }, 400, origin);
  }
  if (!validUrl(profileUrl) || !validUrl(evidenceUrl) || body.consent !== true) {
    return json({ ok: false, error: "Please use valid public web links and accept the privacy notice." }, 400, origin);
  }
  const id = crypto.randomUUID();
  const referenceCode = makeRef("AHC");
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO hospital_claim_requests (id, reference_code, facility_name, state_name, district_name, profile_url, claimant_name, claimant_role, official_email, phone, authority_note, evidence_url, correction_details, consent_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, referenceCode, facilityName, state, district, profileUrl || null,
    claimantName, claimantRole, email, phone, authorityNote, evidenceUrl || null,
    correctionDetails, now).run();
  console.log(JSON.stringify({ event: "hospital_claim_request_created", requestId: id }));
  return json({ ok: true, referenceCode, status: "submitted", message: "Your claim/correction request has been recorded for review. Do not upload identity documents or patient information." }, 201, origin);
}

async function requestStatus(request, env, origin) {
  const body = await parseJson(request);
  if (!await rateLimit(env.DB, request, "status")) {
    return json({ ok: false, error: "Too many lookup attempts. Please try again later." }, 429, origin);
  }
  const reference = clean(body.referenceCode, 32).toUpperCase();
  const email = clean(body.email, 254).toLowerCase();
  if (!reference || !validEmail(email)) {
    return json({ ok: false, error: "Enter the reference code and billing email." }, 400, origin);
  }
  const req = await env.DB.prepare(
    "SELECT id, reference_code, plan_name, status, currency, amount_minor, created_at FROM subscription_requests WHERE reference_code = ? AND email = ?"
  ).bind(reference, email).first();
  if (req) {
    const subscription = await env.DB.prepare(
      "SELECT subscription_code, status, currency, amount_minor, current_period_end, next_due_at FROM subscriptions WHERE request_id = ? ORDER BY created_at DESC LIMIT 1"
    ).bind(req.id).first();
    return json({
      ok: true,
      type: "subscription",
      referenceCode: req.reference_code,
      planName: req.plan_name,
      requestStatus: req.status,
      submittedAt: req.created_at,
      currency: req.currency,
      quotedAmount: req.amount_minor === null ? null : req.amount_minor / 100,
      subscription: subscription ? {
        referenceCode: subscription.subscription_code,
        status: subscription.status,
        currency: subscription.currency,
        monthlyAmount: subscription.amount_minor / 100,
        paidThrough: subscription.current_period_end,
        nextDueAt: subscription.next_due_at
      } : null
    }, 200, origin);
  }
  const claim = await env.DB.prepare(
    "SELECT reference_code, facility_name, status, created_at FROM hospital_claim_requests WHERE reference_code = ? AND official_email = ?"
  ).bind(reference, email).first();
  if (claim) {
    return json({ ok: true, type: "claim", referenceCode: claim.reference_code, facilityName: claim.facility_name, status: claim.status, submittedAt: claim.created_at }, 200, origin);
  }
  return json({ ok: false, error: "No request matched that reference and email. Check both fields and try again." }, 404, origin);
}

async function submitCancellation(request, env, origin) {
  const body = await parseJson(request);
  if (!await rateLimit(env.DB, request, "cancellation")) {
    return json({ ok: false, error: "Too many requests. Please try again later." }, 429, origin);
  }
  const subscriptionCode = clean(body.subscriptionCode, 32).toUpperCase();
  const email = clean(body.email, 254).toLowerCase();
  const reason = clean(body.reason, 500);
  if (!subscriptionCode || !validEmail(email) || !reason || body.consent !== true) {
    return json({ ok: false, error: "Please enter the subscription reference, billing email, reason and consent." }, 400, origin);
  }
  const sub = await env.DB.prepare(
    "SELECT id, subscription_code, status FROM subscriptions WHERE subscription_code = ? AND email = ?"
  ).bind(subscriptionCode, email).first();
  if (!sub || !["active","past_due"].includes(sub.status)) {
    return json({ ok: false, error: "No active subscription matched these details. Please check your reference and email." }, 404, origin);
  }
  const id = crypto.randomUUID();
  const referenceCode = makeRef("AHX");
  const now = new Date().toISOString();
  await env.DB.prepare(
    "INSERT INTO cancellation_requests (id, reference_code, subscription_id, subscription_code, email, reason, consent_at) VALUES (?, ?, ?, ?, ?, ?, ?)"
  ).bind(id, referenceCode, sub.id, sub.subscription_code, email, reason, now).run();
  console.log(JSON.stringify({ event: "cancellation_request_created", requestId: id }));
  return json({ ok: true, referenceCode, message: "Your cancellation request has been received. No automatic debit is configured; the admin team will confirm the final paid-through date." }, 201, origin);
}

async function submitPrivacyRequest(request, env, origin) {
  const body = await parseJson(request);
  if (!await rateLimit(env.DB, request, "privacy")) {
    return json({ ok: false, error: "Too many requests. Please try again later." }, 429, origin);
  }
  const email = clean(body.email, 254).toLowerCase();
  const type = clean(body.requestType, 24);
  const details = clean(body.details, 700);
  if (!validEmail(email) || !["access","correction","deletion","other"].includes(type)) {
    return json({ ok: false, error: "Enter a valid email and select a privacy request type." }, 400, origin);
  }
  const id = crypto.randomUUID();
  const referenceCode = makeRef("AHP");
  await env.DB.prepare(
    "INSERT INTO privacy_requests (id, reference_code, email, request_type, request_details) VALUES (?, ?, ?, ?, ?)"
  ).bind(id, referenceCode, email, type, details).run();
  console.log(JSON.stringify({ event: "privacy_request_created", requestId: id, requestType: type }));
  return json({ ok: true, referenceCode, message: "Your privacy request has been recorded for review." }, 201, origin);
}

async function adminList(env, path, origin) {
  const map = {
    "/api/admin/requests": "SELECT id, reference_code, organisation_name, contact_name, contact_role, email, phone, country_code, plan_code, plan_name, currency, amount_minor, billing_cycle, locations_count, request_message, status, created_at FROM subscription_requests ORDER BY created_at DESC LIMIT 100",
    "/api/admin/subscriptions": "SELECT id, subscription_code, request_id, organisation_name, contact_name, contact_role, email, phone, country_code, plan_code, plan_name, currency, amount_minor, status, current_period_start, current_period_end, next_due_at, last_invoice_reference, last_payment_reference, created_at FROM subscriptions ORDER BY created_at DESC LIMIT 100",
    "/api/admin/cancellations": "SELECT id, reference_code, subscription_code, email, reason, status, created_at FROM cancellation_requests ORDER BY created_at DESC LIMIT 100",
    "/api/admin/claims": "SELECT id, reference_code, facility_name, state_name, district_name, profile_url, claimant_name, claimant_role, official_email, phone, authority_note, evidence_url, correction_details, status, created_at FROM hospital_claim_requests ORDER BY created_at DESC LIMIT 100",
    "/api/admin/privacy": "SELECT id, reference_code, email, request_type, request_details, status, created_at FROM privacy_requests ORDER BY created_at DESC LIMIT 100"
  };
  if (!map[path]) return json({ ok: false, error: "Not found." }, 404, origin);
  const rows = await env.DB.prepare(map[path]).all();
  return json({ ok: true, rows: rows.results || [] }, 200, origin);
}

async function adminAction(request, env, path, origin) {
  const requestMatch = path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)$/i);
  if (requestMatch && request.method === "PATCH") {
    const body = await parseJson(request);
    const status = clean(body.status, 32);
    if (!["contacted","quoted","awaiting_payment","rejected","cancelled"].includes(status)) {
      return json({ ok: false, error: "Invalid request status." }, 400, origin);
    }
    const result = await env.DB.prepare(
      "UPDATE subscription_requests SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status <> 'active'"
    ).bind(status, requestMatch[1]).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Request was not found or is already active." }, 404, origin);
    await addAudit(env.DB, "subscription_request_status_updated", "subscription_request", requestMatch[1], { status });
    return json({ ok: true, status }, 200, origin);
  }

  const activateMatch = path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/activate$/i);
  if (activateMatch && request.method === "POST") {
    const body = await parseJson(request);
    const req = await env.DB.prepare("SELECT * FROM subscription_requests WHERE id = ?").bind(activateMatch[1]).first();
    if (!req) return json({ ok: false, error: "Request not found." }, 404, origin);
    if (["active","cancelled","rejected"].includes(req.status)) return json({ ok: false, error: "This request cannot be activated in its current status." }, 409, origin);
    if (req.country_code !== "IN" && env.ALLOW_INTL_PAYMENTS !== "true") {
      return json({ ok: false, error: "International payment activation is disabled until the receiving bank confirms the inward-payment process and documentation." }, 409, origin);
    }
    const invoiceRef = clean(body.invoiceReference, 80);
    const paymentRef = clean(body.paymentReference, 120);
    const method = clean(body.paymentMethod, 24);
    const amountMinor = req.amount_minor === null ? Number(body.amountMinor) : Number(req.amount_minor);
    if (!invoiceRef || !paymentRef || !["bank_transfer","merchant_upi"].includes(method) || !Number.isSafeInteger(amountMinor) || amountMinor <= 0) {
      return json({ ok: false, error: "Enter a valid invoice reference, confirmed bank payment reference, payment method and amount." }, 400, origin);
    }
    const prior = await env.DB.prepare("SELECT id FROM subscriptions WHERE request_id = ? LIMIT 1").bind(req.id).first();
    if (prior) return json({ ok: false, error: "This request already has a subscription." }, 409, origin);
    const now = new Date().toISOString();
    const periodEnd = addOneMonth(now);
    const id = crypto.randomUUID();
    const code = makeRef("AHS");
    await env.DB.prepare(
      "INSERT INTO subscriptions (id, subscription_code, request_id, organisation_name, contact_name, contact_role, email, phone, country_code, plan_code, plan_name, currency, amount_minor, payment_method, status, current_period_start, current_period_end, next_due_at, last_invoice_reference, last_payment_reference, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active', ?, ?, ?, ?, ?, ?)"
    ).bind(id, code, req.id, req.organisation_name, req.contact_name, req.contact_role, req.email, req.phone,
      req.country_code, req.plan_code, req.plan_name, req.currency, amountMinor, method, now, periodEnd,
      periodEnd, invoiceRef, paymentRef, now).run();
    await env.DB.prepare("UPDATE subscription_requests SET status='active', updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(req.id).run();
    await addEvent(env.DB, id, req.id, "subscription_activated", { invoiceReference: invoiceRef, paymentMethod: method });
    await addAudit(env.DB, "subscription_activated_after_manual_payment", "subscription", id, { requestId: req.id, currency: req.currency, amountMinor, invoiceReference: invoiceRef, paymentMethod: method });
    return json({ ok: true, subscriptionCode: code, status: "active", paidThrough: periodEnd }, 201, origin);
  }

  const renewMatch = path.match(/^\/api\/admin\/subscriptions\/([0-9a-f-]+)\/renew$/i);
  if (renewMatch && request.method === "POST") {
    const body = await parseJson(request);
    const sub = await env.DB.prepare("SELECT * FROM subscriptions WHERE id = ?").bind(renewMatch[1]).first();
    if (!sub || !["active","past_due"].includes(sub.status)) return json({ ok: false, error: "An active or past-due subscription was not found." }, 404, origin);
    if (sub.country_code !== "IN" && env.ALLOW_INTL_PAYMENTS !== "true") {
      return json({ ok: false, error: "International payment renewal is disabled until inward-payment arrangements are confirmed." }, 409, origin);
    }
    const invoiceRef = clean(body.invoiceReference, 80);
    const paymentRef = clean(body.paymentReference, 120);
    const method = clean(body.paymentMethod, 24);
    if (!invoiceRef || !paymentRef || !["bank_transfer","merchant_upi"].includes(method)) {
      return json({ ok: false, error: "Enter the invoice reference, confirmed payment reference and payment method." }, 400, origin);
    }
    const now = new Date().toISOString();
    const baseDate = sub.current_period_end && new Date(sub.current_period_end) > new Date(now) ? sub.current_period_end : now;
    const periodEnd = addOneMonth(baseDate);
    await env.DB.prepare(
      "UPDATE subscriptions SET status='active', current_period_start=?, current_period_end=?, next_due_at=?, last_invoice_reference=?, last_payment_reference=?, payment_method=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(baseDate, periodEnd, periodEnd, invoiceRef, paymentRef, method, sub.id).run();
    await addEvent(env.DB, sub.id, sub.request_id, "subscription_renewed_after_manual_payment", { invoiceReference: invoiceRef, paymentMethod: method });
    await addAudit(env.DB, "subscription_renewed_after_manual_payment", "subscription", sub.id, { invoiceReference: invoiceRef, paymentMethod: method });
    return json({ ok: true, subscriptionCode: sub.subscription_code, status: "active", paidThrough: periodEnd }, 200, origin);
  }

  const cancelMatch = path.match(/^\/api\/admin\/subscriptions\/([0-9a-f-]+)\/cancel$/i);
  if (cancelMatch && request.method === "POST") {
    const body = await parseJson(request);
    const reason = clean(body.reason, 500);
    const sub = await env.DB.prepare("SELECT * FROM subscriptions WHERE id = ?").bind(cancelMatch[1]).first();
    if (!sub || !["active","past_due"].includes(sub.status)) return json({ ok: false, error: "An active subscription was not found." }, 404, origin);
    await env.DB.prepare(
      "UPDATE subscriptions SET status='cancelled', cancelled_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(new Date().toISOString(), sub.id).run();
    await addEvent(env.DB, sub.id, sub.request_id, "subscription_cancelled", { reason });
    await addAudit(env.DB, "subscription_cancelled", "subscription", sub.id, { reason });
    return json({ ok: true, status: "cancelled", paidThrough: sub.current_period_end }, 200, origin);
  }

  const cancellationMatch = path.match(/^\/api\/admin\/cancellations\/([0-9a-f-]+)\/resolve$/i);
  if (cancellationMatch && request.method === "POST") {
    const body = await parseJson(request);
    const status = clean(body.status, 16);
    const notes = clean(body.notes, 500);
    if (!["approved","rejected"].includes(status)) return json({ ok: false, error: "Choose approved or rejected." }, 400, origin);
    const row = await env.DB.prepare("SELECT * FROM cancellation_requests WHERE id=?").bind(cancellationMatch[1]).first();
    if (!row || row.status !== "pending") return json({ ok: false, error: "Pending cancellation request not found." }, 404, origin);
    const now = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE cancellation_requests SET status=?, decision_notes=?, reviewed_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(status, notes, now, row.id).run();
    if (status === "approved") {
      await env.DB.prepare(
        "UPDATE subscriptions SET status='cancelled', cancelled_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=? AND status IN ('active','past_due')"
      ).bind(now, row.subscription_id).run();
      await addEvent(env.DB, row.subscription_id, null, "customer_cancellation_approved", { cancellationReference: row.reference_code, notes });
    }
    await addAudit(env.DB, "cancellation_request_resolved", "cancellation_request", row.id, { status, notes });
    return json({ ok: true, status }, 200, origin);
  }

  const claimMatch = path.match(/^\/api\/admin\/claims\/([0-9a-f-]+)\/resolve$/i);
  if (claimMatch && request.method === "POST") {
    const body = await parseJson(request);
    const status = clean(body.status, 32);
    const notes = clean(body.notes, 500);
    if (!["under_review","needs_information","approved","rejected"].includes(status)) return json({ ok: false, error: "Invalid claim status." }, 400, origin);
    const now = new Date().toISOString();
    const result = await env.DB.prepare(
      "UPDATE hospital_claim_requests SET status=?, reviewer_notes=?, reviewed_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(status, notes, now, claimMatch[1]).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Claim request not found." }, 404, origin);
    await addAudit(env.DB, "hospital_claim_request_reviewed", "hospital_claim_request", claimMatch[1], { status, notes });
    return json({ ok: true, status }, 200, origin);
  }

  const privacyMatch = path.match(/^\/api\/admin\/privacy\/([0-9a-f-]+)\/resolve$/i);
  if (privacyMatch && request.method === "POST") {
    const body = await parseJson(request);
    const status = clean(body.status, 20);
    const notes = clean(body.notes, 500);
    if (!["under_review","completed","rejected"].includes(status)) return json({ ok: false, error: "Invalid privacy request status." }, 400, origin);
    const result = await env.DB.prepare(
      "UPDATE privacy_requests SET status=?, reviewer_notes=?, resolved_at=?, updated_at=CURRENT_TIMESTAMP WHERE id=?"
    ).bind(status, notes, new Date().toISOString(), privacyMatch[1]).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Privacy request not found." }, 404, origin);
    await addAudit(env.DB, "privacy_request_reviewed", "privacy_request", privacyMatch[1], { status, notes });
    return json({ ok: true, status }, 200, origin);
  }

  return json({ ok: false, error: "Not found." }, 404, origin);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/$/, "") || "/";
    const origin = request.headers.get("Origin") || "";
    const originAllowed = !origin || ALLOWED_ORIGINS.has(origin);

    if (request.method === "OPTIONS") {
      if (!origin || !originAllowed) return json({ ok: false, error: "Origin not allowed." }, 403);
      return new Response(null, { status: 204, headers: {
        "Access-Control-Allow-Origin": origin,
        "Vary": "Origin",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
        "Access-Control-Allow-Headers": "Authorization,Content-Type",
        "Access-Control-Max-Age": "600",
        "Cache-Control": "no-store"
      }});
    }
    if (!originAllowed) return json({ ok: false, error: "Origin not allowed." }, 403);

    try {
      if (request.method === "GET" && path === "/api/health") {
        return json({ ok: true, service: "AllHospital subscriptions API", version: "1.0.0", paymentMode: "manual_invoice_bank_or_merchant_upi", automaticCharges: false }, 200, origin);
      }
      if (request.method === "GET" && path === "/api/plans") {
        return json({ ok: true, plans: publicPlanList(), paymentMode: "manual_monthly_invoice", automaticCharges: false }, 200, origin);
      }
      if (request.method === "POST" && path === "/api/requests") return await submitSubscriptionRequest(request, env, origin);
      if (request.method === "POST" && path === "/api/claims") return await submitClaimRequest(request, env, origin);
      if (request.method === "POST" && path === "/api/request-status") return await requestStatus(request, env, origin);
      if (request.method === "POST" && path === "/api/cancel-requests") return await submitCancellation(request, env, origin);
      if (request.method === "POST" && path === "/api/privacy-requests") return await submitPrivacyRequest(request, env, origin);

      if (path.startsWith("/api/admin/")) {
        if (!await adminOnly(request, env)) {
          console.warn(JSON.stringify({ event: "admin_auth_failed", path }));
          return json({ ok: false, error: "Admin authentication required." }, 401, origin);
        }
        if (request.method === "GET") return await adminList(env, path, origin);
        if (request.method === "PATCH" || request.method === "POST") return await adminAction(request, env, path, origin);
      }
      return json({ ok: false, error: "Not found." }, 404, origin);
    } catch (error) {
      console.error(JSON.stringify({ event: "api_error", path, message: error instanceof Error ? error.message : "Unknown error" }));
      return json({ ok: false, error: error instanceof Error ? error.message : "The request could not be processed." }, 500, origin);
    }
  }
};

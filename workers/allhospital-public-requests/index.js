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
    const paymentOrder = await env.DB.prepare(
      "SELECT checkout_type, status, provider_order_id, provider_subscription_id, provider_payment_id, mode, paid_at, created_at FROM payment_orders WHERE request_id = ? ORDER BY created_at DESC LIMIT 1"
    ).bind(req.request_id).first();
    const paymentHistory = await env.DB.prepare(
      "SELECT provider_payment_id, amount_minor, currency, captured_at FROM payment_transactions WHERE request_id=? ORDER BY captured_at DESC LIMIT 10"
    ).bind(req.request_id).all();
    const subscription = await env.DB.prepare(
      "SELECT subscription_code, subscription_status, payment_status, period_ends_at, next_renewal_at, cancel_at_period_end, provider_subscription_status FROM hospital_subscriptions WHERE request_id = ? ORDER BY created_at DESC LIMIT 1"
    ).bind(req.request_id).first();
    return json({
      ok: true, type: "request", referenceCode: req.request_id,
      requestType: req.request_type, planCode: req.plan_code,
      billingCycle: req.billing_cycle, requestStatus: req.status,
      paymentStatus: req.payment_status, currency: req.currency,
      amount: req.amount_minor === null ? null : req.amount_minor / 100,
      paymentOrder: paymentOrder ? {
        checkoutType: paymentOrder.checkout_type,
        status: paymentOrder.status,
        gateway: "razorpay",
        mode: paymentOrder.mode,
        paidAt: paymentOrder.paid_at,
        paymentReference: paymentOrder.provider_payment_id
      } : null,
      paymentHistory: paymentHistory.results || [],
      subscription: subscription ? {
        referenceCode: subscription.subscription_code,
        status: subscription.subscription_status,
        paymentStatus: subscription.payment_status,
        providerStatus: subscription.provider_subscription_status,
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
  if (!await recordPublicRateLimit(env.DB, request)) {
    return json({ ok: false, error: "Daily request limit reached. Please try again tomorrow." }, 429);
  }

  const subscription = await env.DB.prepare(
    "SELECT s.subscription_id, s.subscription_code, s.subscription_status, s.provider_subscription_id, s.provider_subscription_status, s.cancel_at_period_end, s.period_ends_at, r.email FROM hospital_subscriptions s JOIN subscription_requests r ON r.request_id = s.request_id WHERE s.subscription_code = ? AND lower(r.email) = ?"
  ).bind(subscriptionCode, email).first();

  if (!subscription || !["active","paused"].includes(subscription.subscription_status)) {
    return json({ ok: false, error: "No active subscription matched these details." }, 404);
  }
  if (subscription.cancel_at_period_end) {
    return json({
      ok: true,
      alreadyScheduled: true,
      paidThrough: subscription.period_ends_at,
      message: "Cancellation is already scheduled for the end of the paid period."
    });
  }

  const id = crypto.randomUUID();
  const reference = makeReference("AHX");

  // When Razorpay credentials exist, schedule provider cancellation directly at the paid-period end.
  // Otherwise preserve the request for the protected admin queue; never claim cancellation succeeded.
  if (paymentGatewayReady(env) && subscription.provider_subscription_id) {
    try {
      const remote = await razorpayApi(
        env,
        "subscriptions/" + encodeURIComponent(subscription.provider_subscription_id) + "/cancel",
        "POST",
        { cancel_at_cycle_end: 1 }
      );
      if (remote.id !== subscription.provider_subscription_id) {
        throw new Error("Razorpay cancellation response did not match the subscription.");
      }
      const providerStatus = text(remote.status || "cancel_scheduled", 80);
      await env.DB.prepare(
        "UPDATE hospital_subscriptions SET cancel_at_period_end=1, provider_subscription_status=?, updated_at=CURRENT_TIMESTAMP WHERE subscription_id=? AND cancel_at_period_end=0"
      ).bind(providerStatus, subscription.subscription_id).run();
      await env.DB.prepare(
        "INSERT INTO subscription_cancellation_requests (cancellation_id, reference_code, subscription_id, subscription_code, email, reason, status, admin_notes, resolved_at) VALUES (?, ?, ?, ?, ?, ?, 'approved', ?, CURRENT_TIMESTAMP)"
      ).bind(
        id, reference, subscription.subscription_id, subscriptionCode, email, reason,
        "Cancellation scheduled automatically with Razorpay at the end of the paid period."
      ).run();
      await addAdminEvent(env.DB, "customer_cancellation_scheduled_with_razorpay", null, subscription.subscription_id, {
        referenceCode: reference, providerStatus
      });
      return json({
        ok: true,
        referenceCode: reference,
        cancellationStatus: "scheduled",
        providerStatus,
        paidThrough: subscription.period_ends_at,
        message: "Razorpay has accepted the cancellation request. The subscription is scheduled to end after the currently paid period; no new renewal should be initiated."
      }, 201);
    } catch (error) {
      await env.DB.prepare(
        "INSERT INTO subscription_cancellation_requests (cancellation_id, reference_code, subscription_id, subscription_code, email, reason, status, admin_notes) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)"
      ).bind(
        id, reference, subscription.subscription_id, subscriptionCode, email, reason,
        "Automatic Razorpay cancellation was not confirmed. Admin review is required before the provider mandate is considered cancelled."
      ).run();
      await addAdminEvent(env.DB, "customer_cancellation_requires_admin_review", null, subscription.subscription_id, {
        referenceCode: reference,
        reason: error instanceof Error ? error.message.slice(0, 160) : "provider cancellation not confirmed"
      });
      return json({
        ok: true,
        referenceCode: reference,
        cancellationStatus: "pending_review",
        message: "Your cancellation request is saved for review. Razorpay has not confirmed a cancellation yet, so please do not assume the mandate has stopped."
      }, 201);
    }
  }

  await env.DB.prepare(
    "INSERT INTO subscription_cancellation_requests (cancellation_id, reference_code, subscription_id, subscription_code, email, reason, status, admin_notes) VALUES (?, ?, ?, ?, ?, ?, 'pending', ?)"
  ).bind(
    id, reference, subscription.subscription_id, subscriptionCode, email, reason,
    "Payment gateway credentials are not configured; admin must review and cancel with the provider before confirming."
  ).run();
  await addAdminEvent(env.DB, "customer_cancellation_requested", null, subscription.subscription_id, {
    referenceCode: reference, providerCancellation: "pending_manual_review"
  });
  return json({
    ok: true,
    referenceCode: reference,
    cancellationStatus: "pending_review",
    message: "Your cancellation request is saved. Provider cancellation is not yet automated; the admin team must confirm it."
  }, 201);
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


const RAZORPAY_PRODUCTS = {
  profile_setup: { name: "Profile Setup", description: "AllHospital institutional profile setup" },
  presence_care: { name: "Presence Care", description: "AllHospital listing maintenance service" },
  website_directory_care: { name: "Website & Directory Care", description: "AllHospital website and directory maintenance service" },
  healthcare_network: { name: "Healthcare Network", description: "AllHospital multi-location digital presence service" }
};

function paymentGatewayReady(env) {
  return Boolean(env.RAZORPAY_KEY_ID && env.RAZORPAY_KEY_SECRET);
}

function isLiveRazorpay(env) {
  return String(env.RAZORPAY_KEY_ID || "").startsWith("rzp_live_");
}

async function razorpayApi(env, path, method = "GET", body = null) {
  if (!paymentGatewayReady(env)) throw new Error("Payment gateway is not configured.");
  const auth = btoa(String(env.RAZORPAY_KEY_ID) + ":" + String(env.RAZORPAY_KEY_SECRET));
  const response = await fetch("https://api.razorpay.com/v1/" + path.replace(/^\//, ""), {
    method,
    headers: {
      "Authorization": "Basic " + auth,
      "Content-Type": "application/json",
      "Accept": "application/json"
    },
    body: body === null ? undefined : JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = text(result?.error?.description || result?.error?.reason || "Gateway request failed.", 220);
    throw new Error("Razorpay " + response.status + ": " + message);
  }
  return result;
}

function bytesToHex(bytes) {
  return Array.from(new Uint8Array(bytes), b => b.toString(16).padStart(2, "0")).join("");
}

async function hmacSha256Hex(secret, message) {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  return bytesToHex(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(message)));
}

function isCapturedPayment(payment) {
  return Boolean(payment) && payment.status === "captured" &&
    (payment.captured === true || payment.captured === 1 || payment.captured === "1");
}

function constantTimeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let difference = 0;
  for (let i = 0; i < left.length; i++) difference |= left.charCodeAt(i) ^ right.charCodeAt(i);
  return difference === 0;
}

function isoFromRazorpaySeconds(value) {
  const seconds = Number(value || 0);
  return Number.isFinite(seconds) && seconds > 0 ? new Date(seconds * 1000).toISOString() : null;
}

async function getOrCreateRazorpayPlan(env, db, requestRow) {
  const product = RAZORPAY_PRODUCTS[requestRow.plan_code];
  if (!product || !["monthly", "yearly"].includes(requestRow.billing_cycle)) {
    throw new Error("Unsupported recurring plan.");
  }

  const existing = await db.prepare(
    "SELECT provider_plan_id FROM razorpay_plans WHERE plan_code=? AND billing_cycle=? AND currency=? AND amount_minor=?"
  ).bind(requestRow.plan_code, requestRow.billing_cycle, "INR", requestRow.amount_minor).first();
  if (existing?.provider_plan_id) return existing.provider_plan_id;

  const plan = await razorpayApi(env, "plans", "POST", {
    period: requestRow.billing_cycle,
    interval: 1,
    item: {
      name: product.name + (requestRow.billing_cycle === "monthly" ? " — Monthly" : " — Annual"),
      amount: requestRow.amount_minor,
      currency: "INR",
      description: product.description
    },
    notes: {
      allhospital_plan_code: requestRow.plan_code,
      allhospital_billing_cycle: requestRow.billing_cycle
    }
  });

  if (!plan.id) throw new Error("Razorpay did not return a plan ID.");
  await db.prepare(
    "INSERT OR IGNORE INTO razorpay_plans (plan_key, plan_code, billing_cycle, currency, amount_minor, provider_plan_id) VALUES (?, ?, ?, ?, ?, ?)"
  ).bind(
    requestRow.plan_code + ":" + requestRow.billing_cycle + ":INR:" + requestRow.amount_minor,
    requestRow.plan_code, requestRow.billing_cycle, "INR", requestRow.amount_minor, plan.id
  ).run();

  const saved = await db.prepare(
    "SELECT provider_plan_id FROM razorpay_plans WHERE plan_code=? AND billing_cycle=? AND currency=? AND amount_minor=?"
  ).bind(requestRow.plan_code, requestRow.billing_cycle, "INR", requestRow.amount_minor).first();
  return saved?.provider_plan_id || plan.id;
}

async function startRazorpayCheckout(request, env) {
  const body = await request.json();
  const requestId = text(body.requestId, 80);
  const email = text(body.email, 254).toLowerCase();
  if (!requestId || !validEmail(email)) return json({ ok: false, error: "Request reference and billing email are required." }, 400);
  if (!paymentGatewayReady(env)) return json({
    ok: false, code: "PAYMENTS_NOT_CONFIGURED",
    error: "Online payments are not enabled yet. Your request is saved; please contact AllHospital for the invoice."
  }, 503);
  if (isLiveRazorpay(env) && (
    env.RAZORPAY_LIVE_ENABLED !== "true" ||
    env.BILLING_LEGAL_SELLER_CONFIRMED !== "true" ||
    env.BILLING_TAX_CONFIRMED !== "true"
  )) {
    return json({ ok: false, error: "Live payments are locked until merchant KYC, legal seller and tax settings are confirmed." }, 503);
  }

  const row = await env.DB.prepare(
    "SELECT * FROM subscription_requests WHERE request_id=? AND lower(email)=?"
  ).bind(requestId, email).first();
  if (!row || row.request_type !== "subscription") return json({ ok: false, error: "Subscription request not found." }, 404);
  if (row.status === "active" || row.payment_status === "paid") return json({ ok: false, error: "This request is already paid and active." }, 409);
  if (String(row.country || "").trim().toLowerCase() !== "india" || row.currency !== "INR") {
    return json({ ok: false, code: "INR_ONLY", error: "Online checkout is currently available only for India and INR. Your international request is saved for a manual quotation." }, 409);
  }
  if (!Number.isInteger(row.amount_minor) || row.amount_minor <= 0 || !RAZORPAY_PRODUCTS[row.plan_code]) {
    return json({ ok: false, error: "The selected plan does not have a valid checkout amount." }, 400);
  }
  if (["monthly", "yearly"].includes(row.billing_cycle) && !row.billing_consented_at) {
    if (body.recurringConsent !== true) {
      return json({ ok: false, code: "RECURRING_CONSENT_REQUIRED", error: "Please review and accept the recurring-payment terms before creating a mandate." }, 400);
    }
    const consentAt = new Date().toISOString();
    await env.DB.prepare(
      "UPDATE subscription_requests SET billing_consent_version='razorpay-recurring-v1', billing_consented_at=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND billing_consented_at IS NULL"
    ).bind(consentAt, requestId).run();
  }
  if (!["one_time", "monthly", "yearly"].includes(row.billing_cycle)) {
    return json({ ok: false, error: "Unsupported billing interval." }, 400);
  }

  if (!await recordPublicRateLimit(env.DB, request)) {
    return json({ ok: false, error: "Daily checkout limit reached. Please try again tomorrow." }, 429);
  }

  const recent = await env.DB.prepare(
    "SELECT * FROM payment_orders WHERE request_id=? AND status IN ('created','authorized') ORDER BY created_at DESC LIMIT 1"
  ).bind(requestId).first();
  if (recent && (Date.now() - Date.parse(recent.created_at)) < 15 * 60 * 1000) {
    return json({
      ok: true, checkoutType: recent.checkout_type, keyId: env.RAZORPAY_KEY_ID,
      orderId: recent.provider_order_id, subscriptionId: recent.provider_subscription_id,
      amount: recent.amount_minor, currency: recent.currency,
      name: "AllHospital", description: RAZORPAY_PRODUCTS[row.plan_code].name,
      prefill: { name: row.contact_name, email: row.email, contact: row.phone },
      mode: isLiveRazorpay(env) ? "live" : "test"
    });
  }

  const internalPaymentId = crypto.randomUUID();
  let checkoutType;
  let providerOrderId = null;
  let providerSubscriptionId = null;
  try {
    if (row.billing_cycle === "one_time") {
      checkoutType = "order";
      const order = await razorpayApi(env, "orders", "POST", {
        amount: row.amount_minor,
        currency: "INR",
        receipt: "AH-" + requestId,
        notes: {
          allhospital_request_id: requestId,
          allhospital_plan_code: row.plan_code
        }
      });
      providerOrderId = order.id;
      if (!providerOrderId || Number(order.amount) !== row.amount_minor || order.currency !== "INR") {
        throw new Error("Razorpay order amount or currency did not match the request.");
      }
    } else {
      checkoutType = "subscription";
      const planId = await getOrCreateRazorpayPlan(env, env.DB, row);
      const totalCount = row.billing_cycle === "monthly" ? 1200 : 30;
      const sub = await razorpayApi(env, "subscriptions", "POST", {
        plan_id: planId,
        total_count: totalCount,
        quantity: 1,
        customer_notify: 1,
        notes: {
          allhospital_request_id: requestId,
          allhospital_plan_code: row.plan_code,
          allhospital_billing_cycle: row.billing_cycle
        }
      });
      providerSubscriptionId = sub.id;
      if (!providerSubscriptionId || sub.plan_id !== planId) throw new Error("Razorpay subscription response could not be validated.");
    }

    await env.DB.prepare(
      "INSERT INTO payment_orders (payment_order_id, request_id, provider, checkout_type, provider_order_id, provider_subscription_id, amount_minor, currency, status, mode) VALUES (?, ?, 'razorpay', ?, ?, ?, ?, 'INR', 'created', ?)"
    ).bind(
      internalPaymentId, requestId, checkoutType, providerOrderId, providerSubscriptionId,
      row.amount_minor, isLiveRazorpay(env) ? "live" : "test"
    ).run();

    await env.DB.prepare(
      "UPDATE subscription_requests SET status='awaiting_payment', payment_status='pending', updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND payment_status<>'paid'"
    ).bind(requestId).run();

    return json({
      ok: true,
      checkoutType,
      keyId: env.RAZORPAY_KEY_ID,
      orderId: providerOrderId,
      subscriptionId: providerSubscriptionId,
      amount: row.amount_minor,
      currency: "INR",
      name: "AllHospital",
      description: RAZORPAY_PRODUCTS[row.plan_code].name,
      prefill: { name: row.contact_name, email: row.email, contact: row.phone },
      mode: isLiveRazorpay(env) ? "live" : "test"
    }, 200);
  } catch (error) {
    console.error(JSON.stringify({
      event: "razorpay_checkout_create_failed",
      requestId,
      error: error instanceof Error ? error.message.slice(0, 180) : "unknown"
    }));
    return json({ ok: false, error: "Checkout could not be created. No payment was taken. Please retry or contact AllHospital." }, 502);
  }
}

async function paymentTransactionExists(env, paymentId, requestId, amountMinor) {
  const row = await env.DB.prepare(
    "SELECT request_id, amount_minor, currency, status FROM payment_transactions WHERE provider_payment_id=?"
  ).bind(paymentId).first();
  if (!row) return false;
  if (row.request_id !== requestId || Number(row.amount_minor) !== Number(amountMinor) || row.currency !== "INR" || row.status !== "captured") {
    throw new Error("A previously recorded payment ID does not match this transaction.");
  }
  return true;
}

async function storePaymentTransaction(env, paymentOrder, payment, subscriptionId = null) {
  const paidAt = isoFromRazorpaySeconds(payment.created_at) || new Date().toISOString();
  await env.DB.prepare(
    "INSERT OR IGNORE INTO payment_transactions (transaction_id, provider_payment_id, request_id, payment_order_id, provider_order_id, provider_subscription_id, amount_minor, currency, status, captured_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'captured', ?)"
  ).bind(
    crypto.randomUUID(), payment.id, paymentOrder.request_id, paymentOrder.payment_order_id,
    payment.order_id || null, subscriptionId || null, Number(payment.amount), payment.currency, paidAt
  ).run();
}

async function recordOneTimePayment(env, paymentOrder, payment) {
  if (!isCapturedPayment(payment) ||
      payment.order_id !== paymentOrder.provider_order_id ||
      Number(payment.amount) !== paymentOrder.amount_minor || payment.currency !== paymentOrder.currency) {
    throw new Error("Captured payment details do not match the stored order.");
  }
  if (await paymentTransactionExists(env, payment.id, paymentOrder.request_id, paymentOrder.amount_minor)) return;
  const paidAt = isoFromRazorpaySeconds(payment.created_at) || new Date().toISOString();
  await storePaymentTransaction(env, paymentOrder, payment);
  await env.DB.prepare(
    "UPDATE payment_orders SET provider_payment_id=?, status='paid', signature_verified=1, paid_at=?, updated_at=CURRENT_TIMESTAMP WHERE payment_order_id=?"
  ).bind(payment.id, paidAt, paymentOrder.payment_order_id).run();
  await env.DB.prepare(
    "UPDATE subscription_requests SET status='active', payment_status='paid', payment_reference=?, payment_confirmed_at=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?"
  ).bind(payment.id, paidAt, paymentOrder.request_id).run();
  await addAdminEvent(env.DB, "razorpay_one_time_payment_captured", paymentOrder.request_id, null, {
    paymentId: payment.id, orderId: payment.order_id, amountMinor: payment.amount, currency: payment.currency
  });
}

async function ensurePendingRazorpaySubscription(env, paymentOrder, subscription) {
  const existing = await env.DB.prepare(
    "SELECT subscription_id FROM hospital_subscriptions WHERE provider_subscription_id=?"
  ).bind(subscription.id).first();
  if (existing) {
    await env.DB.prepare(
      "UPDATE hospital_subscriptions SET provider_subscription_status=?, updated_at=CURRENT_TIMESTAMP WHERE subscription_id=?"
    ).bind(subscription.status || "authenticated", existing.subscription_id).run();
    return existing.subscription_id;
  }
  const subscriptionId = crypto.randomUUID();
  const subscriptionCode = "AHS-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
  await env.DB.prepare(
    "INSERT INTO hospital_subscriptions (subscription_id, subscription_code, request_id, organization_name, plan_code, billing_cycle, amount_minor, currency, payment_status, subscription_status, provider_subscription_id, provider_subscription_status) VALUES (?, ?, ?, ?, ?, ?, ?, 'INR', 'pending', 'pending', ?, ?)"
  ).bind(
    subscriptionId, subscriptionCode, paymentOrder.request_id, paymentOrder.organization_name,
    paymentOrder.plan_code, paymentOrder.billing_cycle, paymentOrder.amount_minor,
    subscription.id, subscription.status || "authenticated"
  ).run();
  await env.DB.prepare(
    "UPDATE subscription_requests SET status='awaiting_payment', payment_status='pending', updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND payment_status<>'paid'"
  ).bind(paymentOrder.request_id).run();
  await addAdminEvent(env.DB, "razorpay_subscription_mandate_pending", paymentOrder.request_id, subscriptionId, {
    providerSubscriptionId: subscription.id, providerStatus: subscription.status || "authenticated"
  });
  return subscriptionId;
}

async function recordSubscriptionCharge(env, paymentOrder, subscription, payment) {
  if (!subscription?.id || subscription.id !== paymentOrder.provider_subscription_id) {
    throw new Error("Razorpay subscription reference does not match the stored request.");
  }
  if (!isCapturedPayment(payment) ||
      Number(payment.amount) !== paymentOrder.amount_minor || payment.currency !== paymentOrder.currency) {
    throw new Error("Captured recurring payment details do not match the subscription plan.");
  }

  if (await paymentTransactionExists(env, payment.id, paymentOrder.request_id, paymentOrder.amount_minor)) {
    const existing = await env.DB.prepare(
      "SELECT subscription_code, period_ends_at FROM hospital_subscriptions WHERE provider_subscription_id=?"
    ).bind(subscription.id).first();
    return { subscriptionCode: existing?.subscription_code || null, paidThrough: existing?.period_ends_at || null, duplicate: true };
  }
  const paidAt = isoFromRazorpaySeconds(payment.created_at) || new Date().toISOString();
  const startAt = isoFromRazorpaySeconds(subscription.current_start) || paidAt;
  const endAt = isoFromRazorpaySeconds(subscription.current_end);
  const nextAt = isoFromRazorpaySeconds(subscription.charge_at) || endAt;
  let current = await env.DB.prepare(
    "SELECT subscription_id, subscription_code FROM hospital_subscriptions WHERE provider_subscription_id=?"
  ).bind(subscription.id).first();

  if (!current) {
    const subscriptionId = crypto.randomUUID();
    const subscriptionCode = "AHS-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    await env.DB.prepare(
      "INSERT OR IGNORE INTO hospital_subscriptions (subscription_id, subscription_code, request_id, organization_name, plan_code, billing_cycle, amount_minor, currency, payment_status, subscription_status, payment_reference, period_starts_at, period_ends_at, next_renewal_at, provider_subscription_id, provider_subscription_status, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'active', ?, ?, ?, ?, ?, ?, ?)"
    ).bind(
      subscriptionId, subscriptionCode, paymentOrder.request_id, paymentOrder.organization_name,
      paymentOrder.plan_code, paymentOrder.billing_cycle, paymentOrder.amount_minor, "INR",
      payment.id, startAt, endAt, nextAt, subscription.id, subscription.status || "active", paidAt
    ).run();
    current = await env.DB.prepare(
      "SELECT subscription_id, subscription_code FROM hospital_subscriptions WHERE provider_subscription_id=?"
    ).bind(subscription.id).first();
    if (!current) throw new Error("The captured subscription charge could not be recorded.");
  } else {
    await env.DB.prepare(
      "UPDATE hospital_subscriptions SET payment_status='paid', subscription_status='active', provider_subscription_status=?, payment_reference=?, period_starts_at=COALESCE(?,period_starts_at), period_ends_at=COALESCE(?,period_ends_at), next_renewal_at=COALESCE(?,next_renewal_at), updated_at=CURRENT_TIMESTAMP WHERE subscription_id=?"
    ).bind(
      subscription.status || "active", payment.id, startAt, endAt, nextAt, current.subscription_id
    ).run();
  }

  await storePaymentTransaction(env, paymentOrder, payment, subscription.id);
  await env.DB.prepare(
    "UPDATE payment_orders SET provider_payment_id=?, status='paid', signature_verified=1, paid_at=?, updated_at=CURRENT_TIMESTAMP WHERE payment_order_id=?"
  ).bind(payment.id, paidAt, paymentOrder.payment_order_id).run();
  await env.DB.prepare(
    "UPDATE subscription_requests SET status='active', payment_status='paid', payment_reference=?, payment_confirmed_at=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?"
  ).bind(payment.id, paidAt, paymentOrder.request_id).run();
  await addAdminEvent(env.DB, "razorpay_subscription_charge_captured", paymentOrder.request_id, current.subscription_id, {
    paymentId: payment.id, providerSubscriptionId: subscription.id, paidThrough: endAt
  });
  return { subscriptionCode: current.subscription_code, paidThrough: endAt };
}

async function verifyRazorpayCheckout(request, env) {
  const body = await request.json();
  const requestId = text(body.requestId, 80);
  const email = text(body.email, 254).toLowerCase();
  const paymentId = text(body.razorpay_payment_id, 80);
  const signature = text(body.razorpay_signature, 128);
  if (!requestId || !validEmail(email) || !paymentId || !signature) {
    return json({ ok: false, error: "Missing payment verification details." }, 400);
  }
  const isSub = Boolean(text(body.razorpay_subscription_id, 80));
  const suppliedOrderId = text(body.razorpay_order_id, 80);
  const paymentOrder = await env.DB.prepare(
    "SELECT p.*, r.email, r.organization_name, r.plan_code, r.billing_cycle FROM payment_orders p JOIN subscription_requests r ON r.request_id=p.request_id WHERE p.request_id=? AND lower(r.email)=? AND p.checkout_type=? AND " +
    (isSub ? "p.provider_subscription_id=?" : "p.provider_order_id=?") + " ORDER BY p.created_at DESC LIMIT 1"
  ).bind(requestId, email, isSub ? "subscription" : "order", isSub ? text(body.razorpay_subscription_id, 80) : suppliedOrderId).first();

  if (!paymentOrder) return json({ ok: false, error: "Payment reference does not match this request." }, 404);
  const signatureBase = isSub
    ? paymentId + "|" + paymentOrder.provider_subscription_id
    : paymentOrder.provider_order_id + "|" + paymentId;
  const expectedSignature = await hmacSha256Hex(env.RAZORPAY_KEY_SECRET, signatureBase);
  if (!constantTimeEqual(expectedSignature, signature.toLowerCase())) {
    return json({ ok: false, error: "Payment signature verification failed." }, 400);
  }

  try {
    const payment = await razorpayApi(env, "payments/" + encodeURIComponent(paymentId));
    if (isSub) {
      await env.DB.prepare(
        "UPDATE payment_orders SET provider_payment_id=?, signature_verified=1, status=CASE WHEN status='created' THEN 'authorized' ELSE status END, updated_at=CURRENT_TIMESTAMP WHERE payment_order_id=?"
      ).bind(paymentId, paymentOrder.payment_order_id).run();

      if (isCapturedPayment(payment) && Number(payment.amount) === paymentOrder.amount_minor && payment.currency === "INR") {
        const subscription = await razorpayApi(env, "subscriptions/" + encodeURIComponent(paymentOrder.provider_subscription_id));
        if (Number(subscription.paid_count || 0) > 0) {
          const saved = await recordSubscriptionCharge(env, paymentOrder, subscription, payment);
          return json({ ok: true, status: "paid", subscriptionCode: saved.subscriptionCode, paidThrough: saved.paidThrough });
        }
      }
      return json({ ok: true, status: "verification_received", message: "Payment authorisation is verified. Service activates when Razorpay confirms the first captured subscription charge." });
    }

    if (paymentOrder.provider_order_id !== suppliedOrderId) {
      return json({ ok: false, error: "Payment order reference mismatch." }, 400);
    }
    await recordOneTimePayment(env, paymentOrder, payment);
    return json({ ok: true, status: "paid", requestId });
  } catch (error) {
    console.error(JSON.stringify({ event: "razorpay_checkout_verify_failed", requestId, error: error instanceof Error ? error.message.slice(0, 180) : "unknown" }));
    return json({ ok: false, error: "Payment was received by Checkout but server verification is pending. Do not pay again; check the request status shortly." }, 503);
  }
}

async function handleRazorpayWebhook(request, env) {
  if (!env.RAZORPAY_WEBHOOK_SECRET) return json({ ok: false, error: "Webhook secret is not configured." }, 503);
  const rawBody = await request.text();
  if (rawBody.length > 256000) return json({ ok: false, error: "Webhook body too large." }, 413);
  const signature = request.headers.get("X-Razorpay-Signature") || "";
  const eventId = request.headers.get("x-razorpay-event-id") || "";
  if (!signature || !eventId) return json({ ok: false, error: "Webhook signature or event ID is missing." }, 400);
  const expected = await hmacSha256Hex(env.RAZORPAY_WEBHOOK_SECRET, rawBody);
  if (!constantTimeEqual(expected, signature.toLowerCase())) return json({ ok: false, error: "Webhook signature verification failed." }, 400);

  let event;
  try { event = JSON.parse(rawBody); } catch { return json({ ok: false, error: "Invalid webhook JSON." }, 400); }
  const eventType = text(event.event, 80);
  const payloadHash = bytesToHex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(rawBody)));
  const inserted = await env.DB.prepare(
    "INSERT OR IGNORE INTO payment_webhook_events (event_id, event_type, payload_sha256, processing_status) VALUES (?, ?, ?, 'received')"
  ).bind(eventId, eventType, payloadHash).run();
  if (!inserted.meta?.changes) {
    const previous = await env.DB.prepare(
      "SELECT payload_sha256, processing_status FROM payment_webhook_events WHERE event_id=?"
    ).bind(eventId).first();
    if (!previous || previous.payload_sha256 !== payloadHash) {
      return json({ ok: false, error: "Webhook event ID collision or payload mismatch." }, 409);
    }
    if (previous.processing_status === "processed") return json({ ok: true, duplicate: true });
    await env.DB.prepare(
      "UPDATE payment_webhook_events SET processing_status='received', error_message=NULL WHERE event_id=?"
    ).bind(eventId).run();
  }

  try {
    if (eventType === "order.paid") {
      const order = event.payload?.order?.entity;
      const payment = event.payload?.payment?.entity;
      const row = await env.DB.prepare(
        "SELECT p.*, r.organization_name, r.plan_code, r.billing_cycle FROM payment_orders p JOIN subscription_requests r ON r.request_id=p.request_id WHERE p.provider_order_id=? AND p.checkout_type='order'"
      ).bind(order?.id || "").first();
      if (row && order?.status === "paid" && isCapturedPayment(payment)) {
        await recordOneTimePayment(env, row, payment);
      }
    } else if (eventType === "subscription.authenticated" || eventType === "subscription.activated") {
      const subscription = event.payload?.subscription?.entity;
      const payment = event.payload?.payment?.entity;
      if (subscription?.id) {
        const row = await env.DB.prepare(
          "SELECT p.*, r.organization_name, r.plan_code, r.billing_cycle FROM payment_orders p JOIN subscription_requests r ON r.request_id=p.request_id WHERE p.provider_subscription_id=?"
        ).bind(subscription.id).first();
        if (row) {
          await ensurePendingRazorpaySubscription(env, row, subscription);
          if (eventType === "subscription.activated" && isCapturedPayment(payment) &&
              Number(payment.amount) === row.amount_minor && payment.currency === "INR") {
            await recordSubscriptionCharge(env, row, subscription, payment);
          } else {
            await env.DB.prepare(
              "UPDATE payment_orders SET status=CASE WHEN status='created' THEN 'authorized' ELSE status END, updated_at=CURRENT_TIMESTAMP WHERE payment_order_id=?"
            ).bind(row.payment_order_id).run();
            await env.DB.prepare(
              "UPDATE subscription_requests SET status='awaiting_payment', payment_status='pending', updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND payment_status<>'paid'"
            ).bind(row.request_id).run();
          }
        }
      }
    } else if (eventType === "subscription.charged") {
      const subscription = event.payload?.subscription?.entity;
      const payment = event.payload?.payment?.entity;
      const row = await env.DB.prepare(
        "SELECT p.*, r.organization_name, r.plan_code, r.billing_cycle FROM payment_orders p JOIN subscription_requests r ON r.request_id=p.request_id WHERE p.provider_subscription_id=? AND p.checkout_type='subscription'"
      ).bind(subscription?.id || "").first();
      if (row && isCapturedPayment(payment)) {
        await recordSubscriptionCharge(env, row, subscription, payment);
      }
    } else if (eventType === "subscription.pending" || eventType === "subscription.paused" || eventType === "subscription.resumed") {
      const subscription = event.payload?.subscription?.entity;
      if (subscription?.id) {
        const localStatus = eventType === "subscription.pending" ? "paused" :
          eventType === "subscription.paused" ? "paused" : "active";
        await env.DB.prepare(
          "UPDATE hospital_subscriptions SET subscription_status=?, provider_subscription_status=?, payment_status=CASE WHEN ?='paused' THEN 'failed' ELSE payment_status END, updated_at=CURRENT_TIMESTAMP WHERE provider_subscription_id=?"
        ).bind(localStatus, subscription.status || eventType, localStatus, subscription.id).run();
      }
    } else if (eventType === "subscription.halted") {
      const subscription = event.payload?.subscription?.entity;
      if (subscription?.id) {
        await env.DB.prepare(
          "UPDATE hospital_subscriptions SET subscription_status='paused', provider_subscription_status='halted', payment_status='failed', updated_at=CURRENT_TIMESTAMP WHERE provider_subscription_id=?"
        ).bind(subscription.id).run();
        await env.DB.prepare(
          "UPDATE subscription_requests SET payment_status='failed', updated_at=CURRENT_TIMESTAMP WHERE request_id IN (SELECT request_id FROM payment_orders WHERE provider_subscription_id=?)"
        ).bind(subscription.id).run();
      }
    } else if (eventType === "subscription.cancelled" || eventType === "subscription.completed") {
      const subscription = event.payload?.subscription?.entity;
      if (subscription?.id) {
        await env.DB.prepare(
          "UPDATE hospital_subscriptions SET subscription_status=?, provider_subscription_status=?, cancel_at_period_end=1, updated_at=CURRENT_TIMESTAMP WHERE provider_subscription_id=?"
        ).bind(eventType === "subscription.completed" ? "expired" : "cancelled", subscription.status || eventType, subscription.id).run();
      }
    } else if (eventType === "payment.failed") {
      const payment = event.payload?.payment?.entity;
      if (payment?.order_id) {
        await env.DB.prepare(
          "UPDATE payment_orders SET status='failed', provider_payment_id=?, updated_at=CURRENT_TIMESTAMP WHERE provider_order_id=? AND status<>'paid'"
        ).bind(payment.id || null, payment.order_id).run();
      } else if (payment?.subscription_id) {
        await env.DB.prepare(
          "UPDATE hospital_subscriptions SET subscription_status='paused', payment_status='failed', updated_at=CURRENT_TIMESTAMP WHERE provider_subscription_id=? AND subscription_status<>'cancelled'"
        ).bind(payment.subscription_id).run();
        await env.DB.prepare(
          "UPDATE payment_orders SET status='failed', provider_payment_id=?, updated_at=CURRENT_TIMESTAMP WHERE provider_subscription_id=? AND status<>'paid'"
        ).bind(payment.id || null, payment.subscription_id).run();
      }
    }

    await env.DB.prepare(
      "UPDATE payment_webhook_events SET processing_status='processed', processed_at=CURRENT_TIMESTAMP WHERE event_id=?"
    ).bind(eventId).run();
    return json({ ok: true });
  } catch (error) {
    await env.DB.prepare(
      "UPDATE payment_webhook_events SET processing_status='failed', error_message=?, processed_at=CURRENT_TIMESTAMP WHERE event_id=?"
    ).bind(text(error instanceof Error ? error.message : "processing error", 240), eventId).run();
    console.error(JSON.stringify({ event: "razorpay_webhook_processing_failed", eventId, eventType }));
    return json({ ok: false, error: "Webhook processing failed; provider may retry." }, 500);
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const origin = request.headers.get("Origin");

    // Serve the authorised AdSense seller declaration at the site's root through
    // Vercel's explicit fallback rewrite as well as the static public/ads.txt file.
    if (request.method === "GET" && url.pathname === "/ads.txt") {
      return new Response("google.com, pub-7201974268016404, DIRECT, f08c47fec0942fa0\\n", {
        status: 200,
        headers: {
          "Content-Type": "text/plain; charset=utf-8",
          "Cache-Control": "public, max-age=3600, s-maxage=86400",
          "X-Content-Type-Options": "nosniff"
        }
      });
    }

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
        return json({
          ok: true, service: "AllHospital request management", database: "connected",
          paymentMode: paymentGatewayReady(env) ? (isLiveRazorpay(env) ? "razorpay_live" : "razorpay_test") : "manual_fallback",
          automaticCharges: paymentGatewayReady(env) && isLiveRazorpay(env) && env.RAZORPAY_LIVE_ENABLED === "true",
          webhookConfigured: Boolean(env.RAZORPAY_WEBHOOK_SECRET),
          onlineCurrency: "INR"
        });
      } catch {
        return json({ ok: false, error: "Service temporarily unavailable." }, 503);
      }
    }
    if (request.method === "POST" && url.pathname === "/api/checkout/start") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      try { return await startRazorpayCheckout(request, env); }
      catch (error) {
        console.error(JSON.stringify({ event: "checkout_start_error", error: error instanceof Error ? error.message.slice(0, 180) : "unknown" }));
        return json({ ok: false, error: "Checkout could not be started. No payment was taken." }, 502);
      }
    }
    if (request.method === "POST" && url.pathname === "/api/checkout/verify") {
      if (origin !== ALLOWED_ORIGIN) return json({ ok: false, error: "Origin not allowed." }, 403);
      try { return await verifyRazorpayCheckout(request, env); }
      catch { return json({ ok: false, error: "Payment verification is temporarily unavailable." }, 503); }
    }
    if (request.method === "POST" && url.pathname === "/api/razorpay/webhook") {
      try { return await handleRazorpayWebhook(request, env); }
      catch { return json({ ok: false, error: "Webhook could not be processed." }, 503); }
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
    const billingConsent = body.recurringConsent === true;

    if (!REQUEST_TYPES.has(requestType)) return json({ ok: false, error: "Choose a valid request type." }, 400);
    if (!organizationName || !contactName || !contactRole || !country || !validEmail(email) || !validPhone(phone)) {
      return json({ ok: false, error: "Please check the required organisation and contact details." }, 400);
    }
    if (facilityUrl && !/^https:\/\//i.test(facilityUrl)) {
      return json({ ok: false, error: "Use an https:// address for the listing link." }, 400);
    }
    if (!consent) return json({ ok: false, error: "Please agree to the privacy notice before submitting." }, 400);
    // Manual-invoice requests remain available while payment credentials are absent.
    // A Razorpay recurring mandate requires its own explicit consent only when checkout is configured.
    const requiresRazorpayConsent = paymentGatewayReady(env) &&
      requestType === "subscription" &&
      ["monthly","yearly"].includes(text(body.billingCycle, 20));
    if (requiresRazorpayConsent && !billingConsent) {
      return json({
        ok: false,
        code: "RECURRING_CONSENT_REQUIRED",
        error: "Online recurring checkout requires separate Razorpay mandate consent. Manual invoice requests do not create automatic charges."
      }, 400);
    }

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
          consent_version, consented_at, billing_consent_version, billing_consented_at, status, payment_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'not_due')`
      ).bind(
        requestId, requestType, organizationName, facilityName || null, facilityUrl || null,
        contactName, contactRole, email, phone, country, state || null, district || null,
        planCode, billingCycle, currency || "INR", amountMinor, message || null,
        CONSENT_VERSION, consentedAt,
        billingConsent ? "razorpay-recurring-v1" : null,
        billingConsent ? consentedAt : null
      ).run();

      return json({
        ok: true,
        requestId,
        status: "received",
        paymentStatus: "not_due",
        amountMinor,
        currency: currency || "INR",
        message: "Your request is saved. Continue to secure checkout to pay online; no service is activated until the gateway confirms payment."
      }, 201);
    } catch (error) {
      console.error(JSON.stringify({ event: "public_request_write_failed", error: error instanceof Error ? error.message : "unknown" }));
      return json({ ok: false, error: "We could not save your request. Please try again later." }, 503);
    }
  }
};
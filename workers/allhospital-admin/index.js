const ADMIN_EMAIL_KEY = "ADMIN_EMAIL";
const MAX_ROWS = 100;

const PAGE = String.raw`<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex,nofollow,noarchive">
<title>AllHospital — Private Admin</title>
<style>
:root{font-family:Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#172b3a;background:#f3f7f9;line-height:1.5}
*{box-sizing:border-box}body{margin:0}.top{background:#102a43;color:#fff;padding:22px 20px}.wrap{max-width:1160px;margin:0 auto}.topline{display:flex;justify-content:space-between;align-items:center;gap:18px;flex-wrap:wrap}.brand{font-size:21px;font-weight:800}.muted{color:#c2d4df;font-size:13px}.top button,.btn{border:0;border-radius:8px;background:#087e83;color:#fff;padding:10px 14px;font-weight:750;cursor:pointer}.top button{background:#fff;color:#102a43}.main{padding:24px 20px 60px}.notice{padding:13px 15px;background:#e8f5f4;border-left:4px solid #087e83;border-radius:8px;margin-bottom:20px;font-size:13px}.status{font-size:13px;margin:12px 0;color:#526b79}.status.error{color:#a52a2a}.status.ok{color:#126a50}.stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:12px;margin:20px 0}.stat,.panel,.record{background:#fff;border:1px solid #dce6eb;border-radius:12px;box-shadow:0 5px 18px rgba(16,42,67,.04)}.stat{padding:16px}.stat strong{display:block;font-size:27px;color:#102a43}.stat span{font-size:12px;color:#607585}.panel{padding:18px;margin:18px 0}.panel h2{margin:0 0 13px;font-size:19px;color:#102a43}.records{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.record{padding:16px;box-shadow:none}.record h3{margin:0 0 10px;font-size:16px;color:#102a43}.details{display:grid;grid-template-columns:1fr 1fr;gap:8px 12px;font-size:12px}.detail{overflow-wrap:anywhere}.detail b{display:block;color:#607585;font-size:10px;text-transform:uppercase;letter-spacing:.03em}.detail.wide{grid-column:1/-1}.controls{border-top:1px solid #e4ebef;margin-top:14px;padding-top:13px;display:grid;grid-template-columns:1fr 1fr;gap:9px}.controls label{font-size:11px;color:#607585}.controls input,.controls select,.controls textarea{display:block;width:100%;margin-top:4px;padding:9px;border:1px solid #cbd9e0;border-radius:7px;background:#fff;color:#172b3a;font:inherit;font-size:12px}.controls .wide{grid-column:1/-1}.actions{display:flex;gap:8px;flex-wrap:wrap;grid-column:1/-1}.btn.secondary{background:#e8f5f4;color:#075e62}.btn.danger{background:#fff0ed;color:#9c3528}.btn:disabled{opacity:.5;cursor:not-allowed}.empty{padding:20px;text-align:center;color:#607585;background:#f8fafb;border-radius:8px;font-size:13px}.foot{font-size:11px;color:#607585;margin-top:25px}.hidden{display:none!important}
@media(max-width:760px){.stats{grid-template-columns:repeat(2,1fr)}.records{grid-template-columns:1fr}.details{grid-template-columns:1fr 1fr}}
@media(max-width:440px){.main{padding:16px 12px}.top{padding:16px 12px}.stats{gap:8px}.stat{padding:12px}.controls{grid-template-columns:1fr}.controls .wide{grid-column:auto}.actions{grid-column:auto}}
</style>
</head>
<body>
<header class="top"><div class="wrap topline"><div><div class="brand">AllHospital · Admin</div><div class="muted">Private operations console · Cloudflare Access protected</div></div><div id="identity" class="muted">Checking administrator identity…</div></div></header>
<main class="wrap main">
<div class="notice"><b>Payment control:</b> Never mark a request paid from a screenshot or customer message. Activate or renew only after the cleared credit appears in the receiving bank account. This console does not collect or store card details, UPI PINs or OTPs.</div>
<div id="status" class="status">Loading authorised workspace…</div>
<div id="dashboard" class="hidden">
<div class="stats">
<div class="stat"><strong id="requestCount">0</strong><span>Customer requests</span></div>
<div class="stat"><strong id="subscriptionCount">0</strong><span>Subscriptions</span></div>
<div class="stat"><strong id="cancellationCount">0</strong><span>Cancellation requests</span></div>
<div class="stat"><strong id="privacyCount">0</strong><span>Privacy requests</span></div>
</div>
<div style="display:flex;justify-content:flex-end"><button class="btn secondary" id="refresh">Refresh records</button></div>
<section class="panel"><h2>Incoming requests & invoices</h2><div id="requests" class="records"></div></section>
<section class="panel"><h2>Active subscriptions & renewals</h2><div id="subscriptions" class="records"></div></section>
<section class="panel"><h2>Captured payment history</h2><div id="transactions" class="records"></div></section>
<section class="panel"><h2>Cancellation requests</h2><div id="cancellations" class="records"></div></section>
<section class="panel"><h2>Privacy requests</h2><div id="privacy" class="records"></div></section>
</div>
<p class="foot">Access is restricted to the pre-authorised administrator email. The session expires according to the Cloudflare Access session policy. All state changes are recorded in the private audit table.</p>
</main>
<script>
"use strict";
const $ = id => document.getElementById(id);
const statusBox = $("status");
function setStatus(message, kind="") { statusBox.textContent=message; statusBox.className="status "+kind; }
function node(tag, text, cls) { const e=document.createElement(tag); if(text!==undefined)e.textContent=String(text??""); if(cls)e.className=cls; return e; }
function button(label,handler,kind="") { const b=node("button",label,"btn "+kind); b.type="button"; b.addEventListener("click",handler); return b; }
function item(parent,label,value,wide=false) { const d=node("div",undefined,"detail"+(wide?" wide":"")); d.append(node("b",label)); d.append(node("span",value===null||value===undefined||value===""?"—":String(value))); parent.append(d); }
function sectionEmpty(target,message){target.replaceChildren(node("div",message,"empty"));}
function money(amount,currency){return amount===null||amount===undefined?"Custom / unpriced":currency+" "+(Number(amount)/100).toLocaleString();}
async function api(path,method="GET",body){const response=await fetch(path,{method,headers:body?{"Content-Type":"application/json","Accept":"application/json"}:{"Accept":"application/json"},body:body?JSON.stringify(body):undefined,credentials:"same-origin",cache:"no-store"});const result=await response.json().catch(()=>({}));if(!response.ok||result.ok!==true)throw new Error(result.error||"Admin operation failed.");return result;}
function select(values,selected){const s=document.createElement("select");for(const value of values){const op=node("option",value.replace(/_/g," "));op.value=value;op.selected=value===selected;s.append(op);}return s;}
function input(value,placeholder){const i=document.createElement("input");i.value=value||"";i.placeholder=placeholder||"";return i;}
function label(text,control,wide=false){const l=node("label",undefined,wide?"wide":"");l.append(document.createTextNode(text));l.append(control);return l;}
async function act(path,method,body){try{await api(path,method,body);await refresh();setStatus("Saved. Records reloaded.","ok");}catch(e){setStatus(e.message,"error");}}
function renderRequests(rows){
 const root=$("requests");root.replaceChildren();if(!rows.length)return sectionEmpty(root,"No incoming requests yet.");
 for(const r of rows){
  const card=node("article",undefined,"record");card.append(node("h3",r.organization_name||"Organisation request"));
  const details=node("div",undefined,"details");
  item(details,"Reference",r.request_id);item(details,"Type",r.request_type);item(details,"Contact",r.contact_name+" · "+r.contact_role);
  item(details,"Email / phone",r.email+" · "+r.phone);item(details,"Location",[r.district,r.state,r.country].filter(Boolean).join(", "));
  item(details,"Plan / billing",(r.plan_code||"—")+" · "+(r.billing_cycle||"—"));item(details,"Price",money(r.amount_minor,r.currency));
  item(details,"Request / payment",r.status+" · "+r.payment_status);item(details,"Gateway payment",r.gateway_payment_status||"—");item(details,"Gateway references",[r.gateway_order_id,r.gateway_subscription_id,r.gateway_payment_id].filter(Boolean).join(" · ")||"—",true);item(details,"Invoice / payment reference",(r.invoice_reference||"—")+" · "+(r.payment_reference||"—"));
  item(details,"Message",r.message,true);card.append(details);
  const controls=node("div",undefined,"controls");
  const reqStatus=select(["new","in_review","awaiting_payment","rejected","closed"],r.status);
  const invoice=input(r.invoice_reference,"Invoice reference");
  const notes=input(r.admin_notes,"Internal note (not customer-visible)");
  const payment=select(["not_due","invoice_issued","pending","failed","cancelled"],r.payment_status);
  controls.append(label("Request status",reqStatus),label("Payment status (not paid)",payment));
  controls.append(label("Invoice reference",invoice),label("Admin note",notes,true));
  const actions=node("div",undefined,"actions");
  actions.append(button("Save request / invoice",()=>act("/api/admin/requests/"+r.request_id,"PATCH",{status:reqStatus.value,paymentStatus:payment.value,invoiceReference:invoice.value,adminNotes:notes.value}),"secondary"));
  if(r.request_type==="subscription"&&!["active","rejected","closed"].includes(r.status)){
   actions.append(button("Activate after cleared bank credit",async()=>{
    const inv=invoice.value.trim()||prompt("Invoice reference (must match issued invoice):",r.invoice_reference||"");
    if(!inv)return;
    const paymentRef=prompt("Bank/merchant UPI reference (only after cleared credit is visible):");
    if(!paymentRef)return;
    if(!confirm("Have you personally confirmed cleared funds in the receiving bank account? This will activate the service/subscription."))return;
    await act("/api/admin/requests/"+r.request_id+"/activate","POST",{invoiceReference:inv,paymentReference:paymentRef,confirmClearedCredit:true});
   }));
  }
  controls.append(actions);card.append(controls);root.append(card);
 }
}
function renderSubscriptions(rows){
 const root=$("subscriptions");root.replaceChildren();if(!rows.length)return sectionEmpty(root,"No recurring subscriptions activated yet.");
 for(const r of rows){
  const card=node("article",undefined,"record");card.append(node("h3",r.organization_name||"Organisation"));
  const details=node("div",undefined,"details");
  item(details,"Subscription",r.subscription_code);item(details,"Request",r.request_id);item(details,"Plan / interval",r.plan_code+" · "+r.billing_cycle);
  item(details,"Amount",money(r.amount_minor,r.currency));item(details,"Status / payment",r.subscription_status+" · "+r.payment_status);item(details,"Razorpay subscription",r.provider_subscription_id||"Manual invoice");item(details,"Gateway status",r.provider_subscription_status||"—");
  item(details,"Paid through",r.period_ends_at);item(details,"Next renewal",r.next_renewal_at);item(details,"Invoice / payment",(r.invoice_reference||"—")+" · "+(r.payment_reference||"—"));
  card.append(details);
  const controls=node("div",undefined,"controls");const invoice=input("","New invoice reference");const paymentRef=input("","New cleared bank-credit reference");
  controls.append(label("Invoice reference",invoice),label("Payment reference",paymentRef));
  const actions=node("div",undefined,"actions");
  if(["active","paused"].includes(r.subscription_status)&&!r.cancel_at_period_end){
   if(!r.provider_subscription_id) actions.append(button("Record renewal after cleared credit",async()=>{
    if(!invoice.value.trim()||!paymentRef.value.trim()){setStatus("Enter both invoice and cleared payment references.","error");return;}
    if(!confirm("Have you verified the cleared credit in the receiving bank account?"))return;
    await act("/api/admin/subscriptions/"+r.subscription_id+"/renew","POST",{invoiceReference:invoice.value,paymentReference:paymentRef.value,confirmClearedCredit:true});
   }));
   actions.append(button(r.provider_subscription_id ? "Cancel Razorpay renewal at period end" : "Stop future manual renewals",async()=>{
    if(!confirm("Set this subscription to stop at the end of its currently paid period? No refund is issued."))return;
    await act("/api/admin/subscriptions/"+r.subscription_id+"/cancel","POST",{reason:"Admin confirmed no future manual renewal."});
   },"danger"));
  } else if(r.cancel_at_period_end){actions.append(node("span","Cancellation scheduled at paid-period end.","status"));}
  controls.append(actions);card.append(controls);root.append(card);
 }
}
function renderTransactions(rows){
 const root=$("transactions");root.replaceChildren();if(!rows.length)return sectionEmpty(root,"No captured gateway payments yet.");
 for(const r of rows){
  const card=node("article",undefined,"record");
  card.append(node("h3",r.organization_name||"Payment"));
  const details=node("div",undefined,"details");
  item(details,"Razorpay payment ID",r.provider_payment_id,true);
  item(details,"Request",r.request_id);item(details,"Subscription",r.subscription_code||r.provider_subscription_id||"One-time");
  item(details,"Amount",money(r.amount_minor,r.currency));item(details,"Status",r.status);
  item(details,"Captured at",r.captured_at);item(details,"Provider order",r.provider_order_id||"—");
  card.append(details);root.append(card);
 }
}
function renderCancellations(rows){
 const root=$("cancellations");root.replaceChildren();if(!rows.length)return sectionEmpty(root,"No cancellation requests.");
 for(const r of rows){
  const card=node("article",undefined,"record");card.append(node("h3",r.subscription_code));
  const details=node("div",undefined,"details");item(details,"Reference",r.reference_code);item(details,"Billing email",r.email);item(details,"Reason",r.reason,true);item(details,"Status",r.status);card.append(details);
  const actions=node("div",undefined,"actions");
  if(!["approved","rejected"].includes(r.status)){
   actions.append(button("Approve at paid-period end",()=>resolve("cancellations",r.cancellation_id,"approved")));
   actions.append(button("Reject",()=>resolve("cancellations",r.cancellation_id,"rejected"),"danger"));
  }card.append(actions);root.append(card);
 }
}
function renderPrivacy(rows){
 const root=$("privacy");root.replaceChildren();if(!rows.length)return sectionEmpty(root,"No privacy requests.");
 for(const r of rows){
  const card=node("article",undefined,"record");card.append(node("h3",r.request_type+" · "+r.reference_code));
  const details=node("div",undefined,"details");item(details,"Email",r.email);item(details,"Details",r.details,true);item(details,"Status",r.status);card.append(details);
  const actions=node("div",undefined,"actions");
  for(const [value,name] of [["in_review","Under review"],["completed","Mark completed"],["rejected","Reject"]]){
   actions.append(button(name,()=>resolve("privacy",r.privacy_request_id,value),value==="rejected"?"danger":"secondary"));
  }card.append(actions);root.append(card);
 }
}
async function resolve(kind,id,status){
 const notes=prompt("Add a short audit note (required for completion):","");
 if(notes===null)return;
 if(status==="completed"&&!notes.trim()){setStatus("A completion note is required.","error");return;}
 await act("/api/admin/"+kind+"/"+id+"/resolve","POST",{status,notes});
}
async function refresh(){
 setStatus("Loading private records…");
 try{
  const results=await Promise.all([api("/api/admin/requests"),api("/api/admin/subscriptions"),api("/api/admin/transactions"),api("/api/admin/cancellations"),api("/api/admin/privacy")]);
  renderRequests(results[0].rows||[]);renderSubscriptions(results[1].rows||[]);renderTransactions(results[2].rows||[]);renderCancellations(results[3].rows||[]);renderPrivacy(results[4].rows||[]);
  $("requestCount").textContent=(results[0].rows||[]).length;$("subscriptionCount").textContent=(results[1].rows||[]).length;
  $("cancellationCount").textContent=(results[2].rows||[]).length;$("privacyCount").textContent=(results[3].rows||[]).length;
  $("dashboard").classList.remove("hidden");setStatus("Authenticated. Private records loaded.","ok");
 }catch(e){$("dashboard").classList.add("hidden");setStatus(e.message,"error");}
}
$("refresh").addEventListener("click",refresh);
(async()=>{
 try{
  const r=await api("/api/admin/identity");
  $("identity").textContent="Signed in: "+r.email;
  await refresh();
 }catch(e){$("identity").textContent="Access denied";setStatus(e.message,"error");}
})();
</script>
</body></html>`;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; base-uri 'none'"
    }
  });
}

function page() {
  return new Response(PAGE, {
    status: 200,
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Cache-Control": "private, no-store, max-age=0",
      "Pragma": "no-cache",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "X-Frame-Options": "DENY",
      "X-Robots-Tag": "noindex, nofollow, noarchive",
      "Content-Security-Policy": "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
    }
  });
}

function text(value, max = 200) {
  return String(value ?? "").trim().replace(/\s+/g, " ").slice(0, max);
}

function addBillingPeriod(iso, cycle) {
  const date = new Date(iso);
  const monthsToAdd = cycle === "yearly" ? 12 : 1;
  const monthIndex = date.getUTCMonth() + monthsToAdd;
  const year = date.getUTCFullYear() + Math.floor(monthIndex / 12);
  const month = monthIndex % 12;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay),
    date.getUTCHours(), date.getUTCMinutes(), date.getUTCSeconds(), date.getUTCMilliseconds())).toISOString();
}

async function identityFor(request, env, ctx) {
  try {
    if (!ctx?.access?.getIdentity) return null;
    const identity = await ctx.access.getIdentity();
    const email = String(identity?.email || "").trim().toLowerCase();
    const expected = String(env[ADMIN_EMAIL_KEY] || "").trim().toLowerCase();
    if (!email || !expected || email !== expected) return null;
    return { email, name: text(identity?.name, 120) };
  } catch {
    return null;
  }
}

async function razorpayAdminApi(env, path, method = "POST", body = null) {
  if (!env.RAZORPAY_KEY_ID || !env.RAZORPAY_KEY_SECRET) {
    throw new Error("Razorpay server credentials are not configured on the admin Worker.");
  }
  const auth = btoa(String(env.RAZORPAY_KEY_ID) + ":" + String(env.RAZORPAY_KEY_SECRET));
  const response = await fetch("https://api.razorpay.com/v1/" + path.replace(/^\//, ""), {
    method,
    headers: { "Authorization": "Basic " + auth, "Content-Type": "application/json", "Accept": "application/json" },
    body: body === null ? undefined : JSON.stringify(body)
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = text(result?.error?.description || "Razorpay request failed.", 180);
    throw new Error("Razorpay " + response.status + ": " + message);
  }
  return result;
}

async function addAdminEvent(db, eventType, requestId, subscriptionId, actor, details = {}) {
  await db.prepare(
    "INSERT INTO subscription_admin_events (request_id, subscription_id, event_type, details_json) VALUES (?, ?, ?, ?)"
  ).bind(requestId || null, subscriptionId || null, eventType, JSON.stringify({ actor, ...details })).run();
}

async function adminList(env, path) {
  const queries = {
    "/api/admin/requests": "SELECT r.request_id, r.request_type, r.organization_name, r.facility_name, r.facility_url, r.contact_name, r.contact_role, r.email, r.phone, r.country, r.state, r.district, r.plan_code, r.billing_cycle, r.currency, r.amount_minor, r.message, r.status, r.payment_status, r.invoice_reference, r.payment_reference, r.admin_notes, r.created_at, (SELECT p.status FROM payment_orders p WHERE p.request_id=r.request_id ORDER BY p.created_at DESC LIMIT 1) AS gateway_payment_status, (SELECT p.provider_order_id FROM payment_orders p WHERE p.request_id=r.request_id ORDER BY p.created_at DESC LIMIT 1) AS gateway_order_id, (SELECT p.provider_subscription_id FROM payment_orders p WHERE p.request_id=r.request_id ORDER BY p.created_at DESC LIMIT 1) AS gateway_subscription_id, (SELECT p.provider_payment_id FROM payment_orders p WHERE p.request_id=r.request_id ORDER BY p.created_at DESC LIMIT 1) AS gateway_payment_id FROM subscription_requests r ORDER BY r.created_at DESC LIMIT 100",
    "/api/admin/subscriptions": "SELECT s.subscription_id, s.subscription_code, s.request_id, r.organization_name, r.email, r.contact_name, s.plan_code, s.billing_cycle, s.amount_minor, s.currency, s.payment_status, s.subscription_status, s.payment_reference, s.invoice_reference, s.period_starts_at, s.period_ends_at, s.next_renewal_at, s.cancel_at_period_end, s.provider_subscription_id, s.provider_subscription_status FROM hospital_subscriptions s LEFT JOIN subscription_requests r ON r.request_id = s.request_id ORDER BY s.created_at DESC LIMIT 100",
    "/api/admin/transactions": "SELECT t.provider_payment_id, t.request_id, r.organization_name, s.subscription_code, t.provider_subscription_id, t.provider_order_id, t.amount_minor, t.currency, t.status, t.captured_at FROM payment_transactions t JOIN subscription_requests r ON r.request_id=t.request_id LEFT JOIN hospital_subscriptions s ON s.provider_subscription_id=t.provider_subscription_id ORDER BY t.captured_at DESC LIMIT 200",
    "/api/admin/cancellations": "SELECT cancellation_id, reference_code, subscription_code, email, reason, status, created_at FROM subscription_cancellation_requests ORDER BY created_at DESC LIMIT 100",
    "/api/admin/privacy": "SELECT privacy_request_id, reference_code, email, request_type, details, status, created_at FROM privacy_data_requests ORDER BY created_at DESC LIMIT 100"
  };
  if (!queries[path]) return json({ ok: false, error: "Not found." }, 404);
  const rows = await env.DB.prepare(queries[path]).all();
  return json({ ok: true, rows: rows.results || [] });
}

async function adminAction(request, env, path, actor) {
  let match = path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)$/i);
  if (match && request.method === "PATCH") {
    const body = await request.json();
    const status = text(body.status, 30);
    const paymentStatus = text(body.paymentStatus, 30);
    const adminNotes = text(body.adminNotes, 600);
    const invoiceReference = text(body.invoiceReference, 100);

    if (status && !["new","in_review","awaiting_payment","rejected","closed"].includes(status)) return json({ ok: false, error: "Invalid request status." }, 400);
    // Deliberately excludes paid/refunded: only the activation workflow can mark a payment paid.
    if (paymentStatus && !["not_due","invoice_issued","pending","failed","cancelled"].includes(paymentStatus)) return json({ ok: false, error: "Invalid payment status. Use the cleared-credit activation workflow to record a payment." }, 400);
    if (paymentStatus === "invoice_issued" && !(invoiceReference || body.invoiceReference)) return json({ ok: false, error: "An invoice reference is required before marking the invoice issued." }, 400);

    const result = await env.DB.prepare(
      "UPDATE subscription_requests SET status=COALESCE(NULLIF(?,''),status), payment_status=COALESCE(NULLIF(?,''),payment_status), invoice_reference=COALESCE(NULLIF(?,''),invoice_reference), admin_notes=COALESCE(NULLIF(?,''),admin_notes), updated_at=CURRENT_TIMESTAMP WHERE request_id=?"
    ).bind(status, paymentStatus, invoiceReference, adminNotes, match[1]).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Request not found." }, 404);
    await addAdminEvent(env.DB, "request_updated", match[1], null, "primary_admin", { status, paymentStatus, invoiceReferenceSet: Boolean(invoiceReference) });
    return json({ ok: true });
  }

  match = path.match(/^\/api\/admin\/requests\/([0-9a-f-]+)\/activate$/i);
  if (match && request.method === "POST") {
    const body = await request.json();
    const req = await env.DB.prepare("SELECT * FROM subscription_requests WHERE request_id=?").bind(match[1]).first();
    if (!req) return json({ ok: false, error: "Request not found." }, 404);
    if (["active","rejected","closed"].includes(req.status)) return json({ ok: false, error: "Request cannot be activated in its current state." }, 409);
    const gatewayOrder = await env.DB.prepare(
      "SELECT status FROM payment_orders WHERE request_id=? ORDER BY created_at DESC LIMIT 1"
    ).bind(req.request_id).first();
    if (gatewayOrder && !["failed","cancelled","refunded"].includes(gatewayOrder.status)) {
      return json({ ok: false, error: "This request has a Razorpay checkout record. Use verified gateway payment/webhook status; manual bank activation is disabled to prevent duplicate payment." }, 409);
    }
    if ((req.country !== "India" || req.currency !== "INR") && env.ALLOW_INTL_PAYMENTS !== "true") return json({ ok: false, error: "International activation is disabled until receiving-bank, tax and documentation requirements have been confirmed." }, 409);
    if (!["invoice_issued","pending"].includes(req.payment_status)) return json({ ok: false, error: "Issue and record the invoice before activating this subscription." }, 409);

    const invoiceReference = text(body.invoiceReference || req.invoice_reference, 100);
    const paymentReference = text(body.paymentReference, 120);
    if (!invoiceReference || !paymentReference || body.confirmClearedCredit !== true) {
      return json({ ok: false, error: "Invoice reference, bank reference and cleared-credit confirmation are required." }, 400);
    }
    const paidAt = new Date().toISOString();

    if (req.billing_cycle === "one_time") {
      await env.DB.prepare(
        "UPDATE subscription_requests SET status='active', payment_status='paid', invoice_reference=?, payment_reference=?, payment_confirmed_at=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?"
      ).bind(invoiceReference, paymentReference, paidAt, req.request_id).run();
      await addAdminEvent(env.DB, "one_time_service_paid_after_cleared_credit", req.request_id, null, "primary_admin", { invoiceReference, paymentReference });
      return json({ ok: true, status: "active", message: "One-time service marked paid after bank-credit confirmation." });
    }

    if (!["monthly","yearly"].includes(req.billing_cycle) || !req.amount_minor || req.amount_minor <= 0) {
      return json({ ok: false, error: "Request does not contain a valid recurring plan amount." }, 400);
    }
    const subscriptionId = crypto.randomUUID();
    const subscriptionCode = "AHS-" + crypto.randomUUID().replace(/-/g, "").slice(0, 8).toUpperCase();
    const starts = paidAt;
    const ends = addBillingPeriod(starts, req.billing_cycle);

    await env.DB.prepare(
      "INSERT INTO hospital_subscriptions (subscription_id, subscription_code, request_id, organization_name, plan_code, billing_cycle, amount_minor, currency, payment_status, subscription_status, payment_reference, invoice_reference, period_starts_at, period_ends_at, next_renewal_at, activated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'paid', 'active', ?, ?, ?, ?, ?, ?)"
    ).bind(subscriptionId, subscriptionCode, req.request_id, req.organization_name, req.plan_code, req.billing_cycle,
      req.amount_minor, req.currency, paymentReference, invoiceReference, starts, ends, ends, paidAt).run();

    await env.DB.prepare(
      "UPDATE subscription_requests SET status='active', payment_status='paid', invoice_reference=?, payment_reference=?, payment_confirmed_at=?, updated_at=CURRENT_TIMESTAMP WHERE request_id=?"
    ).bind(invoiceReference, paymentReference, paidAt, req.request_id).run();
    await addAdminEvent(env.DB, "subscription_activated_after_cleared_credit", req.request_id, subscriptionId, "primary_admin", { invoiceReference, paymentReference });
    return json({ ok: true, status: "active", subscriptionCode, paidThrough: ends });
  }

  match = path.match(/^\/api\/admin\/subscriptions\/([0-9a-f-]+)\/renew$/i);
  if (match && request.method === "POST") {
    const body = await request.json();
    const sub = await env.DB.prepare(
      "SELECT s.*, r.country, r.currency AS request_currency FROM hospital_subscriptions s JOIN subscription_requests r ON r.request_id=s.request_id WHERE s.subscription_id=?"
    ).bind(match[1]).first();
    if (!sub) return json({ ok: false, error: "Subscription not found." }, 404);
    if ((sub.country !== "India" || sub.request_currency !== "INR") && env.ALLOW_INTL_PAYMENTS !== "true") return json({ ok: false, error: "International renewal is disabled until inward-remittance and tax requirements are confirmed." }, 409);
    if (sub.provider_subscription_id) return json({ ok: false, error: "Razorpay manages renewals for this subscription. Manual renewal is disabled." }, 409);
    if (sub.cancel_at_period_end || !["active","paused"].includes(sub.subscription_status)) return json({ ok: false, error: "This subscription is not eligible for renewal." }, 409);

    const invoiceReference = text(body.invoiceReference, 100);
    const paymentReference = text(body.paymentReference, 120);
    if (!invoiceReference || !paymentReference || body.confirmClearedCredit !== true) return json({ ok: false, error: "Invoice, bank reference and cleared-credit confirmation are required." }, 400);
    const now = new Date().toISOString();
    const base = sub.period_ends_at && new Date(sub.period_ends_at) > new Date(now) ? sub.period_ends_at : now;
    const ends = addBillingPeriod(base, sub.billing_cycle);

    await env.DB.prepare(
      "UPDATE hospital_subscriptions SET payment_status='paid', payment_reference=?, invoice_reference=?, period_starts_at=?, period_ends_at=?, next_renewal_at=?, subscription_status='active', updated_at=CURRENT_TIMESTAMP WHERE subscription_id=?"
    ).bind(paymentReference, invoiceReference, base, ends, ends, sub.subscription_id).run();
    await addAdminEvent(env.DB, "subscription_renewed_after_cleared_credit", sub.request_id, sub.subscription_id, "primary_admin", { invoiceReference, paymentReference });
    return json({ ok: true, status: "active", paidThrough: ends });
  }

  match = path.match(/^\/api\/admin\/subscriptions\/([0-9a-f-]+)\/cancel$/i);
  if (match && request.method === "POST") {
    const body = await request.json();
    const note = text(body.reason, 600);
    const sub = await env.DB.prepare(
      "SELECT subscription_id, request_id, provider_subscription_id, subscription_status, cancel_at_period_end FROM hospital_subscriptions WHERE subscription_id=?"
    ).bind(match[1]).first();
    if (!sub || !["active","paused"].includes(sub.subscription_status) || sub.cancel_at_period_end) {
      return json({ ok: false, error: "Active subscription not found or cancellation already scheduled." }, 404);
    }
    let providerStatus = null;
    if (sub.provider_subscription_id) {
      const remote = await razorpayAdminApi(env, "subscriptions/" + encodeURIComponent(sub.provider_subscription_id) + "/cancel", "POST", { cancel_at_cycle_end: 1 });
      if (remote.id !== sub.provider_subscription_id) return json({ ok: false, error: "Razorpay did not confirm the expected subscription cancellation." }, 502);
      providerStatus = remote.status || "cancel_scheduled";
    }
    await env.DB.prepare(
      "UPDATE hospital_subscriptions SET cancel_at_period_end=1, provider_subscription_status=COALESCE(?,provider_subscription_status), updated_at=CURRENT_TIMESTAMP WHERE subscription_id=?"
    ).bind(providerStatus, match[1]).run();
    await addAdminEvent(env.DB, "subscription_cancelled_at_paid_period_end", sub.request_id, match[1], "primary_admin", { note, providerStatus });
    return json({ ok: true, status: "cancel_at_period_end", providerStatus });
  }

  match = path.match(/^\/api\/admin\/cancellations\/([0-9a-f-]+)\/resolve$/i);
  if (match && request.method === "POST") {
    const body = await request.json();
    const status = text(body.status, 16);
    const notes = text(body.notes, 600);
    if (!["approved","rejected"].includes(status)) return json({ ok: false, error: "Choose approved or rejected." }, 400);
    const row = await env.DB.prepare("SELECT * FROM subscription_cancellation_requests WHERE cancellation_id=?").bind(match[1]).first();
    if (!row || ["approved","rejected"].includes(row.status)) return json({ ok: false, error: "Pending cancellation request not found." }, 404);
    let providerStatus = null;
    if (status === "approved") {
      const sub = await env.DB.prepare(
        "SELECT provider_subscription_id FROM hospital_subscriptions WHERE subscription_id=?"
      ).bind(row.subscription_id).first();
      if (sub?.provider_subscription_id) {
        const remote = await razorpayAdminApi(env, "subscriptions/" + encodeURIComponent(sub.provider_subscription_id) + "/cancel", "POST", { cancel_at_cycle_end: 1 });
        if (remote.id !== sub.provider_subscription_id) return json({ ok: false, error: "Razorpay did not confirm the expected cancellation." }, 502);
        providerStatus = remote.status || "cancel_scheduled";
      }
    }
    await env.DB.prepare(
      "UPDATE subscription_cancellation_requests SET status=?, admin_notes=?, resolved_at=?, updated_at=CURRENT_TIMESTAMP WHERE cancellation_id=?"
    ).bind(status, notes, new Date().toISOString(), row.cancellation_id).run();
    if (status === "approved") {
      await env.DB.prepare(
        "UPDATE hospital_subscriptions SET cancel_at_period_end=1, provider_subscription_status=COALESCE(?,provider_subscription_status), updated_at=CURRENT_TIMESTAMP WHERE subscription_id=?"
      ).bind(providerStatus, row.subscription_id).run();
    }
    await addAdminEvent(env.DB, "customer_cancellation_resolved", null, row.subscription_id, "primary_admin", { status, notes, providerStatus });
    return json({ ok: true, status, providerStatus });
  }

  match = path.match(/^\/api\/admin\/privacy\/([0-9a-f-]+)\/resolve$/i);
  if (match && request.method === "POST") {
    const body = await request.json();
    const status = text(body.status, 20);
    const notes = text(body.notes, 600);
    if (!["in_review","completed","rejected"].includes(status)) return json({ ok: false, error: "Invalid privacy request status." }, 400);
    if (status === "completed" && !notes) return json({ ok: false, error: "Record how the data request was fulfilled before marking it completed." }, 400);
    const result = await env.DB.prepare(
      "UPDATE privacy_data_requests SET status=?, admin_notes=?, resolved_at=?, updated_at=CURRENT_TIMESTAMP WHERE privacy_request_id=?"
    ).bind(status, notes, status === "in_review" ? null : new Date().toISOString(), match[1]).run();
    if (!result.meta?.changes) return json({ ok: false, error: "Privacy request not found." }, 404);
    await addAdminEvent(env.DB, "privacy_request_resolved", null, null, "primary_admin", { status, notes });
    return json({ ok: true, status });
  }

  return json({ ok: false, error: "Not found." }, 404);
}

async function fetchHandler(request, env, ctx) {
  const url = new URL(request.url);
  const actor = await identityFor(request, env, ctx);
  if (!actor) return json({ ok: false, error: "Administrator authentication required." }, 401);

  if (request.method === "GET" && (url.pathname === "/" || url.pathname === "/admin")) return page();

  if (url.pathname.startsWith("/api/admin/")) {
    if (["POST","PATCH","PUT","DELETE"].includes(request.method)) {
      if (request.headers.get("Origin") !== url.origin) return json({ ok: false, error: "Cross-origin admin actions are not allowed." }, 403);
      const length = Number(request.headers.get("Content-Length") || 0);
      if (length > 12000) return json({ ok: false, error: "Request too large." }, 413);
    }
    try {
      if (url.pathname === "/api/admin/identity" && request.method === "GET") return json({ ok: true, email: actor.email, name: actor.name });
      if (request.method === "GET") return await adminList(env, url.pathname);
      if (request.method === "PATCH" || request.method === "POST") return await adminAction(request, env, url.pathname, actor.email);
      return json({ ok: false, error: "Method not allowed." }, 405);
    } catch (error) {
      console.error(JSON.stringify({event:"admin_api_error",path:url.pathname,actor:"primary_admin",error:error instanceof Error?error.message:"unknown"}));
      return json({ ok: false, error: "The admin operation could not be completed. Check the record and try again." }, 500);
    }
  }

  return json({ ok: false, error: "Not found." }, 404);
}

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD" && request.method !== "POST" && request.method !== "PATCH") {
      return json({ ok: false, error: "Method not allowed." }, 405);
    }
    return fetchHandler(request, env, ctx);
  }
};

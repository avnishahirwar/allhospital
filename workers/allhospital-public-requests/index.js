const ALLOWED_ORIGIN = "https://allhospital.vercel.app";
const CONSENT_VERSION = "2026-12-26-v1";
const PRICES = {
  profile_setup: { one_time: { INR: 299900, USD: 7900 } },
  presence_care: { monthly: { INR: 149900, USD: 4900 }, yearly: { INR: 1499000, USD: 49000 } },
  website_directory_care: { monthly: { INR: 499900, USD: 14900 }, yearly: { INR: 4999000, USD: 149000 } },
  healthcare_network: { monthly: { INR: 1499900, USD: 49900 }, yearly: { INR: 14999000, USD: 499000 } }
};
const REQUEST_TYPES = new Set(["subscription", "claim", "correction", "cancel", "question"]);
const PLANS = new Set(Object.keys(PRICES));

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      "Referrer-Policy": "no-referrer",
      "Access-Control-Allow-Origin": ALLOWED_ORIGIN,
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
  const digits = String(value ?? "").replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}
async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), b => b.toString(16).padStart(2, "0")).join("");
}
function newAccessToken() {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return "ahr_" + Array.from(bytes, b => b.toString(16).padStart(2, "0")).join("");
}
async function tokenHash(request) {
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  if (token.length < 60 || token.length > 120) return null;
  return sha256(token);
}
async function ownedRequest(env, id, hash) {
  return env.DB.prepare("SELECT request_id,organization_name,facility_name,plan_code,billing_cycle,currency,amount_minor,status,payment_status,invoice_reference,payment_confirmed_at,created_at,cancel_requested_at,cancel_request_message FROM subscription_requests WHERE request_id=? AND access_token_hash=? AND request_type='subscription'")
    .bind(id, hash).first();
}
async function customerStatus(request, env, url) {
  const id = text(url.searchParams.get("id"), 80);
  const hash = await tokenHash(request);
  if (!id || !hash) return json({ok:false,error:"A valid private access token is required."},401);
  const row = await ownedRequest(env,id,hash);
  if (!row) return json({ok:false,error:"Request not found or private access link is invalid."},404);
  const service = await env.DB.prepare("SELECT plan_code,billing_cycle,amount_minor,currency,payment_status,subscription_status,period_starts_at,period_ends_at,next_renewal_at,invoice_reference,activated_at FROM hospital_subscriptions WHERE request_id=? ORDER BY created_at DESC LIMIT 1")
    .bind(id).first();
  return json({
    ok:true,
    request:{
      requestId:row.request_id,
      organizationName:row.organization_name,
      facilityName:row.facility_name,
      planCode:row.plan_code,
      billingCycle:row.billing_cycle,
      currency:row.currency,
      amount:row.amount_minor===null?null:row.amount_minor/100,
      requestStatus:row.status,
      paymentStatus:row.payment_status,
      invoiceReference:row.invoice_reference||service?.invoice_reference||null,
      paymentConfirmedAt:row.payment_confirmed_at||null,
      createdAt:row.created_at,
      cancellationRequestedAt:row.cancel_requested_at||null,
      cancellationMessage:row.cancel_request_message||null,
      service:service?{
        status:service.subscription_status,
        paymentStatus:service.payment_status,
        periodStartsAt:service.period_starts_at,
        periodEndsAt:service.period_ends_at,
        nextRenewalAt:service.next_renewal_at,
        activatedAt:service.activated_at
      }:null
    }
  });
}
async function cancelRequest(request,env) {
  const hash=await tokenHash(request);
  if(!hash) return json({ok:false,error:"A valid private access token is required."},401);
  let body; try{body=await request.json();}catch{return json({ok:false,error:"Invalid request."},400);}
  const id=text(body.requestId,80), note=text(body.message,500);
  if(!id) return json({ok:false,error:"A request reference is required."},400);
  const row=await ownedRequest(env,id,hash);
  if(!row) return json({ok:false,error:"Request not found or private access link is invalid."},404);
  if(row.cancel_requested_at) return json({ok:true,message:"A cancellation request is already recorded. We will contact you after reviewing your current service period."});
  await env.DB.prepare("UPDATE subscription_requests SET cancel_requested_at=CURRENT_TIMESTAMP,cancel_request_message=?,updated_at=CURRENT_TIMESTAMP WHERE request_id=? AND access_token_hash=?")
    .bind(note||null,id,hash).run();
  return json({ok:true,message:"Cancellation request received. It is not cancelled yet; AllHospital will review the current service period and confirm the effective date in writing. No automatic debit is enabled."});
}

export default {
  async fetch(request,env) {
    const url=new URL(request.url);
    const origin=request.headers.get("Origin");
    if(origin!==ALLOWED_ORIGIN) return json({ok:false,error:"Origin not allowed."},403);
    if(request.method==="OPTIONS") return new Response(null,{status:204,headers:{
      "Access-Control-Allow-Origin":ALLOWED_ORIGIN,
      "Access-Control-Allow-Methods":"GET, POST, OPTIONS",
      "Access-Control-Allow-Headers":"Content-Type, Authorization",
      "Access-Control-Max-Age":"86400","Vary":"Origin"
    }});
    if(request.method==="GET"&&url.pathname==="/health"){
      try{await env.DB.prepare("SELECT 1 AS healthy").first();return json({ok:true,service:"allhospital-public-requests",database:"connected"});}
      catch{return json({ok:false,error:"Service temporarily unavailable."},503);}
    }
    if(request.method==="GET"&&url.pathname==="/api/public-requests/status") return customerStatus(request,env,url);
    if(request.method==="POST"&&url.pathname==="/api/public-requests/cancel") return cancelRequest(request,env);

    if(url.pathname!=="/api/public-requests"||request.method!=="POST") return json({ok:false,error:"Not found."},404);
    const contentLength=Number(request.headers.get("Content-Length")||0);
    if(contentLength>12000) return json({ok:false,error:"Request is too large."},413);
    let body; try{body=await request.json();}catch{return json({ok:false,error:"Invalid form submission."},400);}
    if(text(body.website,200)) return json({ok:true,message:"Your request was received."},201);

    const requestType=text(body.requestType,30).toLowerCase();
    const organizationName=text(body.organizationName,180);
    const facilityName=text(body.facilityName,180);
    const facilityUrl=text(body.facilityUrl,500);
    const contactName=text(body.contactName,120);
    const contactRole=text(body.contactRole,100);
    const email=text(body.email,254).toLowerCase();
    const phone=text(body.phone,32);
    const country=text(body.country,80);
    const state=text(body.state,80);
    const district=text(body.district,100);
    const message=text(body.message,2000);
    const consent=body.consent===true;

    if(!REQUEST_TYPES.has(requestType)) return json({ok:false,error:"Choose a valid request type."},400);
    if(!organizationName||!contactName||!contactRole||!country||!validEmail(email)||!validPhone(phone)) return json({ok:false,error:"Please check the required organisation and contact details."},400);
    if(facilityUrl&&!/^https:\/\//i.test(facilityUrl)) return json({ok:false,error:"Use an https:// address for the listing link."},400);
    if(!consent) return json({ok:false,error:"Please agree to the privacy notice before submitting."},400);

    let planCode=null,billingCycle=null,currency=text(body.currency,3).toUpperCase(),amountMinor=null;
    if(requestType==="subscription"){
      planCode=text(body.planCode,50);
      billingCycle=text(body.billingCycle,20);
      if(!PLANS.has(planCode)||!["INR","USD"].includes(currency)) return json({ok:false,error:"Choose a valid service plan and currency."},400);
      const price=PRICES[planCode][billingCycle]?.[currency];
      if(!Number.isInteger(price)||price<0) return json({ok:false,error:"That billing interval is not available for the selected plan."},400);
      amountMinor=price;
    }

    const clientIp=request.headers.get("CF-Connecting-IP")||"unknown";
    const digest=await crypto.subtle.digest("SHA-256",new TextEncoder().encode(clientIp));
    const ipHash=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    const dayKey=new Date().toISOString().slice(0,10);
    await env.DB.prepare("INSERT INTO intake_rate_limits(ip_hash,day_key,request_count) VALUES(?,?,1) ON CONFLICT(ip_hash,day_key) DO UPDATE SET request_count=request_count+1")
      .bind(ipHash,dayKey).run();
    const ipLimit=await env.DB.prepare("SELECT request_count FROM intake_rate_limits WHERE ip_hash=? AND day_key=?").bind(ipHash,dayKey).first();
    if(Number(ipLimit?.request_count||0)>10) return json({ok:false,error:"Daily request limit reached for this network. Please try again tomorrow."},429);
    const recent=await env.DB.prepare("SELECT COUNT(*) AS n FROM subscription_requests WHERE lower(email)=? AND created_at>=datetime('now','-10 minutes')")
      .bind(email).first();
    if(Number(recent?.n||0)>=3) return json({ok:false,error:"Too many recent requests for this email. Please try again later."},429);

    const requestId=crypto.randomUUID();
    const consentedAt=new Date().toISOString();
    const accessToken=requestType==="subscription"?newAccessToken():null;
    const accessHash=accessToken?await sha256(accessToken):null;
    try{
      await env.DB.prepare("INSERT INTO subscription_requests(request_id,request_type,organization_name,facility_name,facility_url,contact_name,contact_role,email,phone,country,state,district,plan_code,billing_cycle,currency,amount_minor,message,consent_version,consented_at,status,payment_status,access_token_hash) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'new','not_due',?)")
        .bind(requestId,requestType,organizationName,facilityName||null,facilityUrl||null,contactName,contactRole,email,phone,country,state||null,district||null,planCode,billingCycle,currency||"INR",amountMinor,message||null,CONSENT_VERSION,consentedAt,accessHash).run();
      return json({ok:true,requestId,status:"received",paymentStatus:"not_due",amountMinor,currency:currency||"INR",requestAccessToken:accessToken,message:"Your request was received. No payment has been taken. We will review it and issue an invoice if the scope is accepted."},201);
    }catch(error){
      console.error(JSON.stringify({event:"public_request_write_failed",error:error instanceof Error?error.message:"unknown"}));
      return json({ok:false,error:"We could not save your request. Please try again later."},503);
    }
  }
};
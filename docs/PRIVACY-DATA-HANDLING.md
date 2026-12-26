# AllHospital privacy notice — data handling summary

The public directory displays source-attributed facility-level information. Organisation forms collect only business information needed to respond to a service, subscription, claim/correction, cancellation or privacy request: organisation/facility name, authorised contact name and role, business email, phone, country, state/district, selected plan/billing interval and a short service message. Request references, invoice/payment references and lifecycle status may be stored when a request is administered.

Records are stored in the existing private AllHospital Cloudflare D1 database and are not published in the public directory. Public request handling uses an allowlisted same-origin Cloudflare Worker, prepared SQL statements, request field/size limits, email validation, a honeypot, per-email and daily hashed-network rate limits, and no-store responses. The raw source IP is not written to the request record; a daily SHA-256 hash is used for the network rate limit.

The request/status/cancellation/privacy forms do not ask for patient names, health records, symptoms, diagnoses, treatment data, identity documents, payment-card details, bank credentials, UPI PINs or OTPs. Bank transfer/merchant UPI payments occur outside the website after a verified invoice is issued. The site does not collect card information or initiate auto-debit.

Access to private requests is restricted to the authorised operator through a server-side Cloudflare Worker secret. The admin page is noindex and not listed in the sitemap; no secret is present in HTML or client JavaScript. Admin activity is logged in a D1 audit/event table.

Requests may be retained while being processed and relevant service/invoice records as needed to administer the business relationship and meet applicable legal/accounting duties. Individuals may request access, correction or deletion of business contact details through the Privacy form at /privacy/. Deletion may be limited where records must be retained for legal, tax, fraud-prevention, security or accounting reasons.

No automatic customer email notifications are configured. Authorised staff manually review and respond to requests. Before accepting orders, the operator must confirm legal seller identity, privacy contact, retention schedule, lawful processing basis, invoice/tax treatment and country-specific requirements with qualified advisers. This is an implementation summary, not a substitute for legal advice.

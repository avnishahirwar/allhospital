# AllHospital privacy data handling — implementation summary

The directory is publicly searchable without a customer account. The national facility search queries an upstream Esri India Living Atlas feature layer. The Madhya Pradesh supplement contains 280 source-attributed historical profiles, all explicitly unverified.

Organisation request forms collect only the information needed to handle a business request: organisation/facility name, authorised contact name and role, work email, telephone, country/state/district, selected service plan and billing interval, listing URL and the supplied message. The lifecycle may add a request reference, invoice/payment reference, subscription period and status, cancellation/privacy request and audit event.

The Cloudflare Worker stores these records in the private AllHospital D1 database; they are not published to the directory. Vercel hosts the public pages. Public form protections include same-origin allowlisting, validation, size limits, a honeypot, per-email limits, a daily SHA-256 network hash and prepared SQL statements. The raw IP is not written into the AllHospital request tables; infrastructure providers may process connection metadata.

The forms do not ask for or accept patient names, medical records, symptoms, diagnosis, treatment information, identity-document uploads, card details, bank credentials, UPI PINs or OTPs. No card payment or automatic debit is initiated by the website. Subscription requests are handled by manual invoice and confirmed bank/merchant payment reconciliation.

The separate admin Worker is protected by Cloudflare Access with an exact-email Allow policy and a one-hour session; it independently checks the verified Access identity against the server-side ADMIN_EMAIL secret. Public pages and public APIs do not expose the admin record list or state-changing actions.

Business contact details are used to review and respond to requests, administer an agreed service, invoice/reconcile payments and handle cancellation/privacy requests. The operator should retain them only for as long as necessary for these purposes and applicable legal/accounting obligations. A fixed retention interval and dedicated privacy email are not yet published and must be formalised before broader international rollout. A person can submit an access, correction or deletion request through /privacy/ using the same work email associated with the original request.

No automatic customer email notifications are configured. This document is an implementation summary, not legal advice; the legal seller/operator identity, lawful basis, retention period, privacy contact and country-specific obligations require owner review.

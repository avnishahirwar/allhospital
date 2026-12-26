# AllHospital Subscription API

This Cloudflare Worker serves the AllHospital public service/claim forms and a private admin API. Source is kept in this repository; the deployed Worker is versioned by the commit that last changed this folder.

## Service model

- Monthly plans are **manual recurring subscriptions**: invoice each month, buyer pays by a bank transfer or a bank-approved merchant UPI QR, and the owner manually reconciles the actual credit.
- There is no card checkout, recurring debit mandate, payment gateway, or automatic charge.
- Admin activation and renewal endpoints are available only after an owner confirms bank credit and supplies the invoice/payment reference.
- International request records can be collected in USD for qualification, but activation/renewal is blocked until `ALLOW_INTL_PAYMENTS=true` is set after bank and compliance arrangements are verified.
- Payment does not change a hospital's independent verification status or directory ranking.

## Cloudflare deployment

- Worker name: `allhospital-subscriptions`
- D1 binding: `DB` → existing `allhospital-directory` database.
- Secret binding: `ADMIN_TOKEN` (store only as a Cloudflare Worker secret).
- Public endpoint: `https://allhospital-subscriptions.avnishahirwar.workers.dev`
- Allowed browser origins: `https://allhospital.vercel.app` and `https://allhospital.in`.
- No new paid provider or subscription has been provisioned.

## API routes

Public:
- `GET /api/health`
- `GET /api/plans`
- `POST /api/requests` — subscription application
- `POST /api/request-status` — reference + billing email
- `POST /api/cancel-requests` — cancellation request
- `POST /api/claims` — hospital profile claim/correction
- `POST /api/privacy-requests` — privacy rights request

Admin: require `Authorization: Bearer <ADMIN_TOKEN>`
- `GET /api/admin/requests`
- `GET /api/admin/subscriptions`
- `GET /api/admin/cancellations`
- `GET /api/admin/claims`
- `GET /api/admin/privacy`
- `PATCH /api/admin/requests/:id`
- `POST /api/admin/requests/:id/activate`
- `POST /api/admin/subscriptions/:id/renew`
- `POST /api/admin/subscriptions/:id/cancel`
- `POST /api/admin/cancellations/:id/resolve`
- `POST /api/admin/claims/:id/resolve`
- `POST /api/admin/privacy/:id/resolve`

The public API stores organisation contact details only. It does not accept patient information, medical records or identity-document uploads. Database-backed public submissions are rate limited per hashed source IP. Admin access is server-side and never exposed in browser source.

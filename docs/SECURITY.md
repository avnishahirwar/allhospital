# Security model

The starter is static and read-only. It has no server-side runtime, user registration, admin interface, payment webhook, database, patient data or secret-bearing API.

## Controls included
- Local JavaScript and CSS only; no third-party tracking scripts or dependencies.
- Output escaping for directory text rendered into HTML.
- Protocol allow-list for hospital website links (`http` and `https`).
- GitHub Actions least-privilege workflow permissions.
- Dependabot monitoring for GitHub Actions references.
- No credentials, private documents or payment secrets in the repository.

## Controls that GitHub Pages cannot provide alone
- Server-side authentication and authorisation.
- Verified payment state and paid entitlements.
- Private hospital documents, signed downloads or hidden API fields.
- Configurable HTTP response security headers such as a full Content-Security-Policy and HSTS policy.
- Rate limiting or abuse protection for write APIs.

Before enabling paid claims/exports, introduce a secure backend, verify payment notifications server-side, enforce entitlement checks on every protected request, store secrets only in server-side secret management, and arrange a professional security review. Do not implement paywalls using only JavaScript or local storage.

A website cannot reliably prevent screenshots or external camera capture. Paid plans can control access to protected server-side files/exports, not the user's device capture capability.

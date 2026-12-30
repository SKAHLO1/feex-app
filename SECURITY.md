# Security baseline

This sandbox handles private account data and test-card operations. Keep the local server on loopback. The separate hosted configuration requires trusted HTTPS ingress, Firebase, PostgreSQL and sandbox-only credentials. Review the free-tier deployment checklist before any public test.

| Risk | Implemented now | Required before external release |
|---|---|---|
| SQL injection and unintended access | Bound PostgreSQL query values, static SQL identifiers, owner and tenant filters, isolation tests | Restricted roles, database TLS for remote connections, migrations, RLS and integration tests across every resource |
| DNS manipulation and interception | Fixed HTTPS RPC host, public IPv4 filter, resolve once per request and use that address for the socket, verify original TLS hostname and certificate, TLS 1.2 minimum, no redirects | Managed validating DNS resolver, restricted egress, domain registrar MFA and DNSSEC where supported, certificate and DNS change monitoring. Test wrong certificates and poisoned responses in controlled staging. |
| Browser and origin attacks | Exact loopback host and same-origin check, no cross-origin grants, CSP script nonce, frame denial, Helmet, no referrer and no-store API | HTTPS and HSTS at edge, trusted proxy configuration, restrict inline styles further, review cookies/CSRF before sessions. Never expose the local HTTP port. |
| Webhook forgery and replay | Raw-body HMAC comparison, signed test-mode requirement, account and event uniqueness, changed digest conflict, fail closed without configuration | Rotation, secret manager, delivery monitoring, provider contract tests, outbox and independent provider reconciliation. Event hashes alone cannot reconstruct evidence. |
| Resource abuse | API limit per process, JSON limits, no compressed API bodies, strict lookup schema, RPC timeout and response cap | Shared limits and quotas, edge protection, DNS timeouts, queue capacity limits and alerting |
| Supply chain | Exact package pins and lockfile | Review package changes, repeat audits including dev dependencies, CI secret scanning, provenance checks and patching |

Never log raw bodies, card secrets, wallet keys, access tokens or database URLs. Keep test data synthetic. For suspected incidents stop external access, preserve redacted evidence, revoke affected keys and reconcile pending operations before reopening. No control covers every threat. This build has not received an independent security review.

References
- https://cheatsheetseries.owasp.org/cheatsheets/SQL_Injection_Prevention_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Transport_Layer_Security_Cheat_Sheet.html
- https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html

## Version 0.2 changes

The workspace now supports local test sessions and an optional Firebase adapter. Local customer and reviewer codes are separate roles on a single demonstration account. Treat terminal output as confidential. Never expose local code mode. Codes are reusable until restart. Sessions expire in one hour. HttpOnly SameSite=Strict sessions use Secure cookies in hosted mode. Production requires HTTPS, Secure cookies, CSRF review, identity revocation and full membership enforcement. Local data and test wallet references are stored unencrypted on the local machine. Use a dedicated test profile. API keys grant read-only payment summaries. Session cookies cannot override a revoked bearer key. A trusted proxy delegates DNS checks to the selected proxy. The local simulation cannot be treated as genuine issuer or settlement evidence.

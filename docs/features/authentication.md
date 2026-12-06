# Authentication and OTP

## 1. Feature overview

Customers register with phone OTP, log in with a password, reset a password, and log out. Admins are created by a Super Admin and use the same login.

## 2. Scope

In: register, verify OTP, login, logout, forgot password, verify reset OTP, reset password, refresh rotation. Out: admin creation (Super Admin feature), profile edits.

## 3. User roles

Guest for register and login. Customer, admin, and super admin for logout and refresh.

## 4. Permissions

No section permission. Role is assigned by the server.

## 5. Business rules

Create the user only after registration OTP succeeds. Hash the OTP and the refresh token. Refresh-token rotation allows reuse of a recently rotated token for a 60-second grace window; each reuse during grace continues from the latest active token in that rotation chain. Access token 15 minutes. Refresh token 30 days. OTP is 6 digits, 5 minutes, 5 attempts. Password hashing is Argon2id. Disabled users cannot log in.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Register stores a challenge and sends OTP synchronously through the configured SMS provider/fallback. Verify creates the customer. Login checks the password and returns an access token plus a refresh token. Logout revokes the refresh token.

## 7. Related entities

User, OtpChallenge, RefreshToken.

## 8. Related endpoints

`POST /auth/register`, `/auth/register/verify-otp`, `/auth/login`, `/auth/logout`, `/auth/refresh`, `/auth/password/forgot`, `/auth/password/verify-otp`, `/auth/password/reset`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Password must match confirmation. Phone is required and unique. Terms acceptance is required on register. Exact password length and phone format are open questions.

## 10. Security requirements

Throttle OTP and login. Login, register, OTP verify, and forgot-password allow 5 requests per phone per 10 minutes; the next request returns 429. No OTP or password in logs or responses. Refresh reuse revokes the user token family. Do not accept a role from the client.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Argon2id is CPU heavy. Keep the cost at the OWASP recommendation once confirmed. Do not hash inside a database transaction that holds stock locks. Auth routes do not lock catalog rows.

## 12. Background jobs

The OTP `otp` queue and `send-otp` job are DEFERRED. OTP SMS delivery remains synchronous, because the API exposes `delivery_mode` (`whatsapp|mock`) and async delivery cannot determine that value at response time without a contract change.

## 13. Edge cases

Second register for an unverified phone replaces the unconsumed challenge. A consumed challenge cannot be reused. Expired OTP increments nothing after expiry and returns `INVALID_OTP`.

## 14. Failure scenarios

SMS provider missing or delivery failure does not create a user. The client can call register or forgot-password again. Wrong password returns 401 without revealing whether the phone exists.

## 15. Acceptance criteria

A customer exists only after OTP success. Logout rejects the old refresh token immediately and never grants it grace. A rotated token reused after 60 seconds revokes only active tokens in that rotation chain, leaving independent login sessions untouched. A sixth OTP attempt fails.

## 16. Testing requirements

Unit: attempt counter and hash compare. Integration: register then verify creates one user. E2E: login and logout. Arabic `INVALID_OTP` message.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Verified. OTP and 60-second refresh rotation grace/per-chain reuse behavior are implemented. Focused unit coverage and the auth E2E suite pass; live UltraMsg delivery remains configuration-dependent. Live UltraMsg delivery remains configuration-dependent; mock and fallback providers are available outside production.

## 18. Progress

SMS sender factory, mock/fallback handling, timeout fallback, OTP demo-code support, and random WhatsApp OTP generation are implemented. Focused Vitest unit coverage and auth/account E2E verification passed; live vendor verification remains pending.

## 19. Known limitations

SMS vendor is not selected. Resend is not a separate endpoint. Argon2 cost parameters are not pinned.

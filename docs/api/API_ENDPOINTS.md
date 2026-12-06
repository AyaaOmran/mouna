# API endpoints

The working contract is [swagger.yaml](swagger.yaml), OpenAPI 3.0.3, contract version 3.6.0. It is the source for every path, method, request schema, response schema, and permission key that the agent implements.

Version 3.6.0 documents cascading locations (ADR-031): `GET /cities`, optional `city_id` on `GET /delivery-zones`, `GET /shipping-countries/{id}/cities`, required address `city_id`, and shipping checkout `shipping_city_id` (free-text `city` / `recipient_city` no longer accepted on input).

Version 3.5.0 defines `payment_url` on `POST /payments` and HTTP 200 for completed mock payments and resumed hosted checkout sessions.

Version 3.4.0 documents that image upload is available with either `products.create_edit` or `subscriptions.manage_plans`.

Version 3.0.0 removes the delivery-admin, holiday, slot, and shipping-company paths; the per-order-item review route; the order payment deadline; and the `awaiting_payment`, `shipped`, `in_transit`, and `rejected` statuses. It adds `POST /orders/{orderId}/reviews` and `OrderShippingDetail.shipping_company_name`.

Version 3.1.0 documents assigned admin permission keys on `GET /me`; `POST /admin/uploads/images` and `/admin/uploads/audio` returning stable media URLs; `VoiceMessage.public_url`; and `GET /admin/voice-messages/{voiceMessageId}/qr` returning a printable PNG. These additions are contract-only until the owning modules implement and test them (ADR-026).

Version 3.1.0 documents assigned admin permission keys on `GET /me`; `POST /admin/uploads/images` and `/admin/uploads/audio` returning stable media URLs; `VoiceMessage.public_url`; and `GET /admin/voice-messages/{voiceMessageId}/qr` returning a printable PNG. These additions are contract-only until the owning modules implement and test them (ADR-026).

The files under `originals/` (`openapi.yaml` 2.0.0, the endpoint list, and `API_CONTRACT_DELTAS.md`) are history. Do not edit them and do not implement from them.

Do not invent paths or fields that `swagger.yaml` does not define. Gaps go to [OPEN_QUESTIONS.md](../planning/OPEN_QUESTIONS.md). When implementation changes a contract, update `swagger.yaml` and the NestJS Swagger decorators together and raise the contract version.

If `swagger.yaml` disagrees with the spec, with [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md), or with the permission keys in [USER_ROLES_AND_PERMISSIONS.md](../product/USER_ROLES_AND_PERMISSIONS.md), the document higher in the authority order in the package `README.md` wins and `swagger.yaml` is the file to fix.

## Versioning

The major version is the URL prefix `/api/v1`. Breaking changes require a new major prefix. Additive optional fields can stay on v1. `info.version` in `swagger.yaml` follows semantic versioning. Removing paths or enum values is a breaking contract change and raises the minor to a major.

## Groups

Auth, account, admin customers, super admin, dashboard and reports, public catalog, admin grandmas, admin catalog, admin subscriptions, reviews, subscriptions, checkout reference data, customer orders, payments, and admin orders.

There is no cart resource. There is no CMS resource. There is no grandma-login resource. There are no delivery-admin resources: cities, zones, periods, countries, shipping cities, and settings are seeded before launch (ADR-021, ADR-031).

The notification and order-status namespaces are documented in [REALTIME.md](REALTIME.md).

## Pagination

Every list uses `page` and `limit`. Default 20, maximum 100. The name `page_size` from the 2.0.0 file is not used. Every response carries `meta: { page, limit, total, total_pages }`. Sort orders end with an `id` tie-breaker. The unpaginated allow-list and the dashboard top-N caps are in ADR-022.

## 1 December 2026 review-contract amendment (ADR-029)

The current contract is optional per-product/order-item reviews: submit any nonempty subset through POST /orders/{orderId}/reviews, once per item, before the first delivered timestamp plus 7 days. Each item has independent stars and an optional comment. Remaining items can be reviewed later within that window. Grandma ratings are removed. Earlier order-level review and grandma-aggregate descriptions in this historical document are superseded. Existing database code still requires a forward migration and implementation changes; this amendment does not claim feature verification.

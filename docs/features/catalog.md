# Public catalog

## 1. Feature overview

Guests and customers browse categories, seasons, grandmas, products, and a public voice message. The surface is Arabic only.

## 2. Scope

In: read APIs. Out: admin writes.

## 3. User roles

Public.

## 4. Permissions

None.

## 5. Business rules

Only active products and active grandmas. Availability, ratings, and season status are computed. Shipping and event products appear on the general list only when `channel_regular` is also true. Voice lookup uses uuid and returns audio only when status is active.

Grandma ratings are removed. Product `rating_avg` is computed from submitted reviews for that product only (ADR-029). Review comments are not listed publicly.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

List and filter products. Open a grandma. Open a product. Resolve a QR uuid.

## 7. Related entities

Product, Category, Season, Grandma, Box, VoiceMessage, Review.

## 8. Related endpoints

`GET /settings/public`, `/categories`, `/seasons`, `/grandmas`, `/grandmas/{grandmaId}`, `/products`, `/products/{productId}`, `/voice-messages/{voiceMessageUuid}`.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Public product and season request and response DTOs live in `src/modules/catalog/dto/`.

Sort is one of the OpenAPI values: `most_ordered`, `newest`, `price_asc`, `price_desc`, `rating`, each ending with an `id` tie-breaker. `page` and `limit` follow API conventions. Unknown filters are rejected with 422.

## 10. Security requirements

Do not expose `admin_phone` or order hours on public grandma payloads.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

This is the p95 500 ms read target. Paginate. Aggregate ratings in the query. No response cache until a measurement misses the target.

## 12. Background jobs

None.

## 13. Edge cases

There is no English fallback; the response returns `name` only. Hidden products return 404 on the public detail route. Categories are a fixed list of three and stay unpaginated; seasons paginate.

## 14. Failure scenarios

An invalid uuid returns 404.

## 15. Acceptance criteria

A guest can complete browse flows without a token. Cooked-food products never appear as shippable. No response contains a `*_en` field.

## 16. Testing requirements

Integration: channel filters, rating aggregate, pagination and sort. E2E: public product list.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Verified. Public settings and product list/detail routes passed local PostgreSQL and HTTP verification.

## 18. Progress

Public settings and product list/detail routes are implemented. Product ratings use item-level reviews and popularity counts distinct delivered regular orders. Products in hidden categories are excluded from lists and return 404 on detail. Migration 1796002000010 has been applied to `mouna_test`. Final verification passed 334 unit/integration tests and 82 HTTP tests, with one optional auth throttling test skipped. Product review submission remains Feature F work.

## 19. Known limitations

The development-only Arabic catalog seed supplies marked demo rows for local exploration. It is not production reference data.

Home page composition is a frontend concern. There is no CMS API and no public review list.

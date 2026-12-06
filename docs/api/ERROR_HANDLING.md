# Error handling

Throw Nest HTTP exceptions, or a small domain exception mapped by the global filter. Services do not write HTTP JSON by hand.

## Codes

Use stable codes. Add a code only when a feature needs one, and add its Arabic message in the same change. Codes and field names stay English technical names.

| Code | HTTP | When |
|---|---|---|
| `VALIDATION_ERROR` | 422 | DTO validation (class-validator) |
| `ORDER_VALIDATION_FAILED` | 422 | Checkout business validation; use `details[].code` for the specific reason |
| `UNAUTHORIZED` | 401 | Auth failed |
| `FORBIDDEN` | 403 | Admin function key missing |
| `NOT_FOUND` | 404 | Hidden or missing |
| `CONFLICT` | 409 | Generic conflict |
| `PRICE_CHANGED` | 409 | Catalog total changed since the client’s `expected_total_amount`; response includes a fresh order `preview` |
| `INVALID_STATE_TRANSITION` | 409 | State machine rejection (e.g. customer cancel when not `pending`) |
| `INVALID_OTP` | 400 | Wrong, expired, or too many attempts |
| `CART_CONFLICT` | 422 | Channel, grandma, or scheduling mix is illegal |
| `OUT_OF_STOCK` | 422 or 409 | `422` when checkout validation finds insufficient stock before reservation (`ORDER_VALIDATION_FAILED` with `details[].code = OUT_OF_STOCK`); `409` when a concurrent checkout wins the last units during order creation |
| `PAYMENT_WINDOW_CLOSED` | 409 | Subscription payment deadline passed |
| `REVIEW_ALREADY_EXISTS` | 409 | The order already has a review |
| `ORDER_NOT_DELIVERED` | 409 | Review attempted before the order is delivered |
| `ADDRESS_LIMIT_REACHED` | 409 | Customer already has five active saved addresses; Arabic: `وصلت إلى الحد الأقصى وهو 5 عناوين نشطة.` |
| `CITY_NOT_FOUND` | 422 | Address create/update: city id missing or inactive; Arabic: `المدينة غير موجودة أو غير نشطة.` |
| `ZONE_NOT_FOUND` | 422 | Address create/update: delivery zone missing or inactive; Arabic: `منطقة التوصيل غير موجودة أو غير نشطة.` |
| `ZONE_CITY_MISMATCH` | 422 | Address create/update: delivery zone does not belong to the selected city; Arabic: `منطقة التوصيل لا تنتمي إلى المدينة المحددة.` |
| `SHIPPING_COUNTRY_NOT_FOUND` | 404 | `GET /shipping-countries/:id/cities`: country id missing or inactive; Arabic: `بلد الشحن غير موجود أو غير نشط.` |
| `SHIPPING_CITY_NOT_FOUND` | 422 | Shipping checkout: city id missing or inactive (`ORDER_VALIDATION_FAILED` with `details[].code = SHIPPING_CITY_NOT_FOUND`); Arabic: `مدينة الشحن غير موجودة أو غير نشطة.` |
| `CITY_COUNTRY_MISMATCH` | 422 | Shipping checkout: city does not belong to the selected shipping country (`ORDER_VALIDATION_FAILED` with `details[].code = CITY_COUNTRY_MISMATCH`); Arabic: `مدينة الشحن لا تنتمي إلى بلد الشحن المحدد.` |

The filter logs 5xx with the request id and does not put the exception message in the response. 4xx messages come from the Arabic message catalog.

PostgreSQL unique violation `23505` maps to 409. Do not return SQL text.

Business rules live in services. The filter does not decide whether an order can be cancelled.

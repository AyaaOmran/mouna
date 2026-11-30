# ERD index

The approved ERD is preserved verbatim:

[Monat_AlJaddat_ERD_v2.md](../../originals/Monat_AlJaddat_ERD_v2.md)

It remains the base model: 37 entities, integer keys, payment transactions, refunds, and the listed indexes. Do not redraw it in place.

Approved additions and constraint changes are specified in [DATABASE_DESIGN.md](DATABASE_DESIGN.md). Implement those as migrations. Do not edit the original ERD file to match them. If an ADR later changes the model, update `DATABASE_DESIGN.md` and add an ADR.

Deltas that remove ERD entities are recorded in `DATABASE_DESIGN.md § Changes to the base model`: `Holiday`, `DeliverySlot`, and `ShippingCompany` are not created; `Review` moves from the order item to the order; `OrderShippingDetail` stores a free-text company name; `Order.payment_deadline` is removed.

## 1 December 2026 review-contract amendment (ADR-029)

The current contract is optional per-product/order-item reviews: submit any nonempty subset through POST /orders/{orderId}/reviews, once per item, before the first delivered timestamp plus 7 days. Each item has independent stars and an optional comment. Remaining items can be reviewed later within that window. Grandma ratings are removed. Earlier order-level review and grandma-aggregate descriptions in this historical document are superseded. Existing database code still requires a forward migration and implementation changes; this amendment does not claim feature verification.

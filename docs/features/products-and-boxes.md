# Products and boxes

## 1. Feature overview

Admins manage products, images, stock, fulfillment, channels, and box contents.

## 2. Scope

In: product and box writes. Out: order creation.

## 3. User roles

Admin with `products.*` keys.

## 4. Permissions

`products.view` for reads; `products.create_edit` for create and edit; `products.manage_price_stock` for price and stock; `products.manage_availability_publish` for availability and publish state.

## 5. Business rules

One price and one sale unit. No variants. Made to order requires lead time and scheduling. Shipping channel is forbidden for cooked food. Box stock is independent of contents. A shippable box requires shippable contents. Ratings are 1 to 5 and are not stored on the product.

Normative detail: [BUSINESS_LOGIC.md](../product/BUSINESS_LOGIC.md) and [STATE_MACHINES.md](../architecture/STATE_MACHINES.md).

## 6. User workflows

Create product, upload images, optionally create the box extension and items.

## 7. Related entities

Product, ProductImage, Box, BoxItem, Category, Season, Grandma.

## 8. Related endpoints

`/admin/products` and image routes from the endpoint list.

Paths are listed in [API_ENDPOINTS.md](../api/API_ENDPOINTS.md). Field shapes follow [swagger.yaml](../api/swagger.yaml).

## 9. Validation

Ready products require stock. Made-to-order stock is null. Price is a non-negative decimal with two places.

## 10. Security requirements

Image upload goes through the storage port. Reject unexpected content types once the allow list is set. Until then the development adapter allows jpeg, png, and webp under a size configured in code and recorded here when chosen.

Also apply [SECURITY.md](../engineering/SECURITY.md).

## 11. Performance considerations

Index `(grandma_id, category_id, status)`. Stock locks happen in the orders feature.

## 12. Background jobs

None.

## 13. Edge cases

A product on an existing order item can be hidden and still display from the order snapshot price. The live name follows the product row.

## 14. Failure scenarios

Deleting an image does not delete the product. Deleting a product referenced by an order returns 409.

## 15. Acceptance criteria

Channel and fulfillment checks match BUSINESS_LOGIC. Names are Arabic only; there is no `*_en` field.

## 16. Testing requirements

Integration: cooked food cannot set shipping. Box shippable flag checks contents.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

In Progress. The four entities and reversible migration are implemented; product and box service logic and unregistered admin controllers are prepared.

## 18. Progress

Schema migration apply, rollback, reapply, and drift checks passed against a `_test` PostgreSQL database. Product and box transaction tests, upload validation, Swagger metadata, and the current application smoke test passed. Protected admin routes await Developer 1's guard and activity writer. Shared media storage, category/voice read integration, and shipping eligibility for free-text box contents remain open.

## 19. Known limitations

ADR-026 selects Amazon S3 for production images and local disk for development. JPEG/PNG/WebP images have a 5 MiB cap. An unregistered upload controller validates content and size through a temporary storage port; production storage remains pending. A box product may select one fixed voice message reused across orders; its QR is generated from that message's UUID, not stored on the box.

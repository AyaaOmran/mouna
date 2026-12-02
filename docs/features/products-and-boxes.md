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

One price and one sale unit. No variants. Made to order requires lead time and scheduling. Shipping channel is forbidden when the product category disallows shipping. Box stock is independent of contents. A box uses its own category and channel for shipping; each referenced product item must also be shippable. Free-text items describe contents and do not represent separately fulfilled catalog products, so the box category and channel determine their shipping eligibility. Ratings are 1 to 5 and are not stored on the product.

An administrator cannot change a box's Grandma while a subscription plan references that box. The plan must first be changed to use another suitable box.

A referenced box also cannot have its box extension removed while a subscription plan uses it. The product update returns a validation error.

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

Image upload goes through the shared `StorageModule` port. The local adapter stores files beneath the configured media directory and serves them at `/media`; production uses S3 and a stable configured media delivery origin. Accept JPEG, PNG, or WebP up to 5 MiB, and check file contents as well as the declared media type.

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

Integration: categories that disallow shipping cannot set shipping. Free-text box contents are eligible when the box category and channel permit shipping; referenced product items must each also permit shipping.

Definition of done: [TESTING_STRATEGY.md](../engineering/TESTING_STRATEGY.md).

## 17. Implementation status

Implemented. Product, box and image admin routes are registered with route permissions and transactional activity logging for database mutations. Change checks for price, stock, availability and publishing run inside the product transaction.

## 18. Progress

Local verification passed, including authenticated product field permissions, image upload, and PostgreSQL shipping and voice ownership rules. Q7 cooked-food shipping protection is implemented and tested. Live S3 delivery verification remains pending.

1 December 2026: Product writes use manager-aware CategoryService and GrandmasService reads within the product transaction. PostgreSQL product integration tests passed.

Product image upload uses shared media storage. Admin product creation requires price/stock permission because price is mandatory. Creating a product outside draft also requires publish permission.

Schema migration apply, rollback, reapply, and drift checks passed against a `_test` PostgreSQL database. After the storage and shipping changes, build and lint passed; the full Vitest suite passed with the DB-backed spec separately run against `mouna_test`; product integration, upload/storage adapter, Swagger metadata, and AppModule smoke tests passed.

## 19. Known limitations

ADR-026 selects Amazon S3 for production images and local disk for development. JPEG/PNG/WebP images have a 5 MiB cap. The protected upload controller validates content and size and writes through the shared configured local or S3 adapter. Local files are served under `/media`; production uses the configured stable media delivery origin. A box product may select one fixed voice message reused across orders; its recording and UUID-based QR URL are reused across units. No image, audio, or QR copy is stored per box unit or order.

# Dev2 Feature D — Public product catalog and settings

Status: In Progress. Public settings and part of the internal product reads are implemented. Full product route release depends on the decisions and review data below. Tests are deferred to the final phase.

## Contract and baseline

| Guest operation | Response | Readiness |
|---|---|---|
| `GET /api/v1/settings/public` | `PublicSettings` with `platform_name` and `currency` | Ready to implement. Identity owns the existing seeded singleton. |
| `GET /api/v1/products/{productId}` | `Product` with images and box contents where applicable | Base read ready to implement. Full response depends on rating data and the detail visibility decision. |
| `GET /api/v1/products` | `ProductPage` with filters, sorting and pagination | Base read ready to implement. Full Swagger behavior depends on popularity policy and rating data. |

The local baseline is `main` at `d4c426a`, with the local tracking ref `origin/develop` at `7ab3491`. The current source has no controllers for these three operations. The existing public category, season, Grandma and voice routes are reused. The two public product routes in the earlier Dev2 handoff belong to Feature D. Delivery already wires `ProductLeadTimeResolver`. Q22 belongs to the Delivery verification follow-up.

Use the [catalog feature](../../features/catalog.md), [Business Logic](../../product/BUSINESS_LOGIC.md), [Swagger](../../api/swagger.yaml), [Database Design](../../database/DATABASE_DESIGN.md), [module map](../../architecture/MODULES.md) and [ADR-029](../../architecture/ARCHITECTURE_DECISIONS.md). Feature D reuses the existing tables and has no planned migration. Feature F owns the review schema transition.

## Implementation order

1. **P1 — Base and public settings.** Start the feature branch from updated `develop`. Recheck the three operation contracts and the seeded `SystemSetting` entity. Add a public settings read in Identity and project the two fields in `PublicSettings`. Follow the response schema for the settings payload. This operation can be completed independently of catalog ranking and reviews.
2. **P2 — Product query and detail.** Add separate public read paths inside Catalog. Reuse compatible availability and product mappings from the admin feature. Restrict results to active products and exclude hidden categories from lists. Implement `channel` (default `regular`), search by product or Grandma name, `category_id`, `grandma_id`, `season_id`, `availability` and `is_box`. Implement `newest` (default), `price_asc` and `price_desc`. Filter before counting and paginating. Use a stable product ID tie-breaker, count products once even when they have several images or box items, and return an empty page with correct metadata beyond the last page. Map product and box detail to the public contract and return 404 for a missing or hidden product. Apply the hidden-category detail decision once Q32 is resolved.
3. **P3 — Finish ranking and ratings when their inputs are ready.** Resolve Q31 before implementing `most_ordered`. Read the approved order metric through the Orders ownership boundary while keeping Catalog free of an Orders module import. Once Feature F exposes ADR-029 compatible product reviews, return `rating_avg` from submitted reviews for the product, return `null` for unrated products and use the same aggregate for the `rating` sort. Resolve any unspecified rating sort behavior in the source docs before implementation. The current review entity relates reviews to an order only.
4. **P4 — Register product routes and review.** Register each public product operation once its contract is complete. Use `@Public()`, whitelist DTO inputs, validate the documented pagination bounds and preserve stable error codes with Arabic messages. Check that public projections expose only documented fields and keep Grandma contact data, order hours, private settings and review comments private. Review joins and pagination against the catalog read target and review the diff against the security checklist.
5. **P5 — Final verification on Luna.** After implementation and review, delegate test preparation and execution to a separate Luna agent. Use PostgreSQL test fixtures and Redis for the full application E2E configuration. Start with the focused catalog integration and guest E2E checks, then run the relevant regression suites. If a failure needs an implementation fix, apply it in the implementation phase and send verification back to Luna. Record exact commands, results, skips and remaining blockers in the feature, status and progress files. Mark Feature D Verified only once all required tests pass and its contract is complete.

## Product release gates

| Gate | Decision or dependency | Suggested policy |
|---|---|---|
| [Q31](../OPEN_QUESTIONS.md) | Confirm how `most_ordered` counts general-store purchases and which order statuses qualify. | Count distinct delivered regular orders containing each product. This measures how often customers ordered the product. Confirm before adopting it. |
| [Q32](../OPEN_QUESTIONS.md) | Confirm whether an active product in a hidden category remains accessible by direct URL. | Return 404 for consistent visibility across browse and detail. Confirm before adopting it. |
| [Feature F and Q29](../OPEN_QUESTIONS.md) | Product rating and rating sort require product-level review data. Q29 concerns existing order-level rows. | Keep Feature F responsible for review persistence and expose the aggregate through a narrow read interface. |

P1 and the independent P2 work can proceed while these gates are open. Keep the public list and detail on the feature branch until their respective contracts are ready for release.

## Final test scope

- **Guest HTTP:** successful settings, list and detail without a token. Settings returns only the seeded public fields. Missing or hidden products return 404. Invalid filters, enums and pagination return the documented validation response.
- **PostgreSQL integration:** channel rules, combined filters, computed availability, hidden categories, ordinary products and boxes, each sort and its tie-breaker, pagination totals and page overflow, and real popularity and rating inputs once wired.
- **Regression:** public category, season, Grandma and voice routes. Check that product query changes preserve admin product and checkout behavior. Keep the scope of any focused checks and full runs in the progress record.

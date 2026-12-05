# Chatbot knowledge open questions

These questions and the evidence below are excluded from the prompt.

| Question | Where we looked |
| --- | --- |
| Does successful electronic order payment immediately confirm the order, or does staff review it first? | Arabic v2 spec §§5, 10, 38 and `docs/product/BUSINESS_LOGIC.md` say staff confirm after payment. `docs/architecture/STATE_MACHINES.md` and `src/modules/orders/order-payment.service.ts` show automatic confirmation. |
| What are the final Arabic labels for the review action, the subscription cancellation action, and address-edit buttons? | Arabic v2 spec §3.9 describes the actions. `docs/features/reviews.md` gives “Review products” in English. Swagger defines payloads. This backend repository has no customer frontend label source. |
| What payment brands, hosted checkout, and payment-return labels will customers see? | `docs/features/payments.md`, `docs/planning/OPEN_QUESTIONS.md` Q1, and `src/modules/payments/payment-gateway.module.ts` describe mock and unconfigured modes. Launch payment methods and UI labels are unconfirmed. |
| What are the official contact details, legal/privacy text, refund timelines, and subscription refund formula? | Arabic v2 spec §§3.9–3.10 and `docs/features/static-pages.md` specify page names. `docs/features/payments.md`, `docs/features/subscriptions.md`, and `docs/product/BUSINESS_LOGIC.md` define refund handling without those customer policy details. |
| Which products have published ingredients, allergen declarations, storage temperatures, or shelf-life guidance? | Arabic v2 spec §3.4, public product schemas in `docs/api/swagger.yaml`, and `src/modules/catalog/public-product.responses.ts` describe a product description and optional storage method. The corpus has no approved product-specific evidence for those answers. |
| What exact payment deadline is shown to customers for subscriptions in the deployed environment? | `docs/features/subscriptions.md`, `docs/planning/OPEN_QUESTIONS.md` Q23, and `src/modules/subscriptions/customer-subscriptions.service.ts`. The duration is configured per environment. |
| Which phone format should customers enter, and what minimum password length is promised? | `docs/planning/OPEN_QUESTIONS.md` Q5, `docs/features/authentication.md`, and the registration schema in Swagger. Canonical phone format and minimum password length beyond nonempty remain unspecified. |
| Is a dedicated OTP resend action present in the customer interface? | Arabic v2 spec §3.8, `docs/features/authentication.md`, and the auth routes in Swagger describe starting a flow again. A dedicated resend endpoint and confirmed UI label are absent. |

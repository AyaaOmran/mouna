# AI Tools Used in This Project

Each team member used a different mix of tools. This file lists every tool, what it was used for, and who used it.

| Tool | Purpose | Role in development | Used by |
|---|---|---|---|
| **GitHub Copilot** (WebStorm, agent mode) | Main coding assistant for one member | Wrote and edited code, ran read-only repository audits (e.g. `VERIFICATION_REPORT.md`) | Ghazal |
| **Cursor** | AI-assisted coding in the editor | Code changes in the repository; its project rules and skills are in `.cursor/rules` and `.cursor/skills` | Ghazal, Aya |
| **OpenAI Codex** | Coding agent | Implementation and refactoring tasks | Mohamed |
| **Claude (Anthropic)** | Prompt writing and documentation help | Wrote the prompts given to the coding tools, helped plan the work split, drafted documentation and diagrams | Ghazal, Aya |

## Work split (for context)
- **Ghazal (Developer 1):** Authentication, Account, Addresses, Notifications, Admin Customers, Super Admin, Admin Dashboard, Admin Reports, and CI.
- **Mohamed (Developer 2):** Public Catalog, Categories & Seasons, Grandmas, Admin Catalog (Products & Boxes), Reviews, Subscriptions (Plans, Customer & Admin Subscriptions), and Chatbot.
- **Aya (Developer 3):** Checkout Reference Data, Orders (Customer & Admin), Payments, and Delivery & Shipping Operations.

## AI-related files in the repository
`.cursor/rules/`, `.cursor/skills/`, `.github/copilot-instructions.md`, `AGENTS.md`.

## How AI output was handled
- AI-generated code was run through the project checks: build, lint, and the Vitest unit / integration / e2e suites.
- Facts in the documentation (permissions, tables, routes, performance items) were checked against the real code with a read-only audit, and documents were corrected where they differed.
- Architecture and product decisions (ADRs) were made by the team; AI tools implemented and documented them.
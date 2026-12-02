# Dev2 continuous run

- Feature: D — public product catalog and settings
- Branch: feature/public-product-catalog
- Phases done: P1 settings; P2 reads; P3 ranking/schema; P4 controllers; P5 final tests
- Commands: `npm.cmd run build` and lint passed (warnings); unit/integration 334 passed; E2E 82 passed, 1 opt-in skipped; migration check passed
- Next: review feature branch and run migration in the target environment before deployment
- Pending: Feature F review write workflow; deployment migration 0010
- Decisions: Q29 delete old development reviews; Q31 delivered regular orders; Q32 hidden category returns 404
- Deviation: approved forward migration adds item-level review schema without changing Swagger

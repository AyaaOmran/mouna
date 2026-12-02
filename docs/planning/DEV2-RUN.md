# Dev2 continuous run

- Feature: D — public product catalog and settings
- Branch: feature/public-product-catalog
- Phases done: P1 settings; P2 product reads; P3 ranking and review schema prepared; P4 controllers registered
- Commands: `npm.cmd run build` — exit 0 after catalog integration. Tests and migration execution deferred.
- Next: review schema and query integration, then final verification using Luna
- Pending: Feature F review write workflow; test database migration and final catalog tests
- Decisions: Q29 delete old development reviews; Q31 delivered regular orders; Q32 hidden category returns 404
- Deviation: approved forward migration adds item-level review schema without changing Swagger

-- «call logging» (owner's decision, 2026-12-08), C1: a person cannot confirm or reject an order unless she logged a call / WhatsApp attempt /
-- «الزبون ع الخط» on it since her claim (src/lib/call-before-decision.ts). This migration only adds the BYPASS KEY `orders.decide_without_call`.
-- Additive, DATA ONLY: no table, no column, no schema change. The per-store on/off switch lives in Company.settings (no migration needed); the new
-- contact result CUSTOMER_CALLBACK is a plain string in an existing column. Historical rows are untouched.
--
-- The grants: COMPANY_ADMIN roles ONLY (the bots never need it — they do not come through a session's door). Anyone else is ticked by the owner.
INSERT INTO "role_permissions" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'dwc8-' || gen_random_uuid()::text, r."id", 'orders.decide_without_call', 'ALL_COMPANY', NULL
FROM "roles" r
WHERE r."name" = 'COMPANY_ADMIN'
ON CONFLICT ("roleId", "permission") DO NOTHING;

INSERT INTO "role_permission_defaults" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'dwc8-' || gen_random_uuid()::text, r."id", 'orders.decide_without_call', 'ALL_COMPANY', NULL
FROM "roles" r
WHERE r."name" = 'COMPANY_ADMIN'
ON CONFLICT ("roleId", "permission") DO NOTHING;

-- THE CONFIRMATION CENTRE'S THREE BOXES (30/11). Three new keys:
--   confirmation.rules_view   ← settings.view      (the rules page and every read of its doors)
--   confirmation.rules_edit   ← settings.manage    (every save, stop and «رجّع» of those doors)
--   confirmation.mode_switch  ← settings.manage    (the distribution mode was saved with the rules' edit key)
--
-- THE RULE: NOBODY LOSES A DOOR. Each box goes to exactly the roles and the people who passed that door yesterday, in the
-- three places a grant lives — the role, the role's «إرجاع للافتراضي» baseline, and the person's own exception — and a
-- «منع» is carried across.
--
-- ONE DELIBERATE GAIN (the owner's decision, 30/11): the CONFIRMATION_SUPERVISOR role also receives confirmation.rules_view,
-- confirmation.reassign and team.monitor, if it lacks them. A person's own «منع» on any of the three stays hers and wins.
-- Confirmation agents receive nothing.
--
-- Additive only: INSERT … ON CONFLICT DO NOTHING into the three grant tables; no row is changed or removed. The cck_* tables
-- are TEMPORARY and are dropped at the end. Every row written has an id starting with 'cck-', which is how rollback.sql
-- finds them and nothing else. Nothing is written for SUPER_ADMIN (passes everything) and nothing for a person with no
-- stored role — the in-code fallback in permissions-core (CENTER_KEYS_FROM) keeps those people their doors.
--
-- NO BEGIN / COMMIT HERE ON PURPOSE: whoever rehearses this file inside their own transaction and rolls it back must
-- really roll it back.
--
-- ORDER MATTERS: snapshot → «منع» → «سماح» → roles → baselines.

DROP TABLE IF EXISTS pg_temp.cck_user_role, pg_temp.cck_gate, pg_temp.cck_extra, pg_temp.cck_holds, pg_temp.cck_pass, pg_temp.cck_role_gets, pg_temp.cck_default_gets;

-- The box on the left is given to whoever held the key on the right.
CREATE TEMP TABLE cck_gate AS
SELECT * FROM (VALUES
  ('confirmation.rules_view',  'settings.view'),
  ('confirmation.rules_edit',  'settings.manage'),
  ('confirmation.mode_switch', 'settings.manage')
) AS g (new_key, src);

-- What the supervisor's role receives, whatever it holds today.
CREATE TEMP TABLE cck_extra AS
SELECT * FROM (VALUES
  ('CONFIRMATION_SUPERVISOR', 'confirmation.rules_view'),
  ('CONFIRMATION_SUPERVISOR', 'confirmation.reassign'),
  ('CONFIRMATION_SUPERVISOR', 'team.monitor')
) AS e (role_name, new_key);

-- Which role each person's grants come from — the way permissions-core reads it: their roleId, or, with none, the system
-- template named like their role. SUPER_ADMIN passes everything anyway.
CREATE TEMP TABLE cck_user_role AS
SELECT u."id" AS uid, r."id" AS rid
FROM "users" u
JOIN "roles" r
  ON (u."roleId" IS NOT NULL AND r."id" = u."roleId")
  OR (u."roleId" IS NULL AND r."companyId" IS NULL AND r."name" = u."role")
WHERE u."role" <> 'SUPER_ADMIN';

-- The source keys each person HOLDS today: through the role or their own «سماح», and not under a «منع».
CREATE TEMP TABLE cck_holds AS
SELECT h.uid, h.k
FROM (
  SELECT ur.uid AS uid, rp."permission" AS k
  FROM cck_user_role ur
  JOIN "role_permissions" rp ON rp."roleId" = ur.rid
  UNION
  SELECT up."userId", up."permission"
  FROM "user_permissions" up
  JOIN "users" u ON u."id" = up."userId"
  WHERE up."effect" = 'ALLOW' AND u."role" <> 'SUPER_ADMIN'
) h
WHERE h.k IN ('settings.view', 'settings.manage')
  AND NOT EXISTS (
    SELECT 1 FROM "user_permissions" d
    WHERE d."userId" = h.uid AND d."permission" = h.k AND d."effect" = 'DENY');

-- WHO PASSED EACH DOOR YESTERDAY.
CREATE TEMP TABLE cck_pass AS
SELECT h.uid, g.new_key
FROM cck_holds h
JOIN cck_gate g ON g.src = h.k;

-- WHICH ROLES WILL RECEIVE EACH BOX: those that hold the source today, and the supervisor's role for its three.
-- «named» marks the deliberate gain: no «منع» is written against it below.
CREATE TEMP TABLE cck_role_gets AS
SELECT x.rid, x.new_key, bool_or(x.named) AS named
FROM (
  SELECT rp."roleId" AS rid, g.new_key AS new_key, false AS named
  FROM "role_permissions" rp
  JOIN cck_gate g ON g.src = rp."permission"
  UNION ALL
  SELECT r."id", e.new_key, true
  FROM "roles" r
  JOIN cck_extra e ON e.role_name = r."name"
) x
GROUP BY x.rid, x.new_key;

-- The same question of the baseline «إرجاع للافتراضي» restores.
CREATE TEMP TABLE cck_default_gets AS
SELECT d."roleId" AS rid, g.new_key
FROM "role_permission_defaults" d
JOIN cck_gate g ON g.src = d."permission"
UNION
SELECT r."id", e.new_key
FROM "roles" r
JOIN cck_extra e ON e.role_name = r."name";

-- 1. A «منع» is carried FIRST. A person whose role is about to receive a box THROUGH THE OLD KEY but who did NOT pass that
--    door yesterday (every way in was refused to them) is refused the box: no door gained.
INSERT INTO "user_permissions" ("id", "userId", "permission", "effect", "scope", "scopeIds", "updatedAt")
SELECT 'cck-' || gen_random_uuid()::text, ur.uid, rg.new_key, 'DENY', NULL, NULL, now()
FROM cck_user_role ur
JOIN cck_role_gets rg ON rg.rid = ur.rid
WHERE rg.named = false
  AND NOT EXISTS (SELECT 1 FROM cck_pass p WHERE p.uid = ur.uid AND p.new_key = rg.new_key)
ON CONFLICT ("userId", "permission") DO NOTHING;

-- 2. A person who passed through their own «سماح», and whose role does not receive the box, gets a «سماح» of their own:
--    no door lost.
INSERT INTO "user_permissions" ("id", "userId", "permission", "effect", "scope", "scopeIds", "updatedAt")
SELECT 'cck-' || gen_random_uuid()::text, p.uid, p.new_key, 'ALLOW', 'ALL_COMPANY', NULL, now()
FROM cck_pass p
WHERE NOT EXISTS (
  SELECT 1 FROM cck_user_role ur
  JOIN cck_role_gets rg ON rg.rid = ur.rid AND rg.new_key = p.new_key
  WHERE ur.uid = p.uid)
ON CONFLICT ("userId", "permission") DO NOTHING;

-- 3. Every role that receives a box — company roles AND the system templates (companyId NULL).
INSERT INTO "role_permissions" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'cck-' || gen_random_uuid()::text, rg.rid, rg.new_key, 'ALL_COMPANY', NULL
FROM cck_role_gets rg
ON CONFLICT ("roleId", "permission") DO NOTHING;

-- 4. And the baseline «إرجاع للافتراضي» restores, or the first reset after this deploy would take the box away again.
INSERT INTO "role_permission_defaults" ("id", "roleId", "permission", "scope", "scopeIds")
SELECT 'cck-' || gen_random_uuid()::text, dg.rid, dg.new_key, 'ALL_COMPANY', NULL
FROM cck_default_gets dg
ON CONFLICT ("roleId", "permission") DO NOTHING;

DROP TABLE IF EXISTS pg_temp.cck_user_role, pg_temp.cck_gate, pg_temp.cck_extra, pg_temp.cck_holds, pg_temp.cck_pass, pg_temp.cck_role_gets, pg_temp.cck_default_gets;

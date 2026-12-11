-- يرجّع ترحيل 20261212090000_commission_rule_currency. يحذف العمود: القيود المكتوبة تحمل عملتها بنفسها (commission_entries.currency_code) فما تتأثر.
ALTER TABLE "commission_rules" DROP COLUMN IF EXISTS "currency";

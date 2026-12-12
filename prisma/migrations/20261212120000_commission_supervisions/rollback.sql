-- تراجع ج٤: يحذف جدول الإشراف وعمود ربط الحصّة. لو كانت قيود «نسبة المشرف» قد كُتبت فتبقى قيوداً عادية بلا رابط — أنهِ القواعد قبل التراجع.
DROP INDEX IF EXISTS "commission_rules_one_team_percent_key";
DROP INDEX IF EXISTS "commission_entries_team_share_key";
ALTER TABLE "commission_entries" DROP CONSTRAINT IF EXISTS "commission_entries_source_entry_id_fkey";
ALTER TABLE "commission_entries" DROP COLUMN IF EXISTS "source_entry_id";
DROP TABLE IF EXISTS "commission_supervisions";

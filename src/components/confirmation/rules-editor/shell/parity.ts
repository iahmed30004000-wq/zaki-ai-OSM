/**
 * THE PARITY CHECKLIST P01–P30 (`docs/agents/rules-editor/PLAN.md` §2), AS DATA, FROM ONE FILE — every control the old page has, with the Arabic label it carries and the file(s) that draw it.
 * The shell hosts the SAME components, so each item is still on the page the day the shell opens; `the-shell-hosts-every-control-of-the-old-page.test.tsx` walks this list: each label
 * must be in its file (a control renamed or removed breaks the test) and each file must be one the shell reaches. A label is a piece of the text the control prints, in the page's voice.
 */
export interface ParityItem {
  id: string;
  /** Where on the page it lives, in words. */
  where: string;
  /** A piece of the Arabic text the control prints. */
  label: string;
  /** The file(s) that print it, from the repository root. */
  files: readonly string[];
}

const C = 'src/components/confirmation';
const RULES = `${C}/rules`;

export const PARITY_CHECKLIST: readonly ParityItem[] = [
  { id: 'P01', where: 'عنوان الصفحة ووصفها', label: 'كل قواعد التأكيد بمكان واحد', files: ['src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx'] },
  { id: 'P02', where: 'شارة الوضع الشغّال', label: 'ModeIndicatorGate', files: ['src/components/confirmation/rules-editor/shell/RulesEditorShell.tsx'] },
  { id: 'P03', where: 'القاعدة بالمختصر', label: 'القاعدة بالمختصر', files: [`${RULES}/RuleSummaryBox.tsx`] },
  { id: 'P04', where: 'شاشة البنات الجديدة: تشغيل', label: 'شغّل الشاشة الجديدة', files: [`${RULES}/AgentFlowCard.tsx`] },
  { id: 'P05', where: 'شاشة البنات الجديدة: إطفاء بكبسة', label: 'إطفاء', files: [`${RULES}/AgentFlowCard.tsx`] },
  { id: 'P06', where: 'شاشة البنات الجديدة: مين بيشغّلها', label: 'بيشغّلها ويطفّيها', files: [`${RULES}/AgentFlowCard.tsx`] },
  { id: 'P07', where: 'أسطر الحالة والمعلّق', label: 'شغّال هلّق', files: [`${RULES}/RulesCenter.tsx`] },
  { id: 'P08', where: 'الأدوار وقواعد كل دور', label: 'الأدوار وقواعد كل دور', files: [`${RULES}/RulesCenter.tsx`, `${RULES}/AgentsColumn.tsx`] },
  { id: 'P09', where: 'ساعة لا رد وبتاخد استرجاع', label: 'بتاخد استرجاع', files: [`${RULES}/AgentsColumn.tsx`] },
  { id: 'P10', where: 'حد اليد', label: 'حد اليد', files: [`${RULES}/AgentsColumn.tsx`] },
  { id: 'P11', where: 'عطيها دور / شيل هالدور / زيد دور فاضي', label: 'زيد دور فاضي', files: [`${RULES}/AgentsColumn.tsx`] },
  { id: 'P12', where: 'قواعد خاصة وقوالبها', label: 'قوالب جاهزة', files: [`${C}/OwnRulesCard.tsx`] },
  { id: 'P13', where: 'قاعدة جديدة واكتب قاعدتك', label: 'اكتب قاعدتك', files: [`${C}/OwnRulesCard.tsx`] },
  { id: 'P14', where: 'القواعد المكتوبة', label: 'القواعد المكتوبة', files: [`${C}/OwnRulesCard.tsx`] },
  { id: 'P15', where: 'أدوار المتجر والمناوبات', label: 'أدوار المتجر والمناوبات', files: [`${C}/JobRolesSection.tsx`] },
  { id: 'P16', where: 'مين مربوطة بالقواعد', label: 'مين مربوطة بالقواعد', files: [`${C}/DeskPeopleTable.tsx`] },
  { id: 'P17', where: 'افحص موظفة', label: 'افحص', files: [`${C}/DeskPersonCheck.tsx`] },
  { id: 'P18', where: 'ترتيب السحب', label: 'رتّبه إنت', files: [`${RULES}/PullOrderEditor.tsx`] },
  { id: 'P19', where: 'خطة لا رد', label: 'رجّعها', files: [`${RULES}/PlanEditor.tsx`] },
  { id: 'P20', where: 'الساعات الإجبارية وجدول اليوم', label: 'جدول اليوم', files: [`${RULES}/ForcedEditor.tsx`] },
  { id: 'P21', where: 'المؤجلة', label: 'إيمتى بيرجع المؤجل', files: [`${RULES}/DeferredAndIssues.tsx`] },
  { id: 'P22', where: 'الاسترجاع', label: 'ارجع لقاعدة الشركة', files: ['src/components/confirmation/winback/WinbackRulesSection.tsx'] },
  { id: 'P24', where: 'الأرقام الأساسية', label: 'احفظ الأرقام', files: ['src/components/settings/ConfirmationRuleEditor.tsx'] },
  { id: 'P25', where: 'إثبات المكالمات', label: 'إثبات المكالمات', files: ['src/components/settings/CallProofCard.tsx'] },
  { id: 'P26', where: 'أولوية الطابور وساعات وضعَي الطابور', label: 'ساعات وضعَي الطابور', files: ['src/components/settings/QueueModesCard.tsx'] },
  { id: 'P27', where: 'أدوات ومفاتيح', label: 'فلتر الاستقبال', files: ['src/components/settings/IntakeFilterCard.tsx'] },
  { id: 'P28', where: 'نسخ إعدادات المتجر', label: 'رجّع هالنسخة', files: [`${RULES}/StoreVersions.tsx`] },
  { id: 'P29', where: 'صلاحيات متناقضة', label: 'صلاحيات متناقضة', files: [`${RULES}/RulesCenter.tsx`] },
  { id: 'P30', where: 'شريط الحفظ', label: 'تراجع عن التعديل', files: [`${RULES}/SaveBar.tsx`] },
];

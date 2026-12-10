# Map appendix — every API handler

749 handlers in 517 `route.ts` files (OPTIONS and HEAD are left out). Built by a script over `src/app/api/**/route.ts` and corrected by hand where a row carries ✓. The app has no server actions: every write of the system is one of these doors. The prefix `/api` is left out of the paths.

How to read the columns:

- **Who is asked**: `session` = `requireAuth` / `requireCompanyTenant` / `requirePermission` · `session + store context` = the same plus `requireContext` (store and country from the signed cookie) · `system key` = `requireSystemToken` · `signature / secret` = a webhook with a signature or a secret in its path · `public` = nobody is asked · «through a helper» = the question is asked by a helper function, in the file or in a library, not in the body of the handler.
- **Key asked**: the literal permission keys found in the handler. A star `*` = the key comes from a helper in the same file. `—` = no literal key in the file: either the door is for any signed-in person, or the guard is in a library (`assertOrderAccess`, `countAction`, `sendOutboundMessage`…). Rows marked ✓ were read by hand and their note says what is true.
- **Scope**: the words the handler narrows its queries by (company / country / store / warehouse / order scope), as the script found them — a pointer, not a verdict; the verdicts are in `01-findings.md`.
- **Direct writes**: the Prisma write calls in the route file itself (writes inside libraries are not counted).
- **Screen**: the first two screens whose components call the door (from the code map).
- **Note**: the auditor's own note, in Arabic as written.
- The repository's own guard: `src/lib/every-route-asks-who.test.ts` fails CI on a handler that asks nobody (outside the public prefixes).

| METHOD path | Who is asked | Key asked | Scope | Direct writes | Screen | Note |
|---|---|---|---|---|---|---|
| POST /abandoned-carts/[id]/convert | session + store context | — | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| GET /abandoned-carts/[id] | session + store context | — | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| PATCH /abandoned-carts/[id] | session + store context | — | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| GET /abandoned-carts/settings | session + store context | settings.edit | company | — | /abandoned-carts |  |
| PUT /abandoned-carts/settings | session + store context | settings.edit | company | — | /abandoned-carts |  |
| GET /abandoned-carts/summary | session + store context | — | company + store | — | (الهيكل) |  |
| GET /abandoned-carts | session + store context | — | company + store | — | /abandoned-carts |  |
| GET /admin/jobs | session + store context | settings.view | company | — | /admin/jobs |  |
| POST /admin/jobs | session + store context | settings.jobs | company | — | /admin/jobs |  |
| GET /admin/pulse | session | settings.jobs | — | — | — |  |
| POST /ai/chat | session + store context | ai.use | company + store | — | /assistant |  |
| POST /ai/confirmation | session + store context | ai.assist/assistant | company + store | — | /confirmation/mine |  |
| GET /ai/daily-summary | session + store context | ai.use | company | — | /assistant |  |
| POST /ai/daily-summary | session + store context | ai.use | company + store | aiDailySummary.upsert | /assistant |  |
| POST /ai/landing-build | session + store context | ai.assist/assistant | company + store | — | /store/landing-pages |  |
| POST /ai/landing-copy | session + store context | ai.assist/assistant | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages |  |
| POST /ai/landing-match | session + store context | ai.assist/assistant | company + store | — | /store/landing-pages |  |
| POST /ai/picking | session + store context | ai.assist/assistant | company + store | — | /ops/preparation |  |
| GET /analytics/daily | session + store context | reports.view | company + store | — | /dashboard |  |
| GET /analytics/loss | session + store context | reports.view · finance.view | company + store | — | /growth/performance |  |
| GET /analytics/performance | session + store context | reports.view | company + store | — | /growth/performance |  |
| GET /analytics | session + store context | reports.view | company + store | — | /dashboard /growth/performance |  |
| GET /apps/deliveries | session | apps.view | company | — | — |  |
| POST /apps/installs | session | apps.manage | company | appInstall.delete, appInstall.update, appInstall.create | /apps/store |  |
| GET /apps | session | apps.view | company | — | /apps/installed /apps/store |  |
| POST /apps | session | apps.manage | company | app.create | /apps/installed /apps/store |  |
| GET /attendance/mark | session + store context | — | company + store | — | (الهيكل) | ✓ |
| POST /attendance/mark | session + store context | — | company + store | — | (الهيكل) | ✓ |
| GET /audit-logs | session | audit.view · payroll.view · finance.partners | company | — | /control/audit | ✓ شركة كاملة (الجدول بلا عمود متجر) |
| GET /audit/team-leader | session + store context | مالك | company + store | — | /control/audit |  |
| POST /auth/2fa/enrol | public | — | company | user.update | /login | ✓ |
| POST /auth/2fa/start | public | — | — | — | /login | ✓ |
| POST /auth/2fa/verify | public | — | company | — | /login | ✓ |
| POST /auth/forgot-password | public | — | company | user.update | /forgot-password | ✓ |
| POST /auth/login | public | — | — | — | /login | ✓ |
| POST /auth/logout | session | — | company | userSession.updateMany, user.update | /no-access /pending | ✓ |
| GET /auth/me | session | — | — | — | /abandoned-carts/[id] /abandoned-carts | ✓ |
| POST /auth/passkey/assert | public | — | company | passkeyChallenge.create, passkeyChallenge.updateMany, passkey.update | /login | ✓ |
| POST /auth/passkey/login | public | — | company | passkeyChallenge.create, passkeyChallenge.updateMany, passkey.update | /login | ✓ |
| POST /auth/passkey/register | session | — | company | passkeyChallenge.updateMany, passkey.create | /admin/profile | ✓ |
| DELETE /auth/passkey | session | — | company | passkey.deleteMany | /admin/profile | ✓ |
| GET /auth/passkey | session | — | company | — | /admin/profile | ✓ |
| POST /auth/passkey | session | — | company | passkeyChallenge.create | /admin/profile | ✓ |
| POST /auth/register | public | — | company | user.create | /register | ✓ |
| POST /auth/reset-password | public | — | company | user.update | /reset-password | ✓ |
| DELETE /call-helper/device | session | — | company | callHelperDevice.updateMany | /confirmation/mine | ✓ |
| GET /call-helper/device | session | — | company | — | /confirmation/mine | ✓ |
| POST /call-helper/pair-code | session | confirmation.work | company | callHelperPairCode.deleteMany, callHelperPairCode.create | /confirmation/mine | ✓ |
| POST /call-helper/pair | asked by a helper outside the file | — | — | — | — | ✓ عام: رمز ربط لمرة واحدة، محدود 20/IP و5/رمز |
| GET /call-helper/reading | session | confirmation.work | company | — | /confirmation/mine | ✓ |
| POST /call-helper/reading | device token | confirmation.work* | company + country + store + order scope | callHelperReading.upsert, callHelperDevice.update | /confirmation/mine | ✓ |
| DELETE /categories | session (through a helper) | categories.view* · categories.manage* · roles.edit* · users.edit* | company | category.delete | /admin/permissions /admin/users/[id] | ✓ POST/PATCH/DELETE: editor() ← categories.manage |
| GET /categories | session | categories.view · categories.manage · roles.edit · users.edit | company | — | /admin/permissions /admin/users/[id] | ✓ POST/PATCH/DELETE: editor() ← categories.manage |
| PATCH /categories | session (through a helper) | categories.view* · categories.manage* · roles.edit* · users.edit* | company | category.update | /admin/permissions /admin/users/[id] | ✓ POST/PATCH/DELETE: editor() ← categories.manage |
| POST /categories | session (through a helper) | categories.view* · categories.manage* · roles.edit* · users.edit* | company | category.create | /admin/permissions /admin/users/[id] | ✓ POST/PATCH/DELETE: editor() ← categories.manage |
| GET /client-errors | session | audit.view | company | — | — | ✓ POST: أي موظف نشط، 120/10د، cleanClientError |
| POST /client-errors | session | audit.view* | company | clientError.createMany | — | ✓ POST: أي موظف نشط، 120/10د، cleanClientError |
| POST /confirmation/ai-distribution/apply | session + store context | confirmation.supervise · confirmation.reassign | company + store | — | /confirmation/distribution |  |
| GET /confirmation/ai-distribution | session + store context | confirmation.supervise · confirmation.reassign · ai.assist/assistant | company + store | — | /confirmation/distribution |  |
| POST /confirmation/ai-distribution | session + store context | confirmation.supervise · ai.assist/assistant | company + store | — | /confirmation/distribution |  |
| POST /confirmation/callback-take/search | session + store context | confirmation.pull · confirmation.work · orders.view | company + store + order scope | — | /confirmation/mine |  |
| POST /confirmation/callback-take | session + store context (through a helper) | confirmation.pull* · confirmation.work* · orders.view* | company + store + order scope | — | /confirmation/mine |  |
| POST /confirmation/desks/[agentId]/return-no-answer | session + store context | — | company + store | — | /confirmation/mine /control/audit |  |
| GET /confirmation/desks | session + store context | — | company + store | — | /confirmation/mine |  |
| GET /confirmation/distribution/agents | session + store context | confirmation.supervise · team.monitor · confirmation.reassign | company + store | — | /confirmation/distribution |  |
| GET /confirmation/distribution/journey | session + store context | confirmation.supervise · team.monitor | company + store + order scope | — | /confirmation/distribution |  |
| POST /confirmation/distribution/manual/assign | session + store context | confirmation.reassign | company + store | — | /confirmation/distribution |  |
| POST /confirmation/distribution/manual/pick | session + store context | confirmation.pull | company + store | — | /confirmation/mine |  |
| GET /confirmation/distribution/manual/queue | session + store context | confirmation.pull | company + store | — | /confirmation/mine |  |
| GET /confirmation/distribution/manual | session + store context | confirmation.reassign · team.monitor | company + store | — | /confirmation/distribution |  |
| GET /confirmation/distribution/mode | session + store context | confirmation.rules_view · confirmation.supervise · team.monitor · (مفتاح تبديل الوضع) · مالك | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| PUT /confirmation/distribution/mode | session + store context | confirmation.rules_view* · confirmation.supervise* · team.monitor* · (مفتاح تبديل الوضع) · مالك | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /confirmation/distribution/move | session + store context | confirmation.supervise · team.monitor | company + store | — | /confirmation/distribution |  |
| POST /confirmation/distribution/move | session + store context | confirmation.reassign | company + store + order scope | — | /confirmation/distribution |  |
| GET /confirmation/distribution/orders | session + store context | confirmation.supervise | company + country + store + order scope | — | /confirmation/distribution |  |
| GET /confirmation/eod-report | session + store context | team.monitor | company + store | — | /growth/performance |  |
| POST /confirmation/eod-report | session + store context | team.monitor | company + store | confirmationEodReport.create | /growth/performance |  |
| GET /confirmation/health | session + store context | confirmation.supervise | company + store | — | /confirmation/distribution /confirmation/queue |  |
| PATCH /confirmation/job-roles/[id] | session + store context | users.view · confirmation.rules_edit | company + store | confirmationJobRole.updateMany, confirmationJobRoleMember.deleteMany, confirmationJobRoleMember.createMany… | /confirmation/rules |  |
| GET /confirmation/job-roles | session + store context | users.view · confirmation.rules_edit · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| POST /confirmation/job-roles | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit | company + store | confirmationJobRole.create | /confirmation/rules |  |
| GET /confirmation/leads | session + store context | confirmation.supervise · confirmation.pull | company + store | — | /abandoned-carts /confirmation/distribution |  |
| POST /confirmation/leads | session + store context | confirmation.supervise · confirmation.pull | company + store | — | /abandoned-carts /confirmation/distribution |  |
| GET /confirmation/mine | session + store context | confirmation.work · whatsapp.send | company + store | — | /confirmation/mine /confirmation/winback-list |  |
| GET /confirmation/postponed | session + store context | confirmation.work · confirmation.supervise · confirmation.reassign | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /confirmation/postponed | session + store context | confirmation.work · confirmation.supervise · confirmation.reassign | company + store | order.updateMany, orderNote.create | /confirmation/distribution /confirmation/follow-up |  |
| GET /confirmation/pull-reasons | session + store context | team.monitor · confirmation.rules_view | company + country + store | — | — |  |
| POST /confirmation/pull | session + store context | confirmation.pull | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| GET /confirmation/queue/orders | session + store context | confirmation.supervise | company + store | — | /confirmation/mine /confirmation/queue |  |
| GET /confirmation/queue | session + store context | confirmation.pull · confirmation.supervise | company + store | — | /confirmation/mine /confirmation/queue |  |
| GET /confirmation/rules-editor/library | asked by a helper outside the file | — | company + store | — | /confirmation/rules | openEditorDoor ← confirmation.rules_view |
| GET /confirmation/rules-editor/options | asked by a helper outside the file | — | company + country + store | — | /confirmation/rules | openEditorDoor ← confirmation.rules_view |
| PATCH /confirmation/rules/[id] | session + store context | users.view · confirmation.rules_edit | company + store | confirmationRule.updateMany | — |  |
| GET /confirmation/rules/check | session + store context | users.view · confirmation.pull · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| GET /confirmation/rules/fired | session + store context | team.monitor · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| GET /confirmation/rules/people | session + store context | users.view · confirmation.rules_view · مالك | company + store | — | /confirmation/rules |  |
| POST /confirmation/rules/preview | session + store context | users.view · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| GET /confirmation/rules | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules /control/audit |  |
| POST /confirmation/rules | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit | company + store | confirmationRule.create | /confirmation/rules /control/audit |  |
| GET /confirmation/shughli | session + store context | confirmation.work · confirmation.pull | company + store | — | /confirmation/mine |  |
| POST /confirmation/whatsapp-template | session + store context | whatsapp.send · orders.contact_log · orders.edit · orders.claim | company + country + store + order scope | whatsAppConnection.update, whatsAppConversation.upsert, whatsAppMessage.create… | /confirmation/mine /confirmation/winback-list |  |
| GET /confirmation/winback/bulk | session + store context | confirmation.winback · orders.assign | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /confirmation/winback/card/[id] | session + store context | — | — | — | /confirmation/mine /confirmation/winback-list |  |
| POST /confirmation/winback/card/[id] | session + store context | — | — | — | /confirmation/mine /confirmation/winback-list |  |
| GET /confirmation/winback/daily | session + store context | confirmation.supervise · confirmation.reassign · confirmation.winback | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /confirmation/winback/daily | session + store context | confirmation.supervise* · confirmation.reassign* · confirmation.winback* | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /confirmation/winback/list/[id]/never | session + store context | confirmation.work · orders.assign · confirmation.winback | company + store | customer.updateMany, orderActivity.create | /confirmation/mine /confirmation/winback-list |  |
| PATCH /confirmation/winback/list/[id] | session + store context | orders.assign · confirmation.winback | company + store | order.updateMany, orderItem.deleteMany, orderItem.create… | /confirmation/mine /confirmation/winback-list |  |
| GET /confirmation/winback/list | session + store context | confirmation.work · orders.assign | company + store | — | /confirmation/winback-list |  |
| GET /confirmation/winback/offers | session + store context | settings.view · settings.manage | — | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /confirmation/winback/offers | session + store context | settings.view | — | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /confirmation/winback/prices | session + store context | confirmation.winback · offers.rules | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| PUT /confirmation/winback/prices | session + store context | offers.rules | company | — | /confirmation/distribution /confirmation/follow-up |  |
| PUT /confirmation/winback/rule | session + store context | offers.rules | company | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /confirmation/winback | session + store context | confirmation.supervise · offers.rules · confirmation.winback | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /confirmation/winback | session + store context | confirmation.winback · orders.assign | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /context | session | — | company + country + store | — | /settings/geo /store | ✓ |
| POST /context | session | — | company + country + store | — | /settings/geo /store | ✓ |
| GET /control/blacklist | session + store context | control.blacklist | company + store | — | /control/blacklist |  |
| PATCH /control/blacklist | session + store context | control.blacklist_manage | company | — | /control/blacklist |  |
| POST /control/blacklist | session + store context | control.blacklist_manage | company | — | /control/blacklist |  |
| GET /control/change-requests/[id]/preview | session + store context | control.change_requests_view | company + country + store | — | /control/change-requests /ops/preparation |  |
| DELETE /control/change-requests/[id] | session + store context | — | company + store | orderChangeRequest.updateMany, orderNote.create | /control/change-requests /ops/preparation |  |
| PATCH /control/change-requests/[id] | session + store context | — | company + store | orderChangeRequest.update, orderNote.create, orderChangeRequest.updateMany | /control/change-requests /ops/preparation |  |
| GET /control/change-requests | session + store context | control.change_requests_view · orders.change_price | company + store | — | /control/change-requests /ops/preparation |  |
| GET /control/discount-alerts | session + store context | control.discount_alerts | company + store | — | /control/discount-alerts |  |
| GET /customers/[id]/duplicates-exempt | session + store context | confirmation.rules_edit | company + store | — | /confirmation/mine /ops/preparation | ✓ |
| PUT /customers/[id]/duplicates-exempt | session + store context | confirmation.rules_edit | company + store | customer.updateMany | /confirmation/mine /ops/preparation | ✓ |
| GET /customers/[id]/history | session + store context | — | company + store + order scope | — | — | ✓ |
| GET /customers | session + store context | customers.view · customers.view_basic | company + store | — | /abandoned-carts/[id] /abandoned-carts | ✓ |
| POST /customers | session + store context | customers.create | company + store | — | /abandoned-carts/[id] /abandoned-carts | ✓ |
| POST /delivery-providers/[id]/credentials/test | session + store context | settings.manage | company + store | — | /settings/couriers |  |
| DELETE /delivery-providers/[id]/credentials | session + store context | settings.manage | company + store | deliveryProvider.update | /settings/couriers |  |
| GET /delivery-providers/[id]/credentials | session + store context | settings.view | company + store | — | /settings/couriers |  |
| PUT /delivery-providers/[id]/credentials | session + store context | settings.manage | company + store | deliveryProvider.update | /settings/couriers |  |
| DELETE /delivery-providers/[id] | session + store context | settings.edit | company + store | deliveryProvider.update, deliveryProvider.delete | /settings/couriers |  |
| PATCH /delivery-providers/[id] | session + store context | settings.edit | company + store | deliveryProvider.update | /settings/couriers |  |
| GET /delivery-providers | session + store context | settings.edit* | company + country + store | — | /confirmation/mine /ops/preparation |  |
| POST /delivery-providers | session + store context | settings.edit | company + store | deliveryProvider.create | /confirmation/mine /ops/preparation |  |
| GET /dev-fonts/[file] | public | — | — | — | /store/landing-pages/[id]/editor /store/landing-pages | ✓ |
| GET /finance/agents | session + store context | settlement.view | company + store | — | /finance/agents |  |
| GET /finance/closing | session + store context | finance.cashbox_view | company + store | — | /finance/closing |  |
| PATCH /finance/closing | session + store context | finance.closing_approve | company + store | dailyClosing.updateMany | /finance/closing |  |
| POST /finance/closing | session + store context | finance.cashbox | company + store | dailyClosing.upsert | /finance/closing |  |
| GET /finance/commission/payout | session | finance.view | company | — | /settings/commission | ✓ شركة فقط (RV156 مقصود)؛ لا منع لصرف عمولة النفس ← قرار لأحمد |
| POST /finance/commission/payout | session | finance.create | company | — | /settings/commission | ✓ شركة فقط (RV156 مقصود)؛ لا منع لصرف عمولة النفس ← قرار لأحمد |
| GET /finance/commission/progress | session + store context | settings.view · commission.view | company + store | — | /settings/commission |  |
| GET /finance/commission | session + store context | finance.view | company + store | — | /settings/commission |  |
| POST /finance/commission | session + store context | finance.create | company + store | — | /settings/commission |  |
| GET /finance/exchange-rates | session + store context | finance.partners | company | — | /control/audit /finance/rules |  |
| PUT /finance/exchange-rates | session + store context | finance.partners | company | — | /control/audit /finance/rules |  |
| GET /finance/history/movements | session + store context | finance.cashbox_view | company + store | — | /finance/profit /finance/transfers |  |
| GET /finance/history/transfers | session + store context | finance.cashbox_view | company + store | — | /finance/profit /finance/transfers |  |
| GET /finance/history/withdrawals | session + store context | finance.partners | company + store | — | /finance/profit /finance/transfers |  |
| GET /finance/partners/draws/backfill | session + store context | finance.partners · مالك | company + store | — | /finance/profit |  |
| PATCH /finance/partners/draws/backfill | session + store context | finance.partners · مالك | company + store | — | /finance/profit |  |
| POST /finance/partners/draws/backfill | session + store context | finance.partners · مالك | company + store | — | /finance/profit |  |
| POST /finance/partners/draws | session + store context | finance.partners · finance.cashbox | company + store | — | /control/audit /finance/wallets |  |
| GET /finance/partners/statement | session + store context | finance.partners | company + store | — | /finance/profit /finance/wallets |  |
| GET /finance/partners/withdrawals | session + store context | finance.partners | company + store | — | /control/audit /finance/wallets |  |
| PATCH /finance/partners/withdrawals | session + store context | finance.partners | company + store | — | /control/audit /finance/wallets |  |
| POST /finance/partners/withdrawals | session + store context | finance.partners | company + store | — | /control/audit /finance/wallets |  |
| PUT /finance/partners/withdrawals | session + store context | finance.partners | company | — | /control/audit /finance/wallets |  |
| GET /finance/partners | session + store context | finance.partners | company | — | /control/audit /finance/rules |  |
| PUT /finance/partners | session + store context | finance.partners | company | partner.update, partner.create | /control/audit /finance/rules |  |
| GET /finance/profitability | session + store context | finance.view | company + store | — | /finance/profit |  |
| GET /finance/settlement-differences | session + store context | settlement.review | company + store | — | /finance/matching |  |
| POST /finance/statements/[id]/assemble | session + store context | settlement.upload | company + store | — | /finance/collection /finance/matching |  |
| POST /finance/statements/[id]/close | session + store context | settlement.approve | company + store | courierStatement.updateMany | /finance/collection |  |
| POST /finance/statements/[id]/decisions | session + store context | settlement.review | company + store | settlementMatch.updateMany, orderNote.create | /finance/matching |  |
| GET /finance/statements/[id]/matches/[matchId]/link | session + store context | settlement.review · customers.view | company + store | — | /finance/matching |  |
| POST /finance/statements/[id]/matches/[matchId]/link | session + store context | settlement.review | company + store | — | /finance/matching |  |
| POST /finance/statements/[id]/matches/[matchId]/order-action | session + store context | settlement.review · orders.unlock | company + store | orderActivity.create | /finance/matching |  |
| POST /finance/statements/[id]/matches/[matchId]/resolve | session + store context | settlement.review | company + store | settlementMatch.updateMany, orderNote.create | /finance/matching /ops/tracking |  |
| GET /finance/statements/[id]/matches/[matchId]/swap | session + store context | settlement.review | company + store | — | /finance/matching |  |
| POST /finance/statements/[id]/matches/[matchId]/swap | session + store context | settlement.review | company + store | — | /finance/matching |  |
| POST /finance/statements/[id]/match | session + store context | settlement.review | company + store | courierStatement.updateMany | /finance/collection /finance/matching |  |
| POST /finance/statements/[id]/park-unlinked | session + store context | settlement.review | company + store | settlementMatch.updateMany | /finance/matching |  |
| GET /finance/statements/[id]/receipts/[receiptId]/proof | session + store context | settlement.view | company + store | — | /finance/collection |  |
| PUT /finance/statements/[id]/receipts/[receiptId]/proof | session + store context | settlement.upload | company + store | courierStatement.updateMany, statementReceipt.updateMany | /finance/collection |  |
| DELETE /finance/statements/[id]/receipts/[receiptId] | session + store context | settlement.upload | company + store | courierStatement.updateMany, statementReceipt.deleteMany, courierStatement.update | /finance/collection |  |
| POST /finance/statements/[id]/receipts | session + store context | settlement.upload | company + country + store | courierStatement.updateMany, statementReceipt.create | /finance/collection /finance/matching |  |
| POST /finance/statements/[id]/settle-clean | session + store context | settlement.approve | company + store | — | /finance/collection |  |
| DELETE /finance/statements/[id] | session + store context | settlement.upload | company + store | courierStatement.deleteMany | /finance/collection /finance/matching |  |
| GET /finance/statements/[id] | session + store context | settlement.view | company + store | — | /finance/collection /finance/matching |  |
| PATCH /finance/statements/[id] | session + store context | finance.cashbox | company + store | courierStatement.updateMany | /finance/collection /finance/matching |  |
| GET /finance/statements/manual | session + store context | settlement.upload | company + store | — | /finance/matching /ops/tracking |  |
| POST /finance/statements/manual | session + store context | settlement.upload | company + store | — | /finance/matching /ops/tracking |  |
| GET /finance/statements/search | session + store context | settlement.view · customers.view | company + store | — | /finance/matching |  |
| GET /finance/statements | session + store context | settlement.view | company + store | — | /finance/collection /finance/matching |  |
| POST /finance/statements | session + store context | settlement.upload | company + store | courierStatement.create, statementLine.createMany | /finance/collection /finance/matching | ✓ الكشف بمتجر السياق؛ شركة الشحن بالشركة بس (`:171-175`) ← A-126 |
| GET /finance/summary | session + store context | finance.view | company + store | — | — |  |
| PATCH /finance/transfers/[id] | session + store context | finance.cashbox | company | — | /finance/transfers |  |
| GET /finance/transfers | session + store context | finance.cashbox_view | company | — | /finance/transfers |  |
| POST /finance/transfers | session + store context | finance.cashbox | company + country + store | walletTransfer.create | /finance/transfers |  |
| POST /finance/wallets/[id]/image | session + store context | finance.wallets_manage | company | — | /finance/wallets | نفس النمط {id, companyId} (RV332) |
| GET /finance/wallets/[id]/movements | session + store context | finance.cashbox_view | company + store | — | /finance/profit /finance/wallets |  |
| PATCH /finance/wallets/[id]/movements | session + store context | finance.cashbox · finance.update · finance.partners | company + store | — | /finance/profit /finance/wallets |  |
| POST /finance/wallets/[id]/movements | session + store context | finance.cashbox | company + store | — | /finance/profit /finance/wallets |  |
| POST /finance/wallets/[id]/opening-count | session + store context | finance.cashbox | company | — | /finance/wallets | نفس النمط {id, companyId} (RV332) |
| DELETE /finance/wallets/[id] | session + store context | finance.wallets_manage | company | wallet.update, wallet.delete | /finance/wallets | ✓ المتجر ما بينسأل ← A-125 (RV332) |
| PATCH /finance/wallets/[id] | session + store context | finance.wallets_manage | company + store | wallet.update | /finance/wallets | ✓ المتجر ما بينسأل ← A-125 (RV332) |
| GET /finance/wallets | session + store context | settlement.upload · finance.cashbox_view | company + country + store | — | /finance/collection /finance/matching |  |
| POST /finance/wallets | session + store context | finance.wallets_manage | company + country + store | wallet.create | /finance/collection /finance/matching |  |
| GET /finance | session + store context | finance.view | company + store | — | /finance/profit /finance/wallets |  |
| PATCH /finance | session + store context | finance.update | company + store | — | /finance/profit /finance/wallets |  |
| POST /finance | session + store context | finance.create | company + store | expense.create, walletMovement.create, expense.update | /finance/profit /finance/wallets |  |
| DELETE /geo/countries/[id]/regions/[regionId] | session | geo.manage | company + country | region.delete | /settings/geo |  |
| GET /geo/countries/[id]/regions | session | geo.view · geo.manage | company + country | — | /settings/geo |  |
| POST /geo/countries/[id]/regions | session | geo.manage | company + country | region.create | /settings/geo |  |
| PATCH /geo/countries/[id] | session | geo.manage | company + country | country.update | /settings/geo |  |
| GET /geo/countries | session | geo.view | company + country + store | — | /admin/users/[id] /admin/users |  |
| POST /geo/countries | session | geo.manage | company | country.create | /admin/users/[id] /admin/users |  |
| GET /geo/regions | session + store context | — | company + country + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| POST/DELETE /geo/stores/[id]/favicon | asked by a helper outside the file | — | — | — | — | brandImageRoute ← requireCompanyTenant + geo.manage + {id, companyId} |
| POST/DELETE /geo/stores/[id]/logo | asked by a helper outside the file | — | — | — | — | brandImageRoute ← requireCompanyTenant + geo.manage + {id, companyId} |
| GET /geo/stores/[id]/waybill/layout | session | geo.view | company | — | /settings/geo |  |
| PUT /geo/stores/[id]/waybill/layout | session | geo.manage | company | — | /settings/geo |  |
| DELETE /geo/stores/[id]/waybill/logo | session | geo.manage | company | — | /settings/geo |  |
| POST /geo/stores/[id]/waybill/logo | session | geo.manage | company | — | /settings/geo |  |
| POST /geo/stores/[id]/waybill/preview | session | geo.view | company + store | — | /settings/geo |  |
| GET /geo/stores/[id]/waybill | session | geo.view | company | — | /settings/geo |  |
| PUT /geo/stores/[id]/waybill | session | geo.manage | company | — | /settings/geo |  |
| DELETE /geo/stores/[id] | session | geo.manage | company | store.delete | /settings/geo /store |  |
| PATCH /geo/stores/[id] | session | geo.manage | company | store.update | /settings/geo /store |  |
| GET /geo/stores/usage | session | geo.manage | company | — | /settings/geo |  |
| GET /geo/stores | session | geo.view | company + country + store | — | /settings/geo /entry |  |
| POST /geo/stores | session | geo.manage | company + country + store | store.create, storePage.createMany | /settings/geo /entry |  |
| GET /geo/warehouses/[id]/keepers | session | geo.manage | company + country | — | /settings/geo |  |
| PUT /geo/warehouses/[id]/keepers | session | geo.manage | company + country + warehouse | userWarehouseAccess.deleteMany, userWarehouseAccess.createMany | /settings/geo |  |
| PATCH /geo/warehouses/[id] | session | geo.manage | company + country | warehouse.update | /control/audit /settings/geo |  |
| GET /geo/warehouses | session | geo.view · geo.manage | company + country | — | /settings/geo |  |
| POST /geo/warehouses | session | geo.manage | company + country | warehouse.create | /settings/geo |  |
| GET /growth/attribution | session + store context | reports.view | company + store | — | /growth/performance |  |
| GET /growth/bench | session + store context | growth.intelligence | company + store | — | /growth/bench |  |
| POST /growth/bench | session + store context | growth.intelligence | company | — | /growth/bench |  |
| DELETE /growth/campaigns/[id] | session + store context | campaigns.manage | company + store | campaign.update, campaign.delete | /growth/campaigns |  |
| PATCH /growth/campaigns/[id] | session + store context | campaigns.manage | company + store | campaign.update | /growth/campaigns |  |
| POST /growth/campaigns/bulk | session + store context | campaigns.manage | company + store | campaign.updateMany, campaign.deleteMany | /growth/campaigns |  |
| POST /growth/campaigns/duplicates | session + store context | campaigns.manage | company + store | order.updateMany, campaign.update, campaign.delete | /growth/campaigns |  |
| POST /growth/campaigns/import | session + store context | campaigns.manage | company + store | — | /growth/campaigns |  |
| POST /growth/campaigns/order | session + store context | campaigns.manage | company + store | campaign.update | /growth/campaigns |  |
| POST /growth/campaigns/sync | session + store context | campaigns.manage | company + store | — | /growth/campaigns |  |
| GET /growth/campaigns | session + store context | campaigns.view | company + store | — | /growth/campaigns |  |
| POST /growth/campaigns | session + store context | campaigns.manage | company + store | campaign.create | /growth/campaigns |  |
| GET /growth/intelligence/ask | session + store context | ai.use · settings.view | company | — | /customers /growth/intelligence |  |
| POST /growth/intelligence/ask | session + store context | ai.use | company + store | — | /customers /growth/intelligence |  |
| GET /growth/intelligence | session + store context | growth.intelligence | company + store | — | /growth/intelligence /growth/performance |  |
| GET /growth/landing-analytics | session + store context | reports.view · landing_pages.view | company + store | — | /growth/performance |  |
| GET /growth/storefronts | session + store context | geo.manage · reports.view | company + country + store | — | /store |  |
| PATCH /growth/storefronts | session + store context | geo.manage | company + country + store | store.update | /store |  |
| GET /growth/stores | session + store context | geo.manage · reports.view · storefront.view | company + country + store | — | /store |  |
| GET /health/live | public | — | — | — | — | ✓ |
| GET /health/worker | public | — | — | — | — | ✓ |
| GET /health | public | — | — | — | — | ✓ |
| POST /inventory/counts/[id]/approve | session | inventory.count_approve | company + store | — | /inventory/counts | ✓ |
| POST /inventory/counts/[id]/submit | session | inventory.count | company + store | — | /inventory/counts |  |
| POST /inventory/counts/[id]/void | session | inventory.count · inventory.count_approve | company + store | — | /inventory/counts | ✓ |
| GET /inventory/counts/[id] | session + store context | inventory.view | company + store + warehouse | — | /control/audit /inventory/counts | ✓ |
| PATCH /inventory/counts/[id] | session | inventory.count | company + store | — | /control/audit /inventory/counts | ✓ |
| GET /inventory/counts/statement | session + store context | inventory.count_approve | company + country + store + warehouse | — | /inventory/counts |  |
| GET /inventory/counts | session + store context | inventory.view | company + store + warehouse | — | /inventory/counts |  |
| POST /inventory/counts | session + store context | inventory.count | company + store + warehouse | — | /inventory/counts |  |
| POST /inventory/exits/[id]/approve | session | inventory.exit_approve | company + store | — | /inventory/exits | ✓ |
| POST /inventory/exits/[id]/reject | session | inventory.exit_approve | company + store | — | /inventory/exits |  |
| GET /inventory/exits/month | session + store context | inventory.view | company + store | — | /inventory/exits |  |
| GET /inventory/exits | session + store context | inventory.view | company + store + warehouse | — | /inventory/exits |  |
| POST /inventory/exits | session + store context | inventory.exit | company + store + warehouse | — | /inventory/exits |  |
| GET /inventory/movements | session + store context | inventory.view | company + store + warehouse | — | /inventory/movements |  |
| GET /inventory/old-stock | session + store context | inventory.adjust | company + store + warehouse | — | /inventory/balances |  |
| POST /inventory/old-stock | session + store context | inventory.adjust | company + store + warehouse | — | /inventory/balances |  |
| GET /inventory/opening-count | session + store context | inventory.view | company + store | — | /inventory/balances |  |
| POST /inventory/opening-count | session + store context | inventory.adjust | company + store | — | /inventory/balances |  |
| DELETE /inventory/pairs/[id] | session + store context | inventory.transfer | company + store | — | /control/audit /inventory/transfers |  |
| GET /inventory/pairs | session + store context | inventory.transfer | company + store | — | /inventory/transfers |  |
| POST /inventory/pairs | session + store context | inventory.transfer | company + store | — | /inventory/transfers |  |
| POST /inventory/placement/preview | session + store context | inventory.view | company + store | — | /inventory/balances |  |
| GET /inventory/placement | session + store context | inventory.view | company + store | — | /inventory/balances |  |
| POST /inventory/placement | session + store context | inventory.adjust | company + store | — | /inventory/balances |  |
| GET /inventory/shelf | session + store context | inventory.view | company + store + warehouse | — | /inventory/transfers |  |
| POST /inventory/transfers/[id]/approve | session | inventory.transfer_abroad | company + store | — | /inventory/transfers | ✓ |
| POST /inventory/transfers/[id]/cancel | session | inventory.transfer | company + store | — | /inventory/transfers |  |
| POST /inventory/transfers/[id]/difference | session | inventory.difference_approve | company + store | — | /inventory/transfers |  |
| POST /inventory/transfers/[id]/receive | session | inventory.transfer_receive | company + store | — | /inventory/transfers | ✓ |
| GET /inventory/transfers | session + store context | inventory.view · inventory.transfer · inventory.transfer_receive · مالك | company + country + store | — | /inventory/transfers |  |
| POST /inventory/transfers | session + store context | inventory.transfer · مالك | company + store | — | /inventory/transfers |  |
| GET /inventory | session + store context | inventory.view | company + store + warehouse | — | /inventory/balances /manufacturing |  |
| POST /inventory | session + store context | inventory.adjust | company + store + warehouse | inventoryMovement.create | /inventory/balances /manufacturing |  |
| POST /landing-chats/[id]/bot | session | whatsapp.send | company | — | /growth/landing-chats | ✓ لا متجر ولا دولة ← A-124 |
| POST /landing-chats/[id]/messages | session | whatsapp.send | company | — | /growth/landing-chats | ✓ لا متجر ولا دولة ← A-124 |
| POST /landing-chats/[id]/read | session | whatsapp.view | company | — | /growth/landing-chats | ✓ لا متجر ولا دولة ← A-124 |
| GET /landing-chats/[id] | session | whatsapp.view | company | — | /growth/landing-chats | ✓ لا متجر ولا دولة ← A-124 |
| GET /landing-chats | session | whatsapp.view | company + store | — | /growth/landing-chats | ✓ لا متجر ولا دولة ← A-124 |
| GET /landing-pages/[id]/after-order | session + store context | landing_pages.view · offers.view · offers.manage | company + store | — | /store/landing-pages/[id]/editor /store |  |
| PATCH /landing-pages/[id]/content | session + store context (through a helper) | landing_pages.edit* · landing_pages.publish* | company | — | /store/landing-pages/[id]/editor /store/landing-pages |  |
| POST /landing-pages/[id]/content | session + store context (through a helper) | landing_pages.edit* · landing_pages.publish* | company | — | /store/landing-pages/[id]/editor /store/landing-pages |  |
| PUT /landing-pages/[id]/content | session + store context | landing_pages.edit · landing_pages.publish | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages |  |
| GET /landing-pages/[id]/domain | session + store context | landing_pages.view | company + store | — | /store/landing-pages/[id] |  |
| POST /landing-pages/[id]/domain | session + store context | landing_pages.edit | company + store | landingPage.update | /store/landing-pages/[id] |  |
| POST /landing-pages/[id]/duplicate | session + store context | landing_pages.create | company + store | landingPage.create, landingPageRecommendation.createMany | /store/landing-pages/[id] /store/landing-pages |  |
| POST /landing-pages/[id]/html | session + store context | landing_pages.edit | company + store | — | /store/landing-pages/[id] | ✓ |
| POST /landing-pages/[id]/image | session + store context | landing_pages.edit | company + store | — | /store/landing-pages/[id]/editor |  |
| POST /landing-pages/[id]/preview-token | session + store context | landing_pages.view | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| DELETE /landing-pages/[id]/recommendations/[recId] | session + store context | landing_pages.edit | company + store | landingPageRecommendation.delete | /store/landing-pages/[id] |  |
| PATCH /landing-pages/[id]/recommendations/[recId] | session + store context | landing_pages.edit | company + store | landingPageRecommendation.update | /store/landing-pages/[id] |  |
| GET /landing-pages/[id]/recommendations | session + store context | landing_pages.view | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| POST /landing-pages/[id]/recommendations | session + store context | landing_pages.edit | company + store | landingPageRecommendation.create | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| DELETE /landing-pages/[id] | session + store context | landing_pages.delete | company + store | landingPage.delete | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| GET /landing-pages/[id] | session + store context | landing_pages.view | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| PATCH /landing-pages/[id] | session + store context | landing_pages.publish · landing_pages.edit | company + store | landingPage.update | /store/landing-pages/[id]/editor /store/landing-pages/[id] |  |
| POST /landing-pages/show-all | session + store context | landing_pages.edit | company + country + store | landingPage.updateMany | /store/landing-pages |  |
| GET /landing-pages | session + store context | landing_pages.view | company + store | — | /growth/campaigns /store/landing-pages |  |
| POST /landing-pages | session + store context | landing_pages.create | company + store | landingPage.create | /growth/campaigns /store/landing-pages |  |
| GET /me/work | session + store context | confirmation.pull · confirmation.supervise | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| GET /media/[...key] | session | — | company | — | /finance/transfers /finance/wallets | ✓ أي موظف نشط بنفس الشركة + مفتاح الملف (UUID) |
| GET /moderators | session | users.view · commission.view | company | — | /admin/permissions /admin/profile | ✓ POST مسكّر (410) |
| POST /moderators | session | users.view* · commission.view* | company | — | /admin/permissions /admin/profile | ✓ POST مسكّر (410) |
| DELETE /nav/arrangement | session | roles.edit* | company | — | /admin/permissions /admin/profile |  |
| GET /nav/arrangement | session | roles.edit | company | — | /admin/permissions /admin/profile |  |
| POST /nav/arrangement | session | roles.edit | company | — | /admin/permissions /admin/profile |  |
| PUT /nav/arrangement | session | roles.edit | company | — | /admin/permissions /admin/profile |  |
| GET /notifications | session + store context (through a helper) | — | company + store | — | (الهيكل) | ✓ |
| PATCH /notifications | session + store context | — | company + store | notification.updateMany | (الهيكل) | ✓ |
| DELETE /offers/[id] | session + store context | offers.manage | company + store | offer.update, offer.delete | /products/[id] /store/landing-pages/[id]/editor |  |
| PATCH /offers/[id] | session + store context | offers.manage | company + store | offer.update | /products/[id] /store/landing-pages/[id]/editor |  |
| GET /offers | session + store context | offers.view | company + store | — | /products/[id] /store/landing-pages/[id]/editor |  |
| PATCH /offers | session + store context | offers.manage | company + store | offer.update | /products/[id] /store/landing-pages/[id]/editor |  |
| POST /offers | session + store context | offers.manage | company + store | offer.create | /products/[id] /store/landing-pages/[id]/editor |  |
| POST /ops/labels/printed | session + store context | ops.labels · ops.labels_any | company + store | order.updateMany | — |  |
| GET /ops/labels/print | session + store context | ops.labels · ops.labels_any | company + store | — | — |  |
| GET /ops/labels | session + store context | ops.labels · customers.view | company + store | — | /ops/batches /ops/preparation |  |
| POST /ops/labels | session + store context | ops.labels · ops.labels_any | company + store | — | /ops/batches /ops/preparation |  |
| GET /ops/preparation | session + store context | ops.prepare | company + store + warehouse | — | /ops/preparation |  |
| GET /ops/references | session + store context | — | company + country + store | — | /finance/collection /ops/shipments/new |  |
| GET /ops/returns/pieces | session + store context | ops.returns | company + store | — | /ops/returns |  |
| POST /ops/returns/receive-all | session + store context | ops.returns · ops.returns_receive_all · customers.view | company + store + warehouse | — | /ops/returns |  |
| GET /ops/returns/warehouses | session + store context | ops.returns | company + store | — | /ops/returns |  |
| GET /ops/returns | session + store context | ops.returns · customers.view · ops.return_fee · ops.returns_receive_all | company + store | — | /ops/returns |  |
| POST /ops/returns | session + store context | ops.returns · ops.return_fee | company + store + warehouse | — | /ops/returns |  |
| GET /ops/shipments/[id]/dispatch | session + store context | ops.ship | company + store | — | /ops/batches /ops/shipments/new |  |
| POST /ops/shipments/[id]/dispatch | session + store context | ops.ship | company + store | — | /ops/batches /ops/shipments/new |  |
| POST /ops/shipments/clear-send | session + store context | ops.ship | company + store | orderActivity.create | /ops/batches |  |
| GET /ops/shipments/export | session + store context | ops.ship · customers.view | company + store | — | /ops/shipments/new |  |
| POST /ops/shipments/export | session + store context (through a helper) | ops.ship* · customers.view* | company + store | — | /ops/shipments/new |  |
| POST /ops/shipments/hold | session + store context | ops.ship · control.change_requests | company + store | orderActivity.create, order.update, orderChangeRequest.updateMany | /confirmation/mine /control/change-requests |  |
| POST /ops/shipments/stand-down | session + store context | ops.ship · control.change_requests | company + store | orderChangeRequest.updateMany | /confirmation/mine /control/change-requests |  |
| GET /ops/shipments | session + store context | ops.ship · customers.view | company + store + warehouse | — | /ops/shipments/new |  |
| POST /ops/shipments | session + store context | ops.ship | company + store + warehouse | shippingBatch.create, orderStatusLog.create, orderActivity.create | /ops/shipments/new | ✓ شركة الشحن بالشركة بس (`:370`) ← A-126 |
| POST /ops/tracking/acknowledge | session + store context | ops.track | company + store | orderActivity.create | /ops/tracking |  |
| POST /ops/tracking/close-legacy/picked | session + store context | ops.track · ops.close_legacy | company + store | — | /ops/tracking |  |
| GET /ops/tracking/close-legacy | session + store context | ops.track · ops.close_legacy | company + store | — | /ops/tracking |  |
| POST /ops/tracking/close-legacy | session + store context | ops.track · ops.close_legacy | company + store | — | /ops/tracking |  |
| POST /ops/tracking/collect | session + store context | finance.cashbox | company + country + store | order.updateMany, orderActivity.create | /finance/matching /ops/tracking |  |
| POST /ops/tracking/deliver-many | session + store context | ops.deliver | company + store | — | /ops/tracking |  |
| POST /ops/tracking/deliver | session + store context | ops.deliver · ops.undo_delivery | company + store | — | /finance/matching /ops/tracking |  |
| POST /ops/tracking/transfer | session + store context | ops.transfer · ops.ship | company + store + warehouse | order.update, orderActivity.create | /ops/tracking | ✓ الجهة المحوَّل إلها بالشركة بس (`:73-77`) ← A-126 |
| POST /ops/tracking/undo-delivery | session + store context | ops.track · ops.undo_delivery | company + store | — | /finance/matching /ops/tracking |  |
| POST /ops/tracking/undo-legacy-close | session + store context | ops.track · ops.close_legacy | company + store | — | /finance/matching /ops/tracking |  |
| POST /ops/tracking/undo-return | session + store context | ops.track · ops.undo_delivery | company + store | — | /finance/matching /ops/tracking |  |
| POST /ops/tracking/write-off | session + store context | ops.write_off | company + store | returnReceipt.create, order.update, orderActivity.create | /ops/tracking |  |
| GET /ops/tracking | session + store context | ops.track · settlement.view · finance.cashbox · ops.returns_view · settlement.review · ops.close_legacy · ops. | company + store | — | /finance/matching /ops/tracking |  |
| POST /orders/[id]/call-logs | session + store context | orders.contact_log · orders.edit | company + store + order scope | callLog.create, orderActivity.create | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/change-requests/preview | session + store context | orders.request_change | company + store + order scope | — | — |  |
| GET /orders/[id]/change-requests | session + store context | orders.request_change* | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/change-requests | session + store context | orders.request_change | company + store + order scope | orderChangeRequest.create, orderChangeRequest.update, orderNote.create | /confirmation/mine /ops/preparation |  |
| DELETE /orders/[id]/claim | session + store context | orders.release · orders.unlock | company + store + order scope | order.updateMany, orderClaimHistory.create, orderActivity.create | /confirmation/distribution /confirmation/mine |  |
| POST /orders/[id]/claim | session + store context | orders.unlock · orders.claim | company + store + order scope | order.updateMany, orderClaimHistory.create, orderActivity.create | /confirmation/distribution /confirmation/mine |  |
| POST /orders/[id]/confirmation | session + store context | orders.unlock · orders.contact_log · orders.cancel · orders.confirm · orders.edit | company + store + order scope | order.updateMany, orderStatusLog.create, orderActivity.create | /abandoned-carts/[id] /abandoned-carts |  |
| GET /orders/[id]/contact-attempts | session + store context | orders.contact_log* · orders.edit* · orders.claim* | company + store + order scope | — | /abandoned-carts/[id] /abandoned-carts |  |
| POST /orders/[id]/contact-attempts | session + store context | orders.contact_log · orders.edit · orders.claim | company + store + order scope | orderContactAttempt.create | /abandoned-carts/[id] /abandoned-carts |  |
| GET /orders/[id]/delivery-attempts | session + store context | orders.change_status* | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/delivery-attempts | session + store context | orders.change_status | company + store + order scope | orderActivity.create | /confirmation/mine /ops/preparation | ✓ الطلب محروس؛ شركة الشحن بالشركة بس (`:73`) ← A-126 |
| POST /orders/[id]/delivery-included | session + store context | orders.unlock · orders.change_fee | company + store + order scope | order.updateMany, orderActivity.create | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/duplicate-suspect | session + store context | — | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/fill-hints | session + store context | — | company + country + store + order scope | — | /confirmation/mine |  |
| GET /orders/[id]/finance | session + store context | finance.view · settlement.view | company + store | — | — |  |
| PATCH /orders/[id]/finance | session + store context | finance.create · finance.update · settlement.approve | company + store + order scope | order.updateMany, financialTransaction.create, orderStatusLog.create… | — |  |
| GET /orders/[id]/intake-flags | session + store context | — | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| DELETE /orders/[id]/lock | session + store context | orders.edit* | company + store | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/lock | session + store context | orders.edit | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| PUT /orders/[id]/lock | session + store context | orders.edit* | company + store | — | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/notes | session + store context | orders.note* | company + store + order scope | — | /confirmation/mine /finance/matching |  |
| POST /orders/[id]/notes | session + store context | orders.note | company + store + order scope | orderNote.create | /confirmation/mine /finance/matching |  |
| GET /orders/[id]/piece-requests | session + store context | orders.piece_decide | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/piece-requests | session + store context | orders.edit | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/pieces | session + store context | orders.piece_decide* · orders.edit* | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| PUT /orders/[id]/pieces | session + store context | orders.piece_decide · orders.edit | company + store + order scope | orderActivity.create | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/rating-link | session + store context | orders.rating_link | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/real-colours | session + store context | orders.real_colours | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/real-colours | session + store context | orders.real_colours | company + store + order scope | orderActivity.create | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/reorder | session + store context | control.change_requests · orders.edit | company + store | order.updateMany, orderNote.create, orderActivity.create… | /control/change-requests |  |
| GET /orders/[id]/shape-risk | session + store context | — | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| POST /orders/[id]/shipping | session + store context | orders.unlock · orders.change_fee · orders.change_status | company + store + warehouse + order scope | shippingBatch.updateMany, order.updateMany, orderActivity.create | /confirmation/mine /ops/preparation | ✓ الطلب محروس (`assertOrderAccess` `:93`)؛ `assign_provider` بيقبل شركة شحن بالشركة بس (`:369-378`) ← A-126 |
| GET /orders/[id]/timeline | session + store context | — | company + store + order scope | — | /confirmation/mine /ops/preparation |  |
| GET /orders/[id]/transfer | session + store context | orders.release · orders.assign | company + store + order scope | — | /abandoned-carts/[id] /abandoned-carts |  |
| POST /orders/[id]/transfer | session + store context | orders.release · orders.assign | company + store + order scope | order.updateMany, orderClaimHistory.create, orderActivity.create | /abandoned-carts/[id] /abandoned-carts |  |
| GET /orders/[id] | session + store context | orders.navigate | company + store + order scope | — | /abandoned-carts/[id] /abandoned-carts |  |
| PATCH /orders/[id] | session + store context | ops.edit_in_batch · ops.batches · orders.unlock · orders.cancel · orders.assign · orders.change_fee · customer | company + country + store + order scope | order.updateMany, orderChangeRequest.updateMany, orderItem.update… | /abandoned-carts/[id] /abandoned-carts |  |
| POST /orders/ai-intake | session + store context | orders.create · orders.assign · confirmation.work · confirmation.supervise · ai.assist · customers.view_basic | company + country + store | order.create, orderItem.create, customer.update… | /dashboard /orders |  |
| GET /orders/confirmation/no-answer | session + store context | team.monitor | company + store | — | /growth/performance |  |
| GET /orders/confirmation/performance | session + store context | team.monitor | company + store | — | — |  |
| GET /orders/confirmation/team/[userId] | session + store context | team.monitor | company + store | — | /growth/performance |  |
| GET /orders/confirmation/team | session + store context | team.monitor | company + store | — | /growth/performance |  |
| GET /orders/eta | session + store context | — | company + store | — | /abandoned-carts/[id] /abandoned-carts | ✓ |
| GET /orders/follow-ups | session + store context | — | — | — | — | ✓ مسكّر (410) |
| GET /orders/form-options | session + store context | orders.create · orders.assign | company | — | /abandoned-carts/[id] /abandoned-carts |  |
| GET /orders/holders | session + store context | — | company + store | — | /orders |  |
| POST /orders/import/migrate | session + store context | orders.import · orders.migrate | company + country + store | — | /orders |  |
| GET /orders/import | session + store context | orders.create | company + country + store | — | /orders |  |
| POST /orders/import | session + store context | orders.create | company + store | — | /orders |  |
| POST /orders/quote | session + store context | orders.create | company + store | — | — |  |
| GET /orders/shipping/performance | session + store context | reports.view · finance.view · orders.change_status | company + store | — | /dashboard /finance/profit | ✓ العدّ للمتجر، بس قائمة شركات الشحن لكل الشركة (`:46-49`: id · name · code) ← مصدر الـid بـA-126 |
| GET /orders/shipping | session + store context | — | — | — | — | ✓ مسكّر (410) |
| GET /orders/sources | session + store context | — | company + store | — | /orders |  |
| GET /orders/summary | session + store context | — | company + store | — | /orders |  |
| GET /orders | session + store context | confirmation.supervise | company + country + store + order scope | — | /abandoned-carts/[id] /abandoned-carts |  |
| POST /orders | session + store context | orders.create · orders.import · orders.assign | company + country + store | order.create, orderItem.createMany, customer.update… | /abandoned-carts/[id] /abandoned-carts |  |
| POST /palette/today | session + store context | ai.assist | company + store | — | (الهيكل) |  |
| GET /palette | session + store context | confirmation.pull* · users.view* · ai.assist* | company + store | — | (الهيكل) | ✓ |
| POST /palette | session + store context | users.view | company + store | — | (الهيكل) | ✓ |
| GET /payroll/payslip | session + store context | payroll.pay · payroll.view | company + store | — | /admin/users/[id] |  |
| POST /payroll/payslip | session + store context | payroll.pay | company + store | — | /admin/users/[id] |  |
| GET /performance/card | session + store context | team.monitor · payroll.view | company + store | — | /admin/users /growth/performance |  |
| GET /performance/commission-preview | session + store context | payroll.view | company + store | — | /growth/performance |  |
| GET /performance/scorecard | session + store context | team.monitor | company + store | — | /growth/performance |  |
| GET /performance/team | session + store context | team.monitor | company + store | — | /admin/users /growth/performance |  |
| GET /piece-correction/settings | session + store context | orders.real_colours · products.piece_correction | store | — | /products/[id] |  |
| PUT /piece-correction/settings | session + store context | products.piece_correction | company + store | store.update | /products/[id] |  |
| POST /piece-requests/[id]/decide | session + store context | orders.piece_decide | company + store | — | /confirmation/mine /ops/preparation |  |
| GET /piece-requests | session + store context | orders.piece_decide | company + store | — | — |  |
| DELETE /preview | session (through a helper) | — | company | — | /admin/users | ✓ المالك (SUPER_ADMIN نشط) فقط، غيره 404 |
| GET /preview | session (through a helper) | — | company + country + store | — | /admin/users | ✓ المالك (SUPER_ADMIN نشط) فقط، غيره 404 |
| POST /preview | session (through a helper) | — | company | — | /admin/users | ✓ المالك (SUPER_ADMIN نشط) فقط، غيره 404 |
| PATCH /production/[id] | session + store context | production.manage | company + store | productionBatchCost.deleteMany, productionBatchCost.createMany, productionBatch.updateMany… | /manufacturing |  |
| GET /production | session + store context | production.view | company + store + warehouse | — | /inventory/balances /manufacturing |  |
| POST /production | session + store context | production.manage | company + store + warehouse | productionBatch.create, inventoryMovement.create | /inventory/balances /manufacturing |  |
| PUT /products/[id]/fixed-cost | session + store context | products.change_cost | company + store | productFixedCost.deleteMany, productFixedCost.upsert | /products/[id] |  |
| DELETE /products/[id]/images/[imageId] | session + store context | products.upload_images | company + store | productImage.delete, productImage.update, product.update | /products/[id] |  |
| PATCH /products/[id]/images | session + store context | products.upload_images | company + store | productImage.updateMany, productImage.update, product.update | /products/[id] /products |  |
| POST /products/[id]/images | session + store context | products.upload_images | company + store | productImage.updateMany, productImage.create, product.update | /products/[id] /products |  |
| GET /products/[id]/orders | session + store context | products.view | company + store + order scope | — | /products/[id] |  |
| GET /products/[id]/piece-correction | session + store context (through a helper) | products.view · products.piece_correction | company + store | — | /products/[id] |  |
| PUT /products/[id]/piece-correction | session + store context (through a helper) | products.piece_correction | company + store | product.update | /products/[id] |  |
| GET /products/[id]/shape | session + store context (through a helper) | var:key* | company | — | /products/[id] |  |
| PUT /products/[id]/shape | session + store context (through a helper) | var:key* | company | — | /products/[id] |  |
| GET /products/[id]/stock | session + store context | inventory.view | company + store | — | /products/[id] |  |
| GET /products/[id]/variants | session + store context (through a helper) | products.view | company | — | /inventory/balances /inventory/counts |  |
| PUT /products/[id]/variants | session + store context (through a helper) | products.edit · products.change_price | company + store + warehouse | product.update, productVariant.update, productVariant.create… | /inventory/balances /inventory/counts |  |
| DELETE /products/[id] | session + store context | products.delete | company + store | product.delete | /products/[id] /products |  |
| GET /products/[id] | session + store context | products.view | company + store | — | /products/[id] /products |  |
| PATCH /products/[id] | session + store context | products.edit · products.change_price | company + store | product.update | /products/[id] /products |  |
| POST /products/categorise | session + store context | products.edit · categories.manage | company + store | category.create, product.updateMany | /products |  |
| GET /products/grades | session + store context | reports.view | company + store | — | /products/[id] /products |  |
| GET /products/stats | session + store context | — | company + store | — | /products |  |
| GET /products | session + store context | products.create* | company + store | — | /abandoned-carts/[id] /abandoned-carts |  |
| POST /products | session + store context | products.create | company + store | product.create | /abandoned-carts/[id] /abandoned-carts |  |
| PATCH /profile/theme | session | — | — | user.update | /admin/profile | ✓ |
| PATCH /profile/tour | session | — | — | user.update | (الهيكل) | ✓ |
| PATCH /profile | session | — | company | user.update | /admin/profile | ✓ |
| GET /public/landing-pages/[slug]/media/[file] | public | — | company | — | — | ✓ |
| GET /public/landing-pages/[slug]/meta | public | — | company | — | — |  |
| POST /public/landing-pages/[slug]/orders/[orderNumber]/add-product | public | — | company | order.update, orderAddOn.create, landingPage.update… | — |  |
| POST /public/landing-pages/[slug]/orders | public | — | company + country | — | /store/landing-pages/[id]/editor /store |  |
| POST /public/lp-view | public | — | company + store | landingPage.update | /lp/[slug] /lp-cached/[slug] |  |
| GET /public/media/[...parts] | public | — | company | — | /store | ✓ |
| POST /public/orders/[orderNumber]/post-order-offer | public | — | — | — | /store/landing-pages/[id]/editor /store |  |
| GET /public/store-logo/[storeId]/[file] | public | — | company + store | — | — | ✓ |
| POST /public/stores/[store]/cards | public | — | company | — | /s/[store]/p/[sku] |  |
| POST /public/stores/[store]/orders | public | — | company + country + store | — | /s/[store]/checkout /s/[store]/thanks |  |
| POST /public/stores/[store]/products/[sku]/orders | public | — | company + country + store | — | /s/[store]/p/[sku] |  |
| POST /public/stores/[store]/quote | public | — | company + country + store | — | /s/[store]/cart /s/[store]/checkout |  |
| POST /public/stores/[store]/reviews | public | — | company | — | /s/[store]/r/[token] |  |
| GET /public/stores/[store]/search | public | — | company | — | — |  |
| POST /public/stores/[store]/track | public | — | company + store | — | /s/[store]/track |  |
| POST /public/verify-barcode/[id] | public | — | company + store | — | /verify/[id] |  |
| GET /public/verify-product/[publicId]/media/[file] | public | — | company | — | /v/[slug] /verify/p/[publicId] |  |
| POST /public/verify-product/[publicId] | public | — | company | — | /settings/product-barcodes /v/[slug] |  |
| GET /reports/export | session + store context | reports.export | company + store + order scope | — | /orders |  |
| PATCH /reviews/[id] | session + store context | storefront.manage | company | — | /store |  |
| PUT /reviews/mode | session + store context | storefront.manage | company + store | — | /store |  |
| GET /reviews | session + store context | storefront.view | company + store | — | /store |  |
| GET /roles/[id]/default | session | roles.view | company | — | /admin/permissions | ✓ |
| POST /roles/[id]/duplicate | session | roles.create | company | role.create | /admin/permissions | ✓ |
| PUT /roles/[id]/theme | session + store context | roles.edit | company | role.update | /admin/permissions |  |
| DELETE /roles/[id] | session | roles.delete | company | user.updateMany, role.delete | /admin/permissions | ✓ |
| GET /roles/[id] | session | roles.view | company | — | /admin/permissions | ✓ |
| PATCH /roles/[id] | session | roles.edit · roles.edit_system | company | role.updateMany, rolePermission.deleteMany, rolePermission.createMany… | /admin/permissions | ✓ |
| GET /roles | session | roles.view | company | — | /admin/permissions /admin/users/[id] | ✓ |
| POST /roles | session | roles.create | company | role.create | /admin/permissions /admin/users/[id] | ✓ |
| DELETE /settings/ad-accounts/[id] | session + store context | settings.manage | company + store | campaign.updateMany, adAccount.delete | /growth/campaigns /settings/tracking | ✓ GET بيكتب (تحديث حالة الحساب بعد سؤال المنصة) |
| GET /settings/ad-accounts/[id] | session + store context | settings.view | company + store | adAccount.update | /growth/campaigns /settings/tracking | ✓ GET بيكتب (تحديث حالة الحساب بعد سؤال المنصة) |
| PATCH /settings/ad-accounts/[id] | session + store context | settings.manage | company + store | campaign.updateMany, adAccount.update | /growth/campaigns /settings/tracking | ✓ GET بيكتب (تحديث حالة الحساب بعد سؤال المنصة) |
| POST /settings/ad-accounts/manual | session + store context | settings.manage | company + store | adAccount.create | /settings/tracking |  |
| GET /settings/ad-accounts/oauth/[platform]/callback | session + store context | settings.manage | company + store | adAccount.upsert | — | ✓ GET بيكتب (state موقّع ومطابق للسياق) |
| GET /settings/ad-accounts/oauth/[platform]/start | session + store context | settings.manage | company + store | — | /settings/tracking | ✓ GET بيكتب سطر تدقيق |
| GET /settings/ad-accounts | session + store context | settings.view | company + store | — | /settings/tracking |  |
| POST /settings/ad-accounts | session + store context | settings.manage | company + store | adAccount.upsert | /settings/tracking |  |
| GET /settings/agent-commission | session + store context | settings.view | company | — | /settings/commission |  |
| PUT /settings/agent-commission | session + store context | settings.manage | company | — | /settings/commission |  |
| GET /settings/ai/system | session + store context | settings.view | company | — | /settings/ai |  |
| PUT /settings/ai/system | session + store context | settings.manage | company | — | /settings/ai |  |
| POST /settings/ai/test | session | settings.manage | company | — | /settings/ai |  |
| GET /settings/ai | session + store context | settings.view | company | — | /settings/ai |  |
| PATCH /settings/ai | session + store context | settings.manage | company | — | /settings/ai |  |
| PUT /settings/ai | session + store context | settings.manage | company | — | /settings/ai |  |
| GET /settings/authenticity-codes/qr | session + store context | settings.view | company + store | — | /settings/authenticity |  |
| DELETE /settings/authenticity-codes | session + store context | settings.edit | company | authenticityCode.delete | /settings/authenticity /settings/product-barcodes |  |
| GET /settings/authenticity-codes | session + store context | settings.view | company | — | /settings/authenticity /settings/product-barcodes |  |
| POST /settings/authenticity-codes | session + store context | settings.edit | company | authenticityCode.create | /settings/authenticity /settings/product-barcodes |  |
| GET /settings/call-before-decision | session + store context | confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules /control/audit |  |
| PUT /settings/call-before-decision | session + store context | confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules /control/audit |  |
| GET /settings/call-proof | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules /control/audit |  |
| PUT /settings/call-proof | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules /control/audit |  |
| DELETE /settings/channels/[id] | session | settings.edit | company | orderChannel.delete | /settings/channels |  |
| PATCH /settings/channels/[id] | session | settings.edit | company | orderChannel.update | /settings/channels |  |
| GET /settings/channels/performance | session + store context | reports.view | company + store | — | /growth/performance |  |
| GET /settings/channels | session | orders.create · orders.view · settings.view | company | — | /confirmation/mine /growth/performance |  |
| POST /settings/channels | session | settings.edit | company | orderChannel.create | /confirmation/mine /growth/performance |  |
| GET /settings/commission | session + store context | commission.view | company + store | — | /settings/commission |  |
| PATCH /settings/commission | session + store context | commission.manage | company + store | commissionRule.update | /settings/commission |  |
| POST /settings/commission | session + store context | commission.manage | company + store | commissionRule.create | /settings/commission |  |
| GET /settings/confirmation-center/agent-flow | session + store context | confirmation.rules_view · (مفتاح تبديل الوضع) | company + store | — | /confirmation/rules |  |
| PUT /settings/confirmation-center/agent-flow | session + store context | confirmation.rules_view · (مفتاح تبديل الوضع) | company + store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine/ai-suggest | session + store context | users.view · confirmation.rules_edit · ai.assist/assistant | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/analysis/compare | asked by a helper outside the file | — | store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/analysis/heatmap | asked by a helper outside the file | — | store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/check | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/day-table | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine/day-table | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/defaults | session + store context | confirmation.rules_edit · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine/defaults | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine/dry-run | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/experiments | session + store context (through a helper) | confirmation.rules_edit | store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine/experiments | session + store context | confirmation.rules_edit | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/performance | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/switch | session + store context | confirmation.rules_view · (مفتاح تبديل الوضع) | company + store | — | /confirmation/rules |  |
| PUT /settings/confirmation-center/rules-engine/switch | session + store context | confirmation.rules_view · (مفتاح تبديل الوضع) | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine/world | asked by a helper outside the file | — | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/rules-engine | session + store context | confirmation.rules_edit · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| POST /settings/confirmation-center/rules-engine | session + store context | users.view* · confirmation.rules_edit* · confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules |  |
| PUT /settings/confirmation-center/rules-engine | session + store context | users.view* · confirmation.rules_edit* · confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-center/seats | session + store context | users.view · confirmation.rules_edit · confirmation.rules_view | company + store | — | — |  |
| PUT /settings/confirmation-center/seats | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit | company + store | — | — |  |
| GET /settings/confirmation-center | session + store context | users.view · confirmation.rules_edit · confirmation.rules_view · مالك | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| POST /settings/confirmation-center | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit · مالك | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| PUT /settings/confirmation-center | session + store context | users.view · confirmation.rules_view · confirmation.rules_edit · مالك | company + store | — | /confirmation/distribution /confirmation/follow-up |  |
| GET /settings/confirmation-rule/editors | session + store context | users.view · confirmation.rules_view | company + store | — | /confirmation/rules |  |
| GET /settings/confirmation-rule | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules /control/audit |  |
| POST /settings/confirmation-rule | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules /control/audit |  |
| PUT /settings/confirmation-rule | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules /control/audit |  |
| DELETE /settings/conversions/[id] | session | settings.tracking | company | customConversion.delete | /settings/tracking |  |
| PATCH /settings/conversions/[id] | session | settings.tracking | company | customConversion.update | /settings/tracking |  |
| GET /settings/conversions | session | settings.view | company | — | /settings/tracking |  |
| POST /settings/conversions | session | settings.tracking | company | customConversion.create | /settings/tracking |  |
| GET /settings/delivery-fees/places | session + store context | settings.view | company + store | — | /settings/couriers |  |
| GET /settings/delivery-fees | session + store context | settings.view | company + country + store | — | /settings/couriers |  |
| PUT /settings/delivery-fees | session + store context | settings.delivery_fees | company + country | deliveryFee.update, deliveryFee.create | /settings/couriers | ✓ شركة الشحن بالشركة بس (`:98-101`) ← A-126 |
| GET /settings/game-numbers | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| PUT /settings/game-numbers | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| GET /settings/intake-filter | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| PUT /settings/intake-filter | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| POST /settings/integrations/test | session + store context | telegram.connect · whatsapp.manage | — | — | /settings/links |  |
| DELETE /settings/integrations | session + store context | var:info.permission | company | — | /settings/links |  |
| GET /settings/integrations | session + store context | whatsapp.manage | company | — | /settings/links |  |
| PUT /settings/integrations | session + store context | var:info.permission | company | — | /settings/links |  |
| GET /settings/launch-flags | session + store context | settings.view | company | — | — |  |
| PUT /settings/launch-flags | session + store context | settings.edit | company | — | — |  |
| GET /settings/leads-v2 | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| PUT /settings/leads-v2 | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| GET /settings/messages | session + store context | settings.messages | company + store | — | /confirmation/mine /confirmation/winback-list |  |
| PUT /settings/messages | session + store context | settings.messages | company | — | /confirmation/mine /confirmation/winback-list |  |
| GET /settings/no-answer-returns | session + store context | settings.view | company | — | /control/audit |  |
| PUT /settings/no-answer-returns | session + store context | settings.manage | company | — | /control/audit |  |
| GET /settings/no-answer-rounds | session + store context | settings.view | company | — | — |  |
| PUT /settings/no-answer-rounds | session + store context | settings.manage | company | — | — |  |
| GET /settings/pages-link | session (through a helper) | apps.manage* · مالك | company | — | /settings/tracking | ✓ owner(): apps.manage + hasFullAccess |
| PUT /settings/pages-link | session (through a helper) | apps.manage* · مالك | company | app.update, app.create, appInstall.upsert | /settings/tracking | ✓ owner(): apps.manage + hasFullAccess |
| GET /settings/penalty-rules | session + store context | settings.view | company | — | /admin/staff-rules |  |
| PATCH /settings/penalty-rules | session + store context | penalties.rules | company | penaltyRule.update | /admin/staff-rules |  |
| POST /settings/penalty-rules | session + store context | penalties.rules | company + store | penaltyRule.create | /admin/staff-rules |  |
| GET /settings/per-line-settlement | session + store context | settings.view | company | — | /control/audit /finance/rules |  |
| PUT /settings/per-line-settlement | session + store context | settings.manage | company | — | /control/audit /finance/rules |  |
| GET /settings/performance | session + store context | settings.view | company | — | /admin/staff-rules |  |
| PUT /settings/performance | session + store context | team.settings | company | — | /admin/staff-rules |  |
| GET /settings/post-order-offer | session + store context | settings.view | company | — | /settings/system |  |
| PUT /settings/post-order-offer | session + store context | offers.rules | company | — | /settings/system |  |
| POST /settings/product-verify-pages/image | session + store context | settings.edit | company | — | /settings/product-barcodes |  |
| GET /settings/product-verify-pages/qr | session + store context | settings.view | company | — | /settings/product-barcodes |  |
| DELETE /settings/product-verify-pages | session + store context | settings.edit | company | productVerifyPage.delete | /settings/product-barcodes |  |
| GET /settings/product-verify-pages | session + store context | settings.view | company | — | /settings/product-barcodes |  |
| PATCH /settings/product-verify-pages | session + store context | settings.edit | company | productVerifyPageSlug.upsert, productVerifyPageSlug.deleteMany, productVerifyPage.update | /settings/product-barcodes |  |
| POST /settings/product-verify-pages | session + store context | settings.edit | company | productVerifyPage.create | /settings/product-barcodes |  |
| GET /settings/queue-modes | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| PUT /settings/queue-modes | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| GET /settings/queue-priority | session + store context | confirmation.rules_view · confirmation.rules_edit | company + store | — | /confirmation/rules |  |
| PUT /settings/queue-priority | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| GET /settings/store-confirm | session + store context | settings.view · settings.manage | company | — | /confirmation/rules |  |
| PUT /settings/store-confirm | session + store context | settings.manage | company + store | — | /confirmation/rules |  |
| DELETE /settings/system-tokens | session | apps.tokens | company | systemToken.updateMany | /apps/installed |  |
| GET /settings/system-tokens | session | apps.tokens | company | — | /apps/installed |  |
| POST /settings/system-tokens | session | apps.tokens | company + country + store | systemToken.create | /apps/installed |  |
| PUT /settings/tracking-pixels/[id]/capi | session | settings.tracking | company | trackingPixel.update | /settings/tracking |  |
| DELETE /settings/tracking-pixels/[id] | session | settings.tracking | company | trackingPixel.delete | /settings/tracking |  |
| PATCH /settings/tracking-pixels/[id] | session | settings.tracking | company + country + store | trackingPixel.update | /settings/tracking |  |
| GET /settings/tracking-pixels | session | settings.view | company + country | — | /settings/tracking |  |
| POST /settings/tracking-pixels | session | settings.tracking | company + country + store | trackingPixel.create | /settings/tracking |  |
| GET /settings/whatsapp-after-no-answer | session + store context | whatsapp.manage · settings.view | company | — | /settings/links |  |
| PUT /settings/whatsapp-after-no-answer | session + store context | settings.manage | company | — | /settings/links |  |
| GET /settings/whatsapp-countries | session + store context | whatsapp.manage · settings.view | company | — | /settings/links |  |
| PUT /settings/whatsapp-countries | session + store context | settings.manage | company | — | /settings/links |  |
| GET /settings/winback-v2 | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| PUT /settings/winback-v2 | session + store context | confirmation.rules_view · confirmation.rules_edit | company | — | /confirmation/rules |  |
| GET /settings/wrong-number-sources | session + store context | settings.view · settings.manage | company | — | /confirmation/rules |  |
| PUT /settings/wrong-number-sources | session + store context | settings.manage | company | — | /confirmation/rules |  |
| GET /settings | session | settings.view | company | — | /settings/system |  |
| PATCH /settings | session | settings.edit | company | company.update | /settings/system |  |
| GET /shipping-batches/[id]/export | session + store context | ops.batches · customers.view | company + store | — | /ops/batches |  |
| POST /shipping-batches/[id]/out-for-delivery | session + store context | ops.batches · orders.change_status | company + store | — | /ops/batches |  |
| POST /shipping-batches/[id]/tracking | session + store context | ops.ship | company + store | order.updateMany, orderActivity.createMany, auditLog.createMany | /ops/batches |  |
| DELETE /shipping-batches/[id] | session + store context | orders.change_status | company + store | shippingBatch.deleteMany | /ops/batches |  |
| GET /shipping-batches/[id] | session + store context | ops.batches · customers.view · ops.edit_in_batch | company + store | — | /ops/batches |  |
| PATCH /shipping-batches/[id] | session + store context | orders.change_status | company + store | shippingBatch.updateMany, order.updateMany, orderStatusLog.createMany | /ops/batches | ✓ شركة الشحن بالشركة بس (`:263`) ← A-126 |
| GET /shipping-batches | session + store context | ops.batches | company + store + warehouse | — | /ops/batches |  |
| POST /shipping-batches | session + store context | orders.change_status | company + store + warehouse | shippingBatch.create | /ops/batches | ✓ شركة الشحن بالشركة بس (`:102-106`) ← A-126 |
| GET /store-fonts/[store]/[file] | public | — | store | — | — | ✓ |
| POST /store/design/image | session + store context | storefront.manage | company + store | — | /store |  |
| GET /store/design | session + store context | storefront.view | company + store | — | /store/landing-pages/[id]/editor /store/landing-pages |  |
| POST /store/design | session + store context | storefront.publish | company + store | store.update | /store/landing-pages/[id]/editor /store/landing-pages |  |
| PUT /store/design | session + store context | storefront.manage | company + store | store.update | /store/landing-pages/[id]/editor /store/landing-pages |  |
| GET /store/domain | session + store context | storefront.view | company + store | — | /store |  |
| POST /store/domain | session + store context | storefront.domain | company + store | store.update | /store |  |
| PUT /store/domain | session + store context | storefront.domain | company + store | store.update | /store |  |
| GET /store/language | session + store context | storefront.view | company + store | — | /store |  |
| PUT /store/language | session + store context | storefront.manage | company + store | store.update | /store |  |
| GET /store/menus | session + store context | storefront.view | company + store | — | /store |  |
| PUT /store/menus | session + store context | storefront.manage | company + store | storeMenu.upsert | /store |  |
| DELETE /store/pages/[id] | session + store context | storefront.manage | company + store | storePage.delete | /store |  |
| PATCH /store/pages/[id] | session + store context | storefront.manage | company + store | storePage.update | /store |  |
| GET /store/pages | session + store context | storefront.view | company + store | — | /store |  |
| POST /store/pages | session + store context | storefront.manage | company + store | storePage.create | /store |  |
| GET /store/photos | session + store context | storefront.view | company + store | — | /store/landing-pages/[id]/editor /store |  |
| POST /store/preview | session + store context | storefront.view | company + store | — | /store |  |
| DELETE /store/redirects/[id] | session + store context | storefront.manage | company + store | storeRedirect.delete | /store |  |
| PATCH /store/redirects/[id] | session + store context | storefront.manage | company + store | storeRedirect.update | /store |  |
| GET /store/redirects | session + store context | storefront.view | company + store | — | /store |  |
| POST /store/redirects | session + store context | storefront.manage | company + store | storeRedirect.create | /store |  |
| GET /store/search | session + store context | storefront.view | company + store | — | /store |  |
| PUT /store/search | session + store context | storefront.manage | company + store | store.update, category.update | /store |  |
| GET /store/templates | session + store context | storefront.view | company + store | — | /store |  |
| POST /store/templates | session + store context | storefront.manage | company + store | store.update | /store |  |
| GET /store/theme | session + store context | storefront.view | company + store | — | /store |  |
| PATCH /store/theme | session + store context | storefront.manage | company + store | store.update | /store |  |
| POST /store/theme | session + store context | storefront.publish | company + store | store.update | /store |  |
| PUT /store/theme | session + store context | storefront.publish | company + store | store.update | /store |  |
| DELETE /stores/fonts/[id] | session + store context | landing_pages.edit | company + store | storeFont.delete | /store/landing-pages/[id]/editor /store |  |
| PATCH /stores/fonts/[id] | session + store context | landing_pages.edit | company + store | storeFont.updateMany | /store/landing-pages/[id]/editor /store |  |
| GET /stores/fonts | session + store context | landing_pages.edit* | company + store | — | /store/landing-pages/[id]/editor /store |  |
| POST /stores/fonts | session + store context | landing_pages.edit | company + store | storeFont.upsert | /store/landing-pages/[id]/editor /store |  |
| GET /team/penalties | session + store context | penalties.view · penalties.decide | company + store | — | /control/penalties |  |
| POST /team/penalties | session + store context | penalties.decide | company + store | — | /control/penalties |  |
| POST /telegram/messages/[id]/correct | session + store context | telegram.manage | company + store | telegramMessage.updateMany | /growth/telegram/orders |  |
| POST /telegram/messages/[id]/ignore | session + store context | telegram.manage | company + store | telegramMessage.updateMany | /growth/telegram/orders |  |
| POST /telegram/messages/[id]/retry | session + store context | telegram.manage | company + store | — | /growth/telegram/orders |  |
| GET /telegram/messages | session + store context | telegram.view · telegram.manage | company + store | — | /growth/telegram/orders |  |
| POST /telegram/sources/[id]/test | session | telegram.connect | company | — | /settings/links |  |
| DELETE /telegram/sources/[id] | session | telegram.connect | company | telegramSource.delete | /settings/links | ✓ شركة فقط؛ المفتاح للمالك (RV870) |
| PATCH /telegram/sources/[id] | session | telegram.connect | company | telegramSource.update | /settings/links | ✓ شركة فقط؛ المفتاح للمالك (RV870) |
| GET /telegram/sources | session | telegram.view | company | — | /settings/links |  |
| POST /telegram/sources | session + store context | telegram.connect | company + store | telegramSource.create | /settings/links |  |
| GET /telegram/status | session | telegram.view | company | — | /growth/telegram/orders /settings/links |  |
| POST /telegram/upsell-merge | session + store context | telegram.manage | company + store | — | /growth/telegram/orders |  |
| PATCH /telegram/upsell-products/[id] | session + store context | telegram.manage | company + store | telegramUpsellProduct.updateMany | /growth/telegram/orders |  |
| POST /telegram/upsell-products/seed | session + store context | telegram.manage | company + store | telegramUpsellProduct.create | /growth/telegram/orders |  |
| GET /telegram/upsell-products | session + store context | telegram.view | company + store | — | /growth/telegram/orders |  |
| POST /telegram/upsell-products | session + store context | telegram.manage | company + store | telegramUpsellProduct.create | /growth/telegram/orders |  |
| POST /telegram/webhook/setup | session | telegram.connect | company | — | /settings/links |  |
| POST /users/[id]/enrol-code | session + store context | — | company | user.update | /admin/users/[id] | ✓ |
| GET /users/[id]/geo-access | session | geo.manage | company + country + store | — | /admin/users/[id] | ✓ |
| PUT /users/[id]/geo-access | session | geo.manage | company + country + store | — | /admin/users/[id] | ✓ |
| DELETE /users/[id]/permissions/[permission] | session | roles.edit | company | userPermission.delete, user.update | /admin/users/[id] | ✓ |
| GET /users/[id]/permissions | session | users.view | company | — | /admin/users/[id] | ✓ |
| PUT /users/[id]/permissions | session | roles.edit | company | user.updateMany, userPermission.deleteMany, userPermission.createMany | /admin/users/[id] | ✓ |
| GET /users/[id]/profile | session | users.view · payroll.view | company | — | /admin/users/[id] /admin/users | ✓ |
| DELETE /users/[id]/two-factor | session + store context | — | company | user.update, twoFactorRecoveryCode.deleteMany | /admin/users/[id] | ✓ |
| PATCH /users/[id] | session | users.edit · users.delete · users.security · payroll.pay · users.shift | company | user.update, user.delete | /admin/users/[id] /admin/users | ✓ |
| GET /users/grades | session + store context | users.view · team.monitor | company + store | — | /admin/users |  |
| GET /users | session | users.view | company | — | /admin/permissions /admin/profile | ✓ |
| POST /users | session | users.create · geo.manage | company + country + store | user.create | /admin/permissions /admin/profile | ✓ |
| GET /v1/ad-spend | system key | — | company | — | — |  |
| GET /v1/command/snapshot | system key | — | company | — | — |  |
| GET /v1/customers/lookup | system key | — | company + store | — | — |  |
| POST /v1/landing/abandoned-carts/[externalId]/recovered | system key | — | company | — | — |  |
| POST /v1/landing/abandoned-carts | system key | — | company | — | — |  |
| POST /v1/landing/chat/messages | system key | — | company + country + store | — | — |  |
| GET /v1/landing/chat/updates | system key | — | company + country + store | — | — |  |
| GET /v1/landing/geo/[country] | system key | — | company | — | — |  |
| GET /v1/landing/health | system key | — | — | — | — |  |
| POST /v1/landing/orders/[orderNumber]/address | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders/[orderNumber]/cancel | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders/[orderNumber]/confirm | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders/[orderNumber]/follow-up | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders/[orderNumber]/offer | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders/[orderNumber]/post-order-offer | system key | — | company + order scope | — | — |  |
| GET /v1/landing/orders/[orderNumber] | system key | — | company + order scope | — | — |  |
| POST /v1/landing/orders | system key | — | company | — | — |  |
| GET /v1/landing/products/[id] | system key | — | company | — | — |  |
| GET /v1/landing/products | system key | — | company | — | — |  |
| GET /v1/landing/quote | system key | — | company | — | — |  |
| GET /v1/landing/stores | system key | — | — | — | — |  |
| POST /v1/notify | system key | — | company | — | — |  |
| POST /v1/orders/[id]/amend | system key | — | company | — | — |  |
| POST /v1/orders/[id]/cancel | system key | — | company | — | — |  |
| POST /v1/orders/[id]/notes | system key | — | company | orderNote.create, orderActivity.create | — |  |
| GET /v1/orders/[id] | system key | — | company | — | — |  |
| GET /v1/orders/attribution | system key | — | company | — | — |  |
| POST /v1/orders | system key | — | company | — | — |  |
| GET /v1/products | system key | — | company + store | — | — |  |
| GET /views | session | roles.edit | company | — | /confirmation/distribution /orders |  |
| POST /views | session | roles.edit | company | — | /confirmation/distribution /orders |  |
| PUT /views | session | roles.edit | company | — | /confirmation/distribution /orders |  |
| DELETE /webhooks/couriers/[token] | public | — | — | — | — |  |
| GET /webhooks/couriers/[token] | public | — | — | — | — |  |
| PATCH /webhooks/couriers/[token] | public | — | — | — | — |  |
| POST /webhooks/couriers/[token] | public | — | — | — | — |  |
| PUT /webhooks/couriers/[token] | public | — | — | — | — |  |
| POST /webhooks/pages/leads | signature / secret | — | company | — | — |  |
| POST /webhooks/telegram | signature / secret | — | company | — | — |  |
| GET /webhooks/whatsapp | signature / secret | — | — | — | — |  |
| POST /webhooks/whatsapp | signature / secret | — | — | — | — |  |
| POST /whatsapp/bot/sandbox | session | whatsapp.manage | company | — | /growth/whatsapp/inbox /settings/links |  |
| POST /whatsapp/bot/test | session | whatsapp.manage | company | — | /growth/whatsapp/inbox /settings/links |  |
| GET /whatsapp/bot | session | whatsapp.view · whatsapp.manage | company | — | /growth/whatsapp/inbox /settings/links |  |
| PUT /whatsapp/bot | session | whatsapp.manage | company | — | /growth/whatsapp/inbox /settings/links |  |
| POST /whatsapp/connection/reconnect | session | whatsapp.manage | company | whatsAppConnection.update, whatsAppConnection.create | — |  |
| POST /whatsapp/connection/test | session | whatsapp.manage | company | whatsAppConnection.update, whatsAppConnection.create | — |  |
| GET /whatsapp/connection | session | whatsapp.view | company | — | /growth/whatsapp/inbox /settings/geo |  |
| POST /whatsapp/conversations/[id]/assign | session | whatsapp.assign | company | whatsAppConversation.update | /growth/whatsapp/inbox |  |
| POST /whatsapp/conversations/[id]/bot | session | whatsapp.send | company | — | /growth/whatsapp/inbox |  |
| POST /whatsapp/conversations/[id]/media | asked by a helper outside the file | — | — | — | /growth/whatsapp/inbox | الحارس داخل lib/whatsapp/send |
| POST /whatsapp/conversations/[id]/messages | asked by a helper outside the file | — | — | — | /growth/whatsapp/inbox | ✓ الحارس داخل sendOutboundMessage |
| POST /whatsapp/conversations/[id]/reactions | asked by a helper outside the file | — | — | — | /growth/whatsapp/inbox | الحارس داخل lib/whatsapp/send |
| POST /whatsapp/conversations/[id]/read | session | whatsapp.view | company | whatsAppConversation.update | /growth/whatsapp/inbox |  |
| POST /whatsapp/conversations/[id]/template | asked by a helper outside the file | — | — | — | /growth/whatsapp/inbox | الحارس داخل lib/whatsapp/send |
| GET /whatsapp/conversations/[id] | session | whatsapp.view · customers.view_basic · customers.view | company | — | /growth/whatsapp/inbox | ✓ |
| PATCH /whatsapp/conversations/[id] | session | whatsapp.send | company | whatsAppConversation.update | /growth/whatsapp/inbox | ✓ |
| POST /whatsapp/conversations/for-order | session + store context | whatsapp.view | company + country + store + order scope | whatsAppConversation.upsert | /confirmation/mine /confirmation/winback-list |  |
| POST /whatsapp/conversations/start | session + store context | whatsapp.send | company | whatsAppConversation.upsert | /confirmation/mine /confirmation/winback-list |  |
| GET /whatsapp/conversations | session | whatsapp.view · customers.view_basic · customers.view | company + store | — | /growth/whatsapp/inbox |  |
| GET /whatsapp/here | session | whatsapp.view | company | — | /confirmation/mine /confirmation/winback-list |  |
| GET /whatsapp/messages/[id]/media | session | whatsapp.view | company | — | — |  |
| GET /whatsapp/users | session | whatsapp.assign | company | — | /growth/whatsapp/inbox |  |

Handlers by who is asked: session + store context 512 · session 131 · public 37 · system key 29 · asked by a helper outside the file 17 · session + store context (through a helper) 12 · session (through a helper) 8 · signature / secret 4 · device token 1.

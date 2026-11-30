(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,885907,e=>{"use strict";var s=e.i(843476),a=e.i(522016),t=e.i(356866),r=e.i(455863),i=e.i(175379),n=e.i(271645),o=e.i(666528),l=e.i(527311),d=e.i(621432),c=e.i(659544);function p({title:e,line:a,help:r,primary:i,secondary:o,note:l}){let[d,c]=(0,n.useState)(!1),h=(0,n.useId)();return(0,s.jsxs)("header",{className:"mb-4",children:[(0,s.jsxs)("div",{className:"flex flex-col gap-2 md:flex-row md:items-start md:justify-between",children:[(0,s.jsxs)("div",{className:"min-w-0",children:[(0,s.jsxs)("div",{className:"flex items-center gap-1.5",children:[(0,s.jsx)("h1",{className:"text-lg font-bold text-[var(--sys-heading)]",children:e}),r&&(0,s.jsxs)("button",{type:"button",onClick:()=>c(e=>!e),"aria-expanded":d,"aria-controls":h,className:"tap-safe -m-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)]",children:[(0,s.jsx)(t.RiInformationLine,{className:"h-4 w-4"}),(0,s.jsx)("span",{className:"sr-only",children:d?"أخفِ الشرح":"اشرح لي هذه الشاشة"})]})]}),(0,s.jsx)("p",{className:"mt-0.5 max-w-2xl text-note text-[var(--sys-muted-foreground)]",children:a})]}),(0,s.jsxs)("div",{className:"flex min-w-0 flex-wrap items-center gap-2",children:[l,o,i]})]}),d&&r&&(0,s.jsx)("div",{id:h,className:"mt-3 space-y-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:r})]})}var h=e.i(888840),x=e.i(41931),m=e.i(62845);function f(e,s){return(0,d.publicAddress)(s,{kind:"store",slug:e.slug,domain:e.domain,domainVerifiedAt:e.domainVerifiedAt})}function u(){let e=(0,h.useToast)(),[a,i]=(0,n.useState)(null),[l,d]=(0,n.useState)(!1),[u,b]=(0,n.useState)(null),[y,v]=(0,n.useState)(null),w=(0,o.useConfirm)(),j=(0,n.useCallback)(async()=>{try{let e=await (0,x.apiJson)("/api/growth/stores");i(e.stores||[]),d(!1)}catch{i(e=>e??[]),d(!0)}},[]);(0,m.useLiveRefresh)(j);let N=a?.find(e=>e.current)??null;async function k(s,a){b(s.id);try{await (0,x.apiJson)(`/api/geo/stores/${s.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(a)})}catch(a){e.failed(`${s.name}: ${a instanceof Error?a.message:"تعذر الحفظ"}`)}finally{await j(),b(null)}}async function S(s,a){b(s.id);try{await (0,x.apiJson)("/api/growth/storefronts",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({storeId:s.id,landingPageId:a})})}catch(a){e.failed(`${s.name}: ${a instanceof Error?a.message:"تعذر الحفظ"}`)}finally{await j(),b(null)}}async function C(e){(!e.live||await w({title:`إغلاق متجر \xab${e.name}\xbb؟`,body:"الرابط سيتوقف عن العمل فوراً. أي إعلان يشير إليه سيصل إلى صفحة مغلقة.",confirmLabel:"أغلقه",cancelLabel:"إلغاء",tone:"danger"}))&&await k(e,{storefrontEnabled:!e.live})}async function L(e){await w({title:`تحويل \xab${e.name}\xbb لمتعدد المنتجات؟`,body:"رابط المتجر سيعرض الكتالوج بدل صفحة هبوط واحدة. انقل إعلاناتك إلى /lp/<slug> أولاً — وإلا وصل الزبون إلى واجهة مختلفة عما رآه بالإعلان.",confirmLabel:"حوّله لمتعدد المنتجات",cancelLabel:"إلغاء"})&&await k(e,{type:"MULTI_PRODUCT"})}async function T(s,a){if(!s.current)try{let a=await fetch("/api/context",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({countryId:s.countryId,storeId:s.id})});if(!a.ok){let s=await a.json().catch(()=>({}));e.failed(s.error||"تعذّر التبديل إلى هذا المتجر");return}}catch{e.failed("تعذّر التبديل إلى هذا المتجر");return}window.location.href=a}async function R(e){let{url:s}=f(e,window.location.origin);try{await navigator.clipboard.writeText(s),v(e.id),setTimeout(()=>v(null),1800)}catch{}}return(0,s.jsxs)("div",{className:"space-y-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"المتجر",line:"كل متاجر الشركة — بطاقة لكل متجر: الفتح والرابط والقالب والمعروض وصحة المتجر.",primary:N?(0,s.jsx)("a",{href:(0,r.storeTabHref)("front"),children:(0,s.jsxs)(c.Button,{size:"sm",children:[(0,s.jsx)(t.RiEqualizer2Line,{className:"h-4 w-4"})," أدِر «",N.name,"»"]})}):null,help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"إدارة متجر تفتح ثلاثة تبويبات: «الواجهة» شكله وصفحته الرئيسية، «المحتوى» كلامه وقوائمه وبحثه ولغته، و«العنوان» رابطه ومساراته القديمة."}),(0,s.jsx)("p",{children:"«أدِر» من بطاقةِ متجرٍ آخر يبدّل متجرك الحالي إليه في الطريق — فلا شاشةَ تطلب منك التبديل يدوياً ثمّ العودة."})]})}),l&&(0,s.jsx)("p",{className:"rounded-lg bg-[var(--sys-destructive-soft)] px-3 py-2 text-xs font-medium text-[var(--sys-destructive)]",role:"alert",children:"تعذّر تحميل المتاجر — أعد تحميل الصفحة."}),null===a?(0,s.jsx)("div",{className:"flex h-40 items-center justify-center text-[var(--sys-muted-foreground)]",children:(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})}):0!==a.length||l?(0,s.jsx)("div",{className:"grid gap-3 lg:grid-cols-2",children:a.map(e=>(0,s.jsx)(g,{shop:e,busy:u===e.id,copied:y===e.id,onToggle:()=>void C(e),onCopy:()=>void R(e),onOpen:s=>void T(e,s),onSave:s=>void k(e,s),onConvert:()=>void L(e),onPick:s=>void S(e,s)},e.id))}):(0,s.jsxs)("div",{className:"rounded-lg border border-dashed border-[var(--sys-border-strong)] p-8 text-center",children:[(0,s.jsx)(t.RiStore2Line,{className:"mx-auto h-6 w-6 text-[var(--sys-border-strong)]"}),(0,s.jsx)("p",{className:"mt-2 text-sm font-semibold text-[var(--sys-foreground)]",children:"لا متاجر بعد"}),(0,s.jsx)("p",{className:"mt-1 text-xs text-[var(--sys-muted-foreground)]",children:"أنشئ متجراً من «البلدان والمتاجر»، ثم ارجع إلى هنا لإدارته."})]})]})}function g({shop:e,busy:a,copied:i,onToggle:n,onCopy:o,onOpen:d,onSave:c,onConvert:p,onPick:h}){var x,m;let u=f(e,window.location.origin).url,[v,w]=b(e.tagline),[j,N]=b(e.about),k=(v??"")!==(e.tagline??"")||(j??"")!==(e.about??""),S=(x=e.shownProducts,m=e.hiddenPublishedPages,x>0?{switched:!0,text:`الكتالوج: منتجات صفحات الهبوط (${x})`,action:null}:m>0?{switched:!1,text:`لسا على الكتالوج القديم — ${m} صفحة منشورة مخفية`,action:"اعرضها كلها بضغطة"}:{switched:!1,text:"لسا على الكتالوج القديم — ولا صفحة منشورة بعد",action:"انشر صفحة أول"}),C=[{ok:e.health.hasLogo,label:"الشعار"},{ok:e.health.policyPages,label:"صفحات السياسات"},{ok:!e.domain||e.health.domainOk,label:e.domain?"التحقق من النطاق":"بلا نطاق خاص"},{ok:e.health.hasShownProduct,label:"منتج معروض واحد على الأقل"}];return(0,s.jsxs)("div",{className:`rounded-lg border bg-[var(--sys-card)] p-3 ${e.live?"border-[var(--sys-success-soft)]":"border-[var(--sys-border)]"}`,children:[(0,s.jsxs)("div",{className:"flex items-start justify-between gap-2",children:[(0,s.jsxs)("div",{className:"flex min-w-0 items-start gap-2.5",children:[e.logo?(0,s.jsx)("img",{src:e.logo,alt:"",className:"h-9 w-9 shrink-0 rounded-lg object-cover"}):(0,s.jsx)("span",{className:"flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--sys-surface-strong)]",children:(0,s.jsx)(t.RiStore2Line,{className:"h-4 w-4 text-[var(--sys-muted)]"})}),(0,s.jsxs)("div",{className:"min-w-0",children:[(0,s.jsx)("p",{className:"truncate text-sm font-bold text-[var(--sys-heading)]",children:e.name}),(0,s.jsxs)("p",{className:"mt-0.5 flex flex-wrap items-center gap-1 text-xs text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)("span",{className:`rounded-lg px-1.5 py-0.5 font-semibold ${e.live?"bg-[var(--sys-success-soft)] text-[var(--sys-success)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:e.live?"مفتوح":"مغلق"}),(0,s.jsx)("span",{className:"rounded-lg bg-[var(--sys-surface-strong)] px-1.5 py-0.5",children:l.STORE_TYPE_LABEL[e.type]}),e.template&&(0,s.jsx)("span",{children:e.template}),e.domain&&(0,s.jsx)("span",{children:e.domain})]})]})]}),(0,s.jsx)("button",{type:"button",onClick:n,disabled:a,role:"switch","aria-checked":e.live,"aria-label":e.live?`متجر ${e.name} مفتوح`:`متجر ${e.name} مغلق`,className:`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${e.live?"bg-[var(--sys-success)]":"bg-[var(--sys-border-strong)]"}`,children:(0,s.jsx)("span",{className:`absolute top-0.5 h-5 w-5 rounded-full bg-[var(--sys-card)] shadow transition-all ${e.live?"start-0.5":"start-[1.375rem]"}`})})]}),(0,s.jsxs)("div",{className:"mt-2.5 space-y-2 rounded-lg bg-[var(--sys-surface)] p-2.5",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",children:"سطر تعريفي"}),(0,s.jsx)("input",{value:v??"",onChange:e=>w(e.target.value),placeholder:"منتجات العناية الأصلية",disabled:a,className:"h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs text-[var(--sys-heading)]"})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",children:"نبذة عن المتجر"}),(0,s.jsx)("textarea",{rows:2,value:j??"",onChange:e=>N(e.target.value),placeholder:"نوصّل لكل المحافظات، والدفع عند الاستلام.",disabled:a,className:"w-full min-w-0 resize-y rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 py-1.5 text-xs outline-none focus:border-[var(--sys-primary)]"})]}),k&&(0,s.jsxs)("button",{type:"button",disabled:a,onClick:()=>c({tagline:(v??"").trim()||null,about:(j??"").trim()||null}),className:"tap-safe inline-flex items-center gap-1 rounded-lg bg-[var(--sys-primary)] px-2.5 py-1 text-xs font-bold text-[var(--sys-primary-foreground)] hover:bg-[var(--sys-primary)]/90 disabled:opacity-50",children:[(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4"})," احفظ الوصف"]})]}),(0,s.jsxs)("div",{className:"mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--sys-surface-strong)] pt-2.5",children:[(0,s.jsx)(y,{label:"منتجات معروضة",value:e.shownProducts}),(0,s.jsx)(y,{label:"صفحات منشورة مخفية",value:e.hiddenPublishedPages})]}),S.switched?(0,s.jsxs)("p",{className:"mt-2 flex items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-success)]"}),S.text]}):(0,s.jsxs)("div",{className:"mt-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--sys-foreground)]",children:[(0,s.jsxs)("span",{className:"flex items-center gap-1.5 font-semibold",children:[(0,s.jsx)(t.RiInformationLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-muted)]"}),S.text]}),S.action&&(0,s.jsx)("button",{type:"button",onClick:()=>d("/store/landing-pages"),disabled:a,className:"tap-safe mt-1.5 flex items-center gap-1 font-bold text-[var(--sys-primary)] underline disabled:opacity-50",children:S.action})]}),(0,s.jsx)("ul",{className:"mt-2 space-y-1",children:C.map(e=>(0,s.jsxs)("li",{className:"flex items-center gap-1.5 text-xs",children:[e.ok?(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-success)]"}):(0,s.jsx)(t.RiAlertLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-warning)]"}),(0,s.jsx)("span",{className:e.ok?"text-[var(--sys-muted-foreground)]":"font-semibold text-[var(--sys-warning)]",children:e.label})]},e.label))}),"SINGLE_PRODUCT"===e.type&&(0,s.jsxs)("div",{className:"mt-2 rounded-lg border border-[var(--sys-warning)]/50 bg-[var(--sys-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--sys-warning)]",children:["رابط المتجر بيفتح صفحة هبوط وحدة — الكتالوج لا يظهر هنا.",(0,s.jsxs)("button",{type:"button",onClick:p,disabled:a,className:"tap-safe mt-1.5 flex items-center gap-1 font-bold underline disabled:opacity-50",children:[(0,s.jsx)(t.RiEqualizer2Line,{className:"h-4 w-4"})," حوّله لمتعدد المنتجات"]})]}),"SINGLE_PRODUCT"===e.type&&(0,s.jsxs)("div",{className:"mt-2 rounded-lg bg-[var(--sys-surface)] p-2.5",children:[(0,s.jsx)("label",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",htmlFor:`front-${e.id}`,children:"صفحة الواجهة"}),0===e.pages.length?(0,s.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"لا صفحاتِ هبوطٍ في هذا المتجر بعد."}):(0,s.jsxs)("select",{id:`front-${e.id}`,value:e.frontPage?.id??"",disabled:a,onChange:e=>h(e.target.value||null),className:"h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs text-[var(--sys-heading)]",children:[(0,s.jsx)("option",{value:"",children:"— لم تُختر بعد —"}),e.pages.map(e=>(0,s.jsxs)("option",{value:e.id,children:[e.name,e.product?` — ${e.product.name}`:"",e.product?"":" (بلا منتج)",e.isPublished?"":" (غير منشورة)",e.domain?" (لها نطاق خاص)":""]},e.id))]})]}),(0,s.jsxs)("div",{className:"mt-2.5 flex flex-wrap items-center gap-1.5",children:[(0,s.jsxs)("button",{type:"button",onClick:()=>d((0,r.storeTabHref)("front")),className:"tap-safe inline-flex items-center gap-1 rounded-lg bg-[var(--sys-primary)] px-2.5 py-1 text-xs font-bold text-[var(--sys-primary-foreground)] hover:bg-[var(--sys-primary)]/90",children:[(0,s.jsx)(t.RiEqualizer2Line,{className:"h-4 w-4"})," أدِر هالمتجر"]}),(0,s.jsxs)("a",{href:u,target:"_blank",rel:"noopener noreferrer",className:"flex items-center gap-1 rounded-lg border border-[var(--sys-border)] px-2 py-1 text-xs font-semibold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,s.jsx)(t.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," افتح المتجر"]}),(0,s.jsxs)("button",{type:"button",onClick:o,className:"min-h-11 md:min-h-0 inline-flex items-center gap-1 rounded-lg border border-[var(--sys-border)] px-2 py-1 text-xs font-semibold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[i?(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):(0,s.jsx)(t.RiLinksLine,{className:"h-4 w-4"}),i?"نُسخ":"انسخ الرابط"]})]}),!e.current&&(0,s.jsxs)("p",{className:"mt-1 flex items-center gap-1 text-xs text-[var(--sys-muted)]",children:[(0,s.jsx)(t.RiInformationLine,{className:"h-4 w-4 shrink-0"})," الإدارة تبدّل متجرك الحالي إلى «",e.name,"»."]}),(0,s.jsxs)("div",{className:"mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--sys-surface-strong)] pt-2 text-xs",children:[(0,s.jsx)("span",{className:"text-[var(--sys-muted)]",children:"مظهر المتجر:"}),(0,s.jsx)("button",{type:"button",onClick:()=>d((0,r.storeTabHref)("front","home")),className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"الصفحة الرئيسية"}),(0,s.jsx)("button",{type:"button",onClick:()=>d((0,r.storeTabHref)("front","look")),className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"القالب والألوان"}),(0,s.jsx)("a",{href:`/settings/geo?store=${e.id}`,className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"الشعار والأيقونة"}),!e.logo&&(0,s.jsx)("span",{className:"text-[var(--sys-warning)]",children:"لا شعار بعد"})]}),(0,s.jsx)("p",{className:"mt-1.5 truncate font-mono text-xs text-[var(--sys-muted)]",dir:"ltr",title:u,children:u})]})}function b(e){let[s,a]=(0,n.useState)(e??"");return(0,n.useEffect)(()=>{a(e??"")},[e]),[s,a]}function y({label:e,value:a}){return(0,s.jsxs)("div",{children:[(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:e}),(0,s.jsx)("p",{className:"text-xs font-bold tabular-nums text-[var(--sys-heading)]",dir:"ltr",children:(0,i.plainNumber)(a,0)})]})}async function v(e){if(0===e.length)return[];let s=new FormData;e.slice(0,5).forEach(e=>s.append("files",e));let a=await (0,x.apiFetch)("/api/store/design/image",{method:"POST",body:s}),t=await a.json().catch(()=>({}));if(!a.ok)throw Error(t.error||"تعذّر رفع الصور");return(t.urls??[]).filter(e=>"string"==typeof e)}var w=e.i(372161);function j({undo:e,redo:a,canUndo:r,canRedo:i,className:n=""}){return(0,s.jsxs)("div",{className:`flex rounded-lg border border-[var(--sys-border)] p-0.5 ${n}`,children:[(0,s.jsx)("button",{type:"button","aria-label":"تراجع",onClick:e,disabled:!r,title:"تراجع — Ctrl+Z",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 cursor-pointer rounded-md p-1.5 text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)] disabled:cursor-default disabled:opacity-30",children:(0,s.jsx)(t.RiArrowGoBackLine,{className:"icon-mirror h-4 w-4"})}),(0,s.jsx)("button",{type:"button","aria-label":"إعادة",onClick:a,disabled:!i,title:"إعادة — Ctrl+Shift+Z",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 cursor-pointer rounded-md p-1.5 text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)] disabled:cursor-default disabled:opacity-30",children:(0,s.jsx)(t.RiArrowGoForwardLine,{className:"icon-mirror h-4 w-4"})})]})}var N=e.i(993376);function k(){let e=(0,o.useConfirm)(),[a,r]=(0,n.useState)(null),l=(0,N.useHistory)([]),d=l.value,h=l.set;(0,N.useUndoKeys)(l);let[f,u]=(0,n.useState)(!0),[g,b]=(0,n.useState)(!1),[y,k]=(0,n.useState)(null),S=(0,n.useCallback)(async()=>{u(!0);try{let e=await (0,x.apiJson)("/api/store/design");r(e),l.reset(e.draft)}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{u(!1)}},[l.reset]);async function C(){b(!0),k(null);try{let e=await (0,x.apiJson)("/api/store/design",{method:"PUT",body:JSON.stringify({sections:d})});r(e),k({ok:!0,text:"حُفظت المسوّدة — لم يتغيّر شيء عند الزبون بعد"})}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{b(!1)}}async function L(){if(await e({title:"نشر الصفحة الرئيسية؟",body:0===d.length?"المسوّدة فارغة — النشر سيعيد الواجهة إلى قائمة المنتجات العادية.":"ما تراه الآن سيصبح ما يراه كل زبون يفتح متجرك. المسوّدة المحفوظة هي ما سيُنشر.",confirmLabel:"انشر"})){b(!0),k(null);try{await (0,x.apiJson)("/api/store/design",{method:"PUT",body:JSON.stringify({sections:d})});let e=await (0,x.apiJson)("/api/store/design",{method:"POST"});r(e),k({ok:!0,text:"نُشرت — هذا ما يراه الزبون الآن"})}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر النشر"})}finally{b(!1)}}}(0,m.useLiveRefresh)(S);let T=(0,n.useCallback)(async e=>{try{return await v(Array.from(e))}catch(e){return k({ok:!1,text:e instanceof Error?e.message:"تعذّر رفع الصور"}),[]}},[]);return f||!a?(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,s.jsxs)("div",{className:"pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"الصفحة الرئيسية",line:a.publishedAt?`آخر نشر: ${(0,i.arDateTime)(a.publishedAt)}${a.hasUnpublished?" · فيها تغييرات غير منشورة":""}`:a.store.singleProduct&&a.store.landingPageId?"لم تُنشر بعد — عنوان متجرك يعرض صفحة الواجهة المختارة.":"لم تُنشر بعد — متجرك يعرض قائمة المنتجات العادية.",note:y&&(0,s.jsxs)("span",{className:`text-xs ${y.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[y.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),y.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:g,onClick:()=>void L(),children:[(0,s.jsx)(t.RiRocketLine,{className:"h-4 w-4"})," نشر"]}),secondary:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)(j,{undo:l.undo,redo:l.redo,canUndo:l.canUndo,canRedo:l.canRedo}),(0,s.jsx)("a",{href:`/s/${a.store.slug}`,target:"_blank",rel:"noopener noreferrer",children:(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",children:[(0,s.jsx)(t.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," المنشورة"]})}),(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",disabled:g,onClick:()=>void C(),children:[g?(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,s.jsx)(t.RiSaveLine,{className:"h-4 w-4"})," حفظ"]})]}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"الحفظ والمعاينة والنشر ثلاثة أفعال منفصلة: ما تراه هنا هو المعاينة، و«حفظ» يكتب المسوّدة، و«نشر» وحده هو ما يصل الزبون."}),(0,s.jsx)("p",{children:a.store.singleProduct&&a.store.landingPageId?"عنوان متجرك يعرض صفحة الواجهة المختارة الآن — والنشر يجعله يعرض هذه الصفحة بدلاً منها.":"قبل أول نشر، متجرك يعرض قائمة المنتجات العادية."}),(0,s.jsx)("p",{children:"الألوان والخطوط والترويسة تُضبط في «القالب والألوان» — نفس التبويب، البطاقة المجاورة."}),(0,s.jsx)("p",{children:"وخطوة للخلف بـCtrl+Z، وللأمام بـCtrl+Shift+Z — أو من الزرّين فوق."})]})}),!a.store.storefrontEnabled&&(0,s.jsx)("p",{className:"mb-3 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 px-3 py-2 text-xs text-[var(--sys-warning)]",children:"واجهة هذا المتجر مطفأة — انشر ما شئت، لن يراه أحد حتى تُشغّلها من «البلدان والمتاجر»."}),(0,s.jsx)("div",{className:"rounded-lg border border-[var(--sys-border)]",children:(0,s.jsx)(w.BlockBuilder,{theme:a.theme,sections:d,onSections:h,onTheme:()=>{},onUpload:T,product:null,store:{name:a.store.name,logo:a.store.logo,phone:a.store.supportPhone},currency:a.store.currency,offers:[]})})]})}var S=e.i(493903),C=e.i(699439),L=e.i(491460),T=e.i(125170),R=e.i(394119);function z(e){let s="",a=0,t=e.length;for(;a<t;){let r=e[a];if('"'===r||"'"===r){let i=a+1;for(;i<t;){if("\\"===e[i]){i+=2;continue}if(e[i]===r){i++;break}i++}s+=e.slice(a,i),a=i;continue}if("u"===r&&e.startsWith("url(",a)){let t=e.indexOf(")",a);if(-1!==t){s+=e.slice(a,t+1),a=t+1;continue}}if("/"===r&&"*"===e[a+1]){let r=e.indexOf("*/",a+2);a=-1===r?t:r+2,s&&!/\s$/.test(s)&&(s+=" ");continue}if(" "===r||"	"===r||"\n"===r||"\r"===r||"\f"===r){let r=a;for(;r<t&&/[ \t\n\r\f]/.test(e[r]);)r++;s&&!/\s$/.test(s)&&(s+=" "),a=r;continue}s+=r,a++}return s.trim()}let E=["lp-root","lp-section","lp-hero","lp-h2","lp-sub","lp-cta","lp-trust","lp-catalog","lp-catalog-cats","lp-catalog-card","lp-catalog-media","lp-catalog-noimg","lp-catalog-body","lp-catalog-name","lp-catalog-price","lp-catalog-tag","lp-catalog-cat","lp-catalog-sm","lp-catalog-lg","lp-faq-item","lp-form-section","lp-footer","lp-footer-phone","lp-quiz-options","lp-quiz-option","lp-timeline","lp-timeline-what","lp-timeline-when","lp-offers","lp-offer","lp-offer-best","lp-offer-name","lp-offer-tag","lp-offer-qty","lp-offer-price","lp-offer-unit","lp-form-compact","lp-half","lp-radios","lp-radios-title","lp-radio","lp-after-banner","lp-xsell-items","lp-xsell-thumb","lp-upsell","lp-upsell-note","lp-upsell-yes"];function O(e,s){let a=e.match(/\blp-[a-z0-9-]+/g);return!!a&&!a.some(e=>s.includes(e))}var A=e.i(577750);let I=[0,1,2],$=`
/* ────────────────────────────────────────────────────────────────────
   THE FIVE FIRST SCREENS — one rule each, and that is the point.

   \xabLAYOUT_SLOTS.hero\xbb named five of these and the shop drew none: no
   \xab[data-hero-slot]\xbb existed, because nothing set the attribute. The
   gallery drew five miniatures of its own, so the promise was visible
   and the delivery was not. \xabStoreHero.tsx\xbb sets the attribute; these
   are what it means. A variant with no rule below is a variant the
   guard refuses — see \xablayout-variants.test.ts\xbb.
   ──────────────────────────────────────────────────────────────────── */
.sf-hx {
  display: grid;
  gap: 12px;
  padding: 20px 20px 4px;
  max-width: 1100px;
  margin: 0 auto;
  width: 100%;
}
.sf-hx a, .sf-hx > span { color: inherit; text-decoration: none; min-height: 44px; }
.sf-hx-img {
  display: block;
  position: relative;
  /* 4:3 and NOT a square. Measured at 390: a full-width square put the
     first product's price at 600px of an 844px screen, so the one thing
     the hero exists to show — something to buy, priced, in the first
     screen — fell below the fold. The hero was losing the argument it
     was built to win. */
  aspect-ratio: 4 / 3;
  max-height: 46vh;
  border-radius: calc(var(--store-radius) * .8);
  background: var(--store-surface);
  overflow: hidden;
}
.sf-hx-img img { width: 100%; height: 100%; object-fit: cover; display: block; }
/* The shop-wide answer to \xabno photograph yet\xbb: the initial, never a grey
   square. Same rule the card and the catalogue block already use. */
.sf-hx-img:not(:has(img))::after {
  content: attr(data-letter);
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 2rem;
  font-weight: 800;
  color: color-mix(in srgb, var(--store-accent) 55%, transparent);
}
.sf-hx-name { display: block; font-size: 16px; font-weight: 700; line-height: 1.5; }
.sf-hx-price { display: block; font-size: 15px; color: var(--store-accent); font-weight: 800; }

/* productFirst — the goods, big, before anything else. */
.sf-hx[data-hero-slot='productFirst'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.sf-hx[data-hero-slot='productFirst'] .sf-hx-feature:first-child { grid-column: 1 / -1; }
.sf-hx[data-hero-slot='productFirst'] .sf-hx-feature:first-child .sf-hx-img { aspect-ratio: 16 / 9; }

/* offerStrip — the cheapest \xabمن\xbb prices, as a strip, scrolled by hand. */
.sf-hx[data-hero-slot='offerStrip'] {
  grid-auto-flow: column;
  grid-auto-columns: minmax(44%, 1fr);
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  padding-bottom: 12px;
}
.sf-hx[data-hero-slot='offerStrip'] .sf-hx-offer {
  scroll-snap-align: start;
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  padding: 14px;
  background: color-mix(in srgb, var(--store-accent) 7%, var(--store-card));
}

/* categoryTiles — the ways in, for a shopper who knows the kind. */
.sf-hx[data-hero-slot='categoryTiles'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.sf-hx[data-hero-slot='categoryTiles'] .sf-hx-tile {
  display: grid;
  place-items: center;
  padding: 18px 10px;
  border: 1px solid var(--store-border);
  border-radius: var(--store-radius);
  background: var(--store-surface);
  text-align: center;
}

/* editorial — the shop's own sentence, set like one, with a way forward. */
.sf-hx[data-hero-slot='editorial'] { grid-template-columns: 1fr; align-items: center; }
.sf-hx[data-hero-slot='editorial'] .sf-hx-say { display: grid; gap: 10px; }
.sf-hx[data-hero-slot='editorial'] strong {
  font-size: clamp(24px, 5vw, 38px);
  font-weight: var(--store-heading-weight);
  line-height: 1.3;
}
.sf-hx[data-hero-slot='editorial'] em { font-style: normal; font-size: 16px; color: var(--store-muted); line-height: 1.8; }
.sf-hx[data-hero-slot='editorial'] .sf-hx-go {
  justify-self: start;
  display: inline-grid;
  place-items: center;
  padding: 0 22px;
  min-height: 44px;
  border-radius: 999px;
  background: var(--store-accent);
  color: var(--store-accent-text, #fff);
  font-weight: 800;
}

/* slider — three, side by side, scrolled by hand. Nothing moves on its
   own: the motion rule the template contract already enforces. */
.sf-hx[data-hero-slot='slider'] {
  grid-auto-flow: column;
  grid-auto-columns: 78%;
  overflow-x: auto;
  scroll-snap-type: x mandatory;
  padding-bottom: 12px;
}
.sf-hx[data-hero-slot='slider'] .sf-hx-slide { scroll-snap-align: center; }

@media (min-width: 720px) {
  .sf-hx[data-hero-slot='productFirst'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .sf-hx[data-hero-slot='productFirst'] .sf-hx-feature:first-child { grid-column: auto; }
  .sf-hx[data-hero-slot='categoryTiles'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .sf-hx[data-hero-slot='editorial'] { grid-template-columns: 1.1fr .9fr; }
  .sf-hx[data-hero-slot='offerStrip'] { grid-auto-columns: minmax(0, 1fr); overflow: visible; }
  .sf-hx[data-hero-slot='slider'] { grid-auto-columns: minmax(0, 1fr); overflow: visible; }
}


/* The gallery's miniature is the SAME markup at preview scale — which is
   how a hero that does not exist here can no longer be promised there. */
.sf-hx[data-mini] { padding: 8px 8px 2px; gap: 5px; max-width: none; }
.sf-hx[data-mini] .sf-hx-name { font-size: 8px; font-weight: 700; }
.sf-hx[data-mini] .sf-hx-price { font-size: 8px; }
.sf-hx[data-mini] .sf-hx-img::after { font-size: .7rem; }
.sf-hx[data-mini] strong { font-size: 11px; }
.sf-hx[data-mini] em { font-size: 8px; }
.sf-hx[data-mini] a, .sf-hx[data-mini] > span { min-height: 0; }
.sf-hx[data-mini] .sf-hx-go { min-height: 0; padding: 3px 9px; font-size: 8px; }
.sf-hx[data-mini] .sf-hx-offer, .sf-hx[data-mini] .sf-hx-tile { padding: 6px; }
`,P=`
.sf-root { min-height: 100vh; display: flex; flex-direction: column; }
.sf-root main { flex: 1; }

/* ── header ── */
.sf-header {
  /* Both from the store's template (storeThemeVars), with the derived
     palette as the fallback — a shop that set neither looks as it always
     did, and no colour or height is written here as a literal. */
  background: color-mix(in srgb, var(--store-header-bg, var(--store-card)) 82%, transparent);
  /* THE PAGE MOVES UNDER IT. A flat opaque bar with a hairline is a
     browser chrome; a shop's header should feel like glass over the
     goods. Falls back to the solid colour where backdrop-filter is not
     supported, which is what the rule above already paints. */
  backdrop-filter: saturate(160%) blur(14px);
  -webkit-backdrop-filter: saturate(160%) blur(14px);
  border-bottom: 1px solid color-mix(in srgb, var(--store-border) 70%, transparent);
  z-index: 20;
}
/* Sticky is a setting, so it is a class the shell adds, not a rule that
   always applies. */
.sf-header-sticky {
  position: sticky;
  top: 0;
}
.sf-header-inner {
  max-width: 1100px;
  margin: 0 auto;
  /* The seller's header height, less the padding the content needs. */
  min-height: var(--store-header-h, 72px);
  padding: 12px 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 16px;
}
.sf-header-menu {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 4px 18px;
  margin-inline-start: auto;
}
.sf-header-menu a {
  color: var(--store-text);
  font-size: 14px;
  text-decoration: none;
  white-space: nowrap;
}
.sf-header-menu a:hover { color: var(--store-accent); }
.sf-footer-links {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 4px 16px;
  margin-bottom: 10px;
}
.sf-footer-links a {
  color: var(--store-muted);
  font-size: 13px;
  text-decoration: none;
}
.sf-footer-links a:hover { color: var(--store-accent); }
/* A page of the shop's own words: measured for reading, not for selling. */
.sf-page {
  max-width: 680px;
  margin: 0 auto;
  padding: 28px 20px 48px;
}
.sf-page h1 {
  font-size: 26px;
  line-height: 1.35;
  font-weight: var(--store-heading-weight, 800);
  color: var(--store-text);
  margin-bottom: 18px;
}
.sf-page p {
  color: var(--store-text);
  font-size: 15px;
  line-height: 1.9;
  margin-bottom: 14px;
  white-space: pre-line;
}
.sf-brand {
  display: flex;
  align-items: center;
  gap: 10px;
  text-decoration: none;
  color: inherit;
  min-width: 0;
}
.sf-logo { height: 38px; width: auto; max-width: 140px; object-fit: contain; }
.sf-brand strong {
  display: block;
  /* The shop's name is the largest thing in its header. It was 16px,
     smaller than the phone number beside it. */
  font-size: 19px;
  font-weight: var(--store-heading-weight);
  line-height: 1.25;
  letter-spacing: -.3px;
}
.sf-brand em {
  display: block;
  font-style: normal;
  font-size: 12px;
  color: var(--store-muted);
  margin-top: 1px;
  /* ONE LINE. A tagline of six words wrapped to three lines on a phone and
     made the header taller than the hero it sits above. */
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  max-width: 44vw;
}
/* The brand must be able to shrink for that ellipsis to ever happen: a
   flex item will not go below its content width without this. */
.sf-brand > span { min-width: 0; }
/* A SHOP WITH NO LOGO STILL HAS A MARK. Most new shops have not uploaded
   one, and a bare line of text is not a brand. The initial in the shop's
   own colour is, and it disappears the moment a real logo arrives. */
.sf-mark {
  display: grid;
  place-items: center;
  width: 42px;
  height: 42px;
  flex: 0 0 42px;
  border-radius: 13px;
  font-size: 19px;
  font-weight: 900;
  line-height: 1;
  color: var(--store-accent-text, #fff);
  background: linear-gradient(135deg, var(--store-accent) 0%, var(--store-accent-dark, var(--store-accent)) 100%);
  box-shadow: 0 6px 16px -6px color-mix(in srgb, var(--store-accent) 70%, transparent);
}
/* The phone is a call button, not a caption. It is the one thing a
   hesitant shopper reaches for. */
.sf-phone {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  white-space: nowrap;
  font-size: 13.5px;
  font-weight: 800;
  text-decoration: none;
  color: var(--store-accent);
  padding: 9px 15px;
  border-radius: 999px;
  border: 1px solid color-mix(in srgb, var(--store-accent) 28%, transparent);
  background: color-mix(in srgb, var(--store-accent) 8%, transparent);
  transition: background .2s ease, box-shadow .2s ease, transform .2s ease;
}
.sf-phone:hover {
  background: var(--store-accent);
  color: var(--store-accent-text, #fff);
  box-shadow: 0 8px 20px -8px color-mix(in srgb, var(--store-accent) 85%, transparent);
}

/* ── back link ── */
.sf-back { max-width: 1100px; margin: 0 auto; padding: 14px 20px 0; }
.sf-back a {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  font-size: 12.5px;
  font-weight: 700;
  color: var(--store-muted);
  text-decoration: none;
}
.sf-back a:hover { color: var(--store-accent); }

/* ── THE SHOP'S OWN AIR ──
   Scoped to .sf-root, which only a store page wears: a landing page uses
   the same blocks and must keep looking exactly as its seller built it.

   The hero block was a headline on flat white. A shop's first screen is
   the one thing a visitor judges it by, so it gets a wash of the shop's
   own colour, room to breathe, and a heading with some size to it. */
.sf-root .lp-hero {
  position: relative;
  padding-block: clamp(46px, 8vw, 86px);
  background:
    radial-gradient(85% 120% at 50% -20%, color-mix(in srgb, var(--store-accent) 15%, transparent) 0%, transparent 65%),
    radial-gradient(60% 80% at 88% 8%, color-mix(in srgb, var(--store-accent) 9%, transparent) 0%, transparent 70%);
}
/* A hairline of the shop's colour where the hero ends, instead of nothing. */
.sf-root .lp-hero::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--store-accent) 35%, transparent), transparent);
}
.sf-root .lp-hero h1 { letter-spacing: -.8px; line-height: 1.2; }

/* The one button on the first screen. It was a flat rectangle the same
   weight as a form field; on a shop's front page it is the invitation. */
.sf-root .lp-hero .lp-cta {
  padding: 15px 38px;
  border-radius: 999px;
  font-size: 15.5px;
  box-shadow: 0 14px 30px -12px color-mix(in srgb, var(--store-accent) 85%, transparent);
}
.sf-root .lp-hero .lp-cta:hover {
  transform: translateY(-2px);
  box-shadow: 0 20px 40px -14px color-mix(in srgb, var(--store-accent) 95%, transparent);
}

/* THE SHELF THE GOODS SIT ON — AND ROOM TO PUT THEM.
   A block section is 760px wide, which is right for reading a landing
   page and too narrow for a shop: three columns of goods in 720px is a
   catalogue squeezed into an article. Only where the goods actually are,
   and only in a shop.

   And white cards on a white page lean entirely on their shadow, which on
   a bright screen reads as flat. A barely-there wash of the shop's own
   colour gives them something to lift off, with a radius so it reads as a
   shelf rather than a band that ran out of page. If :has() is unsupported
   nothing happens and the section is what it always was. */
.sf-root .lp-section:has(> .lp-catalog),
.sf-root .lp-section:has(> .lp-catalog-cats) {
  max-width: 1180px;
  padding-inline: clamp(16px, 3vw, 34px);
  border-radius: 28px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--store-accent) 5%, transparent) 0%, transparent 42%),
    color-mix(in srgb, var(--store-accent) 3%, var(--store-page));
}

/* Section headings, centred with a short rule under them: a shop is a
   sequence of sections and they need a rhythm a page does not. */
.sf-root .lp-section { padding-block: clamp(34px, 5vw, 56px); }
.sf-root .lp-section > .lp-h2 {
  text-align: center;
  position: relative;
  padding-bottom: 14px;
  margin-bottom: 26px;
  letter-spacing: -.4px;
}
.sf-root .lp-section > .lp-h2::after {
  content: '';
  position: absolute;
  /* PHYSICAL, BOTH OF THEM. An inset-inline-start of 50% with a positive
     translateX centres this in RTL and pushes it off-centre in LTR — and
     a shop's language is the seller's choice, so half of them would have
     had a rule floating off to one side.
     (No backticks anywhere in this file: it is one template literal.) */
  left: 50%;
  transform: translateX(-50%);
  bottom: 0;
  width: 46px;
  height: 3px;
  border-radius: 999px;
  background: var(--store-accent);
}

/* ── shop hero ── */
/* The first screen of a shop that has not built a home page yet — which
   is most shops on their first day. It gets the same air as the hero
   block, so the two never look like two different products. */
.sf-hero {
  position: relative;
  padding: clamp(42px, 7vw, 74px) 20px clamp(26px, 4vw, 40px);
  text-align: center;
  background:
    radial-gradient(85% 120% at 50% -20%, color-mix(in srgb, var(--store-accent) 15%, transparent) 0%, transparent 65%),
    radial-gradient(60% 80% at 88% 8%, color-mix(in srgb, var(--store-accent) 9%, transparent) 0%, transparent 70%);
}
.sf-hero::after {
  content: '';
  position: absolute;
  inset-inline: 0;
  bottom: 0;
  height: 1px;
  background: linear-gradient(90deg, transparent, color-mix(in srgb, var(--store-accent) 35%, transparent), transparent);
}
.sf-hero h1 {
  font-size: clamp(26px, 5.4vw, 40px);
  font-weight: var(--store-heading-weight);
  margin: 0 auto 10px;
  max-width: 900px;
  letter-spacing: -.7px;
  line-height: 1.25;
}
.sf-hero p { font-size: 15px; color: var(--store-muted); max-width: 620px; margin: 0 auto; line-height: 1.8; }

${$}

/* And the goods sit on the same faint shelf the catalogue block's do. */
.sf-grid-wrap {
  border-radius: 28px;
  background:
    linear-gradient(180deg, color-mix(in srgb, var(--store-accent) 5%, transparent) 0%, transparent 42%),
    color-mix(in srgb, var(--store-accent) 3%, var(--store-page));
}

/* ── product grid ── */
.sf-grid-wrap { max-width: 1100px; margin: 0 auto; padding: 24px 20px 40px; }
.sf-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 14px;
}

/* ── the category page's density — four names, nothing behind any of them
   until now. Declared in LAYOUT_SLOTS, validated by the contract, offered
   in the editor, chosen by all ten skins, and read by NO renderer: every
   shop's category page was identical. \xabmixed\xbb is retired rather than
   built (see RETIRED_VARIANTS) — it needs a rule for which product earns
   the big cell, and this system invents no ranking. ── */
.sf-grid[data-catpage='grid2'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
.sf-grid[data-catpage='grid3'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
/* list — one per row, the picture small and the words given the width.
   For a shop whose products are told apart by their names, not their
   photographs. */
.sf-grid[data-catpage='list'] { grid-template-columns: 1fr; gap: 10px; }
.sf-grid[data-catpage='list'] .sf-card { display: grid; grid-template-columns: 92px 1fr; align-items: center; gap: 12px; }
.sf-grid[data-catpage='list'] .sf-card-img { aspect-ratio: 1; }
@media (min-width: 720px) {
  .sf-grid[data-catpage='grid3'] { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .sf-grid[data-catpage='grid2'] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .sf-grid[data-catpage='list'] .sf-card { grid-template-columns: 120px 1fr; }
}
/* THE SAME CARD AS THE CATALOGUE BLOCK'S.
   This grid is what a shop shows before its seller builds a home page, so
   it is the first thing most shops look like. Left as a bordered box while
   the catalogue block became an object with depth, the two halves of one
   product would have looked like two different shops. */
.sf-card {
  position: relative;
  display: flex;
  flex-direction: column;
  background: var(--store-card);
  border-radius: calc(var(--store-radius) + 6px);
  overflow: hidden;
  text-decoration: none;
  color: inherit;
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--store-text) 6%, transparent),
    0 1px 2px color-mix(in srgb, var(--store-text) 8%, transparent),
    0 8px 24px -12px color-mix(in srgb, var(--store-text) 22%, transparent);
  transition: transform .28s cubic-bezier(.2, .7, .3, 1), box-shadow .28s cubic-bezier(.2, .7, .3, 1);
}
.sf-card:hover {
  transform: translateY(-4px);
  box-shadow:
    0 0 0 1px color-mix(in srgb, var(--store-accent) 24%, transparent),
    0 2px 4px color-mix(in srgb, var(--store-text) 10%, transparent),
    0 20px 40px -16px color-mix(in srgb, var(--store-accent) 42%, transparent);
}
.sf-card-img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  background: var(--store-page);
  display: block;
  transition: transform .5s cubic-bezier(.2, .7, .3, 1);
}
.sf-card:hover .sf-card-img { transform: scale(1.055); }
/* Not a flat tint: a shop whose products have no photographs yet was a
   page of identical grey squares. */
.sf-card-none {
  display: grid;
  place-items: center;
  width: 100%;
  aspect-ratio: 1 / 1;
  background:
    radial-gradient(120% 90% at 22% 12%, color-mix(in srgb, var(--store-accent) 16%, transparent) 0%, transparent 62%),
    linear-gradient(140deg, color-mix(in srgb, var(--store-accent) 9%, var(--store-card)) 0%, var(--store-card) 70%);
}
.sf-card-none::after {
  content: attr(data-letter);
  font-size: clamp(26px, 7vw, 40px);
  font-weight: 900;
  line-height: 1;
  color: color-mix(in srgb, var(--store-accent) 30%, transparent);
}
/* ── The shelf's own controls: categories, sort, count, \xabعرض المزيد\xbb ──
   Every one of them is a LINK. The shelf renders on the server, so a
   shopper on a slow phone sees it and can move around it before any
   script has run — and the footer stays reachable, which on a shop is
   where the return policy and the phone number are. */
.sf-chip {
  display: inline-block;
  padding: 7px 14px;
  border-radius: 999px;
  border: 1px solid var(--store-border);
  background: var(--store-card);
  color: var(--store-muted);
  font-size: 13px;
  font-weight: 700;
  text-decoration: none;
  /* 44px of touch target on a phone, whatever the text does. */
  min-height: 36px;
  line-height: 20px;
}
.sf-chip:hover { border-color: var(--store-accent-border); color: var(--store-text); }
/* The one the shopper is standing on, said to a screen reader by
   aria-current and shown here by the accent. */
.sf-chip[aria-current] {
  background: var(--store-accent);
  border-color: var(--store-accent);
  color: var(--store-accent-text);
}
.sf-count { font-size: 12.5px; color: var(--store-muted); }

/* ── THE PRODUCT PAGE: gallery beside the details, or above them ──
   On a phone there is only one answer and every variant gives it: the
   gallery, then the locked core (the price, the two buttons, the
   cash-on-delivery line), and only then the prose. The variant is about
   a wide screen, where there is a choice to make.

   \xabsticky\xbb keeps the gallery in view while the details scroll — for a
   product somebody reads a long way down. */
@media (min-width: 900px) {
  .sf-product[data-product='gallerySide'] .sf-product-top,
  .sf-product[data-product='sticky'] .sf-product-top {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
    gap: 28px;
    align-items: start;
  }
  .sf-product[data-product='sticky'] .sf-gallery {
    position: sticky;
    /* Clear of the header, which may be stuck to the top too. */
    top: calc(var(--store-header-h) + 16px);
  }
  .sf-product[data-product='galleryTop'] .sf-product-top {
    display: flex;
    flex-direction: column;
    gap: 22px;
  }
}

/* ── THE FLOATING WHATSAPP ──
   A fixed corner, and CLEAR OF THE BOTTOM BAR. The offset is one
   variable that both this and any bottom bar read, so the two cannot
   drift into each other — a button covering \xabإتمام الطلب\xbb costs a sale
   to save a tap. The safe-area inset is added on top, for a phone with
   a home indicator. */
.sf-root { --store-bottom-bar: 0px; }
.sf-float-wa {
  position: fixed;
  inset-inline-end: 16px;
  inset-block-end: calc(16px + var(--store-bottom-bar) + env(safe-area-inset-bottom, 0px));
  z-index: 30;
  display: inline-flex; align-items: center; justify-content: center;
  width: 52px; height: 52px; border-radius: 999px;
  color: var(--store-accent-text); background: var(--store-accent);
  box-shadow: 0 6px 20px rgb(0 0 0 / .18);
  text-decoration: none;
}
/* When a bottom bar is on the page it states its own height here, and
   the button steps up by exactly that. */
.sf-root:has(.sf-sheet:not([hidden])) { --store-bottom-bar: 64px; }

/* ── THE WAY IN: four arrangements of one list of categories ──
   Links, never a control: choosing a category is a page, so it is
   bookmarkable and behind the back button, and nothing waits for a
   script. Even \xabdropdown\xbb is a list styled to look like one. */
.sf-cats { display: flex; gap: 10px; flex-wrap: wrap; }
.sf-cat {
  display: inline-flex; align-items: center; gap: 8px;
  padding: 7px 14px; border-radius: 999px;
  border: 1px solid var(--store-border); background: var(--store-card);
  color: var(--store-muted); text-decoration: none;
  font-size: 13px; font-weight: 700; min-height: 36px;
}
.sf-cat[aria-current] {
  background: var(--store-accent); border-color: var(--store-accent);
  color: var(--store-accent-text);
}
.sf-cat-mark, .sf-cat-img { display: none; }
.sf-cat-mark::after { content: attr(data-letter); font-weight: 900; }

/* Circles with pictures. */
/* chips — the shape the nav fell back to for every store that chose it,
   with no rule of its own saying so. Now it says so, and it is a pill
   rail that scrolls rather than wrapping to three lines on a phone. */
.sf-cats[data-nav='chips'] { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; gap: 8px; }
.sf-cats[data-nav='chips']::-webkit-scrollbar { display: none; }
.sf-cats[data-nav='chips'] .sf-cat { flex: 0 0 auto; border-radius: 999px; }

.sf-cats[data-nav='tiles'] { gap: 14px; }
.sf-cats[data-nav='tiles'] .sf-cat {
  flex-direction: column; gap: 7px; padding: 0;
  border: 0; background: none; border-radius: 0;
}
.sf-cats[data-nav='tiles'] .sf-cat-mark,
.sf-cats[data-nav='tiles'] .sf-cat-img {
  display: flex; align-items: center; justify-content: center;
  width: 68px; height: 68px; border-radius: 999px;
  object-fit: cover;
  background: var(--store-accent-tint); color: var(--store-accent);
  border: 1px solid var(--store-accent-border);
}
.sf-cats[data-nav='tiles'] .sf-cat[aria-current] .sf-cat-mark {
  background: var(--store-accent); color: var(--store-accent-text);
}
.sf-cats[data-nav='tiles'] .sf-cat[aria-current] { color: var(--store-text); }

/* One scrollable line — for a shop with more categories than fit. */
.sf-cats[data-nav='sidebar'] {
  flex-wrap: nowrap; overflow-x: auto;
  scrollbar-width: none; -webkit-overflow-scrolling: touch;
}
.sf-cats[data-nav='sidebar']::-webkit-scrollbar { display: none; }
.sf-cats[data-nav='sidebar'] .sf-cat { flex: 0 0 auto; }

/* A quiet stack that reads as a menu, without being one. */
.sf-cats[data-nav='dropdown'] { flex-direction: column; align-items: stretch; gap: 0; }
.sf-cats[data-nav='dropdown'] .sf-cat {
  border-radius: 0; border-inline: 0; border-block-start: 0;
  justify-content: space-between;
}
.sf-cats[data-nav='dropdown'] .sf-cat:first-child { border-block-start: 1px solid var(--store-border); }

/* ── THE FOUR CARDS ──
   One component, four arrangements. Every one keeps a FIXED image ratio
   (a grid of different heights saws up and down, and on a phone that is
   most of what a shopper sees of a shop), the designed empty state, and
   the price — which is in the locked core, because a card that makes
   somebody tap to find out what a thing costs has spent a page load on a
   question it could have answered. */
.sf-card[data-card='square'] .sf-card-img,
.sf-card[data-card='square'] .sf-card-none { aspect-ratio: 1 / 1; }
.sf-card[data-card='portrait'] .sf-card-img,
.sf-card[data-card='portrait'] .sf-card-none { aspect-ratio: 4 / 5; }
.sf-card[data-card='compact'] .sf-card-img,
.sf-card[data-card='compact'] .sf-card-none { aspect-ratio: 1 / 1; }
.sf-card[data-card='compact'] .sf-card-body { padding: 9px 10px 11px; gap: 5px; }
.sf-card[data-card='compact'] .sf-card-name { font-size: 12.5px; -webkit-line-clamp: 1; }

/* Wide is the one that changes the shape of the card rather than the
   picture in it: the image sits beside the words instead of above them,
   which reads as a list and suits a shop whose products look alike. */
.sf-card[data-card='wide'] { flex-direction: row; align-items: stretch; }
.sf-card[data-card='wide'] .sf-card-img,
.sf-card[data-card='wide'] .sf-card-none { width: 108px; flex: 0 0 108px; aspect-ratio: 1 / 1; }
.sf-card[data-card='wide'] .sf-card-body { justify-content: center; }

/* ── THE HEADER'S LOCKED CORE, AND THE FOUR ARRANGEMENTS OF IT ──
   The search, the basket and the WhatsApp button are drawn by the engine
   on every page and no customisation removes them. the data-header attribute decides
   only WHERE they sit — a variant is an arrangement, never a subtraction.
   On a phone all four collapse to the same order: logo \xb7 search \xb7 cart \xb7
   menu, \xabبلا ازدحام\xbb. */
.sf-search { display: flex; align-items: center; gap: 6px; flex: 1 1 180px; min-width: 0; }
.sf-search input {
  flex: 1; min-width: 0;
  padding: 9px 12px;
  font: inherit; font-size: 13.5px;
  color: var(--store-text);
  background: var(--store-page);
  border: 1px solid var(--store-border);
  border-radius: 999px;
}
.sf-search button {
  display: inline-flex; align-items: center; justify-content: center;
  /* 40px: a thumb target, not an icon. */
  width: 40px; height: 40px;
  border: 0; border-radius: 999px; cursor: pointer;
  color: var(--store-accent-text); background: var(--store-accent);
}
.sf-cart {
  position: relative;
  display: inline-flex; align-items: center; justify-content: center;
  width: 40px; height: 40px; border-radius: 999px;
  color: var(--store-text); text-decoration: none;
}
.sf-cart-count {
  position: absolute; inset-block-start: 0; inset-inline-end: 0;
  min-width: 18px; height: 18px; padding: 0 4px;
  display: inline-flex; align-items: center; justify-content: center;
  font-size: 11px; font-weight: 800; line-height: 1;
  color: var(--store-accent-text); background: var(--store-accent);
  border-radius: 999px;
}
.sf-whatsapp {
  display: inline-flex; align-items: center; gap: 6px;
  padding: 9px 13px; border-radius: 999px;
  font-size: 13px; font-weight: 800; text-decoration: none;
  color: var(--store-accent-text); background: var(--store-accent);
}
.sf-assure {
  margin: 0;
  padding: 7px 20px;
  font-size: 12px; font-weight: 700; text-align: center;
  color: var(--store-muted);
  background: var(--store-surface-2);
  border-top: 1px solid var(--store-border);
}

/* The arrangements. Each moves the same children; none hides one. */
/* Over the hero rather than above it. The locked core keeps its
   contrast: the bar carries the card colour at most of its opacity, so
   the search and the basket stay readable on whatever photograph a
   seller uploaded — text straight on an image is text half of them
   cannot read. */
/* minimal — chosen by ritual, heritage and tender, and drawn by nothing:
   those three shops silently wore the default bar. It is the quietest
   header the engine has — no search, no menu, the name and the cart —
   for a shop whose first screen is meant to carry the whole argument. */
/* The search and the basket STAY. \xabالبحث والسلة وزر واتساب موجودة في كل
   نسخة — ما يتغيّر هو ترتيبها\xbb: what a header variant may change is the
   arrangement, never the presence, and \xabheader-core.test.tsx\xbb holds that
   down. A first draft of this rule hid both and the guard caught it. So
   minimal is quiet by ARRANGEMENT: no menu row, the name and the basket
   at the two ends, and the search given only the width it needs. */
.sf-header[data-header='minimal'] .sf-header-menu { display: none; }
.sf-header[data-header='minimal'] .sf-header-inner { justify-content: space-between; }
.sf-header[data-header='minimal'] .sf-search { max-width: 190px; }

.sf-header[data-header='transparent'] {
  background: color-mix(in oklab, var(--store-card) 82%, transparent);
  backdrop-filter: blur(8px);
  border-block-end: 0;
}
.sf-header[data-header='searchFirst'] .sf-search { order: -1; flex-basis: 100%; }
.sf-header[data-header='split'] .sf-header-menu { order: -1; }
.sf-header[data-header='stacked'] .sf-header-inner { flex-wrap: wrap; justify-content: center; }
.sf-header[data-header='stacked'] .sf-header-menu { flex-basis: 100%; justify-content: center; }

@media (max-width: 767px) {
  /* One order on a phone, whatever the template chose: the arrangements
     are about room, and there is none here. */
  .sf-header[data-header] .sf-header-inner { flex-wrap: wrap; }
  .sf-header[data-header] .sf-search { order: 9; flex-basis: 100%; }
  .sf-header[data-header] .sf-phone { display: none; }
  .sf-header[data-header] .sf-whatsapp span { display: none; }
}

/* A row of cards under a product: \xabيُشترى معه عادةً\xbb and \xabشوهد مؤخراً\xbb.
   Both draw nothing at all when they have nothing — a heading over an
   empty row is a shop saying it remembers you and has nothing to show. */
.sf-row { display: flex; flex-direction: column; gap: 14px; margin-top: 34px; }
.sf-row h2 { font-size: 15px; font-weight: 800; color: var(--store-text); margin: 0; }

/* ── The filter sheet ──
   A BOTTOM SHEET ON A PHONE, NEVER A SIDE COLUMN. A side column at 360px
   is either a drawer nobody finds or half the grid gone — and the thumb
   that has to reach it is at the bottom of the phone. On a wide screen
   there is room, so it settles into the page instead of covering it. */
.sf-sheet {
  position: fixed;
  inset-inline: 0;
  bottom: 0;
  z-index: 40;
  max-height: 70vh;
  overflow-y: auto;
  background: var(--store-card);
  border-top: 1px solid var(--store-border);
  border-start-start-radius: var(--store-radius);
  border-start-end-radius: var(--store-radius);
  box-shadow: 0 -8px 28px rgb(0 0 0 / .14);
  /* Clear of the home indicator on a phone that has one. */
  padding-bottom: env(safe-area-inset-bottom, 0px);
}
.sf-sheet-body { display: flex; flex-direction: column; gap: 18px; padding: 18px 20px 22px; }
.sf-facet { border: 0; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 9px; }
.sf-facet legend { font-size: 13px; font-weight: 800; color: var(--store-text); padding: 0; }
.sf-facet-options { display: flex; flex-wrap: wrap; gap: 8px; }
.sf-facet-count { font-size: 11.5px; opacity: .7; font-weight: 700; }
.sf-facet-note { font-size: 12.5px; color: var(--store-muted); }

@media (min-width: 768px) {
  .sf-sheet {
    position: static;
    max-height: none;
    box-shadow: none;
    border: 1px solid var(--store-border);
    border-radius: var(--store-radius);
  }
  .sf-sheet-body { flex-direction: row; flex-wrap: wrap; gap: 24px; }
}
.sf-more {
  display: block;
  padding: 13px 20px;
  border-radius: var(--store-radius);
  border: 1px solid var(--store-border);
  background: var(--store-card);
  color: var(--store-text);
  font-size: 14px;
  font-weight: 800;
  text-align: center;
  text-decoration: none;
}
.sf-more:hover { border-color: var(--store-accent-border); }

.sf-card-body { padding: 13px 14px 15px; display: flex; flex-direction: column; gap: 8px; flex: 1; }
.sf-card-name {
  font-size: 13.5px;
  font-weight: 800;
  line-height: 1.5;
  letter-spacing: -.1px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
  flex: 1;
}
.sf-card-price {
  align-self: flex-start;
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 13px;
  font-weight: 900;
  color: var(--store-accent);
  background: color-mix(in srgb, var(--store-accent) 11%, transparent);
}
.sf-card-price small { font-size: 10.5px; font-weight: 700; opacity: .75; }

/* ── product page ── */
.sf-product { max-width: 1100px; margin: 0 auto; padding: 20px; }
.sf-product-top { display: grid; gap: 20px; }
.sf-gallery { display: grid; gap: 8px; }
.sf-gallery-main {
  width: 100%;
  border-radius: var(--store-radius);
  border: 1px solid var(--store-border);
  background: var(--store-card);
  object-fit: cover;
  aspect-ratio: 1 / 1;
}
.sf-gallery-strip { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.sf-gallery-strip img {
  width: 100%;
  aspect-ratio: 1 / 1;
  object-fit: cover;
  border-radius: calc(var(--store-radius) / 1.6);
  border: 1px solid var(--store-border);
}
.sf-product h1 {
  font-size: clamp(20px, 4vw, 28px);
  font-weight: var(--store-heading-weight);
  margin: 0 0 10px;
  line-height: 1.4;
}
.sf-product-desc {
  font-size: 14.5px;
  color: var(--store-muted);
  white-space: pre-wrap;
  margin-bottom: 18px;
}
.sf-empty {
  max-width: 560px;
  margin: 0 auto;
  padding: 48px 20px;
  text-align: center;
  color: var(--store-muted);
  font-size: 14px;
}

/* ── the shape of a page that has not arrived yet ──
   Grey boxes in the places the real things will take, drawn with the same
   .sf-grid and .sf-card the page uses, so nothing moves when it lands.
   One entrance, no loop: the brief's motion rule applies to the skeleton
   too, and a rectangle that pulses forever is a spinner wearing a square.
   (No backticks: this file is one template literal, as the note at the
   top of the gallery rules says — and this comment put two in it.) */
.sf-skel { padding-top: 18px; }
.sf-skel-sr {
  position: absolute;
  width: 1px; height: 1px;
  margin: -1px; padding: 0; border: 0;
  overflow: hidden; clip-path: inset(50%); white-space: nowrap;
}
.sf-skel-title,
.sf-skel-line,
.sf-skel-chip,
.sf-skel-offer {
  background: color-mix(in srgb, var(--store-text) 9%, transparent);
  border-radius: 8px;
  animation: sf-skel-in .35s ease both;
}
.sf-skel-title { height: 26px; width: 42%; min-width: 120px; margin-bottom: 16px; }
.sf-skel-chips { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 18px; }
.sf-skel-chip { height: 32px; width: 84px; border-radius: 999px; }
.sf-skel-line { height: 13px; margin-top: 10px; }
.sf-skel-short { width: 55%; }
.sf-skel-offers { display: grid; gap: 10px; margin-top: 22px; }
.sf-skel-offer { height: 58px; border-radius: var(--store-radius); }
@keyframes sf-skel-in { from { opacity: 0 } to { opacity: 1 } }
@media (prefers-reduced-motion: reduce) {
  .sf-skel-title, .sf-skel-line, .sf-skel-chip, .sf-skel-offer { animation: none; }
}

@media (min-width: 720px) {
  .sf-grid { grid-template-columns: repeat(3, minmax(0, 1fr)); }
  .sf-product-top { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); align-items: start; }
}
@media (min-width: 1000px) {
  .sf-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
}
`;z(function e(s,a=E){let t=z(s),r=[],i=0;for(;i<t.length;){let s=t.indexOf("{",i);if(-1===s)break;let n=t.slice(i,s).trim(),o=1,l=s+1;for(;l<t.length&&o>0;)"{"===t[l]?o++:"}"===t[l]&&o--,l++;let d=t.slice(s+1,l-1);if(i=l,n.startsWith("@")){if(/^@(keyframes|font-face|supports|layer|property)/.test(n)){O(n,a)||r.push(`${n}{${d}}`);continue}let s=e(d,a);s.trim()&&r.push(`${n}{${s}}`);continue}let c=(function(e){let s=[],a=0,t=0;for(let r=0;r<e.length;r++){let i=e[r];"("===i||"["===i?a++:")"===i||"]"===i?a=Math.max(0,a-1):","===i&&0===a&&(s.push(e.slice(t,r)),t=r+1)}return s.push(e.slice(t)),s})(n).map(e=>e.trim()).filter(e=>e&&!O(e,a));c.length&&r.push(`${c.join(",")}{${d}}`)}return r.join("\n")}(R.BLOCK_CSS)+P);let B=`
/* ── splitProof — \xabعيادة\xbb: the claim, and beside it the only proof ──
   The facts are what this shop DOES — cash at the door, every
   governorate — never a number about other people that nobody counted. */
.sf-hx[data-hero-slot='splitProof'] { grid-template-columns: 1fr; align-items: start; }
.sf-hx[data-hero-slot='splitProof'] .sf-hx-say { display: grid; gap: 10px; }
.sf-hx[data-hero-slot='splitProof'] strong { font-size: 25px; font-weight: 800; line-height: 1.35; }
.sf-hx[data-hero-slot='splitProof'] em {
  font-style: normal; font-size: 16px; line-height: 1.8; color: var(--store-muted);
}
.sf-hx-proof {
  display: grid; gap: 8px; padding: 14px;
  border: 1px solid var(--store-border); border-radius: var(--store-radius);
  background: var(--store-card);
}
.sf-hx-fact { display: block; font-size: 14.5px; font-weight: 700; padding-inline-start: 18px; position: relative; }
/* A tick in the shop's own colour: one character, no icon payload. */
.sf-hx-fact::before {
  content: '\\2713'; position: absolute; inset-inline-start: 0; color: var(--store-accent); font-weight: 800;
}
.sf-hx-proof .sf-hx-feature { margin-block-start: 4px; }
.sf-hx[data-hero-slot='splitProof'] .sf-hx-go {
  justify-self: start; background: var(--store-accent); color: var(--store-accent-text);
  padding: 12px 26px; border-radius: var(--store-radius); font-weight: 800; font-size: 15px;
  display: inline-flex; align-items: center; min-height: 44px;
}
@media (min-width: 720px) { .sf-hx[data-hero-slot='splitProof'] { grid-template-columns: 1.1fr .9fr; } }
`,F=`
/* The clinic breathes least: a shopper with a complaint is scanning. */
.sf-root[data-family='clinic'] .sf-grid-wrap, .sf-root[data-family='clinic'] .sf-row { padding-block: 16px; }
`,D=`
/* \xabعطّار\xbb breathes most, and its one ornament is a dotted rule under a
   heading — the cheapest thing on the list and the most recognisable. */
.sf-root[data-family='herbal'] .sf-grid-wrap, .sf-root[data-family='herbal'] .sf-row { padding-block: 26px; }
.sf-root[data-family='herbal'] .sf-row h2 {
  border-block-end: 2px dotted var(--store-border); padding-block-end: 8px;
}
.sf-root[data-family='herbal'] .sf-card { outline: 1px solid var(--store-border); outline-offset: 3px; }
`,H=`
/* ── tile — \xabترند\xbb: the shape a thumb already scrolls all day ──
   9:13, the words OVER the picture, three to a row. The wash under the
   name is what makes it legible on an unknown photograph — text on a
   seller's own image is the one place a palette cannot promise contrast.
   It sits under the NAME and never under the price: the price keeps its
   own line, on the card's own surface, which is the owner's ruling of
   15/10 about what may and may not go behind a figure. */
.sf-card[data-card='tile'] .sf-card-img,
.sf-card[data-card='tile'] .sf-card-none { aspect-ratio: 9 / 13; }
.sf-card[data-card='tile'] { position: relative; }
.sf-card[data-card='tile'] .sf-card-body { padding: 9px 11px 11px; gap: 4px; }
.sf-card[data-card='tile'] .sf-card-name {
  position: absolute; inset-inline: 0; inset-block-end: 38px; padding: 26px 11px 7px;
  color: #fff; font-size: 13.5px; font-weight: 800;
  background: linear-gradient(to top, rgba(0,0,0,.72), rgba(0,0,0,0));
}
.sf-card[data-card='tile'] .sf-card-price { font-size: 14px; font-weight: 800; }
/* It shouts with WEIGHT rather than with colour, and nothing moves. */
.sf-root[data-family='trend'] .sf-grid-wrap, .sf-root[data-family='trend'] .sf-row { padding-block: 14px; }
.sf-root[data-family='trend'] .sf-row h2, .sf-root[data-family='trend'] .sf-page h1 { font-weight: 800; }
`,U=`
/* ── worldFirst — one product, its own world, three stages ──
   The stages are stacked and a hidden radio says which one shows, so the
   colour switch costs no JavaScript at all: \xab:has()\xbb is how the section
   learns which radio is checked, and the same selector marks the chosen
   circle. Three stages and not five — a hidden image is still fetched. */
.sf-hx[data-hero-slot='worldFirst'] { grid-template-columns: 1fr; gap: 0; padding: 0; position: relative; }
.sf-bw-radio { position: absolute; width: 1px; height: 1px; opacity: 0; pointer-events: none; }
/* \xab.sf-hx .sf-bw-stage\xbb AND NOT \xab.sf-bw-stage\xbb — MEASURED IN A BROWSER.
   The hero's own base rule is \xab.sf-hx a, .sf-hx > span { color: inherit }\xbb,
   and the stage IS a direct span of the hero: (0,1,1) beats (0,1,0), so a
   bare class selector lost and every word of this family's first screen
   came out in the SHOP's ink on the PRODUCT's dark world — black on
   near-black. Found by reading the computed colour of a rendered page, not
   by reading the file. */
.sf-hx .sf-bw-stage {
  grid-area: 1 / 1; display: grid; gap: 14px; padding: 22px 20px 26px; align-content: start;
  background: var(--store-page); color: var(--store-text);
  /* Hidden stages leave the flow rather than merely fading: a faded
     stage still catches a tap. */
  visibility: hidden; opacity: 0; transition: opacity 220ms ease;
}
/* ONE RULE, NOT ONE PER WORLD. The radio sits immediately before the
   stage it shows (see StoreHero), so the sibling combinator says it for
   all three: measured, the three pairs of \xab:has()\xbb selectors this
   replaces were 620 bytes on the family with the least budget left. */
.sf-bw-radio:checked + .sf-bw-stage { visibility: visible; opacity: 1; }
${I.map(e=>`.sf-hx:has(#sf-w${e}:checked) .sf-bw-dot[data-w='${e}'] .sf-hx-img { border-color: var(--store-accent); }`).join("\n")}
/* The miniature draws no radios — eleven previews on one dashboard screen
   would share these ids — so it falls through to here. */
.sf-hx[data-hero-slot='worldFirst']:not(:has(.sf-bw-radio)) .sf-bw-stage[data-w='0'] { visibility: visible; opacity: 1; }
`,_=`
/* ── AND THE PRODUCT PAGE, BUILT FROM THE PRODUCT'S FIELDS ──
   Every section exists only when its field does — the component draws
   \xabbrandSections\xbb and nothing else — so there is no rule here for an
   empty state. That is rule 0: \xabأي حقل فاضي، قسمه بيختفي لحاله والصفحة
   بتضلّ كاملة\xbb. */
.sf-bp { background: var(--store-page); color: var(--store-text); }
.sf-bp-hero { display: grid; gap: 16px; padding: 22px 20px; }
/* The row and the pills are \xablp-quiz-options\xbb and \xablp-quiz-option\xbb, which
   every shop already ships; this is the one thing that differs. */
.sf-bp-badges { margin: 0; }
.sf-bp-line, .sf-bw-line { font-size: 15.5px; line-height: 1.8; color: var(--store-muted); margin: 0; font-style: normal; }
/* THE PRICE HAS NOTHING BEHIND IT — no wash, no faint word, no pattern.
   The owner's ruling of 15/10, and the one place in this family where it
   would have been tempting. */
.sf-bp-price { display: flex; align-items: baseline; gap: 10px; margin: 0; background: none; }
.sf-bp-price strong { font-size: 30px; }
.sf-bp-price s { font-size: 16px; color: var(--store-muted); }
.sf-bp-price em { font-style: normal; font-size: 13px; font-weight: 800; color: var(--store-accent-ink); }
.sf-bp-cta { display: flex; flex-wrap: wrap; gap: 10px; margin: 0; }
.sf-bp-cta .lp-cta, .sf-bp-sticky .lp-cta { margin: 0; }
/* The promises ring: the photograph in the middle, the numbers around it,
   the three lines under — \xabتلات وعود، ولا وعد زيادة\xbb. */
.sf-bp-ring { position: relative; width: min(240px, 68vw); aspect-ratio: 1; margin: 0 auto 16px; }
.sf-bp-ring > img {
  position: absolute; inset: 16%; width: 68%; height: 68%; object-fit: contain;
  border-radius: 50%; background: var(--store-card);
}
/* One rule for the three numbers: each carries its own seat on the ring
   as two custom properties — see RING_SEAT in BrandProductPage. */
.sf-bp-num {
  position: absolute; inset-block-start: var(--sy); inset-inline-start: var(--sx);
  width: 34px; height: 34px; border-radius: 50%;
  display: grid; place-items: center; font-size: 14px; font-weight: 800;
  background: var(--store-accent); color: var(--store-accent-text);
}
/* ── THE NUMBERED LINES ARE \xablp-timeline\xbb, NOT A LIST OF OUR OWN ──
   The promises and \xabكيف بتستعمله\xbb are both \xabshort lines, in order\xbb, and
   the block library already ships exactly that list — a grid with a
   first column and a hairline between rows. Writing it again here was
   342 bytes measured, on the family with the least room of the four. So
   the markup wears \xablp-timeline\xbb and this is the one thing that differs:
   the first column is a number, so it does not need to be as wide as a
   date. */
.sf-bp-vows li { grid-template-columns: 24px 1fr; }
/* The dark panels sit INSIDE the world rather than on top of it. */
.sf-bp-close, .sf-bp-video { background: var(--store-card); }
.sf-bp-close { display: grid; gap: 14px; }

/* The video is a POSTER until it is asked for: \xabما بيتحمّل إلا لما يوصله
   السكرول، وقبله بتطلع صورة\xbb — lazy, with its poster, and no autoplay. */
.sf-bp-close img, .sf-bp-video video {
  width: 100%; aspect-ratio: 16 / 10; object-fit: cover; border-radius: var(--store-radius); display: block;
}
.sf-bp-faq summary { font-weight: 700; cursor: pointer; min-height: 32px; padding: 10px 14px; }
.sf-bp-faq p { margin: 0; padding: 0 14px 12px; }
/* STICKY, NOT FIXED. A fixed bar inside a preview escapes its box — the
   bug the owner photographed on the templates screen — and a sticky one
   cannot leave the article it belongs to. */
.sf-bp-sticky {
  position: sticky; inset-block-end: 0; z-index: 3;
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 16px; background: var(--store-card);
  border-block-start: 1px solid var(--store-border);
}
@media (min-width: 720px) { .sf-bp-hero, .sf-bp-close { grid-template-columns: 1fr 1fr; align-items: center; } }
`,M=`
.sf-hx[data-mini] .sf-hx-proof { padding: 6px; gap: 4px; }
.sf-hx[data-mini] .sf-hx-fact { font-size: 8px; padding-inline-start: 11px; }
.sf-hx[data-mini] .sf-bw-stage { padding: 8px; gap: 6px; }
.sf-hx[data-mini] .sf-bw-title { font-size: 11px; }
.sf-hx[data-mini] .sf-bw-ghost { font-size: 26px; }
.sf-hx[data-mini] .sf-bw-all { min-height: 0; padding: 3px 9px; font-size: 8px; }
.sf-hx[data-mini] .sf-bw-pick { padding: 6px 8px; gap: 6px; }
.sf-hx[data-mini] .sf-bw-dot { width: 26px; }
.sf-hx[data-mini] .sf-bw-dot .sf-hx-img { width: 24px; height: 24px; }
`,J=Object.freeze({clinic:F,herbal:D,trend:H,brand:`
.sf-bw-art { position: relative; display: block; }
/* THE FAINT WORD IS INSIDE THE PICTURE'S BOX — never behind a price or a
   figure (the owner's ruling, 15/10), which is why it is a child of the
   art and not of the stage. Latin only, so tracking it out is allowed;
   no Arabic ever reaches this rule. */
.sf-bw-ghost {
  position: absolute; inset-block-start: 5%; inset-inline: 0; text-align: center;
  font-size: clamp(44px, 17vw, 124px); font-weight: 800; letter-spacing: .08em;
  color: var(--store-text); opacity: .13; line-height: 1; overflow: hidden;
}
.sf-bw-art .sf-hx-img { background: transparent; aspect-ratio: 4 / 5; max-height: 52vh; }
.sf-bw-art .sf-hx-img img, .sf-bw-art > img { object-fit: contain; }
.sf-bw-say { display: grid; gap: 9px; justify-items: start; }
/* The hero's own title and the product page's h1 are the same type. */
.sf-bw-say strong, .sf-bw-say h1 { font-size: 27px; font-weight: 800; line-height: 1.3; margin: 0; }
/* THE OUTLINE BUTTON IS THE FILLED ONE, EMPTIED — \xablp-cta\xbb already carries
   the shape, the padding, the radius and the press, so this is the four
   declarations that differ. Written out in full it was 278 bytes of a
   50 KB budget that \xabعلامة\xbb has about a quarter of a kilobyte left in. */
.sf-bw-all {
  background: none; box-shadow: none; color: var(--store-text);
  border: 1px solid var(--store-border); font-size: 14.5px; padding: 12px 22px;
}

/* ── world — the card wears its product's own colours ──
   \xabكرت لكلّ منتج بعالم منتجه\xbb, and the colours arrive on the card itself
   through the variables, so this is layout only. */
.sf-card[data-card='world'] { flex-direction: row; align-items: stretch; }
.sf-card[data-card='world'] .sf-card-img,
.sf-card[data-card='world'] .sf-card-none {
  width: 118px; flex: 0 0 118px; aspect-ratio: 4 / 5; object-fit: contain; background: transparent;
}
.sf-card[data-card='world'] .sf-card-body { justify-content: center; gap: 5px; }
.sf-card[data-card='world'] .sf-card-name { font-size: 16.5px; font-weight: 800; }
/* A SERIES CARD TAKES THE WHOLE ROW ON A PHONE — measured at 375.
   The shelf is two columns there for every variant, and this card is a
   horizontal one: 118px of photograph left about fifty for the Latin
   name, the sentence, the specification line and the price, which is
   four things stacked in a column too narrow to read any of them. It
   goes back to two across at the width where two fit. */
.sf-card[data-card='world'] { grid-column: 1 / -1; }
/* Latin, tracked out — allowed for Latin, never for Arabic, which is why
   this is its own element and not a rule on the name. */
.sf-card-latin { display: block; font-size: 10.5px; font-weight: 700; letter-spacing: .14em; color: var(--store-muted); }
.sf-card-line, .sf-card-specs { display: block; font-size: 12.5px; line-height: 1.7; color: var(--store-muted); }
.sf-card-go { display: block; font-size: 12.5px; font-weight: 800; color: var(--store-accent-ink); }

.sf-root[data-family='brand'] :is(.sf-grid-wrap, .sf-row) { padding-block: 30px; }
@media (min-width: 720px) { .sf-card[data-card='world'] { grid-column: auto; } }
`}),q=Object.freeze({clinic:B,herbal:"",trend:"",brand:U});Object.freeze(Object.fromEntries(A.FAMILY_IDS.map(e=>[e,z(J[e])]))),Object.freeze(Object.fromEntries(A.FAMILY_IDS.map(e=>[e,z(q[e])]))),z(_);let V=A.FAMILY_IDS.map(e=>J[e]+q[e]).join("\n")+_;function W({product:e,lead:a=!1}){let t=a?(0,C.srcSetFor)(e.image):null;return(0,s.jsx)("span",{className:"sf-hx-img","data-letter":(e.name??"").trim().charAt(0),children:e.image?(0,s.jsx)("img",{src:e.image,srcSet:t??void 0,sizes:t?C.SIZES_HERO:void 0,alt:"",loading:a?"eager":"lazy",fetchPriority:a?"high":void 0,decoding:"async"}):null})}function G({variant:e,tagline:t,about:r,slug:i,currency:o,minorUnit:l,products:d,categories:c,mini:p=!1}){let h=({href:e,className:t,children:r})=>p?(0,s.jsx)("span",{className:t,children:r}):(0,s.jsx)(a.default,{href:e,className:t,children:r}),x=e=>(0,S.moneyText)(e.fromPrice,o,l),m=(()=>{switch(e){case"productFirst":return d.slice(0,3).map((e,a)=>(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(e.handle)}`,className:"sf-hx-feature",children:[(0,s.jsx)(W,{product:e,lead:0===a&&!p}),(0,s.jsx)("span",{className:"sf-hx-name",children:e.name}),(0,s.jsx)("span",{className:"sf-hx-price",children:x(e)})]},e.id));case"offerStrip":return[...d].sort((e,s)=>e.fromPrice-s.fromPrice).slice(0,4).map(e=>(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(e.handle)}`,className:"sf-hx-offer",children:[(0,s.jsx)("span",{className:"sf-hx-name",children:e.name}),(0,s.jsx)("span",{className:"sf-hx-price",children:x(e)})]},e.id));case"categoryTiles":if(0===c.length)return d.slice(0,3).map(e=>(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(e.handle)}`,className:"sf-hx-feature",children:[(0,s.jsx)(W,{product:e}),(0,s.jsx)("span",{className:"sf-hx-name",children:e.name})]},e.id));return c.slice(0,6).map(e=>(0,s.jsx)(h,{href:`/s/${i}/shop?cat=${encodeURIComponent(e.id)}`,className:"sf-hx-tile",children:(0,s.jsx)("span",{className:"sf-hx-name",children:e.name})},e.id));case"editorial":return(0,s.jsxs)(s.Fragment,{children:[(0,s.jsxs)("span",{className:"sf-hx-say",children:[(0,s.jsx)("strong",{children:t||"كل المنتجات"}),r?(0,s.jsx)("em",{children:r}):null,(0,s.jsx)(h,{href:`/s/${i}/shop`,className:"sf-hx-go",children:"تسوّق الآن"})]}),d[0]?(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(d[0].handle)}`,className:"sf-hx-feature",children:[(0,s.jsx)(W,{product:d[0]}),(0,s.jsx)("span",{className:"sf-hx-name",children:d[0].name}),(0,s.jsx)("span",{className:"sf-hx-price",children:x(d[0])})]}):null]});case"slider":return d.slice(0,3).map(e=>(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(e.handle)}`,className:"sf-hx-slide",children:[(0,s.jsx)(W,{product:e}),(0,s.jsx)("span",{className:"sf-hx-name",children:e.name}),(0,s.jsx)("span",{className:"sf-hx-price",children:x(e)})]},e.id));case"splitProof":return(0,s.jsxs)(s.Fragment,{children:[(0,s.jsxs)("span",{className:"sf-hx-say",children:[(0,s.jsx)("strong",{children:t||d[0]?.name||"كل المنتجات"}),r?(0,s.jsx)("em",{children:r}):null,(0,s.jsx)(h,{href:`/s/${i}/shop`,className:"sf-hx-go",children:"تسوّق الآن"})]}),(0,s.jsxs)("span",{className:"sf-hx-proof",children:[(0,s.jsx)("span",{className:"sf-hx-fact",children:"الدفع عند الاستلام"}),(0,s.jsx)("span",{className:"sf-hx-fact",children:"توصيل لكل المحافظات"}),(0,s.jsx)("span",{className:"sf-hx-fact",children:"تتصل فينا قبل ما تطلب"}),d[0]?(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(d[0].handle)}`,className:"sf-hx-feature",children:[(0,s.jsx)(W,{product:d[0]}),(0,s.jsx)("span",{className:"sf-hx-name",children:d[0].name}),(0,s.jsx)("span",{className:"sf-hx-price",children:x(d[0])})]}):null]})]});case"worldFirst":{let e=d.slice(0,I.length);if(0===e.length)return null;return(0,s.jsxs)(s.Fragment,{children:[e.map((e,a)=>{let r=(0,T.worldOf)({id:e.id,attributes:e.attributes??null}),o=(0,L.latinWord)(e.nameEn);return(0,s.jsxs)(n.default.Fragment,{children:[!p&&(0,s.jsx)("input",{type:"radio",name:"sf-world",id:`sf-w${a}`,defaultChecked:0===a,className:"sf-bw-radio","aria-label":e.name}),(0,s.jsxs)("span",{className:"sf-bw-stage","data-w":a,style:(0,T.worldVars)(r),children:[(0,s.jsxs)("span",{className:"sf-bw-art",children:[o?(0,s.jsx)("span",{className:"sf-bw-ghost","aria-hidden":!0,children:o}):null,(0,s.jsx)(W,{product:e})]}),(0,s.jsxs)("span",{className:"sf-bw-say",children:[(0,s.jsx)("strong",{className:"sf-bw-title",children:e.name}),t?(0,s.jsx)("em",{className:"sf-bw-line",children:t}):null,(0,s.jsx)("span",{className:"sf-hx-price",children:x(e)}),(0,s.jsxs)(h,{href:`/s/${i}/p/${encodeURIComponent(e.handle)}`,className:"sf-bw-go",children:["اكتشف ",e.name]}),(0,s.jsx)(h,{href:`/s/${i}/shop`,className:"lp-cta sf-bw-all",children:"شوف السلسلة كاملة"})]})]})]},e.id)}),(0,s.jsxs)("span",{className:"sf-bw-pick",role:"group","aria-label":"اختار عالمك",children:[(0,s.jsx)("em",{className:"sf-bw-pick-say",children:"اختار عالمك"}),e.map((e,a)=>{let t=(0,T.worldOf)({id:e.id,attributes:e.attributes??null});return p?(0,s.jsx)("span",{className:"sf-bw-dot","data-w":a,style:(0,T.worldVars)(t),children:(0,s.jsx)(W,{product:e})},`d${e.id}`):(0,s.jsxs)("label",{className:"sf-bw-dot","data-w":a,htmlFor:`sf-w${a}`,style:(0,T.worldVars)(t),children:[(0,s.jsx)(W,{product:e}),(0,s.jsx)("span",{className:"sf-hx-name",children:e.name})]},`d${e.id}`)})]})]})}}})();return!m||Array.isArray(m)&&0===m.length?null:(0,s.jsx)("section",{className:"sf-hx","data-hero-slot":e,"data-mini":p?"1":void 0,children:m})}function Y(){return(0,s.jsx)("style",{dangerouslySetInnerHTML:{__html:$+V+M}})}let K=[{id:"a",name:"فئة"},{id:"b",name:"فئة"},{id:"c",name:"فئة"}],X={soft:14,sharp:2};function Z({product:e,palette:a,radius:t,tall:r}){return(0,s.jsxs)("div",{style:{background:a.surface1,border:`1px solid ${a.border}`,borderRadius:t,overflow:"hidden",display:"flex",flexDirection:"column"},children:[(0,s.jsx)("div",{style:{aspectRatio:r?"4 / 5":"1 / 1",background:a.surface0,position:"relative"},children:e?.image?(0,s.jsx)("img",{src:`${e.image}?w=320`,alt:"",style:{width:"100%",height:"100%",objectFit:"cover",display:"block"}}):(0,s.jsx)("span",{style:{position:"absolute",inset:0,display:"grid",placeItems:"center",color:a.textSecondary,fontSize:18,fontWeight:700},children:(e?.name??"؟").trim().charAt(0)})}),(0,s.jsxs)("div",{style:{padding:"6px 7px 7px",display:"grid",gap:4},children:[(0,s.jsx)("span",{style:{color:a.textPrimary,fontSize:8,lineHeight:1.3,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"},children:e?.name??"—"}),(0,s.jsx)("span",{style:{color:a.price,fontSize:8,fontWeight:700,background:`color-mix(in srgb, ${a.price} 12%, transparent)`,borderRadius:999,padding:"1px 6px",justifySelf:"start"},children:e?e.price.toFixed(2):"—"})]})]})}function Q({palette:e,layout:a,corners:t,products:r,device:i,storeName:n}){let o=X[t]??12,l="mobile"===i,d=l?2:4,c="portrait"===a.productCard;return(0,s.jsxs)("div",{dir:"rtl",style:{background:e.surface0,color:e.textPrimary,borderRadius:o,border:`1px solid ${e.border}`,overflow:"hidden",width:"100%",fontFamily:"inherit","--store-accent":e.accent,"--store-accent-text":e.accentContrast,"--store-surface":e.surface1,"--store-card":e.surface0,"--store-border":e.border,"--store-text":e.textPrimary,"--store-muted":e.textSecondary,"--store-radius":`${o}px`,"--store-heading-weight":"800"},children:[(0,s.jsxs)("div",{style:{background:e.surface1,borderBottom:`1px solid ${e.border}`,padding:l?"7px 8px":"8px 12px",display:"flex",alignItems:"center",gap:8,flexDirection:"stacked"===a.header?"column":"row",justifyContent:"split"===a.header?"space-between":"flex-start",..."transparent"===a.header?{background:"transparent",borderBottom:"none"}:{}},children:["searchFirst"!==a.header&&(0,s.jsx)("span",{style:{fontSize:9,fontWeight:800,whiteSpace:"nowrap"},children:n}),(0,s.jsx)("span",{style:{flex:1,minWidth:0,height:l?12:14,borderRadius:999,background:e.surface0,border:`1px solid ${e.border}`}}),"searchFirst"===a.header&&(0,s.jsx)("span",{style:{fontSize:9,fontWeight:800,whiteSpace:"nowrap"},children:n}),(0,s.jsx)("span",{style:{width:l?12:14,height:l?12:14,borderRadius:5,background:e.accent}})]}),(0,s.jsx)(Y,{}),(0,s.jsx)(G,{variant:a.hero,mini:!0,slug:"",currency:null,minorUnit:0,tagline:n,about:null,products:r.slice(0,4).map((e,s)=>({id:String(s),name:e.name,handle:"",image:e.image,fromPrice:e.price})),categories:K}),(0,s.jsx)("div",{style:{display:"grid",gridTemplateColumns:`repeat(${d}, minmax(0, 1fr))`,gap:l?6:8,padding:l?"7px 8px 9px":"9px 12px 12px"},children:Array.from({length:d},(a,t)=>(0,s.jsx)(Z,{product:r[t%Math.max(r.length,1)],palette:e,radius:o,tall:c},t))})]})}let ee={shopByNeed:"تسوّق حسب الحاجة",ingredientLens:"عدسة المكوّنات",quickAdd:"إضافة سريعة",deliveryEstimate:"موعد الوصول",whatsappAsk:"اسأل على واتساب",sizeHelper:"مساعد المقاس",bestSellersRank:"الأكثر مبيعاً",stockNote:"ما تبقّى من المخزون"};function es({skins:e,installed:a,products:r,storeName:i,installing:o,onInstall:l}){let[d,p]=(0,n.useState)("mobile"),[h,x]=(0,n.useState)(null),m=(0,n.useMemo)(()=>[...new Set(e.map(e=>e.suggestedFor))],[e]),f=(0,n.useMemo)(()=>{let s=e.filter(e=>(0,A.isGalleryVoice)(e.key)||e.key===a);return h?s.filter(e=>e.suggestedFor===h):s},[e,h,a]),u=(0,n.useMemo)(()=>{if(!a)return f;let s=e.find(e=>e.key===a);return s?[s,...f.filter(e=>e.key!==a)]:f},[f,e,a]),g=(0,n.useMemo)(()=>A.STORE_FAMILIES.map(e=>({family:e,cards:u.filter(s=>(0,A.familyOfSkin)(s.key)===e.id&&s.key!==a)})).filter(e=>e.cards.length>0),[u,a]),b=(0,n.useMemo)(()=>a?e.find(e=>e.key===a)??null:null,[e,a]),y=(0,n.useMemo)(()=>u.filter(e=>null===(0,A.familyOfSkin)(e.key)),[u]);return(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-1.5",children:[(0,s.jsx)("button",{type:"button",onClick:()=>x(null),"aria-pressed":null===h,className:`rounded-full px-3 py-1 text-xs font-bold ${null===h?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:"الكل"}),m.map(e=>(0,s.jsx)("button",{type:"button",onClick:()=>x(e===h?null:e),"aria-pressed":h===e,className:`rounded-full px-3 py-1 text-xs font-bold ${h===e?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:e},e))]}),(0,s.jsx)("div",{role:"group","aria-label":"عرض المعاينة",className:"inline-flex overflow-hidden rounded-lg border border-[var(--sys-border)]",children:[["mobile","جوال",t.RiSmartphoneLine],["desktop","حاسوب",t.RiComputerLine]].map(([e,a,t])=>(0,s.jsxs)("button",{type:"button",onClick:()=>p(e),"aria-pressed":d===e,className:`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold ${d===e?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"text-[var(--sys-muted-foreground)]"}`,children:[(0,s.jsx)(t,{className:"h-4 w-4"})," ",a]},e))})]}),0===r.length&&(0,s.jsx)("p",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"لا منتجات في هذا المتجر بعد، فالمعاينات مرسومة بصناديق فارغة. أضف منتجاً واحداً وستراها بمنتجك واسمه وصورته."}),b&&(0,s.jsxs)("section",{className:"space-y-2",children:[(0,s.jsx)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قالبك الحالي"}),(0,s.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:v(b)})]}),g.map(({family:e,cards:a})=>(0,s.jsxs)("section",{className:"space-y-2",children:[(0,s.jsxs)("div",{children:[(0,s.jsxs)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:["عائلة «",e.name,"»"]}),(0,s.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:e.line})]}),(0,s.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:a.map(e=>v(e))})]},e.id)),y.filter(e=>e.key!==a).length>0&&(0,s.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:y.filter(e=>e.key!==a).map(e=>v(e))})]});function v(e){let n=e.key===a,p=(0,A.familyNoteAr)(e.key);return(0,s.jsxs)("div",{className:`rounded-lg border p-3 ${n?"border-[var(--sys-primary)] bg-[var(--sys-primary)]/5":"border-[var(--sys-border)] bg-[var(--sys-card)]"}`,children:[(0,s.jsx)("div",{className:"mb-2 flex items-start justify-between gap-2",children:(0,s.jsxs)("div",{className:"min-w-0",children:[(0,s.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[e.label,n&&(0,s.jsxs)("span",{className:"inline-flex items-center gap-0.5 rounded-full bg-[var(--sys-primary)] px-1.5 py-0.5 text-xs font-bold text-[var(--sys-primary-foreground)]",children:[(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4"})," مثبّت"]})]}),(0,s.jsx)("p",{className:"mt-0.5 truncate text-xs text-[var(--sys-muted-foreground)]",children:e.suggestedFor}),p&&(0,s.jsx)("p",{className:"mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:p})]})}),(0,s.jsx)("div",{className:"mobile"===d?"mx-auto max-w-[220px]":"",children:(0,s.jsx)(Q,{palette:e.palette,layout:e.layout,corners:e.corners,products:r,device:d,storeName:i})}),(0,s.jsxs)("div",{className:"mt-2.5 flex items-center justify-between gap-2",children:[(0,s.jsxs)("span",{className:"truncate text-xs text-[var(--sys-muted-foreground)]",children:["يبرز: ",ee[e.feature]??e.feature]}),(0,s.jsxs)(c.Button,{size:"sm",variant:n?"secondary":"primary",disabled:!!o,onClick:()=>l(e.key),children:[o===e.key&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),n?"أعد تثبيته":"ثبّته كمسوّدة"]})]})]},e.key)}}var ea=e.i(171747);let et=["light","dark","elegant","modern","minimal","studio","voyage","pulse","mega","souq","atelier","nova","bold"],er=[{id:"light",mode:"light",colors:{background:"#ffffff",surface:"#f2f8fd",raised:"#ffffff",primary:"#0077c0",primarySoft:"#e3f2fc",secondary:"#0b5f96",text:"#111827",muted:"#6b7280",inverse:"#ffffff",border:"#d6e6f2",success:"#1a7f4b",warning:"#b7791f",danger:"#d72c0d"},navbar:"#ffffff",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"dark",mode:"dark",colors:{background:"#121417",surface:"#1d2228",raised:"#252b33",primary:"#00c896",primarySoft:"#123d33",secondary:"#65d6ad",text:"#f4f6f8",muted:"#a8b0ba",inverse:"#08110e",border:"#38414c",success:"#00c896",warning:"#f6ad55",danger:"#ff6b6b"},navbar:"#1d2228",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"elegant",mode:"light",colors:{background:"#fdf8f0",surface:"#f5ecdf",raised:"#fffaf3",primary:"#8b6914",primarySoft:"#efe2bf",secondary:"#6f4e37",text:"#21170d",muted:"#735f48",inverse:"#fffaf3",border:"#dac9ad",success:"#4a7c59",warning:"#b7791f",danger:"#9f2a1d"},navbar:"#fffaf3",radius:{sm:"2px",md:"4px",lg:"8px",button:"2px",card:"4px",field:"2px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"modern",mode:"light",colors:{background:"#ffffff",surface:"#f4f6fb",raised:"#ffffff",primary:"#5c6ac4",primarySoft:"#eceffd",secondary:"#00848e",text:"#202a36",muted:"#637381",inverse:"#ffffff",border:"#dfe3e8",success:"#108043",warning:"#c05717",danger:"#de3618"},navbar:"#ffffff",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"minimal",mode:"light",colors:{background:"#ffffff",surface:"#f6f6f6",raised:"#ffffff",primary:"#111111",primarySoft:"#eeeeee",secondary:"#4b5563",text:"#111111",muted:"#6f6f6f",inverse:"#ffffff",border:"#dedede",success:"#1f7a4d",warning:"#a16207",danger:"#b91c1c"},navbar:"#ffffff",radius:{sm:"0px",md:"2px",lg:"4px",button:"0px",card:"2px",field:"0px"},shadow:{sm:"none",md:"0 1px 0 var(--store-border)",lg:"0 8px 28px rgba(17, 17, 17, 0.10)"}},{id:"studio",mode:"light",colors:{background:"#ffffff",surface:"#f5f5f5",raised:"#ffffff",primary:"#111111",primarySoft:"#f2f2f2",secondary:"#444444",text:"#222222",muted:"#707070",inverse:"#ffffff",border:"#e6e6e6",success:"#1f7a4d",warning:"#a15c00",danger:"#d61f26"},navbar:"#ffffff",radius:{sm:"3px",md:"4px",lg:"6px",button:"3px",card:"4px",field:"3px"},shadow:{sm:"none",md:"0 6px 20px rgba(0, 0, 0, 0.08)",lg:"0 12px 32px rgba(0, 0, 0, 0.10)"}},{id:"voyage",mode:"light",colors:{background:"#fbf8f4",surface:"#f1ebe3",raised:"#ffffff",primary:"#2a211c",primarySoft:"#efe6dc",secondary:"#8a4f2f",text:"#2a211c",muted:"#6e625a",inverse:"#ffffff",border:"#e4d9cc",success:"#4d6b3c",warning:"#9a5b12",danger:"#b3262d"},navbar:"#fbf8f4",radius:{sm:"999px",md:"14px",lg:"20px",button:"999px",card:"14px",field:"12px"},shadow:{sm:"none",md:"0 10px 30px rgba(42, 33, 28, 0.08)",lg:"0 18px 44px rgba(42, 33, 28, 0.12)"}},{id:"pulse",mode:"light",colors:{background:"#ffffff",surface:"#f5f3ff",raised:"#ffffff",primary:"#6d28d9",primarySoft:"#ede9fe",secondary:"#ff6b4a",text:"#16121f",muted:"#6b6480",inverse:"#ffffff",border:"#e7e3f3",success:"#15803d",warning:"#b45309",danger:"#c8341c"},navbar:"#ffffff",radius:{sm:"10px",md:"16px",lg:"24px",button:"999px",card:"16px",field:"12px"},shadow:{sm:"0 2px 8px rgba(22, 18, 31, 0.05)",md:"0 16px 36px rgba(109, 40, 217, 0.14)",lg:"0 24px 56px rgba(22, 18, 31, 0.16)"}},{id:"mega",mode:"light",colors:{background:"#ffffff",surface:"#f3f5f7",raised:"#ffffff",primary:"#111111",primarySoft:"#e6f7fc",secondary:"#00a8d8",text:"#111111",muted:"#5f6670",inverse:"#ffffff",border:"#e4e7eb",success:"#16794a",warning:"#a35a00",danger:"#d4202c"},navbar:"#ffffff",radius:{sm:"8px",md:"12px",lg:"18px",button:"999px",card:"12px",field:"999px"},shadow:{sm:"none",md:"0 10px 28px rgba(17, 17, 17, 0.10)",lg:"0 18px 44px rgba(17, 17, 17, 0.14)"}},{id:"souq",mode:"light",colors:{background:"#ffffff",surface:"#f4f6f9",raised:"#ffffff",primary:"#071b33",primarySoft:"#e8edf4",secondary:"#ffb020",text:"#0d1b2a",muted:"#5b6573",inverse:"#ffffff",border:"#e3e7ee",success:"#16794a",warning:"#9a5b00",danger:"#d1242f"},navbar:"#ffffff",radius:{sm:"8px",md:"12px",lg:"16px",button:"10px",card:"12px",field:"10px"},shadow:{sm:"0 1px 3px rgba(7, 27, 51, 0.06)",md:"0 10px 26px rgba(7, 27, 51, 0.12)",lg:"0 18px 44px rgba(7, 27, 51, 0.16)"}},{id:"atelier",mode:"light",colors:{background:"#ffffff",surface:"#f6f5f3",raised:"#ffffff",primary:"#111111",primarySoft:"#f3f1ed",secondary:"#a8835a",text:"#111111",muted:"#6b6b6b",inverse:"#ffffff",border:"#e7e5e1",success:"#2f6b45",warning:"#9a6a12",danger:"#c8281e"},navbar:"#ffffff",radius:{sm:"0px",md:"0px",lg:"0px",button:"0px",card:"0px",field:"0px"},shadow:{sm:"none",md:"0 8px 24px rgba(0, 0, 0, 0.06)",lg:"0 16px 40px rgba(0, 0, 0, 0.08)"}},{id:"nova",mode:"light",colors:{background:"#ffffff",surface:"#f7f4ef",raised:"#ffffff",primary:"#000000",primarySoft:"#f3efe8",secondary:"#e0533d",text:"#111111",muted:"#666666",inverse:"#ffffff",border:"#ebe7e0",success:"#2b7a4b",warning:"#a66300",danger:"#da3f3f"},navbar:"#ffffff",radius:{sm:"6px",md:"12px",lg:"18px",button:"999px",card:"12px",field:"999px"},shadow:{sm:"none",md:"0 10px 28px rgba(0, 0, 0, 0.07)",lg:"0 18px 44px rgba(0, 0, 0, 0.10)"}},{id:"bold",mode:"dark",colors:{background:"#0f0f10",surface:"#1a1a1c",raised:"#242427",primary:"#ff4d00",primarySoft:"#3b1a0d",secondary:"#ffbe00",text:"#f7f7f7",muted:"#b7b7bd",inverse:"#111111",border:"#3a3a40",success:"#22c55e",warning:"#ffbe00",danger:"#ff5c5c"},navbar:"#080808",radius:{sm:"6px",md:"8px",lg:"10px",button:"6px",card:"8px",field:"6px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}}],ei=new Map(er.map(e=>[e.id,e]));function en(e){return"string"==typeof e&&ei.has(e)?ei.get(e)??null:null}let eo=["sharp","soft","round"],el=Object.freeze({sharp:{card:"4px",button:"4px",field:"4px"},soft:{card:"14px",button:"10px",field:"10px"},round:{card:"20px",button:"999px",field:"999px"}}),ed=e=>"none"===e?"0 0 0 0 transparent":e,ec=[{id:"atelier-fashion",look:"atelier",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["banners","brands","ctaBanner","marquee","newsletter","reviews"]},{id:"nova-main",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"gallery"},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["newsletter","reviews"]},{id:"nova-home",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","newsletter"]},{id:"nova-print",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","newsletter"]},{id:"nova-beauty",look:"nova",blocks:[{type:"slider"},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["banners","newsletter","reviews","whatsapp"]},{id:"jewelry",look:"elegant",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"gallery"}],left:["marquee","newsletter","reviews"]},{id:"sneakers",look:"bold",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"gallery"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["brands","marquee","newsletter"]},{id:"tech",look:"modern",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","brands","newsletter"]},{id:"furniture",look:"atelier",blocks:[{type:"slider"},{type:"gallery"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["marquee","newsletter"]},{id:"coffee",look:"voyage",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1}],left:["banners","marquee","newsletter","reviews","whatsapp"]},{id:"kids",look:"pulse",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"trust"}],left:["banners","newsletter","reviews"]},{id:"everyday",look:"light",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["budget","categoryRow","ctaBanner","newsletter"]},{id:"boutique",look:"studio",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!0}],left:["brands","copy","ctaBanner","newsletter","reviews"]},{id:"flash",look:"pulse",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"priceAsc",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"faq"}],left:["brands","countdown"]},{id:"lifestyle",look:"voyage",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0}],left:["categoryRow","copy","ctaBanner","newsletter","reviews"]},{id:"mega",look:"mega",blocks:[{type:"slider"},{type:"trust"},{type:"catalog",source:"products",sort:"priceAsc",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1}],left:["brands","budget","categoryRow","copy","countdown","ctaBanner","newsletter"]},{id:"souq",look:"souq",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"priceAsc",limit:12,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["brands","budget","categoryRow","copy","ctaBanner"]},{id:"showcase",look:"minimal",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"trust"},{type:"faq"}],left:["copy","newsletter"]}];function ep(e){let s=e.colors;return[s.background,s.surface,s.primary,s.secondary,s.text]}ec.map(e=>[e.id,e]);let eh=Object.freeze({shelf:"منتجات المتجر",newest:"وصل حديثاً",best:"الأكثر مبيعاً (من الطلبات المسلَّمة)",priceAsc:"الأقل سعراً"}),ex=Object.freeze({marquee:"الشريط المتحرك (عباراته عباراتهم — شريط الإعلانات بالترويسة يحمل عباراتك)",banners:"بانرات العروض (صورها ونصوصها وروابطها لهم)",ctaBanner:"بانر الدعوة (جملته وزره لهم)",whatsapp:"قسم واتساب (زر واتساب العائم موجود بكل متجر)",countdown:"العدّاد التنازلي (تاريخه مخترع — عدّادنا يحتاج نهاية عرض حقيقية)",copy:"العناوين والنصوص والصور (كلامهم وصورهم)",brands:"الماركات (ما في سجل ماركات هنا)",newsletter:"النشرة البريدية (ما في تسجيل إيميلات هنا)",budget:"تسوّق حسب الميزانية (ما في قسم لهيك بعد)",categoryRow:"صفوف الأقسام (أرقام أقسامهم ما بتعني شي بمتجرك)",reviews:"آراء العملاء (بالرئيسية ما في منتج، فما بتطلع تقييمات طلبات مسلَّمة)"}),em={light:{label:"فاتح",line:"متجر فاتح ومريح مع لون أزرق واضح."},dark:{label:"غامق",line:"خلفيات غامقة هادية مع أزرار خضرا ساطعة."},elegant:{label:"أنيق",line:"ألوان فخمة دافية مع لمسات ذهبية هادية."},modern:{label:"عصري",line:"نيلي هندسي بإحساس متجر حديث ومرتب."},minimal:{label:"بسيط",line:"أبيض وأسود بأسلوب مجلة وخلفيات هادية."},studio:{label:"ستوديو",line:"شكل محل إكسسوارات أبيض: خط وأزرار سودا."},voyage:{label:"رحلة",line:"شكل مجلة دافي: ألوان رملية، كروت ناعمة وأزرار دائرية."},pulse:{label:"نبض",line:"متجر حيوي: بنفسجي ومرجاني، كروت دائرية."},mega:{label:"ميجا",line:"شكل متجر كبير: أبيض وأسود مع سماوي ساطع، أزرار دائرية وشارات عروض."},souq:{label:"سوق",line:"شكل سوق محلي: كحلي غامق مع عنبري دافي."},atelier:{label:"أتيليه",line:"شكل دار أزياء: أبيض وأسود، زوايا حادة."},nova:{label:"نوفا",line:"شكل عصري لكل المجالات: أقسام كريمية ناعمة، صور دائرية الزوايا، أزرار سودا دائرية وكروت منتجات نظيفة."},bold:{label:"قوية",line:"متجر بتباين عالي مع أزرار برتقالية قوية."}},ef={"atelier-fashion":"دار الأزياء","nova-main":"نوفا للأزياء","nova-home":"بيت دافي","nova-print":"مطبوعات وهدايا","nova-beauty":"روتين العناية",jewelry:"مجوهرات راقية",sneakers:"إصدار الأحذية",tech:"متجر التكنولوجيا",furniture:"مساحات المعيشة",coffee:"قهوة وحلويات",kids:"الصغار",everyday:"السوق اليومي",boutique:"بوتيك",flash:"عروض سريعة",lifestyle:"لايف ستايل دافي",mega:"ميجا ستور",souq:"سوق محلي",showcase:"عرض بسيط"};function eu({current:e,installing:a,onTry:r,onInstallDesign:i}){return(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsxs)("div",{children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"الثيمات"}),(0,s.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"الثيم بيغيّر الألوان والزوايا والظلال بس — منتجاتك وعروضك ونصوصك وطلباتك ما بتتغيّر. «جرّبه» بيبيّن التغيير هون غير محفوظ."}),(0,s.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 xl:grid-cols-3",children:er.map(a=>{let i=e===a.id,n=em[a.id];return(0,s.jsxs)("div",{className:`rounded-lg border p-3 ${i?"border-[var(--sys-primary)]":"border-[var(--sys-border)]"}`,children:[(0,s.jsxs)("div",{className:"flex items-center justify-between gap-2",children:[(0,s.jsx)("span",{className:"flex overflow-hidden rounded-md border border-[var(--sys-border)]","aria-hidden":!0,children:ep(a).map((e,a)=>(0,s.jsx)("span",{className:"h-6 w-6",style:{background:e}},a))}),(0,s.jsxs)("span",{className:"flex items-center gap-1 text-xs text-[var(--sys-muted-foreground)]",children:["dark"===a.mode?(0,s.jsx)(t.RiMoonLine,{className:"h-4 w-4"}):(0,s.jsx)(t.RiSunLine,{className:"h-4 w-4"}),"dark"===a.mode?"غامق":"فاتح"]})]}),(0,s.jsx)("p",{className:"mt-2 text-sm font-bold text-[var(--sys-heading)]",children:n?.label??a.id}),(0,s.jsx)("p",{className:"mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:n?.line}),(0,s.jsx)("div",{className:"mt-2",children:i?(0,s.jsxs)("span",{className:"inline-flex items-center gap-1 text-xs font-bold text-[var(--sys-primary)]",children:[(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4"})," مستخدم"]}):(0,s.jsx)(c.Button,{size:"sm",variant:"secondary",onClick:()=>r(a),children:"جرّبه"})})]},a.id)})})]}),(0,s.jsxs)("div",{children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"تصاميم جاهزة للصفحة الرئيسية"}),(0,s.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"كل تصميم بيرتّب أقسام صفحتك الرئيسية من بلوكاتنا ويلبّسها ثيمه. ما بينقل ولا جملة ولا صورة ولا رقم — الصور صورك، و«الأكثر مبيعاً» من طلباتك المسلَّمة بس."}),(0,s.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 xl:grid-cols-3",children:ec.map(e=>{let r=en(e.look);return(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-3",children:[(0,s.jsxs)("div",{className:"flex items-center justify-between gap-2",children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:ef[e.id]??e.id}),r&&(0,s.jsx)("span",{className:"flex overflow-hidden rounded-md border border-[var(--sys-border)]","aria-hidden":!0,children:ep(r).map((e,a)=>(0,s.jsx)("span",{className:"h-4 w-4",style:{background:e}},a))})]}),(0,s.jsxs)("p",{className:"mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:["بثيم «",em[e.look]?.label??e.look,"»"]}),(0,s.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-foreground)]",children:e.blocks.map(e=>"catalog"===e.type?eh[e.sort]+(1===e.limit?" — منتج واحد كبير":""):ea.SECTION_LABEL[e.type]).join(" ← ")}),e.left.length>0&&(0,s.jsxs)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:["ما بينتقل معه: ",e.left.map(e=>ex[e]).join(" · ")]}),(0,s.jsx)("div",{className:"mt-2",children:(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",disabled:!!a,onClick:()=>i(e.id),children:[a===e.id&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"ثبّته كمسوّدة"]})})]},e.id)})})]})]})}let eg=[["home","الرئيسية"],["products","كل المنتجات"],["category","قسم"],["product","منتج"],["search","بحث"],["cart","السلة"]];function eb({unsaved:e,onClose:a}){let[r,i]=(0,n.useState)("home"),[o,l]=(0,n.useState)("desktop"),[d,p]=(0,n.useState)(null),[h,m]=(0,n.useState)(null),[f,u]=(0,n.useState)(0),g=(0,n.useCallback)(async e=>{m(null),p(null);try{let s=await (0,x.apiJson)("/api/store/preview",{method:"POST",body:JSON.stringify({page:e})});p(s.href)}catch{m("تعذّر فتح المعاينة")}},[]);return(0,n.useEffect)(()=>{g(r)},[g,r]),(0,s.jsxs)("div",{className:"fixed inset-0 z-50 flex flex-col bg-[var(--sys-card)]",dir:"rtl",role:"dialog","aria-label":"المعاينة الحقيقية",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sys-border)] p-2",children:[(0,s.jsx)("div",{className:"flex flex-wrap items-center gap-1",role:"group","aria-label":"الصفحة",children:eg.map(([e,a])=>(0,s.jsx)("button",{type:"button","aria-pressed":r===e,onClick:()=>i(e),className:`rounded-full px-3 py-1 text-xs font-bold ${r===e?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:a},e))}),(0,s.jsxs)("div",{className:"flex items-center gap-1",children:[(0,s.jsx)("div",{role:"group","aria-label":"العرض",className:"inline-flex overflow-hidden rounded-lg border border-[var(--sys-border)]",children:[["desktop","حاسوب",t.RiComputerLine],["mobile","جوال",t.RiSmartphoneLine]].map(([e,a,t])=>(0,s.jsx)("button",{type:"button","aria-pressed":o===e,"aria-label":a,onClick:()=>l(e),className:`px-2.5 py-1.5 ${o===e?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"text-[var(--sys-muted-foreground)]"}`,children:(0,s.jsx)(t,{className:"h-4 w-4"})},e))}),(0,s.jsx)(c.Button,{size:"sm",variant:"secondary","aria-label":"حدّث",onClick:()=>u(e=>e+1),children:(0,s.jsx)(t.RiRefreshLine,{className:"h-4 w-4"})}),(0,s.jsx)(c.Button,{size:"sm",variant:"secondary","aria-label":"أغلق المعاينة",onClick:()=>{(0,x.apiFetch)("/api/store/preview",{method:"POST",body:JSON.stringify({off:!0})}).catch(()=>{}),a()},children:(0,s.jsx)(t.RiCloseLine,{className:"h-4 w-4"})})]})]}),(0,s.jsx)("p",{className:"border-b border-[var(--sys-border)] bg-[var(--sys-surface)] p-2 text-xs text-[var(--sys-muted-foreground)]",children:e?"عندك تغييرات غير محفوظة — المعاينة بتعرض المسوّدة المحفوظة بس. احفظ المسوّدة ثم حدّث.":"هيك رح يشوف الزبون متجرك بعد «انشر». هلّق لسّا بيشوف المنشور. نموذج الطلب هون هو المنشور حالياً."}),(0,s.jsx)("div",{className:"flex min-h-0 flex-1 justify-center overflow-auto bg-[var(--sys-surface)] p-2",children:h?(0,s.jsx)("p",{className:"p-6 text-sm text-[var(--sys-destructive)]",children:h}):d?(0,s.jsx)("iframe",{src:d,title:"المعاينة الحقيقية",className:"h-full rounded-lg border border-[var(--sys-border)] bg-white",style:{width:"mobile"===o?390:"100%"}},`${d}-${f}`):(0,s.jsx)("span",{className:"p-6",children:(0,s.jsx)(t.RiLoader4Line,{className:"h-5 w-5 animate-spin text-[var(--sys-muted-foreground)]"})})})]})}var ey=e.i(709117),ev=e.i(681307),ew=e.i(416190);let ej=ev.z.string().regex(/^#[0-9a-fA-F]{6}$/,"لون غير صالح"),eN=ev.z.object({heading:ew.fontValueSchema.optional(),menu:ew.fontValueSchema.optional()}),ek=ev.z.object({background:ej.optional(),success:ej.optional(),warning:ej.optional(),danger:ej.optional(),accentTint:ej.optional(),surface1:ej.optional(),textPrimary:ej.optional(),textSecondary:ej.optional(),border:ej.optional(),accentContrast:ej.optional(),surface2:ej.optional(),price:ej.optional(),priceCompare:ej.optional(),offerBadge:ej.optional()}),eS=Object.freeze({background:"--store-page",surface1:"--store-card",surface2:"--store-surface-2",textPrimary:"--store-text",textSecondary:"--store-muted",border:"--store-border",accentTint:"--store-accent-tint",accentContrast:"--store-accent-text",price:"--store-price",priceCompare:"--store-price-compare",offerBadge:"--store-offer-badge",success:"--store-success",warning:"--store-warning",danger:"--store-danger"});Object.freeze({secondary:"textPrimary",primaryLight:"accentTint",secondaryLight:"textSecondary"});let eC=ev.z.object({header:ev.z.enum(ey.LAYOUT_SLOTS.header).optional(),hero:ev.z.enum(ey.LAYOUT_SLOTS.hero).optional(),categoryNav:ev.z.enum(ey.LAYOUT_SLOTS.categoryNav).optional(),productCard:ev.z.enum(ey.LAYOUT_SLOTS.productCard).optional(),categoryPage:ev.z.enum(ey.LAYOUT_SLOTS.categoryPage).optional(),productPage:ev.z.enum(ey.LAYOUT_SLOTS.productPage).optional(),cart:ev.z.enum(ey.LAYOUT_SLOTS.cart).optional()}).strict(),eL={header:"minimal",hero:"productFirst",categoryNav:"chips",productCard:"portrait",categoryPage:"grid3",productPage:"galleryTop",cart:"page"},eT=ev.z.object({height:ev.z.number().int().min(48).max(160).default(72),background:ej.optional(),sticky:ev.z.boolean().default(!0),onFrontPage:ev.z.boolean().default(!0),logoHeight:ev.z.number().int().min(28).max(80).optional()}),eR=ev.z.object({enabled:ev.z.boolean().default(!1),mode:ev.z.enum(["scroll","static"]).default("scroll"),phone:ev.z.boolean().default(!1),items:ev.z.array(ev.z.string().trim().max(80)).max(6).default([])}),ez=["none","subtle","full"],eE=ev.z.object({copyright:ev.z.string().trim().max(160).default("")}),eO=ev.z.object({priceStyle:ev.z.enum(["plain","with_compare"]).default("plain"),showStock:ev.z.boolean().default(!1),discountBadge:ev.z.boolean().default(!0),imageOrder:ev.z.enum(["as_uploaded","newest_first"]).default("as_uploaded")}),eA=["name","phone","altPhone","region","address","note"],eI=["name","phone","region","address"],e$=ev.z.object({fieldOrder:ev.z.array(ev.z.enum(eA)).max(eA.length).default([...eA]),required:ev.z.array(ev.z.enum(eA)).max(eA.length).default([]),hidden:ev.z.array(ev.z.enum(eA)).max(eA.length).default([]),submitText:ev.z.string().trim().max(40).default(""),buttonColor:ej.optional(),afterOrderMessage:ev.z.string().trim().max(300).default("")}),eP=ev.z.object({enabled:ev.z.boolean().default(!0),label:ev.z.string().trim().max(40).default("")}),eB=ev.z.object({coverImage:ev.z.string().regex(/^(|\/[A-Za-z0-9/_.\-]*)$/).max(300).default("")});ew.landingThemeSchema.extend({fonts:eN.optional(),colors:ek.optional(),header:eT.optional(),footer:eE.optional(),product:eO.optional(),checkout:e$.optional(),cartBar:eP.optional(),home:eB.optional(),layout:eC.optional(),template:ev.z.string().trim().min(1).max(40).optional(),family:ev.z.enum(A.FAMILY_IDS).optional(),discreetPacking:ev.z.boolean().optional(),look:ev.z.enum(et).optional(),radius:ev.z.enum(eo).optional(),motion:ev.z.enum(ez).optional(),ticker:eR.optional(),highlight:ej.optional()});let eF={...ew.DEFAULT_THEME,fonts:{},colors:{},header:eT.parse({}),footer:eE.parse({}),product:eO.parse({}),checkout:e$.parse({}),cartBar:eP.parse({}),home:eB.parse({}),layout:{}};function eD(e){let s=e.header?.logoHeight;return s?Math.min(s,(e.header?.height??72)-12):null}ev.z.enum(et),ev.z.enum(eo),ev.z.enum(ez),Object.keys(ew.landingThemeSchema.shape);let eH=Object.freeze({surface0:eS.background,surface1:eS.surface1,surface2:eS.surface2,textPrimary:eS.textPrimary,textSecondary:eS.textSecondary,border:eS.border,accent:"--store-accent",accentContrast:eS.accentContrast,price:eS.price,priceCompare:eS.priceCompare,offerBadge:eS.offerBadge,success:eS.success,warning:eS.warning,danger:eS.danger});function eU(e){let s=function(e){let s,a,t,r=(0,ew.paletteFor)(e),i={...(0,ew.paletteVars)(r),"--store-price":r.text,"--store-price-compare":r.muted,"--store-offer-badge":r.accent,"--store-success":ew.STATE_COLORS.success,"--store-warning":ew.STATE_COLORS.warning,"--store-danger":ew.STATE_COLORS.danger,"--store-header-h":`${e.header?.height??72}px`,"--store-header-bg":e.header?.background??r.cardBg,...(s={},(a=en(e.look))&&(s["--store-radius"]=a.radius.card,s["--look-btn-r"]=a.radius.button,s["--look-field-r"]=a.radius.field,s["--look-shadow"]=ed(a.shadow.sm),s["--look-lift"]=ed(a.shadow.md)),(t=e.radius&&el[e.radius])&&(s["--store-radius"]=t.card,s["--look-btn-r"]=t.button,s["--look-field-r"]=t.field),s)},n=e.highlight;n&&(i["--store-highlight"]=n,i["--store-highlight-ink"]=(0,ew.readableOn)(n),i["--store-offer-badge"]=n);let o=eD(e);for(let s of(o&&(i["--store-logo-h"]=`${o}px`),Object.keys(eS))){let a=e.colors?.[s];a&&(i[eS[s]]=a)}return i}(e),a={};for(let[e,t]of Object.entries(eH)){let r=s[t];r&&(a[e]=r)}return a}let e_={header:{title:"الترويسة",hint:"البحث والسلة وزر واتساب موجودة في كل نسخة — ما يتغيّر هو ترتيبها"},hero:{title:"أول الشاشة",hint:"ما تفتح به الصفحة الرئيسية — منتجات أو عروض أو فئات، لا اسم المتجر وحده"},categoryNav:{title:"تنقّل الفئات",hint:"كيف يصل المشتري من فئة إلى أخرى"},productCard:{title:"بطاقة المنتج",hint:"شكل البطاقة في الرفّ"},categoryPage:{title:"صفحة الفئة",hint:"كثافة الشبكة داخل الفئة"},productPage:{title:"صفحة المنتج",hint:"مكان الصور من التفاصيل"},cart:{title:"السلة",hint:"تفتح كدرج جانبي أو كصفحة"}},eM={minimal:"بسيطة",searchFirst:"البحث أولاً",split:"مفرودة",stacked:"صفّان",transparent:"شفافة",productFirst:"منتجات",offerStrip:"شريط عروض",categoryTiles:"مربّعات فئات",editorial:"عنوان وجملة",slider:"شرائح",chips:"أزرار",tiles:"مربّعات",sidebar:"عمود جانبي",dropdown:"قائمة منسدلة",portrait:"طولية",square:"مربّعة",wide:"عريضة",compact:"مضغوطة",grid2:"عمودان",grid3:"ثلاثة أعمدة",list:"قائمة",mixed:"مختلطة",gallerySide:"الصور بالجانب",galleryTop:"الصور بالأعلى",sticky:"الطلب ملتصق",drawer:"درج جانبي",page:"صفحة"};function eJ({layout:e,onChange:a,cartApplies:r}){let i={...eL,...e??{}},n=Object.keys(ey.LAYOUT_SLOTS).filter(e=>"cart"!==e||r);return(0,s.jsx)("div",{className:"space-y-4",children:n.map(e=>(0,s.jsxs)("div",{children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:e_[e].title}),(0,s.jsx)("p",{className:"mb-2 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:e_[e].hint}),(0,ey.retiredNoteAr)(e,i[e])&&(0,s.jsxs)("p",{className:"mb-2 flex items-start gap-1.5 rounded-lg bg-[var(--sys-warning-soft)] px-2.5 py-1.5 text-xs leading-relaxed text-[var(--sys-warning)]",children:[(0,s.jsx)(t.RiAlertLine,{className:"mt-0.5 h-4 w-4 shrink-0"}),(0,ey.retiredNoteAr)(e,i[e])]}),(0,s.jsx)("div",{role:"group","aria-label":e_[e].title,className:"flex flex-wrap gap-1.5",children:(0,ey.liveVariants)(e).map(t=>{let r=i[e]===t;return(0,s.jsx)("button",{type:"button","aria-pressed":r,onClick:()=>a(e,t),className:`rounded-full px-3 py-1 text-xs font-bold ${r?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)] hover:border-[var(--sys-primary)]"}`,children:eM[t]??t},t)})})]},e))})}var eq=e.i(73835);function eV({theme:e,onFix:a}){let r=eU(e),i=eq.CONTRAST_PAIRS.flatMap(e=>{let s=r[e.fg],a=r[e.bg];if(!s||!a)return[];let t=(0,ew.contrastRatio)(s,a);return t>=e.min?[]:[{pair:e,fg:s,bg:a,ratio:t,nearest:(0,ew.nearestPassing)(s,a,e.min)}]});return 0===i.length?null:(0,s.jsxs)("div",{role:"alert",className:"rounded-lg border border-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] p-3",children:[(0,s.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-destructive)]",children:[(0,s.jsx)(t.RiErrorWarningLine,{className:"h-4 w-4"}),1===i.length?"لونٌ لا يُقرأ":`${i.length} ألوان لا تُقرأ`]}),(0,s.jsx)("p",{className:"mb-2 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"النصّ على خلفيته يحتاج تبايناً ٤٫٥ على الأقل، وإلا صار غير مقروء على شاشة في الشمس أو لعينٍ ضعيفة."}),(0,s.jsx)("ul",{className:"space-y-1.5",children:i.map(({pair:e,fg:t,bg:r,ratio:i,nearest:n})=>{let o=eq.ROLE_THEME_FIELD[e.fg];return(0,s.jsxs)("li",{className:"flex flex-wrap items-center gap-2 text-xs",children:[(0,s.jsxs)("span",{className:"inline-flex items-center gap-1",children:[(0,s.jsx)("span",{"aria-hidden":!0,className:"inline-block h-4 w-4 rounded border border-[var(--sys-border)]",style:{background:r,color:t}}),(0,s.jsx)("span",{className:"font-semibold text-[var(--sys-foreground)]",children:e.what})]}),(0,s.jsxs)("span",{className:"text-[var(--sys-muted)]",dir:"ltr",children:[i.toFixed(1),":1 < ",e.min,":1"]}),n&&o?(0,s.jsxs)("button",{type:"button",onClick:()=>a(o,n),className:"inline-flex items-center gap-1 rounded-full border border-[var(--sys-border)] px-2 py-0.5 font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,s.jsx)("span",{"aria-hidden":!0,className:"inline-block h-4 w-4 rounded-full border border-[var(--sys-border)]",style:{background:n}}),"استعمل أقرب لون ناجح"]}):(0,s.jsx)("span",{className:"text-[var(--sys-muted)]",children:n?"غيّره من الضابط الخاص به فوق":"لا درجة من هذا اللون تنجح على هذه الخلفية — غيّر الخلفية أو اللون"})]},`${e.fg}-${e.bg}`)})})]})}var eW=e.i(103812),eG=e.i(418881),eY=e.i(645928),eK=e.i(477183),eX=e.i(786350),eZ=e.i(76590),eQ=e.i(807311),e0=e.i(857757),e1=e.i(188216),e4=e.i(547223),e2=e.i(553956);function e5({theme:e,products:a,storeName:r,unpublished:i=!1}){let[o,l]=(0,n.useState)("mobile"),d=(0,n.useMemo)(()=>eU(e),[e]),c=(0,n.useMemo)(()=>Object.fromEntries(Object.keys(eL).map(s=>{let a;return[s,(a=e.layout?.[s]??(e.family?function(e,s){let a=(0,A.familyById)(e);if(a)return a.layout[s]}(e.family,s):void 0)??eL[s],(0,ey.effectiveVariant)(s,a))]})),[e]);return(0,s.jsxs)("div",{className:"flex min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)]",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sys-border)] px-3 py-2",children:[(0,s.jsxs)("div",{className:"min-w-0",children:[(0,s.jsx)("p",{className:"text-xs font-semibold text-[var(--sys-heading)]",children:"معاينة مباشرة"}),(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:i?"هذه مسوّدتك — الزبون ما زال يرى الشكل المنشور":"هذا شكل متجرك كما تضبطه الآن"})]}),(0,s.jsx)("div",{role:"group","aria-label":"عرض المعاينة",className:"flex gap-0.5 rounded-lg border border-[var(--sys-border)] p-0.5",children:[["mobile","جوال",t.RiSmartphoneLine],["desktop","حاسوب",t.RiComputerLine]].map(([e,a,t])=>(0,s.jsxs)("button",{type:"button","aria-pressed":o===e,onClick:()=>l(e),className:`min-h-11 md:min-h-0 flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${o===e?"bg-[var(--sys-primary-soft)] text-[var(--sys-primary)]":"text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)]"}`,children:[(0,s.jsx)(t,{className:"h-4 w-4"})," ",a]},e))})]}),(0,s.jsxs)("div",{className:"min-h-0 flex-1 overflow-auto bg-[var(--sys-surface)] p-3",children:[(0,s.jsx)("div",{className:"mobile"===o?"mx-auto max-w-xs":"",children:(0,s.jsx)(Q,{palette:d,layout:c,corners:e.corners,products:a,device:o,storeName:r})}),(0,s.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:"مصغّرة: بترسم الألوان والترتيب وشكل البطاقة بمنتجاتك. الخطوط ما بتتحمّل هنا — نموذج كل خط مكتوب بجانب اختياره."})]})]})}let e3=["#b8256e","#e11d48","#ea580c","#f59e0b","#16a34a","#0d9488","#2563eb","#4f46e5","#7c3aed","#0f172a","#8b5a2b","#be123c"],e8=[{key:"gallery",label:"معرض القوالب",icon:t.RiLayoutGridLine},{key:"general",label:"عام",icon:t.RiPaletteLine},{key:"layout",label:"الترتيب",icon:t.RiLayoutGridLine},{key:"chrome",label:"الترويسة والتذييل",icon:t.RiLayoutTopLine},{key:"product",label:"إعدادات المنتج",icon:t.RiShoppingBagLine},{key:"checkout",label:"الدفع",icon:t.RiBankCardLine},{key:"cart",label:"شريط السلة السفلي",icon:t.RiLayoutBottomLine},{key:"home",label:"صورة الغلاف",icon:t.RiImageLine}],e6=[{key:"background",label:"الصفحة",hint:"ورق الصفحة"},{key:"surface1",label:"البطاقة",hint:"سطح البطاقة فوق الصفحة"},{key:"surface2",label:"سطح ثالث",hint:"شريط الفرز وورقة الفلاتر"},{key:"textPrimary",label:"النص",hint:"العناوين والنص الغامق"},{key:"textSecondary",label:"نص خافت",hint:"الشروح والملاحظات"},{key:"border",label:"الحدود",hint:"الخطوط والفواصل"},{key:"accentTint",label:"أساسي فاتح",hint:"خلفية الشارات والصفوف المختارة"},{key:"accentContrast",label:"نص الزر",hint:"ما يُكتب فوق اللون الأساسي"},{key:"price",label:"السعر",hint:"رقم السعر على البطاقة"},{key:"priceCompare",label:"قبل الخصم",hint:"السعر المشطوب بجانبه"},{key:"offerBadge",label:"شارة العرض",hint:"شارة نسبة الخصم على المنتج"},{key:"success",label:"نجاح",hint:"محصَّل · تم"},{key:"warning",label:"تحذير",hint:"يحتاج انتباه"},{key:"danger",label:"خطر",hint:"متأخر · خسارة"}],e9={name:"الاسم",phone:"الهاتف",altPhone:"هاتف بديل",region:"المحافظة",address:"العنوان",note:"ملاحظة"},e7="mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",se="mt-1 block text-xs leading-relaxed text-[var(--sys-muted-foreground)]",ss="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function sa(){let[e,a]=(0,n.useState)(null),r=(0,N.useHistory)(eF),i=r.value,o=e=>r.set("function"==typeof e?e(r.value):e);(0,N.useUndoKeys)(r);let[l,d]=(0,n.useState)(eF),[h,f]=(0,n.useState)("gallery"),[u,g]=(0,n.useState)("edit"),[b,y]=(0,n.useState)(null),[w,k]=(0,n.useState)(null),[S,C]=(0,n.useState)(null),[L,T]=(0,n.useState)(!0),[R,z]=(0,n.useState)(!1),[E,O]=(0,n.useState)(!1),[A,I]=(0,n.useState)(!1),[$,P]=(0,n.useState)(!1),[B,F]=(0,n.useState)(null),[D,H]=(0,n.useState)(!1),[U,_]=(0,n.useState)(!1),M=(0,e1.useStoreCurrency)(),J=(0,n.useCallback)(async()=>{T(!0);try{let[e,s]=await Promise.all([(0,x.apiJson)("/api/store/theme"),(0,x.apiJson)("/api/store/templates").catch(()=>null)]);a(e.store),r.reset(e.theme),d(e.theme),O(e.hasUnpublished),I(e.canRevert),C(s)}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر تحميل القالب"})}finally{T(!1)}},[r.reset]);(0,m.useLiveRefresh)(J);let q=(0,n.useMemo)(()=>e8.filter(s=>"cart"!==s.key||e?.cartBarApplies!==!1),[e?.cartBarApplies]);(0,n.useEffect)(()=>{q.some(e=>e.key===h)||f("general")},[q,h]);let V=(0,n.useMemo)(()=>JSON.stringify(i)!==JSON.stringify(l),[i,l]),W=(0,n.useMemo)(()=>{let e=S?.sample?.[0];return e?{name:e.name,price:e.price,currency:M?.code??""}:null},[S,M]),G=(e,s)=>o(a=>({...a,[e]:s})),Y=(e,s)=>o(a=>({...a,[e]:{...a[e],...s}}));async function K(e,s){y("string"==typeof s?s:"file"),F(null);try{let a,t="file"===e?{source:e,file:s}:{source:e,key:s},r=e=>(0,x.apiJson)("/api/store/templates",{method:"POST",body:JSON.stringify(e?{...t,confirm:!0}:t)});try{a=await r(!1)}catch(e){if(e.data?.code!=="REPLACES_HOME_DRAFT")throw e;if(!confirm("هالتثبيت بيستبدل مسودة الصفحة الرئيسية المحفوظة بالكامل — متأكد؟"))return void F({ok:!0,text:"ما انثبّت شي — مسودة الصفحة الرئيسية زي ما هي"});a=await r(!0)}await J(),o(a.theme),F({ok:!0,text:`ثُبِّت \xab${a.installed}\xbb: الصفحة مسوّدة في \xabالتصميم\xbb، وألوانه معروضة هنا غير محفوظة — اضغط \xabحفظ\xbb لتطبيقها على المتجر`})}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر التثبيت"})}finally{y(null)}}async function X(e){H(!0),F(null);try{let[s]=await v([e]);if(!s)return void F({ok:!1,text:"تعذّر رفع الصورة"});Y("home",{coverImage:s}),F({ok:!0,text:"رُفعت الصورة — اضغط «احفظ المسوّدة» لتثبيتها"})}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر رفع الصورة"})}finally{H(!1)}}async function Z(e){try{await K("file",JSON.parse(await e.text()))}catch{F({ok:!1,text:"الملف ليس ملف قالب صالحاً"})}}async function Q(){z(!0),F(null);try{let e=await (0,x.apiJson)("/api/store/theme",{method:"PATCH",body:JSON.stringify(i)});r.reset(e.theme),d(e.theme),O(e.hasUnpublished),F({ok:!0,text:"حُفظت المسوّدة — لا شيء تغيّر عند الزبون حتى تنشر"})}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{z(!1)}}async function ee(){if(confirm("سينتقل شكل المتجر إلى هذه المسوّدة ويراه كل زبون الآن — ومعه كل نماذج الطلب: الحقول اللي بتظهر وترتيبها وإلزامها، وزر التأكيد، ورسالة ما بعد الطلب. متابعة؟")){P(!0),F(null);try{let e=await (0,x.apiJson)("/api/store/theme",{method:"POST"});r.reset(e.theme),d(e.theme),O(!1),I(!0),F({ok:!0,text:"نُشر — المتجر يرتدي هذا الشكل الآن"})}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر النشر"})}finally{P(!1)}}}async function ea(){P(!0),F(null);try{let e=await (0,x.apiJson)("/api/store/theme",{method:"PUT"});r.reset(e.theme),d(e.theme),O(!1),F({ok:!0,text:"رجع المتجر إلى الشكل السابق — اضغط مرّة أخرى للعودة"})}catch(e){F({ok:!1,text:e instanceof Error?e.message:"تعذّر الرجوع"})}finally{P(!1)}}return L?(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"القالب والألوان",line:`شكل \xab${e?.name}\xbb: القالب والألوان والخطوط والترويسة وشكل الدفع.`,note:B&&(0,s.jsxs)("span",{className:`text-xs ${B.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[B.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),B.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:V||!E||$,onClick:()=>void ee(),children:[$&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," انشر"]}),secondary:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)(j,{undo:r.undo,redo:r.redo,canUndo:r.canUndo,canRedo:r.canRedo}),(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",disabled:!V||R,onClick:()=>r.reset(l),children:"أرجِع للمحفوظة"}),(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",disabled:!V||R,onClick:()=>void Q(),children:[R&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," احفظ المسوّدة"]}),A&&(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",disabled:$,onClick:()=>void ea(),children:[(0,s.jsx)(t.RiArrowGoBackLine,{className:"h-4 w-4 icon-mirror"})," النسخة السابقة"]})]}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"الحفظ ليس نشراً: «احفظ المسوّدة» لا يغيّر شيئاً عند الزبون، و«انشر» وحده ينقل المتجر إلى هذا الشكل. و«تراجع» خطوةٌ واحدة، و«أرجِع للمحفوظة» يرمي كلّ ما لم يُحفظ."}),(0,s.jsx)("p",{children:"تثبيت قالب يكتب المسوّدة فقط، وألوانه تظهر هنا غير محفوظة — فلا قالبٌ تجرّبه يُعيد دهن متجرٍ زبونٌ واقف فيه."}),(0,s.jsx)("p",{children:"القالب ينقل الشكل والأقسام ونصوصها. لا ينقل الصور — كل صورة تخصّ المتجر الذي رُفعت فيه — ولا الأسعار ولا البكسلات ولا النطاق. وإعدادات تشغيل النظام مكانها «الإعدادات»."})]})}),(V||E)&&(0,s.jsx)("p",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-2.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:V?"تغييرات لم تُحفظ بعد. احفظ المسوّدة ثم انشرها ليراها الزبون.":"مسوّدة محفوظة لم تُنشر — الزبون ما زال يرى الشكل السابق."}),(0,s.jsx)("nav",{className:"flex flex-wrap gap-1 border-b border-[var(--sys-border)]",children:q.map(({key:e,label:a,icon:t})=>(0,s.jsxs)("button",{type:"button",onClick:()=>f(e),className:`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${h===e?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-foreground)]"}`,children:[(0,s.jsx)(t,{className:"h-3.5 w-3.5"}),a]},e))}),(0,s.jsx)(e2.PaneToggle,{pane:u,onPane:g}),(0,s.jsxs)("div",{className:"gap-4 lg:grid lg:grid-cols-[1fr_300px] lg:items-start",children:[(0,s.jsxs)("div",{className:`space-y-4 ${(0,e2.editPaneClass)(u)}`,children:["gallery"===h&&(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsx)("div",{className:ss,children:(0,s.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,s.jsxs)("div",{children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قالبك الحالي"}),(0,s.jsx)("p",{className:"mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"احفظه كملف لتنقله إلى متجر آخر، أو ثبّت ملفاً جاهزاً."})]}),(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)("a",{href:"/api/store/templates?export=1",download:!0,children:(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",children:[(0,s.jsx)(t.RiDownload2Line,{className:"h-4 w-4"})," صدّر قالبي"]})}),(0,s.jsxs)("label",{className:"inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--sys-border)] px-3 py-1.5 text-xs font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,s.jsx)(t.RiUpload2Line,{className:"h-4 w-4"})," استورد ملفاً",(0,s.jsx)("input",{type:"file",accept:"application/json,.json",className:"hidden",onChange:e=>{let s=e.target.files?.[0];e.target.value="",s&&Z(s)}})]})]})]})}),e?.cartBarApplies!==!1&&(0,s.jsx)("div",{className:ss,children:(0,s.jsx)(eu,{current:i.look,installing:b,onTry:e=>{o(s=>{var a;let t,r;return t={accent:(r=(a=e).colors).primary,mood:"dark"===a.mode?"bold":"#ffffff"===r.background?"clean":"warm",corners:4>=parseInt(a.radius.card,10)?"sharp":"soft",look:a.id,colors:{background:r.background,surface1:r.raised,surface2:r.surface,textPrimary:r.text,textSecondary:r.muted,border:r.border,price:r.text,priceCompare:r.muted,accentTint:r.primarySoft,accentContrast:r.inverse,success:r.success,warning:r.warning,danger:r.danger},highlight:r.secondary,headerBackground:a.navbar},{...s,accent:t.accent,mood:t.mood,corners:t.corners,look:t.look,radius:void 0,colors:t.colors,highlight:t.highlight,header:{...s.header??{height:72,sticky:!0,onFrontPage:!0},background:t.headerBackground}}}),F({ok:!0,text:"الثيم ظاهر هون غير محفوظ — اضغط «احفظ المسوّدة» ثم «انشر» ليشوفه الزبون"})},onInstallDesign:e=>void K("design",e)})}),S&&S.skins.length>0&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قوالب المتجر"}),(0,s.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"كل قالب يغيّر الشكل وحده — لا منتجاً ولا طلباً ولا سعراً ولا رابطاً."}),(0,s.jsx)(es,{skins:S.skins,installed:S.installed,products:S.sample,storeName:S.storeName,installing:b,onInstall:e=>void K("skin",e)})]}),(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قوالب الصفحة الرئيسية"}),(0,s.jsx)(e0.TemplateGallery,{value:w,onChange:k,product:W,action:e=>(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",disabled:!!b,onClick:()=>void K("builtin",e),children:[b===e&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"ثبّته كمسوّدة"]})}),(0,s.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted)]",children:"التثبيت يكتب المسوّدة فقط — تعاينها في «الصفحة الرئيسية» وتنشرها حين ترضى عنها."})]}),"general"===h&&(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الهوية"}),(0,s.jsxs)("a",{href:"/settings/geo",className:"flex items-center justify-between gap-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-xs text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,s.jsxs)("span",{className:"flex items-center gap-2",children:[e?.logo?(0,s.jsx)("img",{src:e.logo,alt:"",className:"h-7 w-7 rounded-lg object-contain"}):(0,s.jsx)(t.RiImageLine,{className:"h-4 w-4"}),"الشعار والأيقونة المفضّلة ورقم الدعم",!e?.logo&&(0,s.jsx)("span",{className:"text-[var(--sys-muted)]",children:"— لم يُضبط بعد"})]}),(0,s.jsxs)("span",{className:"flex items-center gap-1 font-semibold",children:["في «البلدان والمتاجر» ",(0,s.jsx)(t.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})]})]}),(0,s.jsx)("p",{className:se,children:"تُكتب مرة واحدة مع المتجر نفسه، لأنّ البوليصة تطبع الشعار واختيار المتجر يعرضه. لا تُكرَّر هنا."})]}),(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الخطوط"}),(0,s.jsx)("div",{className:"mb-3 flex flex-wrap items-center gap-1.5",role:"group","aria-label":"خطوط الثيمات",children:st.map(e=>{let a=ew.FONTS.find(s=>s.key===e);if(!a)return null;let t=i.font===e;return(0,s.jsx)("button",{type:"button","aria-pressed":t,onClick:()=>G("font",e),style:{fontFamily:a.stack},className:`rounded-full border px-3 py-1 text-xs font-bold ${t?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-[var(--sys-border)] text-[var(--sys-foreground)]"}`,children:a.label},e)})}),(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"خط النص"}),(0,s.jsx)(eW.Select,{value:i.font,onChange:e=>G("font",e.target.value),children:ew.FONTS.map(e=>(0,s.jsx)("option",{value:e.key,children:e.label},e.key))}),(0,s.jsx)("span",{className:se,style:{fontFamily:ew.FONTS.find(e=>e.key===i.font)?.stack},children:"نموذج: الدفع عند الاستلام وتوصيل لكل المناطق"})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"خط العناوين"}),(0,s.jsxs)(eW.Select,{value:i.fonts?.heading??"",onChange:e=>Y("fonts",{heading:e.target.value||void 0}),children:[(0,s.jsx)("option",{value:"",children:"مثل خط النص"}),ew.FONTS.map(e=>(0,s.jsx)("option",{value:e.key,children:e.label},e.key))]}),(0,s.jsx)("span",{className:se,style:{fontFamily:ew.FONTS.find(e=>e.key===(i.fonts?.heading??i.font))?.stack},children:"نموذج: عرض خاص لفترة محدودة"})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"خط القوائم"}),(0,s.jsxs)(eW.Select,{value:i.fonts?.menu??"",onChange:e=>Y("fonts",{menu:e.target.value||void 0}),children:[(0,s.jsx)("option",{value:"",children:"مثل خط النص"}),ew.FONTS.map(e=>(0,s.jsx)("option",{value:e.key,children:e.label},e.key))]}),(0,s.jsx)("span",{className:se,style:{fontFamily:ew.FONTS.find(e=>e.key===(i.fonts?.menu??i.font))?.stack},children:"نموذج: من نحن · الشروط · تواصل معنا"})]})]})]}),(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-1 text-sm font-bold text-[var(--sys-heading)]",children:"الألوان"}),(0,s.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:"كل لون لا تحدّده يُشتق من اللون الأساسي، فلا يخرج لك متجر بثمانية ألوان لا تتفق."}),(0,s.jsx)("div",{className:"mb-3 grid grid-cols-6 gap-1.5 sm:grid-cols-12",children:e3.map(e=>(0,s.jsx)("button",{type:"button",onClick:()=>G("accent",e),title:e,style:{background:e},className:`h-11 md:h-7 rounded-md border-2 transition ${i.accent.toLowerCase()===e?"scale-105 border-[var(--sys-heading)]":"border-transparent"}`},e))}),(0,s.jsxs)("div",{className:"mb-3 flex flex-wrap items-center gap-2",children:[(0,s.jsx)("input",{type:"color","aria-label":"اللون الأساسي",value:(0,ew.isValidHex)(i.accent)?i.accent:eF.accent,onChange:e=>G("accent",e.target.value),className:"h-11 md:h-8 w-10 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,s.jsx)(eW.Select,{className:"text-xs",value:i.mood,onChange:e=>G("mood",e.target.value),children:ew.MOODS.map(e=>(0,s.jsx)("option",{value:e.key,children:e.label},e.key))}),(0,s.jsxs)(eW.Select,{className:"text-xs","aria-label":"الزوايا",value:i.radius??(i.look?"":i.corners),onChange:e=>{let s=e.target.value;o(e=>""===s?{...e,radius:void 0}:"round"===s?{...e,radius:"round",corners:"soft"}:{...e,corners:s,radius:e.look?s:void 0})},children:[i.look&&(0,s.jsx)("option",{value:"",children:"زوايا الثيم"}),(0,s.jsx)("option",{value:"soft",children:"زوايا ناعمة"}),(0,s.jsx)("option",{value:"sharp",children:"زوايا حادّة"}),(0,s.jsx)("option",{value:"round",children:"زوايا دائرية"})]})]}),(0,s.jsxs)("div",{className:"mb-3 flex flex-wrap items-center gap-2",children:[(0,s.jsx)("input",{type:"color","aria-label":"لون التمييز",value:i.highlight&&(0,ew.isValidHex)(i.highlight)?i.highlight:(0,ew.isValidHex)(i.accent)?i.accent:eF.accent,onChange:e=>G("highlight",e.target.value),className:"h-11 md:h-8 w-10 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,s.jsx)("span",{className:"text-xs text-[var(--sys-foreground)]",children:"لون التمييز"}),(0,s.jsx)("span",{className:"text-xs text-[var(--sys-muted)]",children:"— شريط الإعلانات، وشارة الخصم إن ما حدّدت لونها"}),(0,s.jsx)("button",{type:"button",disabled:!i.highlight,onClick:()=>G("highlight",void 0),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:i.highlight?"بلا لون تمييز":"غير محدّد"})]}),(0,s.jsx)(e4.Advanced,{label:"ألوان متقدّمة",holds:"الصفحة · البطاقة · النص · السعر · شارة العرض — كلّ ما لا تحدّده يُشتقّ من الأساسي",children:(0,s.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 lg:grid-cols-2",children:e6.map(({key:e,label:a,hint:t})=>{let r=i.colors?.[e];return(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-2",children:[(0,s.jsxs)("div",{className:"flex items-center gap-2",children:[(0,s.jsx)("input",{type:"color","aria-label":a,value:r&&(0,ew.isValidHex)(r)?r:"#ffffff",onChange:s=>Y("colors",{[e]:s.target.value}),className:"h-11 md:h-7 w-9 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,s.jsxs)("div",{className:"min-w-0 flex-1",children:[(0,s.jsx)("p",{className:"truncate text-xs font-semibold text-[var(--sys-foreground)]",children:a}),(0,s.jsx)("p",{className:"truncate text-xs text-[var(--sys-muted)]",children:t})]})]}),(0,s.jsx)("button",{type:"button",disabled:!r,onClick:()=>Y("colors",{[e]:void 0}),className:"mt-1 text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:r?"أعده للمُشتقّ":"مُشتقّ من الأساسي"})]},e)})})}),(0,s.jsx)("div",{className:"mt-3",children:(0,s.jsx)(eV,{theme:i,onFix:(e,s)=>Y("colors",{[e]:s})})})]})]}),"general"===h&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsxs)("label",{className:"block max-w-sm",children:[(0,s.jsx)("span",{className:e7,children:"الحركة"}),(0,s.jsxs)(eW.Select,{value:i.motion??"",onChange:e=>G("motion",e.target.value||void 0),children:[(0,s.jsx)("option",{value:"",children:"كما هي الآن"}),(0,s.jsx)("option",{value:"none",children:"بدون — ولا شي بيتحرك، وشريط الإعلانات ثابت"}),(0,s.jsx)("option",{value:"subtle",children:"خفيفة — الكرت بيرتفع شوي تحت المؤشر"}),(0,s.jsx)("option",{value:"full",children:"قوية — ارتفاع أوضح، تكبير للصورة، والأقسام بتطلع مع النزول"})]})]}),(0,s.jsx)("p",{className:se,children:"الزائر اللي موقّف الحركة على جهازه بيشوف المتجر بدون حركة دائماً."})]}),"layout"===h&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"الترتيب"}),(0,s.jsx)("p",{className:"mb-4 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"كل قالب يأتي بترتيبه، وهذه الضوابط تغيّره دون مغادرته. ولا نسخة هنا تحذف البحث أو السلة أو زر واتساب — هي ترتيب، لا طرح."}),(0,s.jsx)(eJ,{layout:i.layout,cartApplies:e?.cartBarApplies!==!1,onChange:(e,s)=>o(a=>({...a,layout:{...a.layout??{},[e]:s}}))})]}),"chrome"===h&&(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الترويسة"}),(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"الارتفاع (بكسل)"}),(0,s.jsx)(eW.Input,{type:"number",min:48,max:160,value:i.header?.height??72,onChange:e=>Y("header",{height:Number(e.target.value)})})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"لون الترويسة"}),(0,s.jsxs)("div",{className:"flex items-center gap-2",children:[(0,s.jsx)("input",{type:"color","aria-label":"لون الترويسة",value:i.header?.background&&(0,ew.isValidHex)(i.header.background)?i.header.background:"#ffffff",onChange:e=>Y("header",{background:e.target.value}),className:"h-11 md:h-10 w-12 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,s.jsx)("button",{type:"button",disabled:!i.header?.background,onClick:()=>Y("header",{background:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"مُشتقّ"})]})]}),(0,s.jsxs)("label",{className:"flex items-center gap-2 self-end pb-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:i.header?.sticky??!0,onChange:e=>Y("header",{sticky:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"تثبيتها عند التمرير"]})]}),(0,s.jsxs)("label",{className:"mt-3 block max-w-sm",children:[(0,s.jsxs)("span",{className:e7,children:["حجم الشعار: ",i.header?.logoHeight?`${i.header.logoHeight} بكسل`:"الافتراضي"]}),i.header?.logoHeight&&eD(i)!==i.header.logoHeight&&(0,s.jsxs)("span",{className:se,children:["الترويسة ",i.header.height??72," بكسل، فالشعار بيطلع ",eD(i)," بكسل — كبّر ارتفاع الترويسة فوق لتكبّره."]}),(0,s.jsxs)("span",{className:"flex items-center gap-2",children:[(0,s.jsx)("input",{type:"range",min:28,max:80,step:2,"aria-label":"حجم الشعار",value:i.header?.logoHeight??38,onChange:e=>Y("header",{logoHeight:Number(e.target.value)}),className:"w-full accent-[var(--sys-primary)]"}),(0,s.jsx)("button",{type:"button",disabled:!i.header?.logoHeight,onClick:()=>Y("header",{logoHeight:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"الافتراضي"})]})]}),(0,s.jsx)("p",{className:se,children:"الشعار المعروض في الترويسة هو شعار المتجر نفسه — يُضبط من «البلدان والمتاجر»."}),e?.type==="SINGLE_PRODUCT"&&(0,s.jsx)("div",{className:"mt-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3",children:(0,s.jsxs)("label",{className:"flex items-start gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:i.header?.onFrontPage!==!1,onChange:e=>Y("header",{onFrontPage:e.target.checked}),className:"mt-0.5 h-4 w-4 accent-[var(--sys-primary)]"}),(0,s.jsxs)("span",{children:[(0,s.jsx)("span",{className:"font-semibold",children:"أظهرها فوق صفحة الواجهة"}),(0,s.jsx)("span",{className:"mt-0.5 block leading-relaxed text-[var(--sys-muted-foreground)]",children:"عنوانُ هذا المتجر يعرض صفحةَ الهبوط التي اخترتَها. مع هذا الخيار تلبس الصفحةُ ترويسةَ المتجر وشعارَه وقوائمَه وتذييلَه. أطفئه إن كنت تريدها إعلاناً صافياً بلا طريقٍ للخروج منه — وتذييلُ الصفحة الخاصُّ بها، إن وُجد، يبقى هو الظاهر."})]})]})})]}),(0,s.jsx)(sr,{theme:i,onChange:e=>G("ticker",e)}),(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"التذييل"}),(0,s.jsxs)("a",{href:"/store/menus",className:"flex items-center justify-between gap-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-xs text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,s.jsxs)("span",{className:"flex items-center gap-1.5",children:[(0,s.jsx)(t.RiTreeLine,{className:"h-4 w-4"}),"روابط التذييل"]}),(0,s.jsx)("span",{className:"font-semibold",children:"في «القوائم» ←"})]}),(0,s.jsxs)("label",{className:"mt-3 block",children:[(0,s.jsx)("span",{className:e7,children:"حقوق النشر"}),(0,s.jsx)(eW.Input,{maxLength:160,placeholder:"© 2026 جميع الحقوق محفوظة",value:i.footer?.copyright??"",onChange:e=>Y("footer",{copyright:e.target.value})})]})]})]}),"product"===h&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"شكل عرض السعر"}),(0,s.jsxs)(eW.Select,{value:i.product?.priceStyle??"plain",onChange:e=>Y("product",{priceStyle:e.target.value}),children:[(0,s.jsx)("option",{value:"plain",children:"السعر وحده"}),(0,s.jsx)("option",{value:"with_compare",children:"السعر مع سعر مشطوب بجانبه"})]})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"ترتيب الصور"}),(0,s.jsxs)(eW.Select,{value:i.product?.imageOrder??"as_uploaded",onChange:e=>Y("product",{imageOrder:e.target.value}),children:[(0,s.jsx)("option",{value:"as_uploaded",children:"كما رُفعت"}),(0,s.jsx)("option",{value:"newest_first",children:"الأحدث أولاً"})]})]})]}),(0,s.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:i.product?.showStock??!1,onChange:e=>Y("product",{showStock:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر المخزون المتبقي"]}),(0,s.jsx)("p",{className:se,children:"رقم منخفض قد يُقنع بالشراء وقد يُخيف — لذلك هو اختيار، ومطفأ افتراضياً."}),(0,s.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:i.product?.discountBadge??!0,onChange:e=>Y("product",{discountBadge:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شارة الخصم"]}),(0,s.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:!0===i.discreetPacking,onChange:e=>G("discreetPacking",e.target.checked||void 0),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"تغليف خفي"]}),(0,s.jsx)("p",{className:se,children:"شغّلها إذا كنت فعلاً تغلّف بلا اسم ولا وصف على الكرتونة — بتظهر بشريط الترويسة وبقسم «ليش تطلب عنّا». مطفأة افتراضياً."})]}),"checkout"===h&&(0,s.jsxs)("div",{className:"space-y-4",children:[(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-1 text-sm font-bold text-[var(--sys-heading)]",children:"حقول نموذج الطلب"}),(0,s.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:"اسحب الحقل لترتيبه. الاسم والهاتف والمحافظة والعنوان ظاهرة وإلزامية دائماً: بدونها ما بتتسعّر الشحنة ولا بتوصل."}),(0,s.jsx)(sn,{theme:i,onChange:e=>Y("checkout",e)})]}),(0,s.jsxs)("div",{className:ss,children:[(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"نص زر التأكيد"}),(0,s.jsx)(eW.Input,{maxLength:40,placeholder:eG.DEFAULT_SUBMIT,value:i.checkout?.submitText??"",onChange:e=>Y("checkout",{submitText:e.target.value})}),(0,s.jsxs)("span",{className:se,children:["فاضي: صفحات الهبوط والمنتجات بتكتب «",eG.DEFAULT_SUBMIT,"» (أو نص الصفحة إذا غيّرته)، والسلة بتكتب «أرسل الطلب»."]})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"لون زر التأكيد"}),(0,s.jsxs)("div",{className:"flex items-center gap-2",children:[(0,s.jsx)("input",{type:"color","aria-label":"لون زر التأكيد",value:i.checkout?.buttonColor&&(0,ew.isValidHex)(i.checkout.buttonColor)?i.checkout.buttonColor:(0,ew.isValidHex)(i.accent)?i.accent:ew.DEFAULT_THEME.accent,onChange:e=>Y("checkout",{buttonColor:e.target.value}),className:"h-11 md:h-10 w-12 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,s.jsx)("button",{type:"button",disabled:!i.checkout?.buttonColor,onClick:()=>Y("checkout",{buttonColor:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"مثل اللون الأساسي"})]})]})]}),(0,s.jsxs)("label",{className:"mt-3 block",children:[(0,s.jsx)("span",{className:e7,children:"رسالة ما بعد الطلب"}),(0,s.jsx)(eW.Input,{maxLength:300,placeholder:eG.DEFAULT_THANKS,value:i.checkout?.afterOrderMessage??"",onChange:e=>Y("checkout",{afterOrderMessage:e.target.value})}),(0,s.jsxs)("span",{className:se,children:["فاضي: النموذج بيكتب «",eG.DEFAULT_THANKS,"» وصفحة الشكر بالسلة «تم استلام طلبك». وصفحة هبوط كاتبة رسالة شكر إلها بتضل على رسالتها."]})]})]})]}),"cart"===h&&e?.cartBarApplies&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:i.cartBar?.enabled??!0,onChange:e=>Y("cartBar",{enabled:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شريط السلة أسفل الشاشة"]}),(0,s.jsxs)("label",{className:"mt-3 block max-w-xs",children:[(0,s.jsx)("span",{className:e7,children:"نصّ الشريط"}),(0,s.jsx)(eW.Input,{maxLength:40,placeholder:"أكمل الطلب",value:i.cartBar?.label??"",onChange:e=>Y("cartBar",{label:e.target.value})})]})]}),"home"===h&&(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:e7,children:"صورة الغلاف"}),(0,s.jsxs)("div",{className:"flex flex-wrap items-start gap-3",children:[i.home?.coverImage?(0,s.jsx)("img",{src:i.home.coverImage,alt:"",className:"h-24 w-40 rounded-lg border border-[var(--sys-border)] object-cover"}):(0,s.jsx)("span",{className:"flex h-24 w-40 items-center justify-center rounded-lg border border-dashed border-[var(--sys-border-strong)] text-[var(--sys-muted)]",children:(0,s.jsx)(t.RiImageLine,{className:"h-5 w-5"})}),(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsxs)("label",{className:"tap-safe inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--sys-border)] px-3 text-xs font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)] md:min-h-0",children:[D?(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,s.jsx)(t.RiUpload2Line,{className:"h-4 w-4"}),i.home?.coverImage?"استبدل الصورة":"ارفع صورة",(0,s.jsx)("input",{type:"file",accept:"image/*",className:"hidden",disabled:D,onChange:e=>{let s=e.target.files?.[0];e.target.value="",s&&X(s)}})]}),i.home?.coverImage&&(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",disabled:D,onClick:()=>Y("home",{coverImage:void 0}),children:"أزلها"})]})]}),i.home?.coverImage&&(0,s.jsx)("p",{className:"mt-2 truncate font-mono text-xs text-[var(--sys-muted)]",dir:"ltr",children:i.home.coverImage}),(0,s.jsx)("p",{className:se,children:"من رفعك أنت. رابط خارجي مرفوض: صورة من موقع لا نتحكم به تسرّب كل زائر إليه."})]})]}),(0,s.jsxs)("div",{className:`${(0,e2.previewPaneClass)(u)} min-h-0 flex-col`,children:[(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",className:"mb-2",onClick:()=>_(!0),children:[(0,s.jsx)(t.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," المعاينة الحقيقية — ست صفحات من المسوّدة"]}),U&&(0,s.jsx)(eb,{unsaved:V,onClose:()=>_(!1)}),(0,s.jsx)(e5,{theme:i,products:S?.sample??[],storeName:e?.name??"",unpublished:V||E})]})]})]})}let st=["readex","ibm","cairo","tajawal","almarai","noto"];function sr({theme:e,onChange:a}){let t=e.ticker??{enabled:!1,mode:"scroll",phone:!1,items:[]},r=e=>a({...t,...e});return(0,s.jsxs)("div",{className:ss,children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"شريط الإعلانات"}),(0,s.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:t.enabled,onChange:e=>r({enabled:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شريط الإعلانات فوق الترويسة"]}),t.enabled&&(0,s.jsxs)("div",{className:"mt-3 space-y-3",children:[(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:e7,children:"الرسائل"}),(0,s.jsxs)(eW.Select,{value:t.mode,onChange:e=>r({mode:e.target.value}),children:[(0,s.jsx)("option",{value:"scroll",children:"متحركة"}),(0,s.jsx)("option",{value:"static",children:"ثابتة"})]})]}),(0,s.jsxs)("label",{className:"flex items-center gap-2 self-end pb-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:t.phone,onChange:e=>r({phone:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أضف رقم هاتف المتجر"]})]}),(0,s.jsxs)("div",{className:"space-y-2",children:[t.items.map((e,a)=>(0,s.jsxs)("div",{className:"flex items-center gap-2",children:[(0,s.jsx)(eW.Input,{maxLength:80,"aria-label":`رسالة ${a+1}`,value:e,onChange:e=>r({items:t.items.map((s,t)=>t===a?e.target.value:s)})}),(0,s.jsx)(c.Button,{size:"sm",variant:"secondary",onClick:()=>r({items:t.items.filter((e,s)=>s!==a)}),children:"احذف"})]},a)),t.items.length<6&&(0,s.jsx)(c.Button,{size:"sm",variant:"secondary",onClick:()=>r({items:[...t.items,""]}),children:"أضف رسالة"})]}),(0,s.jsx)("p",{className:se,children:t.items.length?"حتى ست رسائل قصيرة.":"بلا رسائل منك بيكتب الشريط «الدفع عند الاستلام · توصيل لكل المحافظات». الرقم هو رقم الدعم المضبوط مع المتجر."})]})]})}let si={draggable:"لتغيير ترتيب هذا الحقل: اضغط مسافة لتمسكه، ثم السهم لأعلى أو لأسفل، ثم مسافة لتفلته. اضغط Esc للإلغاء."};function sn({theme:e,onChange:a}){let t,r=(0,eK.useSensors)((0,eK.useSensor)(eK.PointerSensor,{activationConstraint:{distance:6}}),(0,eK.useSensor)(eK.KeyboardSensor,{coordinateGetter:eZ.sortableKeyboardCoordinates})),i=function(e){let s=e.checkout?.fieldOrder??[],a=new Set,t=[];for(let e of s)a.has(e)||(a.add(e),t.push(e));for(let e of eA)a.has(e)||t.push(e);return t}(e),n=new Set((t=new Set(e.checkout?.hidden??[]),eA.filter(e=>t.has(e)&&!eI.includes(e)))),o=new Set(e.checkout?.required??[]),l=e=>{e&&a({fieldOrder:e})},d=e=>e9[e]??"";return(0,s.jsx)(eK.DndContext,{sensors:r,collisionDetection:eK.closestCenter,modifiers:[eX.restrictToVerticalAxis,eX.restrictToParentElement],onDragEnd:e=>l((0,eY.orderAfterDrag)(i,i,e)),accessibility:{announcements:{onDragStart:({active:e})=>`أمسكتَ \xab${d(e.id)}\xbb.`,onDragOver:({active:e,over:s})=>s&&s.id!==e.id?`\xab${d(e.id)}\xbb فوق \xab${d(s.id)}\xbb.`:void 0,onDragEnd:({active:e,over:s})=>s&&s.id!==e.id?`أُفلت \xab${d(e.id)}\xbb مكان \xab${d(s.id)}\xbb.`:`أُفلت \xab${d(e.id)}\xbb في مكانه.`,onDragCancel:({active:e})=>`أُلغي تحريك \xab${d(e.id)}\xbb.`},screenReaderInstructions:si},children:(0,s.jsx)(eZ.SortableContext,{items:i,strategy:eZ.verticalListSortingStrategy,children:(0,s.jsx)("ul",{className:"space-y-1.5",children:i.map((e,t)=>{let r=eI.includes(e),d=!n.has(e);return(0,s.jsx)(so,{field:e,first:0===t,last:t===i.length-1,mandatory:r,shown:d,required:r||d&&o.has(e),onMove:e=>l((0,eY.reorderWithinGroup)(i,i,t,t+e)),onShow:s=>{let t,r;return t=new Set(n),s?t.delete(e):t.add(e),r={hidden:eA.filter(e=>t.has(e)&&!eI.includes(e))},void(!s&&(r.required=eA.filter(s=>o.has(s)&&s!==e)),a(r))},onRequire:s=>{let t;return t=new Set(o),void(s?t.add(e):t.delete(e),a({required:eA.filter(e=>t.has(e))}))}},e)})})})})}function so({field:e,first:a,last:r,mandatory:i,shown:n,required:o,onMove:l,onShow:d,onRequire:c}){let p=e9[e],{attributes:h,listeners:x,setNodeRef:m,setActivatorNodeRef:f,transform:u,transition:g,isDragging:b}=(0,eZ.useSortable)({id:e,attributes:{roleDescription:"مقبض ترتيب"}});return(0,s.jsxs)("li",{ref:m,className:"flex flex-wrap items-center gap-2 rounded-lg border border-[var(--sys-border)] px-2.5 py-1.5",style:{transform:eQ.CSS.Transform.toString(u),transition:g,...b?{position:"relative",zIndex:1,opacity:.85,background:"var(--sys-card)",boxShadow:"var(--sys-shadow-overlay)"}:null},children:[(0,s.jsx)("button",{type:"button",ref:f,...h,...x,"aria-label":`اسحب \xab${p}\xbb لتغيير ترتيبه`,title:"اسحب لتغيير الترتيب",style:{touchAction:"none",cursor:b?"grabbing":"grab"},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-primary-soft)] hover:text-[var(--sys-primary)]",children:(0,s.jsx)(t.RiDraggable,{className:"h-4 w-4"})}),(0,s.jsx)("span",{className:n?"flex-1 text-xs font-medium text-[var(--sys-foreground)]":"flex-1 text-xs font-medium text-[var(--sys-muted)] line-through",children:p}),(0,s.jsxs)("label",{className:"flex min-h-11 items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)] md:min-h-0",children:[(0,s.jsx)("input",{type:"checkbox",checked:n,disabled:i,onChange:e=>d(e.target.checked),"aria-label":`\xab${p}\xbb يظهر بالنموذج`,className:"h-3.5 w-3.5 accent-[var(--sys-primary)] disabled:opacity-50"}),"يظهر",i&&" (دائماً)"]}),(0,s.jsxs)("label",{className:"flex min-h-11 items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)] md:min-h-0",children:[(0,s.jsx)("input",{type:"checkbox",checked:o,disabled:i||!n,onChange:e=>c(e.target.checked),"aria-label":`\xab${p}\xbb إلزامي`,className:"h-3.5 w-3.5 accent-[var(--sys-primary)] disabled:opacity-50"}),"إلزامي",i&&" (دائماً)"]}),(0,s.jsxs)("div",{className:"flex gap-0.5",children:[(0,s.jsx)("button",{type:"button",disabled:a,onClick:()=>l(-1),"aria-label":`ارفع \xab${p}\xbb`,className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg px-1.5 text-xs text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30",children:"↑"}),(0,s.jsx)("button",{type:"button",disabled:r,onClick:()=>l(1),"aria-label":`انزّل \xab${p}\xbb`,className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg px-1.5 text-xs text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30",children:"↓"})]})]})}var sl=e.i(528708);let sd={ABOUT:"من نحن",TERMS:"الشروط والأحكام",PRIVACY:"سياسة الخصوصية",REFUND:"سياسة الاستبدال والإرجاع",CONTACT:"تواصل معنا",CUSTOM:"صفحة إضافية"},sc=["PRIVACY","TERMS","REFUND"],sp=ev.z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/,"المعرّف: أحرف إنجليزية صغيرة وأرقام وشرطات"),sh=ev.z.object({slug:sp,title:ev.z.string().trim().min(2).max(120),body:ev.z.string().trim().max(2e4).default(""),kind:ev.z.enum(["ABOUT","TERMS","PRIVACY","REFUND","CONTACT","CUSTOM"]).default("CUSTOM"),isPublished:ev.z.boolean().default(!1),sortOrder:ev.z.number().int().min(0).max(999).default(0)});ev.z.object((0,sl.omittedMeansOmitted)(sh.shape)).strict();let sx="mb-1.5 block text-xs font-medium text-[var(--sys-heading)]";function sm(){let e=(0,o.useConfirm)(),[a,r]=(0,n.useState)([]),[i,l]=(0,n.useState)(""),[d,h]=(0,n.useState)([]),[f,u]=(0,n.useState)(null),[g,b]=(0,n.useState)(null),[y,v]=(0,n.useState)(!0),[w,j]=(0,n.useState)(!1),[N,k]=(0,n.useState)(null),S=(0,n.useCallback)(async()=>{v(!0);try{let e=await (0,x.apiJson)("/api/store/pages");r(e.pages),l(e.storeSlug),h(e.missingForAds)}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{v(!1)}},[]);function C(e){u(e.id),b({...e})}async function L(){if(g){j(!0),k(null);try{await (0,x.apiJson)(`/api/store/pages/${g.id}`,{method:"PATCH",body:JSON.stringify({title:g.title,slug:g.slug,body:g.body,isPublished:g.isPublished})}),u(null),b(null),k({ok:!0,text:"تم الحفظ"}),await S()}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{j(!1)}}}async function T(){j(!0),k(null);try{let e=new Set(a.map(e=>e.slug)),s=a.length+1;for(;e.has(`page-${s}`);)s+=1;let{page:t}=await (0,x.apiJson)("/api/store/pages",{method:"POST",body:JSON.stringify({slug:`page-${s}`,title:"صفحة جديدة",body:"",sortOrder:(a.length+1)*10})});await S(),C(t)}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّرت الإضافة"})}finally{j(!1)}}async function R(s){if(await e({title:`حذف \xab${s.title}\xbb؟`,body:"الصفحة ورابطها يختفيان من المتجر. أي رابط يشير إليها من قائمة أو تذييل سيصبح معطّلاً.",tone:"danger",confirmLabel:"احذف"}))try{await (0,x.apiJson)(`/api/store/pages/${s.id}`,{method:"DELETE"}),f===s.id&&(u(null),b(null)),await S()}catch(e){k({ok:!1,text:e instanceof Error?e.message:"تعذّر الحذف"})}}return((0,m.useLiveRefresh)(S),y)?(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"الصفحات والسياسات",line:"كلام المتجر عن نفسه: من نحن، الشروط، الخصوصية، الاستبدال، تواصل معنا.",note:N&&(0,s.jsxs)("span",{className:`text-xs ${N.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[N.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),N.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",onClick:()=>void T(),disabled:w,children:[(0,s.jsx)(t.RiAddCircleLine,{className:"h-4 w-4"})," صفحة جديدة"]}),help:(0,s.jsx)("p",{children:"مراجعة الإعلانات على فيسبوك وتيكتوك تطلب بعض هذه الصفحات منشورة. أُنشئت لك بنصّ مبدئي فيه اسم متجرك — اقرأها وعدّلها لتطابق ما تفعله فعلاً، ثم انشرها."})}),d.length>0&&(0,s.jsxs)("div",{className:"flex items-start gap-2 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3",children:[(0,s.jsx)(t.RiShieldFlashLine,{className:"mt-0.5 h-4 w-4 shrink-0 text-[var(--sys-warning)]"}),(0,s.jsxs)("div",{className:"text-xs leading-relaxed text-[var(--sys-warning)]",children:[(0,s.jsx)("p",{className:"font-bold",children:d.length===sc.length?"لم تُنشر بعد أيٌّ من الصفحات التي تطلبها مراجعة الإعلانات.":"صفحات تطلبها مراجعة الإعلانات ما زالت مسوّدة:"}),(0,s.jsxs)("p",{className:"mt-0.5",children:[d.map(e=>sd[e]).join(" · ")," — أُنشئت لك بنصّ مبدئي فيه اسم متجرك. اقرأها وعدّلها لتطابق ما تفعله فعلاً، ثم انشرها. بدونها قد تُرفض حملتك على فيسبوك وتيكتوك."]})]})]}),(0,s.jsx)("div",{className:"space-y-2",children:a.map(e=>(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)("span",{className:"text-sm font-bold text-[var(--sys-heading)]",children:e.title}),(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-2 py-0.5 text-xs text-[var(--sys-muted-foreground)]",children:sd[e.kind]}),e.isPublished?(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--sys-success)]",children:"منشورة"}):(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-warning)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--sys-warning)]",children:"مسوّدة"}),(0,s.jsxs)("span",{className:"text-xs text-[var(--sys-muted)]",dir:"ltr",children:["/s/",i,"/pages/",e.slug]}),(0,s.jsxs)("div",{className:"ms-auto flex items-center gap-1",children:[e.isPublished&&(0,s.jsx)("a",{href:`/s/${i}/pages/${e.slug}`,target:"_blank",rel:"noopener noreferrer",className:"rounded-lg p-1.5 text-[var(--sys-foreground)] hover:bg-[var(--sys-surface-strong)]",title:"افتحها كما يراها الزبون",children:(0,s.jsx)(t.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})}),(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",onClick:()=>f===e.id?u(null):C(e),children:f===e.id?"إغلاق":"تحرير"}),!sc.includes(e.kind)&&(0,s.jsx)("button",{type:"button",onClick:()=>void R(e),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10","aria-label":"حذف",title:"حذف",children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),f===e.id&&g&&(0,s.jsxs)("div",{className:"mt-3 space-y-3 border-t border-[var(--sys-border)] pt-3",children:[(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:sx,children:"العنوان"}),(0,s.jsx)(eW.Input,{maxLength:120,value:g.title,onChange:e=>b({...g,title:e.target.value})})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:sx,children:"الرابط (slug)"}),(0,s.jsx)(eW.Input,{dir:"ltr",maxLength:40,value:g.slug,onChange:e=>b({...g,slug:e.target.value}),helperText:"أحرف إنجليزية صغيرة وأرقام وشرطات"})]})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:sx,children:"النصّ"}),(0,s.jsx)("textarea",{rows:14,maxLength:2e4,value:g.body,onChange:e=>b({...g,body:e.target.value}),className:"w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 py-2 text-sm leading-7 focus:border-[var(--sys-primary)] focus:outline-none"}),(0,s.jsx)("span",{className:"mt-1 block text-xs text-[var(--sys-muted)]",children:"نصّ فقط — سطر فارغ يفصل فقرة عن فقرة. لا وسوم ولا سكربتات: صفحة كلام، لا صفحة تصميم."})]}),(0,s.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,s.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,s.jsx)("input",{type:"checkbox",checked:g.isPublished,onChange:e=>b({...g,isPublished:e.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"منشورة — يراها الزبون"]}),(0,s.jsxs)("div",{className:"flex items-center gap-2",children:[(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",onClick:()=>{u(null),b(null)},children:"إلغاء"}),(0,s.jsxs)(c.Button,{size:"sm",disabled:w,onClick:()=>void L(),children:[w&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," حفظ"]})]})]})]})]},e.id))})]})}var sf=e.i(537757),su=e.i(628443);let sg="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function sb(){let[e,a]=(0,n.useState)(null),[r,i]=(0,n.useState)(""),[o,l]=(0,n.useState)(""),[d,p]=(0,n.useState)(1),[h,f]=(0,n.useState)(!0),[u,g]=(0,n.useState)(null),[b,y]=(0,n.useState)(null),[v,w]=(0,n.useState)(null),j=(0,n.useCallback)(async()=>{f(!0);try{let e=new URLSearchParams({page:String(d)});r&&e.set("status",r),o.trim()&&e.set("q",o.trim()),a(await (0,x.apiJson)(`/api/reviews?${e.toString()}`))}catch(e){y({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{f(!1)}},[d,r,o]);async function N(e){g(e);try{let s=await (0,x.apiJson)(`/api/reviews/${e}`,{method:"PATCH",body:JSON.stringify({action:"publish"})});y({ok:!0,text:s.switchedToAuto?`نُشر — وصار هذا المنتج يعرض آراء المشترين تلقائياً (${su.AUTO_SWITCH_FLOOR} تقييمات مؤكَّدة).`:"نُشر الرأي."}),await j()}catch(e){y({ok:!1,text:e instanceof Error?e.message:"تعذّر النشر"})}finally{g(null)}}async function k(){if(v){g(v.id);try{await (0,x.apiJson)(`/api/reviews/${v.id}`,{method:"PATCH",body:JSON.stringify({action:"hide",reason:v.reason,note:v.note||void 0})}),y({ok:!0,text:"أُخفي الرأي، والسبب مسجَّل."}),w(null),await j()}catch(e){y({ok:!1,text:e instanceof Error?e.message:"تعذّر الإخفاء"})}finally{g(null)}}}async function S(e,s){g(e);try{await (0,x.apiJson)("/api/reviews/mode",{method:"PUT",body:JSON.stringify({productId:e,mode:s})}),y({ok:!0,text:"تغيّر مصدر آراء هذا المنتج."}),await j()}catch(e){y({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{g(null)}}return(0,m.useLiveRefresh)(j,{key:`${d}\xb7${r}\xb7${o}`}),(0,s.jsxs)("div",{className:"space-y-5",children:[(0,s.jsx)(sf.PageHeader,{title:"الآراء",description:"ما كتبه المشترون بعد التسليم. تنشر، أو تخفي بسبب — ولا يُحذف رأي."}),(0,s.jsx)("div",{className:sg,children:e?.shown.show&&null!==e.shown.average?(0,s.jsxs)("p",{className:"text-sm",children:["المعدّل المعروض: ",(0,s.jsx)("strong",{className:"text-lg",children:e.shown.average})," من 5 — على"," ",e.shown.count," رأياً منشوراً."]}):(0,s.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:["ما في معدّل معروض بعد: المعدّل يظهر على صفحة المنتج من ",su.MIN_SHOWN_FOR_AVERAGE," آراء منشورة وفوق. المعروض الآن ",e?.shown.count??0,"."]})}),(0,s.jsxs)("div",{className:"flex flex-wrap items-end gap-3",children:[(0,s.jsx)(eW.Select,{label:"الحالة",value:r,onChange:e=>{p(1),i(e.target.value)},className:"max-w-xs",options:[{value:"",label:`الكل (${e?.pagination.total??0})`},...su.REVIEW_STATUSES.map(s=>({value:s,label:`${su.REVIEW_STATUS_LABEL[s]} (${e?.tally?.[s]??0})`}))]}),(0,s.jsx)(eW.Input,{label:"بحث",placeholder:"اسم أو محافظة أو كلمة من النص",value:o,onChange:e=>{p(1),l(e.target.value)},className:"max-w-xs"})]}),b&&(0,s.jsx)("p",{role:"status",className:`text-sm font-medium ${b.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:b.text}),h?(0,s.jsxs)("p",{className:"flex items-center gap-2 text-note text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"جارٍ التحميل…"]}):e?.reviews.length?(0,s.jsx)("ul",{className:"space-y-3",children:e.reviews.map(e=>(0,s.jsxs)("li",{className:sg,children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-start justify-between gap-3",children:[(0,s.jsxs)("div",{className:"min-w-0 space-y-1",children:[(0,s.jsxs)("p",{className:"flex flex-wrap items-center gap-2 text-sm font-bold",children:[e.rating," / 5 — ",e.productName,e.verified&&(0,s.jsxs)("span",{className:"inline-flex items-center gap-1 rounded-full bg-[var(--sys-success)]/10 px-2 py-0.5 text-xs font-bold text-[var(--sys-success)]",children:[(0,s.jsx)(t.RiShieldCheckLine,{className:"h-4 w-4"}),"مشتري مؤكَّد"]}),(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-surface)] px-2 py-0.5 text-xs font-medium",children:su.REVIEW_STATUS_LABEL[e.status]??e.status})]}),(0,s.jsx)("p",{className:"whitespace-pre-wrap text-sm",children:e.text||"— بلا نص —"}),(0,s.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:[[e.firstName,e.city].filter(Boolean).join(" · ")||"بلا اسم"," — ",e.at," —"," ",su.REVIEW_SOURCE_LABEL[e.source]??e.source,e.hasProof&&" — معه إثبات خاص (لا يُعرض للزوّار)",!e.consent&&" — صاحبه ما وافق على النشر"]}),"HIDDEN"===e.status&&e.hiddenReason&&(0,s.jsxs)("p",{className:"text-note text-[var(--sys-destructive)]",children:["مخفي: ",su.HIDE_REASON_LABEL[e.hiddenReason]??e.hiddenReason,e.hiddenByName?` — ${e.hiddenByName}`:""]})]}),(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)(eW.Select,{label:"مصدر آراء المنتج",value:e.productReviewMode,disabled:u===e.productId,onChange:s=>void S(e.productId,s.target.value),className:"max-w-xs",options:su.REVIEW_MODES.map(e=>({value:e,label:su.REVIEW_MODE_LABEL[e]}))}),"PUBLISHED"!==e.status&&(0,s.jsxs)(c.Button,{variant:"primary",size:"sm",disabled:u===e.id||!e.consent,onClick:()=>void N(e.id),children:[(0,s.jsx)(t.RiRocketLine,{className:"h-4 w-4"}),"نشر"]}),"HIDDEN"!==e.status&&(0,s.jsxs)(c.Button,{variant:"outline",size:"sm",disabled:u===e.id,onClick:()=>w({id:e.id,reason:"ABUSE",note:""}),children:[(0,s.jsx)(t.RiEyeOffLine,{className:"h-4 w-4"}),"إخفاء"]})]})]}),v?.id===e.id&&(0,s.jsxs)("div",{className:"mt-3 space-y-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3",children:[(0,s.jsx)(eW.Select,{label:"سبب الإخفاء — مطلوب، ويُسجَّل",value:v.reason,onChange:e=>w({...v,reason:e.target.value}),className:"max-w-xs",options:su.HIDE_REASONS.map(e=>({value:e,label:su.HIDE_REASON_LABEL[e]}))}),(0,s.jsx)(eW.Input,{label:"تفصيل (اختياري)",value:v.note,maxLength:300,onChange:e=>w({...v,note:e.target.value})}),(0,s.jsxs)("div",{className:"flex gap-2",children:[(0,s.jsx)(c.Button,{variant:"danger",size:"sm",disabled:u===e.id,onClick:()=>void k(),children:"إخفاء وتسجيل السبب"}),(0,s.jsx)(c.Button,{variant:"ghost",size:"sm",onClick:()=>w(null),children:"تراجع"})]})]})]},e.id))}):(0,s.jsx)("div",{className:sg,children:(0,s.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:"ما وصل أي رأي بعد. الرابط بيوصل الزبون من صفحة تتبّع الطلب بعد التسليم، أو تنسخه من الطلب وتبعته بواتساب."})}),e&&e.pagination.totalPages>1&&(0,s.jsxs)("div",{className:"flex items-center gap-3",children:[(0,s.jsx)(c.Button,{variant:"outline",size:"sm",disabled:d<=1,onClick:()=>p(e=>Math.max(1,e-1)),children:"السابق"}),(0,s.jsxs)("span",{className:"text-note text-[var(--sys-muted-foreground)]",children:["صفحة ",e.pagination.page," من ",e.pagination.totalPages]}),(0,s.jsx)(c.Button,{variant:"outline",size:"sm",disabled:d>=e.pagination.totalPages,onClick:()=>p(e=>e+1),children:"التالي"})]})]})}let sy=["HEADER","MAIN","FOOTER","ABOUT","POLICIES"],sv={HEADER:{label:"قائمة الترويسة",hint:"الروابط القليلة أعلى كل صفحة"},MAIN:{label:"القائمة الرئيسية",hint:"قائمة المتجر الكاملة"},FOOTER:{label:"التذييل",hint:"أسفل كل صفحة — مكان الصفحات القانونية"},ABOUT:{label:"عن المتجر",hint:"من نحن، القصة، تواصل معنا"},POLICIES:{label:"الشروط والسياسات",hint:"الخصوصية، الاستبدال، الشروط"}},sw=ev.z.object({label:ev.z.string().trim().min(1).max(60),href:ev.z.string().trim().min(1).max(300).regex(/^(\/(?![/\\])[^\s]*|https?:\/\/[^\s]+)$/,"رابط غير صالح"),visible:ev.z.boolean().default(!0)}),sj=ev.z.array(sw).max(30);function sN(e,s){return`/s/${e}/pages/${s}`}function sk(){let[e,a]=(0,n.useState)(null),[r,i]=(0,n.useState)([]),[o,l]=(0,n.useState)(""),[d,h]=(0,n.useState)("HEADER"),[f,u]=(0,n.useState)(!0),[g,b]=(0,n.useState)(null),[y,v]=(0,n.useState)(null),w=(0,n.useCallback)(async()=>{u(!0);try{let e=await (0,x.apiJson)("/api/store/menus");a(e.menus),i(e.pages),l(e.storeSlug)}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{u(!1)}},[]);function j(e,s){a(a=>a?{...a,[e]:s}:a)}async function N(s){if(e){b(s),v(null);try{await (0,x.apiJson)(`/api/store/menus?key=${s}`,{method:"PUT",body:JSON.stringify({items:e[s]})}),v({ok:!0,text:`تم حفظ \xab${sv[s].label}\xbb`})}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{b(null)}}}if((0,m.useLiveRefresh)(w),f||!e)return(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let k=e[d]??[];return(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"القوائم",line:"أين يذهب الزبون من كل صفحة في متجرك.",note:y&&(0,s.jsxs)("span",{className:`text-xs ${y.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[y.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),y.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:g===d,onClick:()=>void N(d),children:[g===d&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"احفظ «",sv[d].label,"»"]}),secondary:(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",disabled:k.length>=30,onClick:()=>j(d,[...k,{label:"",href:"",visible:!0}]),children:[(0,s.jsx)(t.RiAddCircleLine,{className:"h-4 w-4"})," أضف عنصراً"]}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"الوجهة تُختار من صفحات متجرك، أو تُكتب لرابط خارجي. المسار المكتوب من الذاكرة هو مسار يُعطب بصمت: الزبون يرى رابطاً ميّتاً، وأنت لا ترى شيئاً."}),(0,s.jsx)("p",{children:"الرابط الخارجي يبدأ بـ https. مسار داخلي يبدأ بشرطة مائلة واحدة — شرطتان تعني موقعاً آخر، وهي مرفوضة."}),(0,s.jsx)("p",{children:"صفحة ما زالت مسوّدة يمكن الربط بها، وتُوسم بذلك: من يبني التذييل قبل نشر السياسات أمرٌ عادي، ومنعه يجبره على ترتيبٍ مقلوب."})]})}),(0,s.jsx)("nav",{className:"flex flex-wrap gap-1 border-b border-[var(--sys-border)]",children:sy.map(a=>(0,s.jsxs)("button",{type:"button",onClick:()=>h(a),className:`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${d===a?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-foreground)]"}`,children:[sv[a].label,(e[a]?.length??0)>0&&(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-1.5 text-xs text-[var(--sys-muted-foreground)]",children:e[a].length})]},a))}),(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,s.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:sv[d].hint}),(0,s.jsxs)("div",{className:"space-y-2",children:[0===k.length&&(0,s.jsx)("p",{className:"rounded-lg border border-dashed border-[var(--sys-border)] p-4 text-center text-xs text-[var(--sys-muted)]",children:"لا عناصر في هذه القائمة بعد."}),k.map((e,a)=>{let i=r.find(s=>sN(o,s.slug)===e.href);return(0,s.jsxs)("div",{className:"space-y-2 rounded-lg border border-[var(--sys-border)] p-2.5",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)(eW.Input,{className:"max-w-[200px]",placeholder:"العنوان الذي يقرأه الزبون",maxLength:60,value:e.label,onChange:e=>{let s=[...k];s[a]={...s[a],label:e.target.value},j(d,s)}}),(0,s.jsxs)(eW.Select,{className:"max-w-[220px] text-xs",value:i?i.slug:"__external",onChange:e=>{let s=[...k];s[a]={...s[a],href:"__external"===e.target.value?"":sN(o,e.target.value)},j(d,s)},children:[(0,s.jsx)("option",{value:"__external",children:"رابط خارجي…"}),r.map(e=>(0,s.jsxs)("option",{value:e.slug,children:[e.title,!e.isPublished&&" (مسوّدة)"]},e.slug))]}),!i&&(0,s.jsx)(eW.Input,{className:"max-w-[240px]",dir:"ltr",placeholder:"https://…",maxLength:300,value:e.href,onChange:e=>{let s=[...k];s[a]={...s[a],href:e.target.value},j(d,s)}}),(0,s.jsxs)("div",{className:"ms-auto flex items-center gap-0.5",children:[(0,s.jsx)("button",{type:"button",title:e.visible?"يظهر — اضغط للإخفاء":"مخفي — اضغط للإظهار",onClick:()=>{let e=[...k];e[a]={...e[a],visible:!e[a].visible},j(d,e)},className:`min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 hover:bg-[var(--sys-surface-strong)] ${e.visible?"text-[var(--sys-success)]":"text-[var(--sys-muted)]"}`,children:e.visible?(0,s.jsx)(t.RiEyeLine,{className:"h-4 w-4"}):(0,s.jsx)(t.RiEyeOffLine,{className:"h-4 w-4"})}),(0,s.jsx)("button",{type:"button",disabled:0===a,onClick:()=>{let e=[...k];[e[a-1],e[a]]=[e[a],e[a-1]],j(d,e)},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30","aria-label":"حرّكه لأعلى",children:(0,s.jsx)(t.RiArrowUpLine,{className:"h-4 w-4"})}),(0,s.jsx)("button",{type:"button",disabled:a===k.length-1,onClick:()=>{let e=[...k];[e[a+1],e[a]]=[e[a],e[a+1]],j(d,e)},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30","aria-label":"حرّكه لأسفل",children:(0,s.jsx)(t.RiArrowDownLine,{className:"h-4 w-4"})}),(0,s.jsx)("button",{type:"button",onClick:()=>j(d,k.filter((e,s)=>s!==a)),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10","aria-label":"حذف",children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),i&&(0,s.jsxs)("p",{className:"text-xs text-[var(--sys-muted)]",dir:"ltr",children:[e.href,!i.isPublished&&(0,s.jsx)("span",{dir:"rtl",className:"ms-2 text-[var(--sys-warning)]",children:"— الصفحة مسوّدة، الرابط معطّل حتى تُنشر"})]})]},a)})]})]})]})}ev.z.object({items:sj});var sS=e.i(664464);let sC="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",sL={select:"اختيار واحد",multi:"اختيار متعدّد",number:"رقم",text:"نصّ (يُعرض ويُبحَث، ولا يُصفّى به)"};function sT(){let[e,a]=(0,n.useState)([]),[r,i]=(0,n.useState)([]),[o,l]=(0,n.useState)(60),[d,h]=(0,n.useState)(12),[f,u]=(0,n.useState)(!0),[g,b]=(0,n.useState)(!1),[y,v]=(0,n.useState)(null),w=(0,n.useCallback)(async()=>{u(!0);try{let e=await (0,x.apiJson)("/api/store/search");a(e.synonyms),i(e.categories),l(e.maxSynonyms),h(e.maxFields)}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{u(!1)}},[]);async function j(){b(!0),v(null);try{await (0,x.apiJson)("/api/store/search",{method:"PUT",body:JSON.stringify({synonyms:e.filter(e=>e.from.trim()&&e.to.trim()),categories:Object.fromEntries(r.map(e=>[e.id,e.fields]))})}),v({ok:!0,text:"تم الحفظ"}),await w()}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{b(!1)}}(0,m.useLiveRefresh)(w);let N=(e,s,a)=>i(t=>t.map(t=>t.id===e?{...t,fields:t.fields.map((e,t)=>t===s?{...e,...a}:e)}:t));return f?(0,s.jsxs)("div",{className:"p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"inline h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,s.jsxs)("div",{className:"space-y-5 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"البحث والفلاتر",line:"كلمات متجرك المترادفة، وخصائص كل فئة التي يفلتر بها الزبون.",note:y&&(0,s.jsx)("span",{className:`text-xs font-medium ${y.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,role:"status",children:y.text}),primary:(0,s.jsx)(c.Button,{size:"sm",onClick:j,disabled:g,children:g?"جارٍ الحفظ…":"احفظ البحث"}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"كلمتان يعاملهما متجرك على أنهما الشيء نفسه — مثل «طنين» و«صفير الأذن». يعمل الاتجاهان معاً، فمن يكتب أيّاً منهما يجد الآخر."}),(0,s.jsxs)("p",{children:[(0,s.jsx)("b",{className:"text-[var(--sys-foreground)]",children:"لا تحتاج كتابة اختلافات الإملاء:"})," «اذن» تجد «الأُذُن» أصلاً، والهمزات والتشكيل والتاء المربوطة كلّها موحّدة قبل البحث."]}),(0,s.jsx)("p",{children:"الخصائص تُعرض للفئات التي يحملها هذا المتجر فقط — الجدول على مستوى الشركة، وعرضه كلّه يدعوك لوصف رفوف متجر آخر."}),(0,s.jsxs)("p",{children:["«مناسب لـ» و«المكوّنات» لدواء، و«المقاس» و«الخامة» لقميص."," ",(0,s.jsx)("b",{className:"text-[var(--sys-foreground)]",children:"والفلتر يعرض الخيارات التي تحملها منتجاتك فعلاً"}),"، لا كل ما كُتب هنا: خيارٌ لا منتجَ يحمله طريقٌ مسدود."]})]})}),(0,s.jsxs)("section",{className:`${sC} space-y-4`,children:[(0,s.jsx)("h2",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"كلمات المتجر"}),(0,s.jsxs)("div",{className:"space-y-2",children:[e.map((e,r)=>(0,s.jsxs)("div",{className:"flex items-end gap-2",children:[(0,s.jsx)(eW.Input,{label:0===r?"الكلمة":void 0,value:e.from,onChange:e=>a(s=>s.map((s,a)=>a===r?{...s,from:e.target.value}:s))}),(0,s.jsx)("span",{className:"pb-2.5 text-[var(--sys-muted-foreground)]",children:"↔"}),(0,s.jsx)(eW.Input,{label:0===r?"وتعني أيضاً":void 0,value:e.to,onChange:e=>a(s=>s.map((s,a)=>a===r?{...s,to:e.target.value}:s))}),(0,s.jsx)(c.Button,{variant:"secondary",size:"sm","aria-label":`حذف الزوج ${r+1}`,onClick:()=>a(e=>e.filter((e,s)=>s!==r)),children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]},r)),0===e.length&&(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا كلمات بعد."})]}),(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",disabled:e.length>=o,onClick:()=>a(e=>[...e,{from:"",to:""}]),children:[(0,s.jsx)(t.RiAddLine,{className:"h-4 w-4"})," أضف زوجاً"]})]}),(0,s.jsxs)("section",{className:`${sC} space-y-4`,children:[(0,s.jsxs)("div",{children:[(0,s.jsx)("h2",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"خصائص كل فئة"}),(0,s.jsx)("p",{className:"mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"الأسئلة التي يُوصَف بها كل صنف — تُجاب على صفحة المنتج، وتصير فلاتر في المتجر."})]}),0===r.length&&(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا فئات بعد — أسنِد فئةً إلى منتج وستظهر هنا."}),r.map(e=>(0,s.jsxs)("div",{className:"space-y-3 rounded-lg border border-[var(--sys-border)] p-3",children:[(0,s.jsxs)("div",{className:"flex items-center justify-between",children:[(0,s.jsx)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:e.name}),(0,s.jsxs)(c.Button,{variant:"secondary",size:"sm",disabled:e.fields.length>=d,onClick:()=>i(s=>s.map(s=>s.id===e.id?{...s,fields:[...s.fields,{key:`field_${s.fields.length+1}`,label:"",kind:"select",options:[],unit:""}]}:s)),children:[(0,s.jsx)(t.RiAddLine,{className:"h-4 w-4"})," أضف حقلاً"]})]}),0===e.fields.length&&(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا حقول لهذه الفئة."}),e.fields.map((a,r)=>(0,s.jsxs)("div",{className:"grid gap-2 md:grid-cols-[1fr_1fr_2fr_auto]",children:[(0,s.jsx)(eW.Input,{label:"الاسم الظاهر",value:a.label,onChange:s=>N(e.id,r,{label:s.target.value})}),(0,s.jsx)(eW.Select,{label:"النوع",value:a.kind,onChange:s=>N(e.id,r,{kind:s.target.value}),children:sS.FIELD_KINDS.map(e=>(0,s.jsx)("option",{value:e,children:sL[e]},e))}),"number"===a.kind?(0,s.jsx)(eW.Input,{label:"الوحدة",placeholder:"مل · غم · سم",value:a.unit,onChange:s=>N(e.id,r,{unit:s.target.value})}):"text"===a.kind?(0,s.jsx)("p",{className:"self-end pb-2.5 text-xs text-[var(--sys-muted-foreground)]",children:"نصّ حرّ — لا خيارات، ولا يُصفّى به."}):(0,s.jsx)(eW.Input,{label:"الخيارات، مفصولة بفاصلة",value:a.options.join("، "),onChange:s=>N(e.id,r,{options:s.target.value.split(/[،,]/).map(e=>e.trim()).filter(Boolean)})}),(0,s.jsx)(c.Button,{variant:"secondary",size:"sm","aria-label":`حذف حقل ${a.label||r+1}`,onClick:()=>i(s=>s.map(s=>s.id===e.id?{...s,fields:s.fields.filter((e,s)=>s!==r)}:s)),children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]},r))]},e.id))]})]})}function sR(){let[e,a]=(0,n.useState)([]),[r,i]=(0,n.useState)("ar"),[o,l]=(0,n.useState)("ar"),[d,h]=(0,n.useState)("rtl"),[f,u]=(0,n.useState)(!0),[g,b]=(0,n.useState)(!1),[y,v]=(0,n.useState)(null),w=(0,n.useCallback)(async()=>{u(!0);try{let e=await (0,x.apiJson)("/api/store/language");a(e.available),i(e.language),l(e.language),h(e.dir)}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{u(!1)}},[]);async function j(){b(!0),v(null);try{let e=await (0,x.apiJson)("/api/store/language",{method:"PUT",body:JSON.stringify({language:r})});l(e.language),h(e.dir),v({ok:!0,text:"تم الحفظ — صفحات المتجر تُعرض بهذه اللغة واتجاهها"})}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر الحفظ"})}finally{b(!1)}}if((0,m.useLiveRefresh)(w),f)return(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let N=e.find(e=>e.code===r);return(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"اللغة",line:"اللغة التي تُكتب بها صفحات متجرك، والاتجاه الذي تُقرأ به.",note:y&&(0,s.jsxs)("span",{className:`text-xs ${y.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[y.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),y.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:g||r===o,onClick:()=>void j(),children:[g&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," حفظ اللغة"]}),secondary:r!==o?(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",onClick:()=>i(o),children:"تراجع"}):null,help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{className:"font-bold text-[var(--sys-foreground)]",children:"لغات إضافية — غير متاحة بعد، وهذا ما تحتاجه"}),(0,s.jsx)("p",{children:"لغة ثانية ليست خانة تُضاف: تعني نسخة ثانية من كل نصّ يراه الزبون — اسم كل منتج ووصفه، كلمات كل قسم في الصفحات، الصفحات الثابتة الخمس، ونصوص الدفع والتأكيد. تحتاج مخزن ترجمة لكل حقل، ومحرّراً بجانب كل حقل، وقاعدة لما تفعله الصفحة حين تنقص ترجمة."}),(0,s.jsx)("p",{children:"لم نضع لك زرّاً يضيف «English» بينما يبقى المتجر يجيب بالعربية — كنت ستكتشف ذلك من زبون. حين تقرّر أنّك تحتاجها فعلاً، هي مشروع مستقل وليست حقلاً في هذه الشاشة."})]})}),(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,s.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"اللغة الافتراضية"}),(0,s.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 lg:grid-cols-3",children:e.map(e=>(0,s.jsxs)("button",{type:"button",onClick:()=>i(e.code),className:`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-start transition ${r===e.code?"border-[var(--sys-primary)] bg-[var(--sys-primary)]/5":"border-[var(--sys-border)] hover:border-[var(--sys-primary)]/40"}`,children:[(0,s.jsx)("span",{className:"text-sm font-medium text-[var(--sys-heading)]",dir:e.dir,children:e.label}),(0,s.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-2 py-0.5 text-xs font-semibold text-[var(--sys-muted-foreground)]",children:"rtl"===e.dir?"من اليمين":"من اليسار"})]},e.code))}),(0,s.jsxs)("p",{className:"mt-3 text-xs text-[var(--sys-muted-foreground)]",children:["الاتجاه يتبع اللغة: «",N?.label,"» تُقرأ"," ",(0,s.jsx)("strong",{children:N?.dir==="rtl"?"من اليمين إلى اليسار":"من اليسار إلى اليمين"}),". لا يُضبط منفصلاً حتى لا يتناقض الاثنان."]}),(0,s.jsxs)("p",{className:"mt-3 text-xs text-[var(--sys-muted)]",children:["المحفوظ حالياً: ",e.find(e=>e.code===o)?.label," (","rtl"===d?"RTL":"LTR",")"]})]})]})}let sz="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function sE({label:e,value:a}){let[r,i]=(0,n.useState)(!1);return(0,s.jsxs)("div",{className:"min-w-0",children:[(0,s.jsx)("p",{className:"mb-1 text-xs font-medium text-[var(--sys-muted-foreground)]",children:e}),(0,s.jsxs)("div",{className:"flex items-center gap-1",children:[(0,s.jsx)("code",{dir:"ltr",className:"min-w-0 flex-1 truncate rounded-md border border-[var(--sys-border)] bg-[var(--sys-surface)] px-2 py-1.5 text-xs text-[var(--sys-heading)]",title:a,children:a}),(0,s.jsx)("button",{type:"button",onClick:()=>{navigator.clipboard?.writeText(a).then(()=>{i(!0),setTimeout(()=>i(!1),1500)})},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 shrink-0 rounded-md border border-[var(--sys-border)] p-1.5 text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]","aria-label":`انسخ ${e}`,children:r?(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):(0,s.jsx)(t.RiFileCopyLine,{className:"h-4 w-4"})})]})]})}function sO(){let e=(0,o.useConfirm)(),[a,r]=(0,n.useState)(null),[l,h]=(0,n.useState)(""),[f,u]=(0,n.useState)(!0),[g,b]=(0,n.useState)(!1),[y,v]=(0,n.useState)(null),w=(0,n.useCallback)(async()=>{u(!0);try{let e=await (0,x.apiJson)("/api/store/domain");r(e),h(e.domain??"")}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{u(!1)}},[]);async function j(e,s){b(!0),v(null);try{let a=await e();r(a),h(a.domain??""),s&&v({ok:!0,text:s})}catch(e){v({ok:!1,text:e instanceof Error?e.message:"تعذّر التنفيذ"})}finally{b(!1)}}async function N(){await e({title:"فصل النطاق؟",body:"سيعود متجرك إلى عنوانه الداخلي فقط، وكل من يفتح النطاق لن يجد شيئاً حتى تعيد ربطه.",tone:"danger",confirmLabel:"افصله"})&&await j(()=>(0,x.apiJson)("/api/store/domain",{method:"PUT",body:JSON.stringify({domain:""})}))}if((0,m.useLiveRefresh)(w),f||!a)return(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let k=a.lastCheck,S=!!a.verifiedAt,C=(0,d.publicAddress)(window.location.origin,{kind:"store",slug:a.slug,domain:a.domain,domainVerifiedAt:a.verifiedAt});return(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"الدومين",line:`عنوان المتجر الذي يراه الزبون. عنوانه الداخلي ${a.publicPath} يبقى يعمل دائماً.`,note:y&&(0,s.jsxs)("span",{className:`text-xs ${y.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[y.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),y.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:g||l.trim()===(a.domain??""),onClick:()=>void j(()=>(0,x.apiJson)("/api/store/domain",{method:"PUT",body:JSON.stringify({domain:l.trim()})}),"تم ربط النطاق — أضف السجلّين ثم اضغط «تحقّق الآن»"),children:[g&&(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," اربط النطاق"]}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"الشراء من هنا غير متاح: يحتاج حساباً ومفتاحاً عند مُسجِّل نطاقات، وهذا ما لم يُربط بالنظام بعد. اشترِ النطاق من أي مُسجِّل، ثم اربطه هنا — الخطوات واحدة أيًّا كان."}),(0,s.jsx)("p",{children:"النطاق لا يصبح عنوان متجرك حتى يَنجح فحص DNS حقيقي. قبل ذلك يُعرض العنوان الداخلي، لأنّ رابطاً قد لا يُفتح أسوأُ من لا رابط."}),(0,s.jsx)("p",{children:"السجلّات تُضاف في لوحة إدارة النطاق عند مُسجِّلك — أيّ سجلِّ توجيهٍ يقبله لهذا النطاق — وانتشارها قد يستغرق من دقائق إلى ساعات. لا نعرض تعليمات مُسجِّلٍ بعينه: القيم واحدة، ومكان إدخالها يختلف من لوحة إلى أخرى."})]})}),(0,s.jsxs)(s.Fragment,{children:[(0,s.jsxs)("div",{className:sz,children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"النطاق"}),(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)(eW.Input,{className:"max-w-[320px]",dir:"ltr",placeholder:"shop.example.com",maxLength:253,value:l,onChange:e=>h(e.target.value)}),a.domain&&(0,s.jsx)("button",{type:"button",disabled:g,onClick:()=>void N(),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10 disabled:opacity-40","aria-label":"افصل النطاق",title:"افصل النطاق",children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),!a.storefrontEnabled&&(0,s.jsx)("p",{className:"mt-2 text-xs text-[var(--sys-warning)]",children:"واجهة هذا المتجر مطفأة — النطاق لن يعرض شيئاً حتى تُشغّلها من «البلدان والمتاجر»."})]}),(0,s.jsxs)("div",{className:sz,children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"عنوان متجرك الآن"}),(0,s.jsx)("div",{className:"mt-2",children:(0,s.jsx)(sE,{label:"DOMAIN"===C.source?"نطاقك":"العنوان الداخلي",value:C.url})}),C.pending&&(0,s.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-warning)]",children:C.pending.reason}),"DOMAIN"===C.source&&(0,s.jsxs)("p",{className:"mt-2 text-xs text-[var(--sys-muted-foreground)]",dir:"ltr",children:[a.publicPath,(0,s.jsx)("span",{dir:"rtl",children:" — العنوان الداخلي يبقى يعمل أيضاً"})]})]}),a.domain&&(0,s.jsxs)(s.Fragment,{children:[(0,s.jsxs)("div",{className:sz,children:[(0,s.jsxs)("div",{className:"mb-3 flex flex-wrap items-center justify-between gap-2",children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"حالة التحقّق"}),(0,s.jsxs)(c.Button,{size:"sm",variant:"secondary",disabled:g,onClick:()=>void j(()=>(0,x.apiJson)("/api/store/domain",{method:"POST"})),children:[g?(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,s.jsx)(t.RiRefreshLine,{className:"h-4 w-4"}),"تحقّق الآن"]})]}),k?(0,s.jsxs)("div",{className:"space-y-2",children:[(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,s.jsx)("span",{className:`rounded-full px-2.5 py-0.5 text-xs font-bold ${S?"bg-[var(--sys-success)]/10 text-[var(--sys-success)]":"FAILED"===k.status?"bg-[var(--sys-destructive)]/10 text-[var(--sys-destructive)]":"bg-[var(--sys-warning)]/15 text-[var(--sys-warning)]"}`,children:S?"متحقَّق":"FAILED"===k.status?"فشل":"بانتظار"}),(0,s.jsxs)("span",{className:"text-xs text-[var(--sys-muted-foreground)]",children:["آخر فحص: ",(0,i.arDateTime)(k.checkedAt)]})]}),(0,s.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-foreground)]",children:k.detail}),(0,s.jsxs)("ul",{className:"space-y-1 text-xs",children:[(0,s.jsxs)("li",{className:`flex items-center gap-1.5 ${k.ownership?"text-[var(--sys-success)]":"text-[var(--sys-muted-foreground)]"}`,children:[k.ownership?(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}):(0,s.jsx)(t.RiCheckboxBlankCircleLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}),"ملكية النطاق (سجل TXT)"]}),(0,s.jsxs)("li",{className:`flex items-center gap-1.5 ${k.routing?"text-[var(--sys-success)]":"text-[var(--sys-muted-foreground)]"}`,children:[k.routing?(0,s.jsx)(t.RiCheckLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}):(0,s.jsx)(t.RiCheckboxBlankCircleLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}),"توجيه النطاق إلينا (سجل ",a.target?.kind??"A/CNAME",")"]}),(0,s.jsxs)("li",{className:"flex items-center gap-1.5 text-[var(--sys-muted-foreground)]",children:["VALID"===k.ssl?(0,s.jsx)(t.RiShieldCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):"INVALID"===k.ssl?(0,s.jsx)(t.RiShieldFlashLine,{className:"h-4 w-4 text-[var(--sys-destructive)]"}):(0,s.jsx)(t.RiShieldKeyholeLine,{className:"h-4 w-4 text-[var(--sys-muted)]"}),"شهادة SSL:"," ","VALID"===k.ssl?"صالحة":"INVALID"===k.ssl?"غير صالحة":"غير معروفة",k.sslDetail&&(0,s.jsxs)("span",{className:"text-[var(--sys-muted)]",children:[" — ",k.sslDetail]})]})]})]}):(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لم يُجرَ فحص بعد. أضف السجلّين أدناه ثم اضغط «تحقّق الآن»."})]}),(0,s.jsxs)("div",{className:sz,children:[(0,s.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"السجلّات المطلوبة"}),(0,s.jsxs)("p",{className:"mb-3 mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:["أضف سجل TXT ",(0,s.jsx)("strong",{children:"وواحداً"})," من سجلّي التوجيه، ثم اضغط «تحقّق الآن»."]}),0!==a.records.length&&a.target?(0,s.jsx)("div",{className:"space-y-3",children:a.records.map((e,a)=>(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-2.5",children:[(0,s.jsxs)("div",{className:"grid gap-2 sm:grid-cols-4",children:[(0,s.jsx)(sE,{label:"النوع",value:e.type}),(0,s.jsx)(sE,{label:"الاسم",value:e.name}),(0,s.jsx)(sE,{label:"القيمة",value:e.value}),(0,s.jsx)(sE,{label:"TTL",value:e.ttl})]}),e.note&&(0,s.jsx)("p",{className:"mt-1.5 text-xs text-[var(--sys-muted)]",children:e.note})]},a))}):(0,s.jsxs)("p",{className:"rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3 text-xs leading-relaxed text-[var(--sys-warning)]",children:["لم يُضبط عنوان التطبيق على الخادم (",(0,s.jsx)("code",{dir:"ltr",children:"APP_DOMAIN"})," أو"," ",(0,s.jsx)("code",{dir:"ltr",children:"APP_PUBLIC_IP"}),")، فلا قيمةَ توجيهٍ نعطيكها — ولن نخترع واحدة."]})]})]})]})]})}var sA=e.i(712140),sI=e.i(740803);function s$(){let e=(0,o.useConfirm)(),[a,r]=(0,n.useState)([]),[i,l]=(0,n.useState)(null),[d,h]=(0,n.useState)(!0),[f,u]=(0,n.useState)(!1),[g,b]=(0,n.useState)(null),y=(0,n.useCallback)(async()=>{h(!0);try{let e=await (0,x.apiJson)("/api/store/redirects");r(e.redirects)}catch(e){b({ok:!1,text:e instanceof Error?e.message:"تعذّر التحميل"})}finally{h(!1)}},[]);async function v(e,s){u(!0),b(null);try{await e(),s&&b({ok:!0,text:s}),await y()}catch(e){b({ok:!1,text:e instanceof Error?e.message:"تعذّر التنفيذ"})}finally{u(!1)}}async function w(s){await e({title:s.suggested?"تجاهل هذا الاقتراح؟":`حذف التحويل من ${s.from}؟`,body:s.suggested?"العنوان القديم سيبقى يعطي «غير موجود» لكل من يفتحه — وهذا هو المطلوب إن كنت غيّرت الرابط لتهرب من حملة.":"كل من يفتح العنوان القديم سيحصل على «غير موجود» بدل أن يُحوَّل.",tone:"danger",confirmLabel:s.suggested?"تجاهل":"احذف"})&&await v(()=>(0,x.apiJson)(`/api/store/redirects/${s.id}`,{method:"DELETE"}))}if((0,m.useLiveRefresh)(y),d)return(0,s.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,s.jsx)(t.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let j=a.filter(e=>e.suggested),N=a.filter(e=>!e.suggested);return(0,s.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,s.jsx)(p,{title:"المسارات",line:"عنوان قديم ما زال يأتيك منه زوّار — إلى أين تُرسلهم.",note:g&&(0,s.jsxs)("span",{className:`text-xs ${g.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[g.ok&&(0,s.jsx)(t.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),g.text]}),primary:(0,s.jsxs)(c.Button,{size:"sm",disabled:f||!!i,onClick:()=>l({from:"/lp/",to:"/lp/",kind:302}),children:[(0,s.jsx)(t.RiAddCircleLine,{className:"h-4 w-4"})," تحويل جديد"]}),help:(0,s.jsxs)(s.Fragment,{children:[(0,s.jsx)("p",{children:"302 مؤقّت ويمكن الرجوع عنه في أي وقت. 301 دائم، وتحفظه المتصفحات ومحرّكات البحث مدّة طويلة — فالخطأ فيه يصعب التراجع عنه على الأجهزة التي حفظته. ابدأ بـ302 إن لم تكن واثقاً."}),(0,s.jsx)("p",{children:"الاقتراحات تأتي وحدها حين تغيّر رابط صفحة: الإعلان ما زال يشير إلى القديم، وكل نقرة عليه مدفوعة سلفاً."})]})}),j.length>0&&(0,s.jsxs)("section",{className:"space-y-2 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3",children:[(0,s.jsxs)("p",{className:"flex items-center gap-1.5 text-xs font-bold text-[var(--sys-warning)]",children:[(0,s.jsx)(t.RiSparkling2Line,{className:"h-4 w-4"}),1===j.length?"اقتراح ينتظر قرارك":`${j.length} اقتراحات تنتظر قرارك`]}),(0,s.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-warning)]",children:"كل نقرة على العنوان القديم مدفوعة سلفاً وتصل الآن إلى «غير موجود»."}),j.map(e=>(0,s.jsxs)("div",{className:"flex flex-wrap items-center gap-2 rounded-lg bg-[var(--sys-card)] p-2.5",children:[(0,s.jsx)("code",{className:"text-xs text-[var(--sys-muted-foreground)]",dir:"ltr",children:e.from}),(0,s.jsx)("span",{className:"text-[var(--sys-muted)]",children:"←"}),(0,s.jsx)("code",{className:"text-xs font-semibold text-[var(--sys-heading)]",dir:"ltr",children:e.to}),(0,s.jsxs)("div",{className:"ms-auto flex items-center gap-1.5",children:[(0,s.jsx)(c.Button,{size:"sm",disabled:f,onClick:()=>{v(()=>(0,x.apiJson)(`/api/store/redirects/${e.id}`,{method:"PATCH",body:JSON.stringify({accept:!0})}),"صار التحويل يعمل")},children:"حوّلها"}),(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",disabled:f,onClick:()=>void w(e),children:"تجاهل"})]})]},e.id))]}),i&&(0,s.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-3",children:[(0,s.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"من (المسار القديم)"}),(0,s.jsx)(eW.Input,{dir:"ltr",maxLength:200,value:i.from,onChange:e=>l({...i,from:e.target.value})})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"إلى"}),(0,s.jsx)(eW.Input,{dir:"ltr",maxLength:300,value:i.to,onChange:e=>l({...i,to:e.target.value})})]}),(0,s.jsxs)("label",{className:"block",children:[(0,s.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"النوع"}),(0,s.jsxs)(eW.Select,{value:String(i.kind),onChange:e=>l({...i,kind:301===Number(e.target.value)?301:302}),children:[(0,s.jsx)("option",{value:"302",children:"302 — مؤقّت"}),(0,s.jsx)("option",{value:"301",children:"301 — دائم"})]})]})]}),(0,s.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:"302 مؤقّت ويُرجَع عنه في أي وقت. 301 دائم وتحفظه المتصفحات طويلاً."}),(0,s.jsxs)("div",{className:"mt-2 flex items-center justify-end gap-2",children:[(0,s.jsx)(c.Button,{variant:"secondary",size:"sm",onClick:()=>l(null),children:"إلغاء"}),(0,s.jsx)(c.Button,{size:"sm",disabled:f,onClick:()=>void(i&&v(async()=>{await (0,x.apiJson)("/api/store/redirects",{method:"POST",body:JSON.stringify(i)}),l(null)},"أُضيف التحويل")),children:"أضف"})]})]}),(0,s.jsx)("div",{className:"overflow-hidden rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)]",children:(0,s.jsx)(sA.Rows,{rows:N,keyOf:e=>e.id,columns:[{key:"c0",label:"من",primary:!0,render:e=>(0,s.jsx)(s.Fragment,{children:(0,s.jsx)("code",{className:"text-xs",children:e.from})})},{key:"c1",label:"إلى",primary:!0,render:e=>(0,s.jsx)(s.Fragment,{children:(0,s.jsx)("code",{className:"text-xs",children:e.to})})},{key:"c2",label:"النوع",align:"end",render:e=>e.kind},{key:"c3",label:"الزيارات",align:"end",render:e=>e.hits.toLocaleString("ar-u-nu-latn")},{key:"c4",label:"الحالة",render:e=>(0,s.jsx)(s.Fragment,{children:(0,s.jsx)("span",{className:`rounded-full px-2 py-0.5 text-xs font-semibold ${e.isActive?"bg-[var(--sys-success)]/10 text-[var(--sys-success)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:e.isActive?"يعمل":"موقوف"})})},{key:"c5",label:"إجراءات",render:e=>(0,s.jsx)(s.Fragment,{children:(0,s.jsxs)("div",{className:"flex items-center gap-1",children:[(0,s.jsx)("button",{type:"button",disabled:f,onClick:()=>{v(()=>(0,x.apiJson)(`/api/store/redirects/${e.id}`,{method:"PATCH",body:JSON.stringify({isActive:!e.isActive})}))},title:e.isActive?"أوقفه":"شغّله",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-40",children:(0,s.jsx)(t.RiShutDownLine,{className:"h-4 w-4"})}),(0,s.jsx)("button",{type:"button",disabled:f,onClick:()=>void w(e),"aria-label":"حذف",title:"حذف",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10 disabled:opacity-40",children:(0,s.jsx)(t.RiDeleteBinLine,{className:"h-4 w-4"})})]})})}],empty:(0,s.jsx)(sI.EmptyState,{title:"لا مساراتٍ مُحوَّلة",why:"التحويل يُبقي رابطاً قديماً يعمل بعد تغيير المسار. أضِف واحداً حين تُغيّر عنوان صفحة."})})}),(0,s.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:"عدد الزيارات تقديري: يُحتسب بعد إرسال الزائر، فلا ينتظر أحد على عدّاد."})]})}let sP={"front/home":()=>(0,s.jsx)(k,{}),"front/look":()=>(0,s.jsx)(sa,{}),"content/pages":()=>(0,s.jsx)(sm,{}),"content/reviews":()=>(0,s.jsx)(sb,{}),"content/menus":()=>(0,s.jsx)(sk,{}),"content/search":()=>(0,s.jsx)(sT,{}),"content/languages":()=>(0,s.jsx)(sR,{}),"address/domain":()=>(0,s.jsx)(sO,{}),"address/routes":()=>(0,s.jsx)(s$,{})};e.s(["StoreAdminScreen",0,function({tab:e,section:i,allowed:n}){if(!e||!i)return(0,s.jsx)("div",{className:"p-4 sm:p-6",children:(0,s.jsx)(u,{})});let o=r.STORE_TABS.find(s=>s.key===e),l=n.find(s=>s.tab===e),d=o.sections.filter(e=>l?.sections.includes(e.key)),c=sP[`${e}/${i}`];return(0,s.jsxs)("div",{dir:"rtl",children:[(0,s.jsx)("nav",{className:"flex items-center gap-1 px-4 pt-3 text-xs text-[var(--sys-muted-foreground)] sm:px-6",children:(0,s.jsxs)(a.default,{href:"/store",className:"tap-safe inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline md:min-h-0",children:[(0,s.jsx)(t.RiArrowRightSLine,{className:"h-4 w-4 icon-mirror"}),"كل المتاجر"]})}),(0,s.jsx)("div",{role:"tablist","aria-label":"إدارة المتجر",className:"flex gap-1 overflow-x-auto border-b border-[var(--sys-border)] px-4 sm:px-6",children:r.STORE_TABS.filter(e=>n.some(s=>s.tab===e.key)).map(t=>{let i=t.key===e;return(0,s.jsx)(a.default,{href:(0,r.storeTabHref)(t.key),role:"tab","aria-selected":i,className:`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition-colors ${i?"border-[var(--sys-primary)] font-semibold text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-heading)]"}`,children:t.label},t.key)})}),d.length>1&&(0,s.jsx)("div",{className:"flex flex-wrap gap-1.5 px-4 pt-3 sm:px-6",children:d.map(t=>{let n=t.key===i;return(0,s.jsx)(a.default,{href:(0,r.storeTabHref)(e,t.key),"aria-current":n?"page":void 0,className:`tap-safe inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold md:min-h-0 md:py-1.5 ${n?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]"}`,children:t.label},t.key)})}),(0,s.jsx)("div",{className:"min-w-0",children:c?c():null})]})}],885907)}]);
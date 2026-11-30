module.exports=[451421,a=>{"use strict";var b=a.i(187924),c=a.i(238246),d=a.i(369880),e=a.i(370264),f=a.i(890075),g=a.i(572131),h=a.i(179021),i=a.i(291635),j=a.i(239649),k=a.i(396438);function l({title:a,line:c,help:e,primary:f,secondary:h,note:i}){let[j,k]=(0,g.useState)(!1),m=(0,g.useId)();return(0,b.jsxs)("header",{className:"mb-4",children:[(0,b.jsxs)("div",{className:"flex flex-col gap-2 md:flex-row md:items-start md:justify-between",children:[(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsxs)("div",{className:"flex items-center gap-1.5",children:[(0,b.jsx)("h1",{className:"text-lg font-bold text-[var(--sys-heading)]",children:a}),e&&(0,b.jsxs)("button",{type:"button",onClick:()=>k(a=>!a),"aria-expanded":j,"aria-controls":m,className:"tap-safe -m-2 inline-flex h-11 w-11 items-center justify-center rounded-lg text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)]",children:[(0,b.jsx)(d.RiInformationLine,{className:"h-4 w-4"}),(0,b.jsx)("span",{className:"sr-only",children:j?"أخفِ الشرح":"اشرح لي هذه الشاشة"})]})]}),(0,b.jsx)("p",{className:"mt-0.5 max-w-2xl text-note text-[var(--sys-muted-foreground)]",children:c})]}),(0,b.jsxs)("div",{className:"flex min-w-0 flex-wrap items-center gap-2",children:[i,h,f]})]}),j&&e&&(0,b.jsx)("div",{id:m,className:"mt-3 space-y-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:e})]})}var m=a.i(918604),n=a.i(291938),o=a.i(938178);function p(a,b){return(0,j.publicAddress)(b,{kind:"store",slug:a.slug,domain:a.domain,domainVerifiedAt:a.domainVerifiedAt})}function q(){let a=(0,m.useToast)(),[c,f]=(0,g.useState)(null),[i,j]=(0,g.useState)(!1),[q,s]=(0,g.useState)(null),[t,u]=(0,g.useState)(null),v=(0,h.useConfirm)(),w=(0,g.useCallback)(async()=>{try{let a=await (0,n.apiJson)("/api/growth/stores");f(a.stores||[]),j(!1)}catch{f(a=>a??[]),j(!0)}},[]);(0,o.useLiveRefresh)(w);let x=c?.find(a=>a.current)??null;async function y(b,c){s(b.id);try{await (0,n.apiJson)(`/api/geo/stores/${b.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(c)})}catch(c){a.failed(`${b.name}: ${c instanceof Error?c.message:"تعذر الحفظ"}`)}finally{await w(),s(null)}}async function z(b,c){s(b.id);try{await (0,n.apiJson)("/api/growth/storefronts",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({storeId:b.id,landingPageId:c})})}catch(c){a.failed(`${b.name}: ${c instanceof Error?c.message:"تعذر الحفظ"}`)}finally{await w(),s(null)}}async function A(a){(!a.live||await v({title:`إغلاق متجر \xab${a.name}\xbb؟`,body:"الرابط سيتوقف عن العمل فوراً. أي إعلان يشير إليه سيصل إلى صفحة مغلقة.",confirmLabel:"أغلقه",cancelLabel:"إلغاء",tone:"danger"}))&&await y(a,{storefrontEnabled:!a.live})}async function B(a){await v({title:`تحويل \xab${a.name}\xbb لمتعدد المنتجات؟`,body:"رابط المتجر سيعرض الكتالوج بدل صفحة هبوط واحدة. انقل إعلاناتك إلى /lp/<slug> أولاً — وإلا وصل الزبون إلى واجهة مختلفة عما رآه بالإعلان.",confirmLabel:"حوّله لمتعدد المنتجات",cancelLabel:"إلغاء"})&&await y(a,{type:"MULTI_PRODUCT"})}async function C(b,c){if(!b.current)try{let c=await fetch("/api/context",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({countryId:b.countryId,storeId:b.id})});if(!c.ok){let b=await c.json().catch(()=>({}));a.failed(b.error||"تعذّر التبديل إلى هذا المتجر");return}}catch{a.failed("تعذّر التبديل إلى هذا المتجر");return}window.location.href=c}async function D(a){let{url:b}=p(a,window.location.origin);try{await navigator.clipboard.writeText(b),u(a.id),setTimeout(()=>u(null),1800)}catch{}}return(0,b.jsxs)("div",{className:"space-y-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"المتجر",line:"كل متاجر الشركة — بطاقة لكل متجر: الفتح والرابط والقالب والمعروض وصحة المتجر.",primary:x?(0,b.jsx)("a",{href:(0,e.storeTabHref)("front"),children:(0,b.jsxs)(k.Button,{size:"sm",children:[(0,b.jsx)(d.RiEqualizer2Line,{className:"h-4 w-4"})," أدِر «",x.name,"»"]})}):null,help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"إدارة متجر تفتح ثلاثة تبويبات: «الواجهة» شكله وصفحته الرئيسية، «المحتوى» كلامه وقوائمه وبحثه ولغته، و«العنوان» رابطه ومساراته القديمة."}),(0,b.jsx)("p",{children:"«أدِر» من بطاقةِ متجرٍ آخر يبدّل متجرك الحالي إليه في الطريق — فلا شاشةَ تطلب منك التبديل يدوياً ثمّ العودة."})]})}),i&&(0,b.jsx)("p",{className:"rounded-lg bg-[var(--sys-destructive-soft)] px-3 py-2 text-xs font-medium text-[var(--sys-destructive)]",role:"alert",children:"تعذّر تحميل المتاجر — أعد تحميل الصفحة."}),null===c?(0,b.jsx)("div",{className:"flex h-40 items-center justify-center text-[var(--sys-muted-foreground)]",children:(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})}):0!==c.length||i?(0,b.jsx)("div",{className:"grid gap-3 lg:grid-cols-2",children:c.map(a=>(0,b.jsx)(r,{shop:a,busy:q===a.id,copied:t===a.id,onToggle:()=>void A(a),onCopy:()=>void D(a),onOpen:b=>void C(a,b),onSave:b=>void y(a,b),onConvert:()=>void B(a),onPick:b=>void z(a,b)},a.id))}):(0,b.jsxs)("div",{className:"rounded-lg border border-dashed border-[var(--sys-border-strong)] p-8 text-center",children:[(0,b.jsx)(d.RiStore2Line,{className:"mx-auto h-6 w-6 text-[var(--sys-border-strong)]"}),(0,b.jsx)("p",{className:"mt-2 text-sm font-semibold text-[var(--sys-foreground)]",children:"لا متاجر بعد"}),(0,b.jsx)("p",{className:"mt-1 text-xs text-[var(--sys-muted-foreground)]",children:"أنشئ متجراً من «البلدان والمتاجر»، ثم ارجع إلى هنا لإدارته."})]})]})}function r({shop:a,busy:c,copied:f,onToggle:g,onCopy:h,onOpen:j,onSave:k,onConvert:l,onPick:m}){var n,o;let q=p(a,"").url,[u,v]=s(a.tagline),[w,x]=s(a.about),y=(u??"")!==(a.tagline??"")||(w??"")!==(a.about??""),z=(n=a.shownProducts,o=a.hiddenPublishedPages,n>0?{switched:!0,text:`الكتالوج: منتجات صفحات الهبوط (${n})`,action:null}:o>0?{switched:!1,text:`لسا على الكتالوج القديم — ${o} صفحة منشورة مخفية`,action:"اعرضها كلها بضغطة"}:{switched:!1,text:"لسا على الكتالوج القديم — ولا صفحة منشورة بعد",action:"انشر صفحة أول"}),A=[{ok:a.health.hasLogo,label:"الشعار"},{ok:a.health.policyPages,label:"صفحات السياسات"},{ok:!a.domain||a.health.domainOk,label:a.domain?"التحقق من النطاق":"بلا نطاق خاص"},{ok:a.health.hasShownProduct,label:"منتج معروض واحد على الأقل"}];return(0,b.jsxs)("div",{className:`rounded-lg border bg-[var(--sys-card)] p-3 ${a.live?"border-[var(--sys-success-soft)]":"border-[var(--sys-border)]"}`,children:[(0,b.jsxs)("div",{className:"flex items-start justify-between gap-2",children:[(0,b.jsxs)("div",{className:"flex min-w-0 items-start gap-2.5",children:[a.logo?(0,b.jsx)("img",{src:a.logo,alt:"",className:"h-9 w-9 shrink-0 rounded-lg object-cover"}):(0,b.jsx)("span",{className:"flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-[var(--sys-surface-strong)]",children:(0,b.jsx)(d.RiStore2Line,{className:"h-4 w-4 text-[var(--sys-muted)]"})}),(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsx)("p",{className:"truncate text-sm font-bold text-[var(--sys-heading)]",children:a.name}),(0,b.jsxs)("p",{className:"mt-0.5 flex flex-wrap items-center gap-1 text-xs text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)("span",{className:`rounded-lg px-1.5 py-0.5 font-semibold ${a.live?"bg-[var(--sys-success-soft)] text-[var(--sys-success)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:a.live?"مفتوح":"مغلق"}),(0,b.jsx)("span",{className:"rounded-lg bg-[var(--sys-surface-strong)] px-1.5 py-0.5",children:i.STORE_TYPE_LABEL[a.type]}),a.template&&(0,b.jsx)("span",{children:a.template}),a.domain&&(0,b.jsx)("span",{children:a.domain})]})]})]}),(0,b.jsx)("button",{type:"button",onClick:g,disabled:c,role:"switch","aria-checked":a.live,"aria-label":a.live?`متجر ${a.name} مفتوح`:`متجر ${a.name} مغلق`,className:`relative h-6 w-11 shrink-0 rounded-full transition disabled:opacity-50 ${a.live?"bg-[var(--sys-success)]":"bg-[var(--sys-border-strong)]"}`,children:(0,b.jsx)("span",{className:`absolute top-0.5 h-5 w-5 rounded-full bg-[var(--sys-card)] shadow transition-all ${a.live?"start-0.5":"start-[1.375rem]"}`})})]}),(0,b.jsxs)("div",{className:"mt-2.5 space-y-2 rounded-lg bg-[var(--sys-surface)] p-2.5",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",children:"سطر تعريفي"}),(0,b.jsx)("input",{value:u??"",onChange:a=>v(a.target.value),placeholder:"منتجات العناية الأصلية",disabled:c,className:"h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs text-[var(--sys-heading)]"})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",children:"نبذة عن المتجر"}),(0,b.jsx)("textarea",{rows:2,value:w??"",onChange:a=>x(a.target.value),placeholder:"نوصّل لكل المحافظات، والدفع عند الاستلام.",disabled:c,className:"w-full min-w-0 resize-y rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 py-1.5 text-xs outline-none focus:border-[var(--sys-primary)]"})]}),y&&(0,b.jsxs)("button",{type:"button",disabled:c,onClick:()=>k({tagline:(u??"").trim()||null,about:(w??"").trim()||null}),className:"tap-safe inline-flex items-center gap-1 rounded-lg bg-[var(--sys-primary)] px-2.5 py-1 text-xs font-bold text-[var(--sys-primary-foreground)] hover:bg-[var(--sys-primary)]/90 disabled:opacity-50",children:[(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4"})," احفظ الوصف"]})]}),(0,b.jsxs)("div",{className:"mt-2.5 grid grid-cols-2 gap-2 border-t border-[var(--sys-surface-strong)] pt-2.5",children:[(0,b.jsx)(t,{label:"منتجات معروضة",value:a.shownProducts}),(0,b.jsx)(t,{label:"صفحات منشورة مخفية",value:a.hiddenPublishedPages})]}),z.switched?(0,b.jsxs)("p",{className:"mt-2 flex items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-success)]"}),z.text]}):(0,b.jsxs)("div",{className:"mt-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2 text-xs leading-relaxed text-[var(--sys-foreground)]",children:[(0,b.jsxs)("span",{className:"flex items-center gap-1.5 font-semibold",children:[(0,b.jsx)(d.RiInformationLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-muted)]"}),z.text]}),z.action&&(0,b.jsx)("button",{type:"button",onClick:()=>j("/store/landing-pages"),disabled:c,className:"tap-safe mt-1.5 flex items-center gap-1 font-bold text-[var(--sys-primary)] underline disabled:opacity-50",children:z.action})]}),(0,b.jsx)("ul",{className:"mt-2 space-y-1",children:A.map(a=>(0,b.jsxs)("li",{className:"flex items-center gap-1.5 text-xs",children:[a.ok?(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-success)]"}):(0,b.jsx)(d.RiAlertLine,{className:"h-4 w-4 shrink-0 text-[var(--sys-warning)]"}),(0,b.jsx)("span",{className:a.ok?"text-[var(--sys-muted-foreground)]":"font-semibold text-[var(--sys-warning)]",children:a.label})]},a.label))}),"SINGLE_PRODUCT"===a.type&&(0,b.jsxs)("div",{className:"mt-2 rounded-lg border border-[var(--sys-warning)]/50 bg-[var(--sys-warning-soft)] px-3 py-2 text-xs leading-relaxed text-[var(--sys-warning)]",children:["رابط المتجر بيفتح صفحة هبوط وحدة — الكتالوج لا يظهر هنا.",(0,b.jsxs)("button",{type:"button",onClick:l,disabled:c,className:"tap-safe mt-1.5 flex items-center gap-1 font-bold underline disabled:opacity-50",children:[(0,b.jsx)(d.RiEqualizer2Line,{className:"h-4 w-4"})," حوّله لمتعدد المنتجات"]})]}),"SINGLE_PRODUCT"===a.type&&(0,b.jsxs)("div",{className:"mt-2 rounded-lg bg-[var(--sys-surface)] p-2.5",children:[(0,b.jsx)("label",{className:"mb-1 block text-xs font-semibold text-[var(--sys-foreground)]",htmlFor:`front-${a.id}`,children:"صفحة الواجهة"}),0===a.pages.length?(0,b.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"لا صفحاتِ هبوطٍ في هذا المتجر بعد."}):(0,b.jsxs)("select",{id:`front-${a.id}`,value:a.frontPage?.id??"",disabled:c,onChange:a=>m(a.target.value||null),className:"h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-2 text-xs text-[var(--sys-heading)]",children:[(0,b.jsx)("option",{value:"",children:"— لم تُختر بعد —"}),a.pages.map(a=>(0,b.jsxs)("option",{value:a.id,children:[a.name,a.product?` — ${a.product.name}`:"",a.product?"":" (بلا منتج)",a.isPublished?"":" (غير منشورة)",a.domain?" (لها نطاق خاص)":""]},a.id))]})]}),(0,b.jsxs)("div",{className:"mt-2.5 flex flex-wrap items-center gap-1.5",children:[(0,b.jsxs)("button",{type:"button",onClick:()=>j((0,e.storeTabHref)("front")),className:"tap-safe inline-flex items-center gap-1 rounded-lg bg-[var(--sys-primary)] px-2.5 py-1 text-xs font-bold text-[var(--sys-primary-foreground)] hover:bg-[var(--sys-primary)]/90",children:[(0,b.jsx)(d.RiEqualizer2Line,{className:"h-4 w-4"})," أدِر هالمتجر"]}),(0,b.jsxs)("a",{href:q,target:"_blank",rel:"noopener noreferrer",className:"flex items-center gap-1 rounded-lg border border-[var(--sys-border)] px-2 py-1 text-xs font-semibold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsx)(d.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," افتح المتجر"]}),(0,b.jsxs)("button",{type:"button",onClick:h,className:"min-h-11 md:min-h-0 inline-flex items-center gap-1 rounded-lg border border-[var(--sys-border)] px-2 py-1 text-xs font-semibold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[f?(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):(0,b.jsx)(d.RiLinksLine,{className:"h-4 w-4"}),f?"نُسخ":"انسخ الرابط"]})]}),!a.current&&(0,b.jsxs)("p",{className:"mt-1 flex items-center gap-1 text-xs text-[var(--sys-muted)]",children:[(0,b.jsx)(d.RiInformationLine,{className:"h-4 w-4 shrink-0"})," الإدارة تبدّل متجرك الحالي إلى «",a.name,"»."]}),(0,b.jsxs)("div",{className:"mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-[var(--sys-surface-strong)] pt-2 text-xs",children:[(0,b.jsx)("span",{className:"text-[var(--sys-muted)]",children:"مظهر المتجر:"}),(0,b.jsx)("button",{type:"button",onClick:()=>j((0,e.storeTabHref)("front","home")),className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"الصفحة الرئيسية"}),(0,b.jsx)("button",{type:"button",onClick:()=>j((0,e.storeTabHref)("front","look")),className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"القالب والألوان"}),(0,b.jsx)("a",{href:`/settings/geo?store=${a.id}`,className:"tap-safe flex items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline",children:"الشعار والأيقونة"}),!a.logo&&(0,b.jsx)("span",{className:"text-[var(--sys-warning)]",children:"لا شعار بعد"})]}),(0,b.jsx)("p",{className:"mt-1.5 truncate font-mono text-xs text-[var(--sys-muted)]",dir:"ltr",title:q,children:q})]})}function s(a){let[b,c]=(0,g.useState)(a??"");return(0,g.useEffect)(()=>{c(a??"")},[a]),[b,c]}function t({label:a,value:c}){return(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:a}),(0,b.jsx)("p",{className:"text-xs font-bold tabular-nums text-[var(--sys-heading)]",dir:"ltr",children:(0,f.plainNumber)(c,0)})]})}async function u(a){if(0===a.length)return[];let b=new FormData;a.slice(0,5).forEach(a=>b.append("files",a));let c=await (0,n.apiFetch)("/api/store/design/image",{method:"POST",body:b}),d=await c.json().catch(()=>({}));if(!c.ok)throw Error(d.error||"تعذّر رفع الصور");return(d.urls??[]).filter(a=>"string"==typeof a)}var v=a.i(839944);function w({undo:a,redo:c,canUndo:e,canRedo:f,className:g=""}){return(0,b.jsxs)("div",{className:`flex rounded-lg border border-[var(--sys-border)] p-0.5 ${g}`,children:[(0,b.jsx)("button",{type:"button","aria-label":"تراجع",onClick:a,disabled:!e,title:"تراجع — Ctrl+Z",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 cursor-pointer rounded-md p-1.5 text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)] disabled:cursor-default disabled:opacity-30",children:(0,b.jsx)(d.RiArrowGoBackLine,{className:"icon-mirror h-4 w-4"})}),(0,b.jsx)("button",{type:"button","aria-label":"إعادة",onClick:c,disabled:!f,title:"إعادة — Ctrl+Shift+Z",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 cursor-pointer rounded-md p-1.5 text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)] disabled:cursor-default disabled:opacity-30",children:(0,b.jsx)(d.RiArrowGoForwardLine,{className:"icon-mirror h-4 w-4"})})]})}var x=a.i(636460);function y(){let a=(0,h.useConfirm)(),[c,e]=(0,g.useState)(null),i=(0,x.useHistory)([]),j=i.value,m=i.set;(0,x.useUndoKeys)(i);let[p,q]=(0,g.useState)(!0),[r,s]=(0,g.useState)(!1),[t,y]=(0,g.useState)(null),z=(0,g.useCallback)(async()=>{q(!0);try{let a=await (0,n.apiJson)("/api/store/design");e(a),i.reset(a.draft)}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{q(!1)}},[i.reset]);async function A(){s(!0),y(null);try{let a=await (0,n.apiJson)("/api/store/design",{method:"PUT",body:JSON.stringify({sections:j})});e(a),y({ok:!0,text:"حُفظت المسوّدة — لم يتغيّر شيء عند الزبون بعد"})}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{s(!1)}}async function B(){if(await a({title:"نشر الصفحة الرئيسية؟",body:0===j.length?"المسوّدة فارغة — النشر سيعيد الواجهة إلى قائمة المنتجات العادية.":"ما تراه الآن سيصبح ما يراه كل زبون يفتح متجرك. المسوّدة المحفوظة هي ما سيُنشر.",confirmLabel:"انشر"})){s(!0),y(null);try{await (0,n.apiJson)("/api/store/design",{method:"PUT",body:JSON.stringify({sections:j})});let a=await (0,n.apiJson)("/api/store/design",{method:"POST"});e(a),y({ok:!0,text:"نُشرت — هذا ما يراه الزبون الآن"})}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر النشر"})}finally{s(!1)}}}(0,o.useLiveRefresh)(z);let C=(0,g.useCallback)(async a=>{try{return await u(Array.from(a))}catch(a){return y({ok:!1,text:a instanceof Error?a.message:"تعذّر رفع الصور"}),[]}},[]);return p||!c?(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,b.jsxs)("div",{className:"pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"الصفحة الرئيسية",line:c.publishedAt?`آخر نشر: ${(0,f.arDateTime)(c.publishedAt)}${c.hasUnpublished?" · فيها تغييرات غير منشورة":""}`:c.store.singleProduct&&c.store.landingPageId?"لم تُنشر بعد — عنوان متجرك يعرض صفحة الواجهة المختارة.":"لم تُنشر بعد — متجرك يعرض قائمة المنتجات العادية.",note:t&&(0,b.jsxs)("span",{className:`text-xs ${t.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[t.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),t.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:r,onClick:()=>void B(),children:[(0,b.jsx)(d.RiRocketLine,{className:"h-4 w-4"})," نشر"]}),secondary:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(w,{undo:i.undo,redo:i.redo,canUndo:i.canUndo,canRedo:i.canRedo}),(0,b.jsx)("a",{href:`/s/${c.store.slug}`,target:"_blank",rel:"noopener noreferrer",children:(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",children:[(0,b.jsx)(d.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," المنشورة"]})}),(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",disabled:r,onClick:()=>void A(),children:[r?(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,b.jsx)(d.RiSaveLine,{className:"h-4 w-4"})," حفظ"]})]}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"الحفظ والمعاينة والنشر ثلاثة أفعال منفصلة: ما تراه هنا هو المعاينة، و«حفظ» يكتب المسوّدة، و«نشر» وحده هو ما يصل الزبون."}),(0,b.jsx)("p",{children:c.store.singleProduct&&c.store.landingPageId?"عنوان متجرك يعرض صفحة الواجهة المختارة الآن — والنشر يجعله يعرض هذه الصفحة بدلاً منها.":"قبل أول نشر، متجرك يعرض قائمة المنتجات العادية."}),(0,b.jsx)("p",{children:"الألوان والخطوط والترويسة تُضبط في «القالب والألوان» — نفس التبويب، البطاقة المجاورة."}),(0,b.jsx)("p",{children:"وخطوة للخلف بـCtrl+Z، وللأمام بـCtrl+Shift+Z — أو من الزرّين فوق."})]})}),!c.store.storefrontEnabled&&(0,b.jsx)("p",{className:"mb-3 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 px-3 py-2 text-xs text-[var(--sys-warning)]",children:"واجهة هذا المتجر مطفأة — انشر ما شئت، لن يراه أحد حتى تُشغّلها من «البلدان والمتاجر»."}),(0,b.jsx)("div",{className:"rounded-lg border border-[var(--sys-border)]",children:(0,b.jsx)(v.BlockBuilder,{theme:c.theme,sections:j,onSections:m,onTheme:()=>{},onUpload:C,product:null,store:{name:c.store.name,logo:c.store.logo,phone:c.store.supportPhone},currency:c.store.currency,offers:[]})})]})}var z=a.i(421935),A=a.i(606585),B=a.i(91186),C=a.i(121018),D=a.i(629256);function E(a){let b="",c=0,d=a.length;for(;c<d;){let e=a[c];if('"'===e||"'"===e){let f=c+1;for(;f<d;){if("\\"===a[f]){f+=2;continue}if(a[f]===e){f++;break}f++}b+=a.slice(c,f),c=f;continue}if("u"===e&&a.startsWith("url(",c)){let d=a.indexOf(")",c);if(-1!==d){b+=a.slice(c,d+1),c=d+1;continue}}if("/"===e&&"*"===a[c+1]){let e=a.indexOf("*/",c+2);c=-1===e?d:e+2,b&&!/\s$/.test(b)&&(b+=" ");continue}if(" "===e||"	"===e||"\n"===e||"\r"===e||"\f"===e){let e=c;for(;e<d&&/[ \t\n\r\f]/.test(a[e]);)e++;b&&!/\s$/.test(b)&&(b+=" "),c=e;continue}b+=e,c++}return b.trim()}let F=["lp-root","lp-section","lp-hero","lp-h2","lp-sub","lp-cta","lp-trust","lp-catalog","lp-catalog-cats","lp-catalog-card","lp-catalog-media","lp-catalog-noimg","lp-catalog-body","lp-catalog-name","lp-catalog-price","lp-catalog-tag","lp-catalog-cat","lp-catalog-sm","lp-catalog-lg","lp-faq-item","lp-form-section","lp-footer","lp-footer-phone","lp-quiz-options","lp-quiz-option","lp-timeline","lp-timeline-what","lp-timeline-when","lp-offers","lp-offer","lp-offer-best","lp-offer-name","lp-offer-tag","lp-offer-qty","lp-offer-price","lp-offer-unit","lp-form-compact","lp-half","lp-radios","lp-radios-title","lp-radio","lp-after-banner","lp-xsell-items","lp-xsell-thumb","lp-upsell","lp-upsell-note","lp-upsell-yes"];function G(a,b){let c=a.match(/\blp-[a-z0-9-]+/g);return!!c&&!c.some(a=>b.includes(a))}var H=a.i(610579);let I=[0,1,2],J=`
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
`,K=`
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

${J}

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
`;E(function a(b,c=F){let d=E(b),e=[],f=0;for(;f<d.length;){let b=d.indexOf("{",f);if(-1===b)break;let g=d.slice(f,b).trim(),h=1,i=b+1;for(;i<d.length&&h>0;)"{"===d[i]?h++:"}"===d[i]&&h--,i++;let j=d.slice(b+1,i-1);if(f=i,g.startsWith("@")){if(/^@(keyframes|font-face|supports|layer|property)/.test(g)){G(g,c)||e.push(`${g}{${j}}`);continue}let b=a(j,c);b.trim()&&e.push(`${g}{${b}}`);continue}let k=(function(a){let b=[],c=0,d=0;for(let e=0;e<a.length;e++){let f=a[e];"("===f||"["===f?c++:")"===f||"]"===f?c=Math.max(0,c-1):","===f&&0===c&&(b.push(a.slice(d,e)),d=e+1)}return b.push(a.slice(d)),b})(g).map(a=>a.trim()).filter(a=>a&&!G(a,c));k.length&&e.push(`${k.join(",")}{${j}}`)}return e.join("\n")}(D.BLOCK_CSS)+K);let L=`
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
`,M=`
/* The clinic breathes least: a shopper with a complaint is scanning. */
.sf-root[data-family='clinic'] .sf-grid-wrap, .sf-root[data-family='clinic'] .sf-row { padding-block: 16px; }
`,N=`
/* \xabعطّار\xbb breathes most, and its one ornament is a dotted rule under a
   heading — the cheapest thing on the list and the most recognisable. */
.sf-root[data-family='herbal'] .sf-grid-wrap, .sf-root[data-family='herbal'] .sf-row { padding-block: 26px; }
.sf-root[data-family='herbal'] .sf-row h2 {
  border-block-end: 2px dotted var(--store-border); padding-block-end: 8px;
}
.sf-root[data-family='herbal'] .sf-card { outline: 1px solid var(--store-border); outline-offset: 3px; }
`,O=`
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
`,P=`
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
${I.map(a=>`.sf-hx:has(#sf-w${a}:checked) .sf-bw-dot[data-w='${a}'] .sf-hx-img { border-color: var(--store-accent); }`).join("\n")}
/* The miniature draws no radios — eleven previews on one dashboard screen
   would share these ids — so it falls through to here. */
.sf-hx[data-hero-slot='worldFirst']:not(:has(.sf-bw-radio)) .sf-bw-stage[data-w='0'] { visibility: visible; opacity: 1; }
`,Q=`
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
`,R=`
.sf-hx[data-mini] .sf-hx-proof { padding: 6px; gap: 4px; }
.sf-hx[data-mini] .sf-hx-fact { font-size: 8px; padding-inline-start: 11px; }
.sf-hx[data-mini] .sf-bw-stage { padding: 8px; gap: 6px; }
.sf-hx[data-mini] .sf-bw-title { font-size: 11px; }
.sf-hx[data-mini] .sf-bw-ghost { font-size: 26px; }
.sf-hx[data-mini] .sf-bw-all { min-height: 0; padding: 3px 9px; font-size: 8px; }
.sf-hx[data-mini] .sf-bw-pick { padding: 6px 8px; gap: 6px; }
.sf-hx[data-mini] .sf-bw-dot { width: 26px; }
.sf-hx[data-mini] .sf-bw-dot .sf-hx-img { width: 24px; height: 24px; }
`,S=Object.freeze({clinic:M,herbal:N,trend:O,brand:`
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
`}),T=Object.freeze({clinic:L,herbal:"",trend:"",brand:P});Object.freeze(Object.fromEntries(H.FAMILY_IDS.map(a=>[a,E(S[a])]))),Object.freeze(Object.fromEntries(H.FAMILY_IDS.map(a=>[a,E(T[a])]))),E(Q);let U=H.FAMILY_IDS.map(a=>S[a]+T[a]).join("\n")+Q;function V({product:a,lead:c=!1}){let d=c?(0,A.srcSetFor)(a.image):null;return(0,b.jsx)("span",{className:"sf-hx-img","data-letter":(a.name??"").trim().charAt(0),children:a.image?(0,b.jsx)("img",{src:a.image,srcSet:d??void 0,sizes:d?A.SIZES_HERO:void 0,alt:"",loading:c?"eager":"lazy",fetchPriority:c?"high":void 0,decoding:"async"}):null})}function W({variant:a,tagline:d,about:e,slug:f,currency:h,minorUnit:i,products:j,categories:k,mini:l=!1}){let m=({href:a,className:d,children:e})=>l?(0,b.jsx)("span",{className:d,children:e}):(0,b.jsx)(c.default,{href:a,className:d,children:e}),n=a=>(0,z.moneyText)(a.fromPrice,h,i),o=(()=>{switch(a){case"productFirst":return j.slice(0,3).map((a,c)=>(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(a.handle)}`,className:"sf-hx-feature",children:[(0,b.jsx)(V,{product:a,lead:0===c&&!l}),(0,b.jsx)("span",{className:"sf-hx-name",children:a.name}),(0,b.jsx)("span",{className:"sf-hx-price",children:n(a)})]},a.id));case"offerStrip":return[...j].sort((a,b)=>a.fromPrice-b.fromPrice).slice(0,4).map(a=>(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(a.handle)}`,className:"sf-hx-offer",children:[(0,b.jsx)("span",{className:"sf-hx-name",children:a.name}),(0,b.jsx)("span",{className:"sf-hx-price",children:n(a)})]},a.id));case"categoryTiles":if(0===k.length)return j.slice(0,3).map(a=>(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(a.handle)}`,className:"sf-hx-feature",children:[(0,b.jsx)(V,{product:a}),(0,b.jsx)("span",{className:"sf-hx-name",children:a.name})]},a.id));return k.slice(0,6).map(a=>(0,b.jsx)(m,{href:`/s/${f}/shop?cat=${encodeURIComponent(a.id)}`,className:"sf-hx-tile",children:(0,b.jsx)("span",{className:"sf-hx-name",children:a.name})},a.id));case"editorial":return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("span",{className:"sf-hx-say",children:[(0,b.jsx)("strong",{children:d||"كل المنتجات"}),e?(0,b.jsx)("em",{children:e}):null,(0,b.jsx)(m,{href:`/s/${f}/shop`,className:"sf-hx-go",children:"تسوّق الآن"})]}),j[0]?(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(j[0].handle)}`,className:"sf-hx-feature",children:[(0,b.jsx)(V,{product:j[0]}),(0,b.jsx)("span",{className:"sf-hx-name",children:j[0].name}),(0,b.jsx)("span",{className:"sf-hx-price",children:n(j[0])})]}):null]});case"slider":return j.slice(0,3).map(a=>(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(a.handle)}`,className:"sf-hx-slide",children:[(0,b.jsx)(V,{product:a}),(0,b.jsx)("span",{className:"sf-hx-name",children:a.name}),(0,b.jsx)("span",{className:"sf-hx-price",children:n(a)})]},a.id));case"splitProof":return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("span",{className:"sf-hx-say",children:[(0,b.jsx)("strong",{children:d||j[0]?.name||"كل المنتجات"}),e?(0,b.jsx)("em",{children:e}):null,(0,b.jsx)(m,{href:`/s/${f}/shop`,className:"sf-hx-go",children:"تسوّق الآن"})]}),(0,b.jsxs)("span",{className:"sf-hx-proof",children:[(0,b.jsx)("span",{className:"sf-hx-fact",children:"الدفع عند الاستلام"}),(0,b.jsx)("span",{className:"sf-hx-fact",children:"توصيل لكل المحافظات"}),(0,b.jsx)("span",{className:"sf-hx-fact",children:"تتصل فينا قبل ما تطلب"}),j[0]?(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(j[0].handle)}`,className:"sf-hx-feature",children:[(0,b.jsx)(V,{product:j[0]}),(0,b.jsx)("span",{className:"sf-hx-name",children:j[0].name}),(0,b.jsx)("span",{className:"sf-hx-price",children:n(j[0])})]}):null]})]});case"worldFirst":{let a=j.slice(0,I.length);if(0===a.length)return null;return(0,b.jsxs)(b.Fragment,{children:[a.map((a,c)=>{let e=(0,C.worldOf)({id:a.id,attributes:a.attributes??null}),h=(0,B.latinWord)(a.nameEn);return(0,b.jsxs)(g.default.Fragment,{children:[!l&&(0,b.jsx)("input",{type:"radio",name:"sf-world",id:`sf-w${c}`,defaultChecked:0===c,className:"sf-bw-radio","aria-label":a.name}),(0,b.jsxs)("span",{className:"sf-bw-stage","data-w":c,style:(0,C.worldVars)(e),children:[(0,b.jsxs)("span",{className:"sf-bw-art",children:[h?(0,b.jsx)("span",{className:"sf-bw-ghost","aria-hidden":!0,children:h}):null,(0,b.jsx)(V,{product:a})]}),(0,b.jsxs)("span",{className:"sf-bw-say",children:[(0,b.jsx)("strong",{className:"sf-bw-title",children:a.name}),d?(0,b.jsx)("em",{className:"sf-bw-line",children:d}):null,(0,b.jsx)("span",{className:"sf-hx-price",children:n(a)}),(0,b.jsxs)(m,{href:`/s/${f}/p/${encodeURIComponent(a.handle)}`,className:"sf-bw-go",children:["اكتشف ",a.name]}),(0,b.jsx)(m,{href:`/s/${f}/shop`,className:"lp-cta sf-bw-all",children:"شوف السلسلة كاملة"})]})]})]},a.id)}),(0,b.jsxs)("span",{className:"sf-bw-pick",role:"group","aria-label":"اختار عالمك",children:[(0,b.jsx)("em",{className:"sf-bw-pick-say",children:"اختار عالمك"}),a.map((a,c)=>{let d=(0,C.worldOf)({id:a.id,attributes:a.attributes??null});return l?(0,b.jsx)("span",{className:"sf-bw-dot","data-w":c,style:(0,C.worldVars)(d),children:(0,b.jsx)(V,{product:a})},`d${a.id}`):(0,b.jsxs)("label",{className:"sf-bw-dot","data-w":c,htmlFor:`sf-w${c}`,style:(0,C.worldVars)(d),children:[(0,b.jsx)(V,{product:a}),(0,b.jsx)("span",{className:"sf-hx-name",children:a.name})]},`d${a.id}`)})]})]})}}})();return!o||Array.isArray(o)&&0===o.length?null:(0,b.jsx)("section",{className:"sf-hx","data-hero-slot":a,"data-mini":l?"1":void 0,children:o})}function X(){return(0,b.jsx)("style",{dangerouslySetInnerHTML:{__html:J+U+R}})}let Y=[{id:"a",name:"فئة"},{id:"b",name:"فئة"},{id:"c",name:"فئة"}],Z={soft:14,sharp:2};function $({product:a,palette:c,radius:d,tall:e}){return(0,b.jsxs)("div",{style:{background:c.surface1,border:`1px solid ${c.border}`,borderRadius:d,overflow:"hidden",display:"flex",flexDirection:"column"},children:[(0,b.jsx)("div",{style:{aspectRatio:e?"4 / 5":"1 / 1",background:c.surface0,position:"relative"},children:a?.image?(0,b.jsx)("img",{src:`${a.image}?w=320`,alt:"",style:{width:"100%",height:"100%",objectFit:"cover",display:"block"}}):(0,b.jsx)("span",{style:{position:"absolute",inset:0,display:"grid",placeItems:"center",color:c.textSecondary,fontSize:18,fontWeight:700},children:(a?.name??"؟").trim().charAt(0)})}),(0,b.jsxs)("div",{style:{padding:"6px 7px 7px",display:"grid",gap:4},children:[(0,b.jsx)("span",{style:{color:c.textPrimary,fontSize:8,lineHeight:1.3,overflow:"hidden",display:"-webkit-box",WebkitLineClamp:2,WebkitBoxOrient:"vertical"},children:a?.name??"—"}),(0,b.jsx)("span",{style:{color:c.price,fontSize:8,fontWeight:700,background:`color-mix(in srgb, ${c.price} 12%, transparent)`,borderRadius:999,padding:"1px 6px",justifySelf:"start"},children:a?a.price.toFixed(2):"—"})]})]})}function _({palette:a,layout:c,corners:d,products:e,device:f,storeName:g}){let h=Z[d]??12,i="mobile"===f,j=i?2:4,k="portrait"===c.productCard;return(0,b.jsxs)("div",{dir:"rtl",style:{background:a.surface0,color:a.textPrimary,borderRadius:h,border:`1px solid ${a.border}`,overflow:"hidden",width:"100%",fontFamily:"inherit","--store-accent":a.accent,"--store-accent-text":a.accentContrast,"--store-surface":a.surface1,"--store-card":a.surface0,"--store-border":a.border,"--store-text":a.textPrimary,"--store-muted":a.textSecondary,"--store-radius":`${h}px`,"--store-heading-weight":"800"},children:[(0,b.jsxs)("div",{style:{background:a.surface1,borderBottom:`1px solid ${a.border}`,padding:i?"7px 8px":"8px 12px",display:"flex",alignItems:"center",gap:8,flexDirection:"stacked"===c.header?"column":"row",justifyContent:"split"===c.header?"space-between":"flex-start",..."transparent"===c.header?{background:"transparent",borderBottom:"none"}:{}},children:["searchFirst"!==c.header&&(0,b.jsx)("span",{style:{fontSize:9,fontWeight:800,whiteSpace:"nowrap"},children:g}),(0,b.jsx)("span",{style:{flex:1,minWidth:0,height:i?12:14,borderRadius:999,background:a.surface0,border:`1px solid ${a.border}`}}),"searchFirst"===c.header&&(0,b.jsx)("span",{style:{fontSize:9,fontWeight:800,whiteSpace:"nowrap"},children:g}),(0,b.jsx)("span",{style:{width:i?12:14,height:i?12:14,borderRadius:5,background:a.accent}})]}),(0,b.jsx)(X,{}),(0,b.jsx)(W,{variant:c.hero,mini:!0,slug:"",currency:null,minorUnit:0,tagline:g,about:null,products:e.slice(0,4).map((a,b)=>({id:String(b),name:a.name,handle:"",image:a.image,fromPrice:a.price})),categories:Y}),(0,b.jsx)("div",{style:{display:"grid",gridTemplateColumns:`repeat(${j}, minmax(0, 1fr))`,gap:i?6:8,padding:i?"7px 8px 9px":"9px 12px 12px"},children:Array.from({length:j},(c,d)=>(0,b.jsx)($,{product:e[d%Math.max(e.length,1)],palette:a,radius:h,tall:k},d))})]})}let aa={shopByNeed:"تسوّق حسب الحاجة",ingredientLens:"عدسة المكوّنات",quickAdd:"إضافة سريعة",deliveryEstimate:"موعد الوصول",whatsappAsk:"اسأل على واتساب",sizeHelper:"مساعد المقاس",bestSellersRank:"الأكثر مبيعاً",stockNote:"ما تبقّى من المخزون"};function ab({skins:a,installed:c,products:e,storeName:f,installing:h,onInstall:i}){let[j,l]=(0,g.useState)("mobile"),[m,n]=(0,g.useState)(null),o=(0,g.useMemo)(()=>[...new Set(a.map(a=>a.suggestedFor))],[a]),p=(0,g.useMemo)(()=>{let b=a.filter(a=>(0,H.isGalleryVoice)(a.key)||a.key===c);return m?b.filter(a=>a.suggestedFor===m):b},[a,m,c]),q=(0,g.useMemo)(()=>{if(!c)return p;let b=a.find(a=>a.key===c);return b?[b,...p.filter(a=>a.key!==c)]:p},[p,a,c]),r=(0,g.useMemo)(()=>H.STORE_FAMILIES.map(a=>({family:a,cards:q.filter(b=>(0,H.familyOfSkin)(b.key)===a.id&&b.key!==c)})).filter(a=>a.cards.length>0),[q,c]),s=(0,g.useMemo)(()=>c?a.find(a=>a.key===c)??null:null,[a,c]),t=(0,g.useMemo)(()=>q.filter(a=>null===(0,H.familyOfSkin)(a.key)),[q]);return(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-1.5",children:[(0,b.jsx)("button",{type:"button",onClick:()=>n(null),"aria-pressed":null===m,className:`rounded-full px-3 py-1 text-xs font-bold ${null===m?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:"الكل"}),o.map(a=>(0,b.jsx)("button",{type:"button",onClick:()=>n(a===m?null:a),"aria-pressed":m===a,className:`rounded-full px-3 py-1 text-xs font-bold ${m===a?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:a},a))]}),(0,b.jsx)("div",{role:"group","aria-label":"عرض المعاينة",className:"inline-flex overflow-hidden rounded-lg border border-[var(--sys-border)]",children:[["mobile","جوال",d.RiSmartphoneLine],["desktop","حاسوب",d.RiComputerLine]].map(([a,c,d])=>(0,b.jsxs)("button",{type:"button",onClick:()=>l(a),"aria-pressed":j===a,className:`inline-flex items-center gap-1 px-3 py-1.5 text-xs font-bold ${j===a?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"text-[var(--sys-muted-foreground)]"}`,children:[(0,b.jsx)(d,{className:"h-4 w-4"})," ",c]},a))})]}),0===e.length&&(0,b.jsx)("p",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"لا منتجات في هذا المتجر بعد، فالمعاينات مرسومة بصناديق فارغة. أضف منتجاً واحداً وستراها بمنتجك واسمه وصورته."}),s&&(0,b.jsxs)("section",{className:"space-y-2",children:[(0,b.jsx)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قالبك الحالي"}),(0,b.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:u(s)})]}),r.map(({family:a,cards:c})=>(0,b.jsxs)("section",{className:"space-y-2",children:[(0,b.jsxs)("div",{children:[(0,b.jsxs)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:["عائلة «",a.name,"»"]}),(0,b.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:a.line})]}),(0,b.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:c.map(a=>u(a))})]},a.id)),t.filter(a=>a.key!==c).length>0&&(0,b.jsx)("div",{className:"grid gap-4 sm:grid-cols-2 xl:grid-cols-3",children:t.filter(a=>a.key!==c).map(a=>u(a))})]});function u(a){let g=a.key===c,l=(0,H.familyNoteAr)(a.key);return(0,b.jsxs)("div",{className:`rounded-lg border p-3 ${g?"border-[var(--sys-primary)] bg-[var(--sys-primary)]/5":"border-[var(--sys-border)] bg-[var(--sys-card)]"}`,children:[(0,b.jsx)("div",{className:"mb-2 flex items-start justify-between gap-2",children:(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[a.label,g&&(0,b.jsxs)("span",{className:"inline-flex items-center gap-0.5 rounded-full bg-[var(--sys-primary)] px-1.5 py-0.5 text-xs font-bold text-[var(--sys-primary-foreground)]",children:[(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4"})," مثبّت"]})]}),(0,b.jsx)("p",{className:"mt-0.5 truncate text-xs text-[var(--sys-muted-foreground)]",children:a.suggestedFor}),l&&(0,b.jsx)("p",{className:"mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:l})]})}),(0,b.jsx)("div",{className:"mobile"===j?"mx-auto max-w-[220px]":"",children:(0,b.jsx)(_,{palette:a.palette,layout:a.layout,corners:a.corners,products:e,device:j,storeName:f})}),(0,b.jsxs)("div",{className:"mt-2.5 flex items-center justify-between gap-2",children:[(0,b.jsxs)("span",{className:"truncate text-xs text-[var(--sys-muted-foreground)]",children:["يبرز: ",aa[a.feature]??a.feature]}),(0,b.jsxs)(k.Button,{size:"sm",variant:g?"secondary":"primary",disabled:!!h,onClick:()=>i(a.key),children:[h===a.key&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),g?"أعد تثبيته":"ثبّته كمسوّدة"]})]})]},a.key)}}var ac=a.i(824610);let ad=["light","dark","elegant","modern","minimal","studio","voyage","pulse","mega","souq","atelier","nova","bold"],ae=[{id:"light",mode:"light",colors:{background:"#ffffff",surface:"#f2f8fd",raised:"#ffffff",primary:"#0077c0",primarySoft:"#e3f2fc",secondary:"#0b5f96",text:"#111827",muted:"#6b7280",inverse:"#ffffff",border:"#d6e6f2",success:"#1a7f4b",warning:"#b7791f",danger:"#d72c0d"},navbar:"#ffffff",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"dark",mode:"dark",colors:{background:"#121417",surface:"#1d2228",raised:"#252b33",primary:"#00c896",primarySoft:"#123d33",secondary:"#65d6ad",text:"#f4f6f8",muted:"#a8b0ba",inverse:"#08110e",border:"#38414c",success:"#00c896",warning:"#f6ad55",danger:"#ff6b6b"},navbar:"#1d2228",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"elegant",mode:"light",colors:{background:"#fdf8f0",surface:"#f5ecdf",raised:"#fffaf3",primary:"#8b6914",primarySoft:"#efe2bf",secondary:"#6f4e37",text:"#21170d",muted:"#735f48",inverse:"#fffaf3",border:"#dac9ad",success:"#4a7c59",warning:"#b7791f",danger:"#9f2a1d"},navbar:"#fffaf3",radius:{sm:"2px",md:"4px",lg:"8px",button:"2px",card:"4px",field:"2px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"modern",mode:"light",colors:{background:"#ffffff",surface:"#f4f6fb",raised:"#ffffff",primary:"#5c6ac4",primarySoft:"#eceffd",secondary:"#00848e",text:"#202a36",muted:"#637381",inverse:"#ffffff",border:"#dfe3e8",success:"#108043",warning:"#c05717",danger:"#de3618"},navbar:"#ffffff",radius:{sm:"4px",md:"8px",lg:"12px",button:"4px",card:"8px",field:"4px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}},{id:"minimal",mode:"light",colors:{background:"#ffffff",surface:"#f6f6f6",raised:"#ffffff",primary:"#111111",primarySoft:"#eeeeee",secondary:"#4b5563",text:"#111111",muted:"#6f6f6f",inverse:"#ffffff",border:"#dedede",success:"#1f7a4d",warning:"#a16207",danger:"#b91c1c"},navbar:"#ffffff",radius:{sm:"0px",md:"2px",lg:"4px",button:"0px",card:"2px",field:"0px"},shadow:{sm:"none",md:"0 1px 0 var(--store-border)",lg:"0 8px 28px rgba(17, 17, 17, 0.10)"}},{id:"studio",mode:"light",colors:{background:"#ffffff",surface:"#f5f5f5",raised:"#ffffff",primary:"#111111",primarySoft:"#f2f2f2",secondary:"#444444",text:"#222222",muted:"#707070",inverse:"#ffffff",border:"#e6e6e6",success:"#1f7a4d",warning:"#a15c00",danger:"#d61f26"},navbar:"#ffffff",radius:{sm:"3px",md:"4px",lg:"6px",button:"3px",card:"4px",field:"3px"},shadow:{sm:"none",md:"0 6px 20px rgba(0, 0, 0, 0.08)",lg:"0 12px 32px rgba(0, 0, 0, 0.10)"}},{id:"voyage",mode:"light",colors:{background:"#fbf8f4",surface:"#f1ebe3",raised:"#ffffff",primary:"#2a211c",primarySoft:"#efe6dc",secondary:"#8a4f2f",text:"#2a211c",muted:"#6e625a",inverse:"#ffffff",border:"#e4d9cc",success:"#4d6b3c",warning:"#9a5b12",danger:"#b3262d"},navbar:"#fbf8f4",radius:{sm:"999px",md:"14px",lg:"20px",button:"999px",card:"14px",field:"12px"},shadow:{sm:"none",md:"0 10px 30px rgba(42, 33, 28, 0.08)",lg:"0 18px 44px rgba(42, 33, 28, 0.12)"}},{id:"pulse",mode:"light",colors:{background:"#ffffff",surface:"#f5f3ff",raised:"#ffffff",primary:"#6d28d9",primarySoft:"#ede9fe",secondary:"#ff6b4a",text:"#16121f",muted:"#6b6480",inverse:"#ffffff",border:"#e7e3f3",success:"#15803d",warning:"#b45309",danger:"#c8341c"},navbar:"#ffffff",radius:{sm:"10px",md:"16px",lg:"24px",button:"999px",card:"16px",field:"12px"},shadow:{sm:"0 2px 8px rgba(22, 18, 31, 0.05)",md:"0 16px 36px rgba(109, 40, 217, 0.14)",lg:"0 24px 56px rgba(22, 18, 31, 0.16)"}},{id:"mega",mode:"light",colors:{background:"#ffffff",surface:"#f3f5f7",raised:"#ffffff",primary:"#111111",primarySoft:"#e6f7fc",secondary:"#00a8d8",text:"#111111",muted:"#5f6670",inverse:"#ffffff",border:"#e4e7eb",success:"#16794a",warning:"#a35a00",danger:"#d4202c"},navbar:"#ffffff",radius:{sm:"8px",md:"12px",lg:"18px",button:"999px",card:"12px",field:"999px"},shadow:{sm:"none",md:"0 10px 28px rgba(17, 17, 17, 0.10)",lg:"0 18px 44px rgba(17, 17, 17, 0.14)"}},{id:"souq",mode:"light",colors:{background:"#ffffff",surface:"#f4f6f9",raised:"#ffffff",primary:"#071b33",primarySoft:"#e8edf4",secondary:"#ffb020",text:"#0d1b2a",muted:"#5b6573",inverse:"#ffffff",border:"#e3e7ee",success:"#16794a",warning:"#9a5b00",danger:"#d1242f"},navbar:"#ffffff",radius:{sm:"8px",md:"12px",lg:"16px",button:"10px",card:"12px",field:"10px"},shadow:{sm:"0 1px 3px rgba(7, 27, 51, 0.06)",md:"0 10px 26px rgba(7, 27, 51, 0.12)",lg:"0 18px 44px rgba(7, 27, 51, 0.16)"}},{id:"atelier",mode:"light",colors:{background:"#ffffff",surface:"#f6f5f3",raised:"#ffffff",primary:"#111111",primarySoft:"#f3f1ed",secondary:"#a8835a",text:"#111111",muted:"#6b6b6b",inverse:"#ffffff",border:"#e7e5e1",success:"#2f6b45",warning:"#9a6a12",danger:"#c8281e"},navbar:"#ffffff",radius:{sm:"0px",md:"0px",lg:"0px",button:"0px",card:"0px",field:"0px"},shadow:{sm:"none",md:"0 8px 24px rgba(0, 0, 0, 0.06)",lg:"0 16px 40px rgba(0, 0, 0, 0.08)"}},{id:"nova",mode:"light",colors:{background:"#ffffff",surface:"#f7f4ef",raised:"#ffffff",primary:"#000000",primarySoft:"#f3efe8",secondary:"#e0533d",text:"#111111",muted:"#666666",inverse:"#ffffff",border:"#ebe7e0",success:"#2b7a4b",warning:"#a66300",danger:"#da3f3f"},navbar:"#ffffff",radius:{sm:"6px",md:"12px",lg:"18px",button:"999px",card:"12px",field:"999px"},shadow:{sm:"none",md:"0 10px 28px rgba(0, 0, 0, 0.07)",lg:"0 18px 44px rgba(0, 0, 0, 0.10)"}},{id:"bold",mode:"dark",colors:{background:"#0f0f10",surface:"#1a1a1c",raised:"#242427",primary:"#ff4d00",primarySoft:"#3b1a0d",secondary:"#ffbe00",text:"#f7f7f7",muted:"#b7b7bd",inverse:"#111111",border:"#3a3a40",success:"#22c55e",warning:"#ffbe00",danger:"#ff5c5c"},navbar:"#080808",radius:{sm:"6px",md:"8px",lg:"10px",button:"6px",card:"8px",field:"6px"},shadow:{sm:"0 1px 2px rgba(17, 24, 39, 0.06)",md:"0 8px 24px rgba(17, 24, 39, 0.10)",lg:"0 18px 44px rgba(17, 24, 39, 0.14)"}}],af=new Map(ae.map(a=>[a.id,a]));function ag(a){return"string"==typeof a&&af.has(a)?af.get(a)??null:null}let ah=["sharp","soft","round"],ai=Object.freeze({sharp:{card:"4px",button:"4px",field:"4px"},soft:{card:"14px",button:"10px",field:"10px"},round:{card:"20px",button:"999px",field:"999px"}}),aj=a=>"none"===a?"0 0 0 0 transparent":a,ak=[{id:"atelier-fashion",look:"atelier",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["banners","brands","ctaBanner","marquee","newsletter","reviews"]},{id:"nova-main",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"gallery"},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["newsletter","reviews"]},{id:"nova-home",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","newsletter"]},{id:"nova-print",look:"nova",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","newsletter"]},{id:"nova-beauty",look:"nova",blocks:[{type:"slider"},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["banners","newsletter","reviews","whatsapp"]},{id:"jewelry",look:"elegant",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"gallery"}],left:["marquee","newsletter","reviews"]},{id:"sneakers",look:"bold",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"gallery"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["brands","marquee","newsletter"]},{id:"tech",look:"modern",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["banners","brands","newsletter"]},{id:"furniture",look:"atelier",blocks:[{type:"slider"},{type:"gallery"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!1}],left:["marquee","newsletter"]},{id:"coffee",look:"voyage",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:1,columns:2,cardSize:"lg",showCategories:!1},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1}],left:["banners","marquee","newsletter","reviews","whatsapp"]},{id:"kids",look:"pulse",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"trust"}],left:["banners","newsletter","reviews"]},{id:"everyday",look:"light",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["budget","categoryRow","ctaBanner","newsletter"]},{id:"boutique",look:"studio",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"newest",limit:8,columns:4,cardSize:"md",showCategories:!0}],left:["brands","copy","ctaBanner","newsletter","reviews"]},{id:"flash",look:"pulse",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"priceAsc",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"trust"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"faq"}],left:["brands","countdown"]},{id:"lifestyle",look:"voyage",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0}],left:["categoryRow","copy","ctaBanner","newsletter","reviews"]},{id:"mega",look:"mega",blocks:[{type:"slider"},{type:"trust"},{type:"catalog",source:"products",sort:"priceAsc",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!1},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!1}],left:["brands","budget","categoryRow","copy","countdown","ctaBanner","newsletter"]},{id:"souq",look:"souq",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"newest",limit:10,columns:4,cardSize:"md",showCategories:!0},{type:"catalog",source:"products",sort:"priceAsc",limit:12,columns:4,cardSize:"md",showCategories:!1},{type:"trust"}],left:["brands","budget","categoryRow","copy","ctaBanner"]},{id:"showcase",look:"minimal",blocks:[{type:"slider"},{type:"catalog",source:"products",sort:"best",limit:8,columns:4,cardSize:"md",showCategories:!1},{type:"trust"},{type:"faq"}],left:["copy","newsletter"]}];function al(a){let b=a.colors;return[b.background,b.surface,b.primary,b.secondary,b.text]}ak.map(a=>[a.id,a]);let am=Object.freeze({shelf:"منتجات المتجر",newest:"وصل حديثاً",best:"الأكثر مبيعاً (من الطلبات المسلَّمة)",priceAsc:"الأقل سعراً"}),an=Object.freeze({marquee:"الشريط المتحرك (عباراته عباراتهم — شريط الإعلانات بالترويسة يحمل عباراتك)",banners:"بانرات العروض (صورها ونصوصها وروابطها لهم)",ctaBanner:"بانر الدعوة (جملته وزره لهم)",whatsapp:"قسم واتساب (زر واتساب العائم موجود بكل متجر)",countdown:"العدّاد التنازلي (تاريخه مخترع — عدّادنا يحتاج نهاية عرض حقيقية)",copy:"العناوين والنصوص والصور (كلامهم وصورهم)",brands:"الماركات (ما في سجل ماركات هنا)",newsletter:"النشرة البريدية (ما في تسجيل إيميلات هنا)",budget:"تسوّق حسب الميزانية (ما في قسم لهيك بعد)",categoryRow:"صفوف الأقسام (أرقام أقسامهم ما بتعني شي بمتجرك)",reviews:"آراء العملاء (بالرئيسية ما في منتج، فما بتطلع تقييمات طلبات مسلَّمة)"}),ao={light:{label:"فاتح",line:"متجر فاتح ومريح مع لون أزرق واضح."},dark:{label:"غامق",line:"خلفيات غامقة هادية مع أزرار خضرا ساطعة."},elegant:{label:"أنيق",line:"ألوان فخمة دافية مع لمسات ذهبية هادية."},modern:{label:"عصري",line:"نيلي هندسي بإحساس متجر حديث ومرتب."},minimal:{label:"بسيط",line:"أبيض وأسود بأسلوب مجلة وخلفيات هادية."},studio:{label:"ستوديو",line:"شكل محل إكسسوارات أبيض: خط وأزرار سودا."},voyage:{label:"رحلة",line:"شكل مجلة دافي: ألوان رملية، كروت ناعمة وأزرار دائرية."},pulse:{label:"نبض",line:"متجر حيوي: بنفسجي ومرجاني، كروت دائرية."},mega:{label:"ميجا",line:"شكل متجر كبير: أبيض وأسود مع سماوي ساطع، أزرار دائرية وشارات عروض."},souq:{label:"سوق",line:"شكل سوق محلي: كحلي غامق مع عنبري دافي."},atelier:{label:"أتيليه",line:"شكل دار أزياء: أبيض وأسود، زوايا حادة."},nova:{label:"نوفا",line:"شكل عصري لكل المجالات: أقسام كريمية ناعمة، صور دائرية الزوايا، أزرار سودا دائرية وكروت منتجات نظيفة."},bold:{label:"قوية",line:"متجر بتباين عالي مع أزرار برتقالية قوية."}},ap={"atelier-fashion":"دار الأزياء","nova-main":"نوفا للأزياء","nova-home":"بيت دافي","nova-print":"مطبوعات وهدايا","nova-beauty":"روتين العناية",jewelry:"مجوهرات راقية",sneakers:"إصدار الأحذية",tech:"متجر التكنولوجيا",furniture:"مساحات المعيشة",coffee:"قهوة وحلويات",kids:"الصغار",everyday:"السوق اليومي",boutique:"بوتيك",flash:"عروض سريعة",lifestyle:"لايف ستايل دافي",mega:"ميجا ستور",souq:"سوق محلي",showcase:"عرض بسيط"};function aq({current:a,installing:c,onTry:e,onInstallDesign:f}){return(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"الثيمات"}),(0,b.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"الثيم بيغيّر الألوان والزوايا والظلال بس — منتجاتك وعروضك ونصوصك وطلباتك ما بتتغيّر. «جرّبه» بيبيّن التغيير هون غير محفوظ."}),(0,b.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 xl:grid-cols-3",children:ae.map(c=>{let f=a===c.id,g=ao[c.id];return(0,b.jsxs)("div",{className:`rounded-lg border p-3 ${f?"border-[var(--sys-primary)]":"border-[var(--sys-border)]"}`,children:[(0,b.jsxs)("div",{className:"flex items-center justify-between gap-2",children:[(0,b.jsx)("span",{className:"flex overflow-hidden rounded-md border border-[var(--sys-border)]","aria-hidden":!0,children:al(c).map((a,c)=>(0,b.jsx)("span",{className:"h-6 w-6",style:{background:a}},c))}),(0,b.jsxs)("span",{className:"flex items-center gap-1 text-xs text-[var(--sys-muted-foreground)]",children:["dark"===c.mode?(0,b.jsx)(d.RiMoonLine,{className:"h-4 w-4"}):(0,b.jsx)(d.RiSunLine,{className:"h-4 w-4"}),"dark"===c.mode?"غامق":"فاتح"]})]}),(0,b.jsx)("p",{className:"mt-2 text-sm font-bold text-[var(--sys-heading)]",children:g?.label??c.id}),(0,b.jsx)("p",{className:"mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:g?.line}),(0,b.jsx)("div",{className:"mt-2",children:f?(0,b.jsxs)("span",{className:"inline-flex items-center gap-1 text-xs font-bold text-[var(--sys-primary)]",children:[(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4"})," مستخدم"]}):(0,b.jsx)(k.Button,{size:"sm",variant:"secondary",onClick:()=>e(c),children:"جرّبه"})})]},c.id)})})]}),(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"تصاميم جاهزة للصفحة الرئيسية"}),(0,b.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"كل تصميم بيرتّب أقسام صفحتك الرئيسية من بلوكاتنا ويلبّسها ثيمه. ما بينقل ولا جملة ولا صورة ولا رقم — الصور صورك، و«الأكثر مبيعاً» من طلباتك المسلَّمة بس."}),(0,b.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 xl:grid-cols-3",children:ak.map(a=>{let e=ag(a.look);return(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-3",children:[(0,b.jsxs)("div",{className:"flex items-center justify-between gap-2",children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:ap[a.id]??a.id}),e&&(0,b.jsx)("span",{className:"flex overflow-hidden rounded-md border border-[var(--sys-border)]","aria-hidden":!0,children:al(e).map((a,c)=>(0,b.jsx)("span",{className:"h-4 w-4",style:{background:a}},c))})]}),(0,b.jsxs)("p",{className:"mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:["بثيم «",ao[a.look]?.label??a.look,"»"]}),(0,b.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-foreground)]",children:a.blocks.map(a=>"catalog"===a.type?am[a.sort]+(1===a.limit?" — منتج واحد كبير":""):ac.SECTION_LABEL[a.type]).join(" ← ")}),a.left.length>0&&(0,b.jsxs)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:["ما بينتقل معه: ",a.left.map(a=>an[a]).join(" · ")]}),(0,b.jsx)("div",{className:"mt-2",children:(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",disabled:!!c,onClick:()=>f(a.id),children:[c===a.id&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"ثبّته كمسوّدة"]})})]},a.id)})})]})]})}let ar=[["home","الرئيسية"],["products","كل المنتجات"],["category","قسم"],["product","منتج"],["search","بحث"],["cart","السلة"]];function as({unsaved:a,onClose:c}){let[e,f]=(0,g.useState)("home"),[h,i]=(0,g.useState)("desktop"),[j,l]=(0,g.useState)(null),[m,o]=(0,g.useState)(null),[p,q]=(0,g.useState)(0),r=(0,g.useCallback)(async a=>{o(null),l(null);try{let b=await (0,n.apiJson)("/api/store/preview",{method:"POST",body:JSON.stringify({page:a})});l(b.href)}catch{o("تعذّر فتح المعاينة")}},[]);return(0,g.useEffect)(()=>{r(e)},[r,e]),(0,b.jsxs)("div",{className:"fixed inset-0 z-50 flex flex-col bg-[var(--sys-card)]",dir:"rtl",role:"dialog","aria-label":"المعاينة الحقيقية",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sys-border)] p-2",children:[(0,b.jsx)("div",{className:"flex flex-wrap items-center gap-1",role:"group","aria-label":"الصفحة",children:ar.map(([a,c])=>(0,b.jsx)("button",{type:"button","aria-pressed":e===a,onClick:()=>f(a),className:`rounded-full px-3 py-1 text-xs font-bold ${e===a?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)]"}`,children:c},a))}),(0,b.jsxs)("div",{className:"flex items-center gap-1",children:[(0,b.jsx)("div",{role:"group","aria-label":"العرض",className:"inline-flex overflow-hidden rounded-lg border border-[var(--sys-border)]",children:[["desktop","حاسوب",d.RiComputerLine],["mobile","جوال",d.RiSmartphoneLine]].map(([a,c,d])=>(0,b.jsx)("button",{type:"button","aria-pressed":h===a,"aria-label":c,onClick:()=>i(a),className:`px-2.5 py-1.5 ${h===a?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"text-[var(--sys-muted-foreground)]"}`,children:(0,b.jsx)(d,{className:"h-4 w-4"})},a))}),(0,b.jsx)(k.Button,{size:"sm",variant:"secondary","aria-label":"حدّث",onClick:()=>q(a=>a+1),children:(0,b.jsx)(d.RiRefreshLine,{className:"h-4 w-4"})}),(0,b.jsx)(k.Button,{size:"sm",variant:"secondary","aria-label":"أغلق المعاينة",onClick:()=>{(0,n.apiFetch)("/api/store/preview",{method:"POST",body:JSON.stringify({off:!0})}).catch(()=>{}),c()},children:(0,b.jsx)(d.RiCloseLine,{className:"h-4 w-4"})})]})]}),(0,b.jsx)("p",{className:"border-b border-[var(--sys-border)] bg-[var(--sys-surface)] p-2 text-xs text-[var(--sys-muted-foreground)]",children:a?"عندك تغييرات غير محفوظة — المعاينة بتعرض المسوّدة المحفوظة بس. احفظ المسوّدة ثم حدّث.":"هيك رح يشوف الزبون متجرك بعد «انشر». هلّق لسّا بيشوف المنشور. نموذج الطلب هون هو المنشور حالياً."}),(0,b.jsx)("div",{className:"flex min-h-0 flex-1 justify-center overflow-auto bg-[var(--sys-surface)] p-2",children:m?(0,b.jsx)("p",{className:"p-6 text-sm text-[var(--sys-destructive)]",children:m}):j?(0,b.jsx)("iframe",{src:j,title:"المعاينة الحقيقية",className:"h-full rounded-lg border border-[var(--sys-border)] bg-white",style:{width:"mobile"===h?390:"100%"}},`${j}-${p}`):(0,b.jsx)("span",{className:"p-6",children:(0,b.jsx)(d.RiLoader4Line,{className:"h-5 w-5 animate-spin text-[var(--sys-muted-foreground)]"})})})]})}var at=a.i(866703),au=a.i(156757),av=a.i(729526);let aw=au.z.string().regex(/^#[0-9a-fA-F]{6}$/,"لون غير صالح"),ax=au.z.object({heading:av.fontValueSchema.optional(),menu:av.fontValueSchema.optional()}),ay=au.z.object({background:aw.optional(),success:aw.optional(),warning:aw.optional(),danger:aw.optional(),accentTint:aw.optional(),surface1:aw.optional(),textPrimary:aw.optional(),textSecondary:aw.optional(),border:aw.optional(),accentContrast:aw.optional(),surface2:aw.optional(),price:aw.optional(),priceCompare:aw.optional(),offerBadge:aw.optional()}),az=Object.freeze({background:"--store-page",surface1:"--store-card",surface2:"--store-surface-2",textPrimary:"--store-text",textSecondary:"--store-muted",border:"--store-border",accentTint:"--store-accent-tint",accentContrast:"--store-accent-text",price:"--store-price",priceCompare:"--store-price-compare",offerBadge:"--store-offer-badge",success:"--store-success",warning:"--store-warning",danger:"--store-danger"});Object.freeze({secondary:"textPrimary",primaryLight:"accentTint",secondaryLight:"textSecondary"});let aA=au.z.object({header:au.z.enum(at.LAYOUT_SLOTS.header).optional(),hero:au.z.enum(at.LAYOUT_SLOTS.hero).optional(),categoryNav:au.z.enum(at.LAYOUT_SLOTS.categoryNav).optional(),productCard:au.z.enum(at.LAYOUT_SLOTS.productCard).optional(),categoryPage:au.z.enum(at.LAYOUT_SLOTS.categoryPage).optional(),productPage:au.z.enum(at.LAYOUT_SLOTS.productPage).optional(),cart:au.z.enum(at.LAYOUT_SLOTS.cart).optional()}).strict(),aB={header:"minimal",hero:"productFirst",categoryNav:"chips",productCard:"portrait",categoryPage:"grid3",productPage:"galleryTop",cart:"page"},aC=au.z.object({height:au.z.number().int().min(48).max(160).default(72),background:aw.optional(),sticky:au.z.boolean().default(!0),onFrontPage:au.z.boolean().default(!0),logoHeight:au.z.number().int().min(28).max(80).optional()}),aD=au.z.object({enabled:au.z.boolean().default(!1),mode:au.z.enum(["scroll","static"]).default("scroll"),phone:au.z.boolean().default(!1),items:au.z.array(au.z.string().trim().max(80)).max(6).default([])}),aE=["none","subtle","full"],aF=au.z.object({copyright:au.z.string().trim().max(160).default("")}),aG=au.z.object({priceStyle:au.z.enum(["plain","with_compare"]).default("plain"),showStock:au.z.boolean().default(!1),discountBadge:au.z.boolean().default(!0),imageOrder:au.z.enum(["as_uploaded","newest_first"]).default("as_uploaded")}),aH=["name","phone","altPhone","region","address","note"],aI=["name","phone","region","address"],aJ=au.z.object({fieldOrder:au.z.array(au.z.enum(aH)).max(aH.length).default([...aH]),required:au.z.array(au.z.enum(aH)).max(aH.length).default([]),hidden:au.z.array(au.z.enum(aH)).max(aH.length).default([]),submitText:au.z.string().trim().max(40).default(""),buttonColor:aw.optional(),afterOrderMessage:au.z.string().trim().max(300).default("")}),aK=au.z.object({enabled:au.z.boolean().default(!0),label:au.z.string().trim().max(40).default("")}),aL=au.z.object({coverImage:au.z.string().regex(/^(|\/[A-Za-z0-9/_.\-]*)$/).max(300).default("")});av.landingThemeSchema.extend({fonts:ax.optional(),colors:ay.optional(),header:aC.optional(),footer:aF.optional(),product:aG.optional(),checkout:aJ.optional(),cartBar:aK.optional(),home:aL.optional(),layout:aA.optional(),template:au.z.string().trim().min(1).max(40).optional(),family:au.z.enum(H.FAMILY_IDS).optional(),discreetPacking:au.z.boolean().optional(),look:au.z.enum(ad).optional(),radius:au.z.enum(ah).optional(),motion:au.z.enum(aE).optional(),ticker:aD.optional(),highlight:aw.optional()});let aM={...av.DEFAULT_THEME,fonts:{},colors:{},header:aC.parse({}),footer:aF.parse({}),product:aG.parse({}),checkout:aJ.parse({}),cartBar:aK.parse({}),home:aL.parse({}),layout:{}};function aN(a){let b=a.header?.logoHeight;return b?Math.min(b,(a.header?.height??72)-12):null}au.z.enum(ad),au.z.enum(ah),au.z.enum(aE),Object.keys(av.landingThemeSchema.shape);let aO=Object.freeze({surface0:az.background,surface1:az.surface1,surface2:az.surface2,textPrimary:az.textPrimary,textSecondary:az.textSecondary,border:az.border,accent:"--store-accent",accentContrast:az.accentContrast,price:az.price,priceCompare:az.priceCompare,offerBadge:az.offerBadge,success:az.success,warning:az.warning,danger:az.danger});function aP(a){let b=function(a){let b,c,d,e=(0,av.paletteFor)(a),f={...(0,av.paletteVars)(e),"--store-price":e.text,"--store-price-compare":e.muted,"--store-offer-badge":e.accent,"--store-success":av.STATE_COLORS.success,"--store-warning":av.STATE_COLORS.warning,"--store-danger":av.STATE_COLORS.danger,"--store-header-h":`${a.header?.height??72}px`,"--store-header-bg":a.header?.background??e.cardBg,...(b={},(c=ag(a.look))&&(b["--store-radius"]=c.radius.card,b["--look-btn-r"]=c.radius.button,b["--look-field-r"]=c.radius.field,b["--look-shadow"]=aj(c.shadow.sm),b["--look-lift"]=aj(c.shadow.md)),(d=a.radius&&ai[a.radius])&&(b["--store-radius"]=d.card,b["--look-btn-r"]=d.button,b["--look-field-r"]=d.field),b)},g=a.highlight;g&&(f["--store-highlight"]=g,f["--store-highlight-ink"]=(0,av.readableOn)(g),f["--store-offer-badge"]=g);let h=aN(a);for(let b of(h&&(f["--store-logo-h"]=`${h}px`),Object.keys(az))){let c=a.colors?.[b];c&&(f[az[b]]=c)}return f}(a),c={};for(let[a,d]of Object.entries(aO)){let e=b[d];e&&(c[a]=e)}return c}let aQ={header:{title:"الترويسة",hint:"البحث والسلة وزر واتساب موجودة في كل نسخة — ما يتغيّر هو ترتيبها"},hero:{title:"أول الشاشة",hint:"ما تفتح به الصفحة الرئيسية — منتجات أو عروض أو فئات، لا اسم المتجر وحده"},categoryNav:{title:"تنقّل الفئات",hint:"كيف يصل المشتري من فئة إلى أخرى"},productCard:{title:"بطاقة المنتج",hint:"شكل البطاقة في الرفّ"},categoryPage:{title:"صفحة الفئة",hint:"كثافة الشبكة داخل الفئة"},productPage:{title:"صفحة المنتج",hint:"مكان الصور من التفاصيل"},cart:{title:"السلة",hint:"تفتح كدرج جانبي أو كصفحة"}},aR={minimal:"بسيطة",searchFirst:"البحث أولاً",split:"مفرودة",stacked:"صفّان",transparent:"شفافة",productFirst:"منتجات",offerStrip:"شريط عروض",categoryTiles:"مربّعات فئات",editorial:"عنوان وجملة",slider:"شرائح",chips:"أزرار",tiles:"مربّعات",sidebar:"عمود جانبي",dropdown:"قائمة منسدلة",portrait:"طولية",square:"مربّعة",wide:"عريضة",compact:"مضغوطة",grid2:"عمودان",grid3:"ثلاثة أعمدة",list:"قائمة",mixed:"مختلطة",gallerySide:"الصور بالجانب",galleryTop:"الصور بالأعلى",sticky:"الطلب ملتصق",drawer:"درج جانبي",page:"صفحة"};function aS({layout:a,onChange:c,cartApplies:e}){let f={...aB,...a??{}},g=Object.keys(at.LAYOUT_SLOTS).filter(a=>"cart"!==a||e);return(0,b.jsx)("div",{className:"space-y-4",children:g.map(a=>(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:aQ[a].title}),(0,b.jsx)("p",{className:"mb-2 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:aQ[a].hint}),(0,at.retiredNoteAr)(a,f[a])&&(0,b.jsxs)("p",{className:"mb-2 flex items-start gap-1.5 rounded-lg bg-[var(--sys-warning-soft)] px-2.5 py-1.5 text-xs leading-relaxed text-[var(--sys-warning)]",children:[(0,b.jsx)(d.RiAlertLine,{className:"mt-0.5 h-4 w-4 shrink-0"}),(0,at.retiredNoteAr)(a,f[a])]}),(0,b.jsx)("div",{role:"group","aria-label":aQ[a].title,className:"flex flex-wrap gap-1.5",children:(0,at.liveVariants)(a).map(d=>{let e=f[a]===d;return(0,b.jsx)("button",{type:"button","aria-pressed":e,onClick:()=>c(a,d),className:`rounded-full px-3 py-1 text-xs font-bold ${e?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)] hover:border-[var(--sys-primary)]"}`,children:aR[d]??d},d)})})]},a))})}var aT=a.i(973466);function aU({theme:a,onFix:c}){let e=aP(a),f=aT.CONTRAST_PAIRS.flatMap(a=>{let b=e[a.fg],c=e[a.bg];if(!b||!c)return[];let d=(0,av.contrastRatio)(b,c);return d>=a.min?[]:[{pair:a,fg:b,bg:c,ratio:d,nearest:(0,av.nearestPassing)(b,c,a.min)}]});return 0===f.length?null:(0,b.jsxs)("div",{role:"alert",className:"rounded-lg border border-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] p-3",children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-destructive)]",children:[(0,b.jsx)(d.RiErrorWarningLine,{className:"h-4 w-4"}),1===f.length?"لونٌ لا يُقرأ":`${f.length} ألوان لا تُقرأ`]}),(0,b.jsx)("p",{className:"mb-2 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"النصّ على خلفيته يحتاج تبايناً ٤٫٥ على الأقل، وإلا صار غير مقروء على شاشة في الشمس أو لعينٍ ضعيفة."}),(0,b.jsx)("ul",{className:"space-y-1.5",children:f.map(({pair:a,fg:d,bg:e,ratio:f,nearest:g})=>{let h=aT.ROLE_THEME_FIELD[a.fg];return(0,b.jsxs)("li",{className:"flex flex-wrap items-center gap-2 text-xs",children:[(0,b.jsxs)("span",{className:"inline-flex items-center gap-1",children:[(0,b.jsx)("span",{"aria-hidden":!0,className:"inline-block h-4 w-4 rounded border border-[var(--sys-border)]",style:{background:e,color:d}}),(0,b.jsx)("span",{className:"font-semibold text-[var(--sys-foreground)]",children:a.what})]}),(0,b.jsxs)("span",{className:"text-[var(--sys-muted)]",dir:"ltr",children:[f.toFixed(1),":1 < ",a.min,":1"]}),g&&h?(0,b.jsxs)("button",{type:"button",onClick:()=>c(h,g),className:"inline-flex items-center gap-1 rounded-full border border-[var(--sys-border)] px-2 py-0.5 font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsx)("span",{"aria-hidden":!0,className:"inline-block h-4 w-4 rounded-full border border-[var(--sys-border)]",style:{background:g}}),"استعمل أقرب لون ناجح"]}):(0,b.jsx)("span",{className:"text-[var(--sys-muted)]",children:g?"غيّره من الضابط الخاص به فوق":"لا درجة من هذا اللون تنجح على هذه الخلفية — غيّر الخلفية أو اللون"})]},`${a.fg}-${a.bg}`)})})]})}var aV=a.i(94988),aW=a.i(39855),aX=a.i(306019),aY=a.i(749741),aZ=a.i(213790),a$=a.i(449140),a_=a.i(214512),a0=a.i(394840),a1=a.i(561425),a2=a.i(58864),a3=a.i(14197);function a4({theme:a,products:c,storeName:e,unpublished:f=!1}){let[h,i]=(0,g.useState)("mobile"),j=(0,g.useMemo)(()=>aP(a),[a]),k=(0,g.useMemo)(()=>Object.fromEntries(Object.keys(aB).map(b=>{let c;return[b,(c=a.layout?.[b]??(a.family?function(a,b){let c=(0,H.familyById)(a);if(c)return c.layout[b]}(a.family,b):void 0)??aB[b],(0,at.effectiveVariant)(b,c))]})),[a]);return(0,b.jsxs)("div",{className:"flex min-h-0 flex-col overflow-hidden rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)]",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2 border-b border-[var(--sys-border)] px-3 py-2",children:[(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsx)("p",{className:"text-xs font-semibold text-[var(--sys-heading)]",children:"معاينة مباشرة"}),(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:f?"هذه مسوّدتك — الزبون ما زال يرى الشكل المنشور":"هذا شكل متجرك كما تضبطه الآن"})]}),(0,b.jsx)("div",{role:"group","aria-label":"عرض المعاينة",className:"flex gap-0.5 rounded-lg border border-[var(--sys-border)] p-0.5",children:[["mobile","جوال",d.RiSmartphoneLine],["desktop","حاسوب",d.RiComputerLine]].map(([a,c,d])=>(0,b.jsxs)("button",{type:"button","aria-pressed":h===a,onClick:()=>i(a),className:`min-h-11 md:min-h-0 flex cursor-pointer items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold transition ${h===a?"bg-[var(--sys-primary-soft)] text-[var(--sys-primary)]":"text-[var(--sys-muted-foreground)] hover:text-[var(--sys-primary)]"}`,children:[(0,b.jsx)(d,{className:"h-4 w-4"})," ",c]},a))})]}),(0,b.jsxs)("div",{className:"min-h-0 flex-1 overflow-auto bg-[var(--sys-surface)] p-3",children:[(0,b.jsx)("div",{className:"mobile"===h?"mx-auto max-w-xs":"",children:(0,b.jsx)(_,{palette:j,layout:k,corners:a.corners,products:c,device:h,storeName:e})}),(0,b.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:"مصغّرة: بترسم الألوان والترتيب وشكل البطاقة بمنتجاتك. الخطوط ما بتتحمّل هنا — نموذج كل خط مكتوب بجانب اختياره."})]})]})}let a5=["#b8256e","#e11d48","#ea580c","#f59e0b","#16a34a","#0d9488","#2563eb","#4f46e5","#7c3aed","#0f172a","#8b5a2b","#be123c"],a6=[{key:"gallery",label:"معرض القوالب",icon:d.RiLayoutGridLine},{key:"general",label:"عام",icon:d.RiPaletteLine},{key:"layout",label:"الترتيب",icon:d.RiLayoutGridLine},{key:"chrome",label:"الترويسة والتذييل",icon:d.RiLayoutTopLine},{key:"product",label:"إعدادات المنتج",icon:d.RiShoppingBagLine},{key:"checkout",label:"الدفع",icon:d.RiBankCardLine},{key:"cart",label:"شريط السلة السفلي",icon:d.RiLayoutBottomLine},{key:"home",label:"صورة الغلاف",icon:d.RiImageLine}],a7=[{key:"background",label:"الصفحة",hint:"ورق الصفحة"},{key:"surface1",label:"البطاقة",hint:"سطح البطاقة فوق الصفحة"},{key:"surface2",label:"سطح ثالث",hint:"شريط الفرز وورقة الفلاتر"},{key:"textPrimary",label:"النص",hint:"العناوين والنص الغامق"},{key:"textSecondary",label:"نص خافت",hint:"الشروح والملاحظات"},{key:"border",label:"الحدود",hint:"الخطوط والفواصل"},{key:"accentTint",label:"أساسي فاتح",hint:"خلفية الشارات والصفوف المختارة"},{key:"accentContrast",label:"نص الزر",hint:"ما يُكتب فوق اللون الأساسي"},{key:"price",label:"السعر",hint:"رقم السعر على البطاقة"},{key:"priceCompare",label:"قبل الخصم",hint:"السعر المشطوب بجانبه"},{key:"offerBadge",label:"شارة العرض",hint:"شارة نسبة الخصم على المنتج"},{key:"success",label:"نجاح",hint:"محصَّل · تم"},{key:"warning",label:"تحذير",hint:"يحتاج انتباه"},{key:"danger",label:"خطر",hint:"متأخر · خسارة"}],a8={name:"الاسم",phone:"الهاتف",altPhone:"هاتف بديل",region:"المحافظة",address:"العنوان",note:"ملاحظة"},a9="mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",ba="mt-1 block text-xs leading-relaxed text-[var(--sys-muted-foreground)]",bb="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function bc(){let[a,c]=(0,g.useState)(null),e=(0,x.useHistory)(aM),f=e.value,h=a=>e.set("function"==typeof a?a(e.value):a);(0,x.useUndoKeys)(e);let[i,j]=(0,g.useState)(aM),[m,p]=(0,g.useState)("gallery"),[q,r]=(0,g.useState)("edit"),[s,t]=(0,g.useState)(null),[v,y]=(0,g.useState)(null),[z,A]=(0,g.useState)(null),[B,C]=(0,g.useState)(!0),[D,E]=(0,g.useState)(!1),[F,G]=(0,g.useState)(!1),[H,I]=(0,g.useState)(!1),[J,K]=(0,g.useState)(!1),[L,M]=(0,g.useState)(null),[N,O]=(0,g.useState)(!1),[P,Q]=(0,g.useState)(!1),R=(0,a1.useStoreCurrency)(),S=(0,g.useCallback)(async()=>{C(!0);try{let[a,b]=await Promise.all([(0,n.apiJson)("/api/store/theme"),(0,n.apiJson)("/api/store/templates").catch(()=>null)]);c(a.store),e.reset(a.theme),j(a.theme),G(a.hasUnpublished),I(a.canRevert),A(b)}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر تحميل القالب"})}finally{C(!1)}},[e.reset]);(0,o.useLiveRefresh)(S);let T=(0,g.useMemo)(()=>a6.filter(b=>"cart"!==b.key||a?.cartBarApplies!==!1),[a?.cartBarApplies]);(0,g.useEffect)(()=>{T.some(a=>a.key===m)||p("general")},[T,m]);let U=(0,g.useMemo)(()=>JSON.stringify(f)!==JSON.stringify(i),[f,i]),V=(0,g.useMemo)(()=>{let a=z?.sample?.[0];return a?{name:a.name,price:a.price,currency:R?.code??""}:null},[z,R]),W=(a,b)=>h(c=>({...c,[a]:b})),X=(a,b)=>h(c=>({...c,[a]:{...c[a],...b}}));async function Y(a,b){t("string"==typeof b?b:"file"),M(null);try{let c,d="file"===a?{source:a,file:b}:{source:a,key:b},e=a=>(0,n.apiJson)("/api/store/templates",{method:"POST",body:JSON.stringify(a?{...d,confirm:!0}:d)});try{c=await e(!1)}catch(a){if(a.data?.code!=="REPLACES_HOME_DRAFT")throw a;if(!confirm("هالتثبيت بيستبدل مسودة الصفحة الرئيسية المحفوظة بالكامل — متأكد؟"))return void M({ok:!0,text:"ما انثبّت شي — مسودة الصفحة الرئيسية زي ما هي"});c=await e(!0)}await S(),h(c.theme),M({ok:!0,text:`ثُبِّت \xab${c.installed}\xbb: الصفحة مسوّدة في \xabالتصميم\xbb، وألوانه معروضة هنا غير محفوظة — اضغط \xabحفظ\xbb لتطبيقها على المتجر`})}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر التثبيت"})}finally{t(null)}}async function Z(a){O(!0),M(null);try{let[b]=await u([a]);if(!b)return void M({ok:!1,text:"تعذّر رفع الصورة"});X("home",{coverImage:b}),M({ok:!0,text:"رُفعت الصورة — اضغط «احفظ المسوّدة» لتثبيتها"})}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر رفع الصورة"})}finally{O(!1)}}async function $(a){try{await Y("file",JSON.parse(await a.text()))}catch{M({ok:!1,text:"الملف ليس ملف قالب صالحاً"})}}async function _(){E(!0),M(null);try{let a=await (0,n.apiJson)("/api/store/theme",{method:"PATCH",body:JSON.stringify(f)});e.reset(a.theme),j(a.theme),G(a.hasUnpublished),M({ok:!0,text:"حُفظت المسوّدة — لا شيء تغيّر عند الزبون حتى تنشر"})}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{E(!1)}}async function aa(){if(confirm("سينتقل شكل المتجر إلى هذه المسوّدة ويراه كل زبون الآن — ومعه كل نماذج الطلب: الحقول اللي بتظهر وترتيبها وإلزامها، وزر التأكيد، ورسالة ما بعد الطلب. متابعة؟")){K(!0),M(null);try{let a=await (0,n.apiJson)("/api/store/theme",{method:"POST"});e.reset(a.theme),j(a.theme),G(!1),I(!0),M({ok:!0,text:"نُشر — المتجر يرتدي هذا الشكل الآن"})}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر النشر"})}finally{K(!1)}}}async function ac(){K(!0),M(null);try{let a=await (0,n.apiJson)("/api/store/theme",{method:"PUT"});e.reset(a.theme),j(a.theme),G(!1),M({ok:!0,text:"رجع المتجر إلى الشكل السابق — اضغط مرّة أخرى للعودة"})}catch(a){M({ok:!1,text:a instanceof Error?a.message:"تعذّر الرجوع"})}finally{K(!1)}}return B?(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"القالب والألوان",line:`شكل \xab${a?.name}\xbb: القالب والألوان والخطوط والترويسة وشكل الدفع.`,note:L&&(0,b.jsxs)("span",{className:`text-xs ${L.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[L.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),L.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:U||!F||J,onClick:()=>void aa(),children:[J&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," انشر"]}),secondary:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(w,{undo:e.undo,redo:e.redo,canUndo:e.canUndo,canRedo:e.canRedo}),(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",disabled:!U||D,onClick:()=>e.reset(i),children:"أرجِع للمحفوظة"}),(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",disabled:!U||D,onClick:()=>void _(),children:[D&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," احفظ المسوّدة"]}),H&&(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",disabled:J,onClick:()=>void ac(),children:[(0,b.jsx)(d.RiArrowGoBackLine,{className:"h-4 w-4 icon-mirror"})," النسخة السابقة"]})]}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"الحفظ ليس نشراً: «احفظ المسوّدة» لا يغيّر شيئاً عند الزبون، و«انشر» وحده ينقل المتجر إلى هذا الشكل. و«تراجع» خطوةٌ واحدة، و«أرجِع للمحفوظة» يرمي كلّ ما لم يُحفظ."}),(0,b.jsx)("p",{children:"تثبيت قالب يكتب المسوّدة فقط، وألوانه تظهر هنا غير محفوظة — فلا قالبٌ تجرّبه يُعيد دهن متجرٍ زبونٌ واقف فيه."}),(0,b.jsx)("p",{children:"القالب ينقل الشكل والأقسام ونصوصها. لا ينقل الصور — كل صورة تخصّ المتجر الذي رُفعت فيه — ولا الأسعار ولا البكسلات ولا النطاق. وإعدادات تشغيل النظام مكانها «الإعدادات»."})]})}),(U||F)&&(0,b.jsx)("p",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-2.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:U?"تغييرات لم تُحفظ بعد. احفظ المسوّدة ثم انشرها ليراها الزبون.":"مسوّدة محفوظة لم تُنشر — الزبون ما زال يرى الشكل السابق."}),(0,b.jsx)("nav",{className:"flex flex-wrap gap-1 border-b border-[var(--sys-border)]",children:T.map(({key:a,label:c,icon:d})=>(0,b.jsxs)("button",{type:"button",onClick:()=>p(a),className:`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${m===a?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-foreground)]"}`,children:[(0,b.jsx)(d,{className:"h-3.5 w-3.5"}),c]},a))}),(0,b.jsx)(a3.PaneToggle,{pane:q,onPane:r}),(0,b.jsxs)("div",{className:"gap-4 lg:grid lg:grid-cols-[1fr_300px] lg:items-start",children:[(0,b.jsxs)("div",{className:`space-y-4 ${(0,a3.editPaneClass)(q)}`,children:["gallery"===m&&(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsx)("div",{className:bb,children:(0,b.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قالبك الحالي"}),(0,b.jsx)("p",{className:"mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"احفظه كملف لتنقله إلى متجر آخر، أو ثبّت ملفاً جاهزاً."})]}),(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)("a",{href:"/api/store/templates?export=1",download:!0,children:(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",children:[(0,b.jsx)(d.RiDownload2Line,{className:"h-4 w-4"})," صدّر قالبي"]})}),(0,b.jsxs)("label",{className:"inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--sys-border)] px-3 py-1.5 text-xs font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsx)(d.RiUpload2Line,{className:"h-4 w-4"})," استورد ملفاً",(0,b.jsx)("input",{type:"file",accept:"application/json,.json",className:"hidden",onChange:a=>{let b=a.target.files?.[0];a.target.value="",b&&$(b)}})]})]})]})}),a?.cartBarApplies!==!1&&(0,b.jsx)("div",{className:bb,children:(0,b.jsx)(aq,{current:f.look,installing:s,onTry:a=>{h(b=>{var c;let d,e;return d={accent:(e=(c=a).colors).primary,mood:"dark"===c.mode?"bold":"#ffffff"===e.background?"clean":"warm",corners:4>=parseInt(c.radius.card,10)?"sharp":"soft",look:c.id,colors:{background:e.background,surface1:e.raised,surface2:e.surface,textPrimary:e.text,textSecondary:e.muted,border:e.border,price:e.text,priceCompare:e.muted,accentTint:e.primarySoft,accentContrast:e.inverse,success:e.success,warning:e.warning,danger:e.danger},highlight:e.secondary,headerBackground:c.navbar},{...b,accent:d.accent,mood:d.mood,corners:d.corners,look:d.look,radius:void 0,colors:d.colors,highlight:d.highlight,header:{...b.header??{height:72,sticky:!0,onFrontPage:!0},background:d.headerBackground}}}),M({ok:!0,text:"الثيم ظاهر هون غير محفوظ — اضغط «احفظ المسوّدة» ثم «انشر» ليشوفه الزبون"})},onInstallDesign:a=>void Y("design",a)})}),z&&z.skins.length>0&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قوالب المتجر"}),(0,b.jsx)("p",{className:"mb-3 mt-0.5 text-xs text-[var(--sys-muted-foreground)]",children:"كل قالب يغيّر الشكل وحده — لا منتجاً ولا طلباً ولا سعراً ولا رابطاً."}),(0,b.jsx)(ab,{skins:z.skins,installed:z.installed,products:z.sample,storeName:z.storeName,installing:s,onInstall:a=>void Y("skin",a)})]}),(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"قوالب الصفحة الرئيسية"}),(0,b.jsx)(a0.TemplateGallery,{value:v,onChange:y,product:V,action:a=>(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",disabled:!!s,onClick:()=>void Y("builtin",a),children:[s===a&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"ثبّته كمسوّدة"]})}),(0,b.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-muted)]",children:"التثبيت يكتب المسوّدة فقط — تعاينها في «الصفحة الرئيسية» وتنشرها حين ترضى عنها."})]}),"general"===m&&(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الهوية"}),(0,b.jsxs)("a",{href:"/settings/geo",className:"flex items-center justify-between gap-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-xs text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsxs)("span",{className:"flex items-center gap-2",children:[a?.logo?(0,b.jsx)("img",{src:a.logo,alt:"",className:"h-7 w-7 rounded-lg object-contain"}):(0,b.jsx)(d.RiImageLine,{className:"h-4 w-4"}),"الشعار والأيقونة المفضّلة ورقم الدعم",!a?.logo&&(0,b.jsx)("span",{className:"text-[var(--sys-muted)]",children:"— لم يُضبط بعد"})]}),(0,b.jsxs)("span",{className:"flex items-center gap-1 font-semibold",children:["في «البلدان والمتاجر» ",(0,b.jsx)(d.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})]})]}),(0,b.jsx)("p",{className:ba,children:"تُكتب مرة واحدة مع المتجر نفسه، لأنّ البوليصة تطبع الشعار واختيار المتجر يعرضه. لا تُكرَّر هنا."})]}),(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الخطوط"}),(0,b.jsx)("div",{className:"mb-3 flex flex-wrap items-center gap-1.5",role:"group","aria-label":"خطوط الثيمات",children:bd.map(a=>{let c=av.FONTS.find(b=>b.key===a);if(!c)return null;let d=f.font===a;return(0,b.jsx)("button",{type:"button","aria-pressed":d,onClick:()=>W("font",a),style:{fontFamily:c.stack},className:`rounded-full border px-3 py-1 text-xs font-bold ${d?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-[var(--sys-border)] text-[var(--sys-foreground)]"}`,children:c.label},a)})}),(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"خط النص"}),(0,b.jsx)(aV.Select,{value:f.font,onChange:a=>W("font",a.target.value),children:av.FONTS.map(a=>(0,b.jsx)("option",{value:a.key,children:a.label},a.key))}),(0,b.jsx)("span",{className:ba,style:{fontFamily:av.FONTS.find(a=>a.key===f.font)?.stack},children:"نموذج: الدفع عند الاستلام وتوصيل لكل المناطق"})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"خط العناوين"}),(0,b.jsxs)(aV.Select,{value:f.fonts?.heading??"",onChange:a=>X("fonts",{heading:a.target.value||void 0}),children:[(0,b.jsx)("option",{value:"",children:"مثل خط النص"}),av.FONTS.map(a=>(0,b.jsx)("option",{value:a.key,children:a.label},a.key))]}),(0,b.jsx)("span",{className:ba,style:{fontFamily:av.FONTS.find(a=>a.key===(f.fonts?.heading??f.font))?.stack},children:"نموذج: عرض خاص لفترة محدودة"})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"خط القوائم"}),(0,b.jsxs)(aV.Select,{value:f.fonts?.menu??"",onChange:a=>X("fonts",{menu:a.target.value||void 0}),children:[(0,b.jsx)("option",{value:"",children:"مثل خط النص"}),av.FONTS.map(a=>(0,b.jsx)("option",{value:a.key,children:a.label},a.key))]}),(0,b.jsx)("span",{className:ba,style:{fontFamily:av.FONTS.find(a=>a.key===(f.fonts?.menu??f.font))?.stack},children:"نموذج: من نحن · الشروط · تواصل معنا"})]})]})]}),(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-1 text-sm font-bold text-[var(--sys-heading)]",children:"الألوان"}),(0,b.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:"كل لون لا تحدّده يُشتق من اللون الأساسي، فلا يخرج لك متجر بثمانية ألوان لا تتفق."}),(0,b.jsx)("div",{className:"mb-3 grid grid-cols-6 gap-1.5 sm:grid-cols-12",children:a5.map(a=>(0,b.jsx)("button",{type:"button",onClick:()=>W("accent",a),title:a,style:{background:a},className:`h-11 md:h-7 rounded-md border-2 transition ${f.accent.toLowerCase()===a?"scale-105 border-[var(--sys-heading)]":"border-transparent"}`},a))}),(0,b.jsxs)("div",{className:"mb-3 flex flex-wrap items-center gap-2",children:[(0,b.jsx)("input",{type:"color","aria-label":"اللون الأساسي",value:(0,av.isValidHex)(f.accent)?f.accent:aM.accent,onChange:a=>W("accent",a.target.value),className:"h-11 md:h-8 w-10 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,b.jsx)(aV.Select,{className:"text-xs",value:f.mood,onChange:a=>W("mood",a.target.value),children:av.MOODS.map(a=>(0,b.jsx)("option",{value:a.key,children:a.label},a.key))}),(0,b.jsxs)(aV.Select,{className:"text-xs","aria-label":"الزوايا",value:f.radius??(f.look?"":f.corners),onChange:a=>{let b=a.target.value;h(a=>""===b?{...a,radius:void 0}:"round"===b?{...a,radius:"round",corners:"soft"}:{...a,corners:b,radius:a.look?b:void 0})},children:[f.look&&(0,b.jsx)("option",{value:"",children:"زوايا الثيم"}),(0,b.jsx)("option",{value:"soft",children:"زوايا ناعمة"}),(0,b.jsx)("option",{value:"sharp",children:"زوايا حادّة"}),(0,b.jsx)("option",{value:"round",children:"زوايا دائرية"})]})]}),(0,b.jsxs)("div",{className:"mb-3 flex flex-wrap items-center gap-2",children:[(0,b.jsx)("input",{type:"color","aria-label":"لون التمييز",value:f.highlight&&(0,av.isValidHex)(f.highlight)?f.highlight:(0,av.isValidHex)(f.accent)?f.accent:aM.accent,onChange:a=>W("highlight",a.target.value),className:"h-11 md:h-8 w-10 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,b.jsx)("span",{className:"text-xs text-[var(--sys-foreground)]",children:"لون التمييز"}),(0,b.jsx)("span",{className:"text-xs text-[var(--sys-muted)]",children:"— شريط الإعلانات، وشارة الخصم إن ما حدّدت لونها"}),(0,b.jsx)("button",{type:"button",disabled:!f.highlight,onClick:()=>W("highlight",void 0),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:f.highlight?"بلا لون تمييز":"غير محدّد"})]}),(0,b.jsx)(a2.Advanced,{label:"ألوان متقدّمة",holds:"الصفحة · البطاقة · النص · السعر · شارة العرض — كلّ ما لا تحدّده يُشتقّ من الأساسي",children:(0,b.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 lg:grid-cols-2",children:a7.map(({key:a,label:c,hint:d})=>{let e=f.colors?.[a];return(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-2",children:[(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsx)("input",{type:"color","aria-label":c,value:e&&(0,av.isValidHex)(e)?e:"#ffffff",onChange:b=>X("colors",{[a]:b.target.value}),className:"h-11 md:h-7 w-9 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,b.jsxs)("div",{className:"min-w-0 flex-1",children:[(0,b.jsx)("p",{className:"truncate text-xs font-semibold text-[var(--sys-foreground)]",children:c}),(0,b.jsx)("p",{className:"truncate text-xs text-[var(--sys-muted)]",children:d})]})]}),(0,b.jsx)("button",{type:"button",disabled:!e,onClick:()=>X("colors",{[a]:void 0}),className:"mt-1 text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:e?"أعده للمُشتقّ":"مُشتقّ من الأساسي"})]},a)})})}),(0,b.jsx)("div",{className:"mt-3",children:(0,b.jsx)(aU,{theme:f,onFix:(a,b)=>X("colors",{[a]:b})})})]})]}),"general"===m&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsxs)("label",{className:"block max-w-sm",children:[(0,b.jsx)("span",{className:a9,children:"الحركة"}),(0,b.jsxs)(aV.Select,{value:f.motion??"",onChange:a=>W("motion",a.target.value||void 0),children:[(0,b.jsx)("option",{value:"",children:"كما هي الآن"}),(0,b.jsx)("option",{value:"none",children:"بدون — ولا شي بيتحرك، وشريط الإعلانات ثابت"}),(0,b.jsx)("option",{value:"subtle",children:"خفيفة — الكرت بيرتفع شوي تحت المؤشر"}),(0,b.jsx)("option",{value:"full",children:"قوية — ارتفاع أوضح، تكبير للصورة، والأقسام بتطلع مع النزول"})]})]}),(0,b.jsx)("p",{className:ba,children:"الزائر اللي موقّف الحركة على جهازه بيشوف المتجر بدون حركة دائماً."})]}),"layout"===m&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"الترتيب"}),(0,b.jsx)("p",{className:"mb-4 mt-0.5 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"كل قالب يأتي بترتيبه، وهذه الضوابط تغيّره دون مغادرته. ولا نسخة هنا تحذف البحث أو السلة أو زر واتساب — هي ترتيب، لا طرح."}),(0,b.jsx)(aS,{layout:f.layout,cartApplies:a?.cartBarApplies!==!1,onChange:(a,b)=>h(c=>({...c,layout:{...c.layout??{},[a]:b}}))})]}),"chrome"===m&&(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"الترويسة"}),(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"الارتفاع (بكسل)"}),(0,b.jsx)(aV.Input,{type:"number",min:48,max:160,value:f.header?.height??72,onChange:a=>X("header",{height:Number(a.target.value)})})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"لون الترويسة"}),(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsx)("input",{type:"color","aria-label":"لون الترويسة",value:f.header?.background&&(0,av.isValidHex)(f.header.background)?f.header.background:"#ffffff",onChange:a=>X("header",{background:a.target.value}),className:"h-11 md:h-10 w-12 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,b.jsx)("button",{type:"button",disabled:!f.header?.background,onClick:()=>X("header",{background:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"مُشتقّ"})]})]}),(0,b.jsxs)("label",{className:"flex items-center gap-2 self-end pb-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:f.header?.sticky??!0,onChange:a=>X("header",{sticky:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"تثبيتها عند التمرير"]})]}),(0,b.jsxs)("label",{className:"mt-3 block max-w-sm",children:[(0,b.jsxs)("span",{className:a9,children:["حجم الشعار: ",f.header?.logoHeight?`${f.header.logoHeight} بكسل`:"الافتراضي"]}),f.header?.logoHeight&&aN(f)!==f.header.logoHeight&&(0,b.jsxs)("span",{className:ba,children:["الترويسة ",f.header.height??72," بكسل، فالشعار بيطلع ",aN(f)," بكسل — كبّر ارتفاع الترويسة فوق لتكبّره."]}),(0,b.jsxs)("span",{className:"flex items-center gap-2",children:[(0,b.jsx)("input",{type:"range",min:28,max:80,step:2,"aria-label":"حجم الشعار",value:f.header?.logoHeight??38,onChange:a=>X("header",{logoHeight:Number(a.target.value)}),className:"w-full accent-[var(--sys-primary)]"}),(0,b.jsx)("button",{type:"button",disabled:!f.header?.logoHeight,onClick:()=>X("header",{logoHeight:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"الافتراضي"})]})]}),(0,b.jsx)("p",{className:ba,children:"الشعار المعروض في الترويسة هو شعار المتجر نفسه — يُضبط من «البلدان والمتاجر»."}),a?.type==="SINGLE_PRODUCT"&&(0,b.jsx)("div",{className:"mt-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3",children:(0,b.jsxs)("label",{className:"flex items-start gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:f.header?.onFrontPage!==!1,onChange:a=>X("header",{onFrontPage:a.target.checked}),className:"mt-0.5 h-4 w-4 accent-[var(--sys-primary)]"}),(0,b.jsxs)("span",{children:[(0,b.jsx)("span",{className:"font-semibold",children:"أظهرها فوق صفحة الواجهة"}),(0,b.jsx)("span",{className:"mt-0.5 block leading-relaxed text-[var(--sys-muted-foreground)]",children:"عنوانُ هذا المتجر يعرض صفحةَ الهبوط التي اخترتَها. مع هذا الخيار تلبس الصفحةُ ترويسةَ المتجر وشعارَه وقوائمَه وتذييلَه. أطفئه إن كنت تريدها إعلاناً صافياً بلا طريقٍ للخروج منه — وتذييلُ الصفحة الخاصُّ بها، إن وُجد، يبقى هو الظاهر."})]})]})})]}),(0,b.jsx)(be,{theme:f,onChange:a=>W("ticker",a)}),(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"التذييل"}),(0,b.jsxs)("a",{href:"/store/menus",className:"flex items-center justify-between gap-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-xs text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsxs)("span",{className:"flex items-center gap-1.5",children:[(0,b.jsx)(d.RiTreeLine,{className:"h-4 w-4"}),"روابط التذييل"]}),(0,b.jsx)("span",{className:"font-semibold",children:"في «القوائم» ←"})]}),(0,b.jsxs)("label",{className:"mt-3 block",children:[(0,b.jsx)("span",{className:a9,children:"حقوق النشر"}),(0,b.jsx)(aV.Input,{maxLength:160,placeholder:"© 2026 جميع الحقوق محفوظة",value:f.footer?.copyright??"",onChange:a=>X("footer",{copyright:a.target.value})})]})]})]}),"product"===m&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"شكل عرض السعر"}),(0,b.jsxs)(aV.Select,{value:f.product?.priceStyle??"plain",onChange:a=>X("product",{priceStyle:a.target.value}),children:[(0,b.jsx)("option",{value:"plain",children:"السعر وحده"}),(0,b.jsx)("option",{value:"with_compare",children:"السعر مع سعر مشطوب بجانبه"})]})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"ترتيب الصور"}),(0,b.jsxs)(aV.Select,{value:f.product?.imageOrder??"as_uploaded",onChange:a=>X("product",{imageOrder:a.target.value}),children:[(0,b.jsx)("option",{value:"as_uploaded",children:"كما رُفعت"}),(0,b.jsx)("option",{value:"newest_first",children:"الأحدث أولاً"})]})]})]}),(0,b.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:f.product?.showStock??!1,onChange:a=>X("product",{showStock:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر المخزون المتبقي"]}),(0,b.jsx)("p",{className:ba,children:"رقم منخفض قد يُقنع بالشراء وقد يُخيف — لذلك هو اختيار، ومطفأ افتراضياً."}),(0,b.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:f.product?.discountBadge??!0,onChange:a=>X("product",{discountBadge:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شارة الخصم"]}),(0,b.jsxs)("label",{className:"mt-3 flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:!0===f.discreetPacking,onChange:a=>W("discreetPacking",a.target.checked||void 0),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"تغليف خفي"]}),(0,b.jsx)("p",{className:ba,children:"شغّلها إذا كنت فعلاً تغلّف بلا اسم ولا وصف على الكرتونة — بتظهر بشريط الترويسة وبقسم «ليش تطلب عنّا». مطفأة افتراضياً."})]}),"checkout"===m&&(0,b.jsxs)("div",{className:"space-y-4",children:[(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-1 text-sm font-bold text-[var(--sys-heading)]",children:"حقول نموذج الطلب"}),(0,b.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:"اسحب الحقل لترتيبه. الاسم والهاتف والمحافظة والعنوان ظاهرة وإلزامية دائماً: بدونها ما بتتسعّر الشحنة ولا بتوصل."}),(0,b.jsx)(bg,{theme:f,onChange:a=>X("checkout",a)})]}),(0,b.jsxs)("div",{className:bb,children:[(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"نص زر التأكيد"}),(0,b.jsx)(aV.Input,{maxLength:40,placeholder:aW.DEFAULT_SUBMIT,value:f.checkout?.submitText??"",onChange:a=>X("checkout",{submitText:a.target.value})}),(0,b.jsxs)("span",{className:ba,children:["فاضي: صفحات الهبوط والمنتجات بتكتب «",aW.DEFAULT_SUBMIT,"» (أو نص الصفحة إذا غيّرته)، والسلة بتكتب «أرسل الطلب»."]})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"لون زر التأكيد"}),(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsx)("input",{type:"color","aria-label":"لون زر التأكيد",value:f.checkout?.buttonColor&&(0,av.isValidHex)(f.checkout.buttonColor)?f.checkout.buttonColor:(0,av.isValidHex)(f.accent)?f.accent:av.DEFAULT_THEME.accent,onChange:a=>X("checkout",{buttonColor:a.target.value}),className:"h-11 md:h-10 w-12 cursor-pointer rounded-lg border border-[var(--sys-border)]"}),(0,b.jsx)("button",{type:"button",disabled:!f.checkout?.buttonColor,onClick:()=>X("checkout",{buttonColor:void 0}),className:"text-xs text-[var(--sys-muted)] underline disabled:opacity-40",children:"مثل اللون الأساسي"})]})]})]}),(0,b.jsxs)("label",{className:"mt-3 block",children:[(0,b.jsx)("span",{className:a9,children:"رسالة ما بعد الطلب"}),(0,b.jsx)(aV.Input,{maxLength:300,placeholder:aW.DEFAULT_THANKS,value:f.checkout?.afterOrderMessage??"",onChange:a=>X("checkout",{afterOrderMessage:a.target.value})}),(0,b.jsxs)("span",{className:ba,children:["فاضي: النموذج بيكتب «",aW.DEFAULT_THANKS,"» وصفحة الشكر بالسلة «تم استلام طلبك». وصفحة هبوط كاتبة رسالة شكر إلها بتضل على رسالتها."]})]})]})]}),"cart"===m&&a?.cartBarApplies&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:f.cartBar?.enabled??!0,onChange:a=>X("cartBar",{enabled:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شريط السلة أسفل الشاشة"]}),(0,b.jsxs)("label",{className:"mt-3 block max-w-xs",children:[(0,b.jsx)("span",{className:a9,children:"نصّ الشريط"}),(0,b.jsx)(aV.Input,{maxLength:40,placeholder:"أكمل الطلب",value:f.cartBar?.label??"",onChange:a=>X("cartBar",{label:a.target.value})})]})]}),"home"===m&&(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:a9,children:"صورة الغلاف"}),(0,b.jsxs)("div",{className:"flex flex-wrap items-start gap-3",children:[f.home?.coverImage?(0,b.jsx)("img",{src:f.home.coverImage,alt:"",className:"h-24 w-40 rounded-lg border border-[var(--sys-border)] object-cover"}):(0,b.jsx)("span",{className:"flex h-24 w-40 items-center justify-center rounded-lg border border-dashed border-[var(--sys-border-strong)] text-[var(--sys-muted)]",children:(0,b.jsx)(d.RiImageLine,{className:"h-5 w-5"})}),(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsxs)("label",{className:"tap-safe inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--sys-border)] px-3 text-xs font-bold text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)] md:min-h-0",children:[N?(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,b.jsx)(d.RiUpload2Line,{className:"h-4 w-4"}),f.home?.coverImage?"استبدل الصورة":"ارفع صورة",(0,b.jsx)("input",{type:"file",accept:"image/*",className:"hidden",disabled:N,onChange:a=>{let b=a.target.files?.[0];a.target.value="",b&&Z(b)}})]}),f.home?.coverImage&&(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",disabled:N,onClick:()=>X("home",{coverImage:void 0}),children:"أزلها"})]})]}),f.home?.coverImage&&(0,b.jsx)("p",{className:"mt-2 truncate font-mono text-xs text-[var(--sys-muted)]",dir:"ltr",children:f.home.coverImage}),(0,b.jsx)("p",{className:ba,children:"من رفعك أنت. رابط خارجي مرفوض: صورة من موقع لا نتحكم به تسرّب كل زائر إليه."})]})]}),(0,b.jsxs)("div",{className:`${(0,a3.previewPaneClass)(q)} min-h-0 flex-col`,children:[(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",className:"mb-2",onClick:()=>Q(!0),children:[(0,b.jsx)(d.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," المعاينة الحقيقية — ست صفحات من المسوّدة"]}),P&&(0,b.jsx)(as,{unsaved:U,onClose:()=>Q(!1)}),(0,b.jsx)(a4,{theme:f,products:z?.sample??[],storeName:a?.name??"",unpublished:U||F})]})]})]})}let bd=["readex","ibm","cairo","tajawal","almarai","noto"];function be({theme:a,onChange:c}){let d=a.ticker??{enabled:!1,mode:"scroll",phone:!1,items:[]},e=a=>c({...d,...a});return(0,b.jsxs)("div",{className:bb,children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"شريط الإعلانات"}),(0,b.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:d.enabled,onChange:a=>e({enabled:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أظهر شريط الإعلانات فوق الترويسة"]}),d.enabled&&(0,b.jsxs)("div",{className:"mt-3 space-y-3",children:[(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:a9,children:"الرسائل"}),(0,b.jsxs)(aV.Select,{value:d.mode,onChange:a=>e({mode:a.target.value}),children:[(0,b.jsx)("option",{value:"scroll",children:"متحركة"}),(0,b.jsx)("option",{value:"static",children:"ثابتة"})]})]}),(0,b.jsxs)("label",{className:"flex items-center gap-2 self-end pb-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:d.phone,onChange:a=>e({phone:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"أضف رقم هاتف المتجر"]})]}),(0,b.jsxs)("div",{className:"space-y-2",children:[d.items.map((a,c)=>(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsx)(aV.Input,{maxLength:80,"aria-label":`رسالة ${c+1}`,value:a,onChange:a=>e({items:d.items.map((b,d)=>d===c?a.target.value:b)})}),(0,b.jsx)(k.Button,{size:"sm",variant:"secondary",onClick:()=>e({items:d.items.filter((a,b)=>b!==c)}),children:"احذف"})]},c)),d.items.length<6&&(0,b.jsx)(k.Button,{size:"sm",variant:"secondary",onClick:()=>e({items:[...d.items,""]}),children:"أضف رسالة"})]}),(0,b.jsx)("p",{className:ba,children:d.items.length?"حتى ست رسائل قصيرة.":"بلا رسائل منك بيكتب الشريط «الدفع عند الاستلام · توصيل لكل المحافظات». الرقم هو رقم الدعم المضبوط مع المتجر."})]})]})}let bf={draggable:"لتغيير ترتيب هذا الحقل: اضغط مسافة لتمسكه، ثم السهم لأعلى أو لأسفل، ثم مسافة لتفلته. اضغط Esc للإلغاء."};function bg({theme:a,onChange:c}){let d,e=(0,aY.useSensors)((0,aY.useSensor)(aY.PointerSensor,{activationConstraint:{distance:6}}),(0,aY.useSensor)(aY.KeyboardSensor,{coordinateGetter:a$.sortableKeyboardCoordinates})),f=function(a){let b=a.checkout?.fieldOrder??[],c=new Set,d=[];for(let a of b)c.has(a)||(c.add(a),d.push(a));for(let a of aH)c.has(a)||d.push(a);return d}(a),g=new Set((d=new Set(a.checkout?.hidden??[]),aH.filter(a=>d.has(a)&&!aI.includes(a)))),h=new Set(a.checkout?.required??[]),i=a=>{a&&c({fieldOrder:a})},j=a=>a8[a]??"";return(0,b.jsx)(aY.DndContext,{sensors:e,collisionDetection:aY.closestCenter,modifiers:[aZ.restrictToVerticalAxis,aZ.restrictToParentElement],onDragEnd:a=>i((0,aX.orderAfterDrag)(f,f,a)),accessibility:{announcements:{onDragStart:({active:a})=>`أمسكتَ \xab${j(a.id)}\xbb.`,onDragOver:({active:a,over:b})=>b&&b.id!==a.id?`\xab${j(a.id)}\xbb فوق \xab${j(b.id)}\xbb.`:void 0,onDragEnd:({active:a,over:b})=>b&&b.id!==a.id?`أُفلت \xab${j(a.id)}\xbb مكان \xab${j(b.id)}\xbb.`:`أُفلت \xab${j(a.id)}\xbb في مكانه.`,onDragCancel:({active:a})=>`أُلغي تحريك \xab${j(a.id)}\xbb.`},screenReaderInstructions:bf},children:(0,b.jsx)(a$.SortableContext,{items:f,strategy:a$.verticalListSortingStrategy,children:(0,b.jsx)("ul",{className:"space-y-1.5",children:f.map((a,d)=>{let e=aI.includes(a),j=!g.has(a);return(0,b.jsx)(bh,{field:a,first:0===d,last:d===f.length-1,mandatory:e,shown:j,required:e||j&&h.has(a),onMove:a=>i((0,aX.reorderWithinGroup)(f,f,d,d+a)),onShow:b=>{let d,e;return d=new Set(g),b?d.delete(a):d.add(a),e={hidden:aH.filter(a=>d.has(a)&&!aI.includes(a))},void(!b&&(e.required=aH.filter(b=>h.has(b)&&b!==a)),c(e))},onRequire:b=>{let d;return d=new Set(h),void(b?d.add(a):d.delete(a),c({required:aH.filter(a=>d.has(a))}))}},a)})})})})}function bh({field:a,first:c,last:e,mandatory:f,shown:g,required:h,onMove:i,onShow:j,onRequire:k}){let l=a8[a],{attributes:m,listeners:n,setNodeRef:o,setActivatorNodeRef:p,transform:q,transition:r,isDragging:s}=(0,a$.useSortable)({id:a,attributes:{roleDescription:"مقبض ترتيب"}});return(0,b.jsxs)("li",{ref:o,className:"flex flex-wrap items-center gap-2 rounded-lg border border-[var(--sys-border)] px-2.5 py-1.5",style:{transform:a_.CSS.Transform.toString(q),transition:r,...s?{position:"relative",zIndex:1,opacity:.85,background:"var(--sys-card)",boxShadow:"var(--sys-shadow-overlay)"}:null},children:[(0,b.jsx)("button",{type:"button",ref:p,...m,...n,"aria-label":`اسحب \xab${l}\xbb لتغيير ترتيبه`,title:"اسحب لتغيير الترتيب",style:{touchAction:"none",cursor:s?"grabbing":"grab"},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-primary-soft)] hover:text-[var(--sys-primary)]",children:(0,b.jsx)(d.RiDraggable,{className:"h-4 w-4"})}),(0,b.jsx)("span",{className:g?"flex-1 text-xs font-medium text-[var(--sys-foreground)]":"flex-1 text-xs font-medium text-[var(--sys-muted)] line-through",children:l}),(0,b.jsxs)("label",{className:"flex min-h-11 items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)] md:min-h-0",children:[(0,b.jsx)("input",{type:"checkbox",checked:g,disabled:f,onChange:a=>j(a.target.checked),"aria-label":`\xab${l}\xbb يظهر بالنموذج`,className:"h-3.5 w-3.5 accent-[var(--sys-primary)] disabled:opacity-50"}),"يظهر",f&&" (دائماً)"]}),(0,b.jsxs)("label",{className:"flex min-h-11 items-center gap-1.5 text-xs text-[var(--sys-muted-foreground)] md:min-h-0",children:[(0,b.jsx)("input",{type:"checkbox",checked:h,disabled:f||!g,onChange:a=>k(a.target.checked),"aria-label":`\xab${l}\xbb إلزامي`,className:"h-3.5 w-3.5 accent-[var(--sys-primary)] disabled:opacity-50"}),"إلزامي",f&&" (دائماً)"]}),(0,b.jsxs)("div",{className:"flex gap-0.5",children:[(0,b.jsx)("button",{type:"button",disabled:c,onClick:()=>i(-1),"aria-label":`ارفع \xab${l}\xbb`,className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg px-1.5 text-xs text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30",children:"↑"}),(0,b.jsx)("button",{type:"button",disabled:e,onClick:()=>i(1),"aria-label":`انزّل \xab${l}\xbb`,className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg px-1.5 text-xs text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30",children:"↓"})]})]})}var bi=a.i(909654);let bj={ABOUT:"من نحن",TERMS:"الشروط والأحكام",PRIVACY:"سياسة الخصوصية",REFUND:"سياسة الاستبدال والإرجاع",CONTACT:"تواصل معنا",CUSTOM:"صفحة إضافية"},bk=["PRIVACY","TERMS","REFUND"],bl=au.z.string().trim().toLowerCase().regex(/^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/,"المعرّف: أحرف إنجليزية صغيرة وأرقام وشرطات"),bm=au.z.object({slug:bl,title:au.z.string().trim().min(2).max(120),body:au.z.string().trim().max(2e4).default(""),kind:au.z.enum(["ABOUT","TERMS","PRIVACY","REFUND","CONTACT","CUSTOM"]).default("CUSTOM"),isPublished:au.z.boolean().default(!1),sortOrder:au.z.number().int().min(0).max(999).default(0)});au.z.object((0,bi.omittedMeansOmitted)(bm.shape)).strict();let bn="mb-1.5 block text-xs font-medium text-[var(--sys-heading)]";function bo(){let a=(0,h.useConfirm)(),[c,e]=(0,g.useState)([]),[f,i]=(0,g.useState)(""),[j,m]=(0,g.useState)([]),[p,q]=(0,g.useState)(null),[r,s]=(0,g.useState)(null),[t,u]=(0,g.useState)(!0),[v,w]=(0,g.useState)(!1),[x,y]=(0,g.useState)(null),z=(0,g.useCallback)(async()=>{u(!0);try{let a=await (0,n.apiJson)("/api/store/pages");e(a.pages),i(a.storeSlug),m(a.missingForAds)}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{u(!1)}},[]);function A(a){q(a.id),s({...a})}async function B(){if(r){w(!0),y(null);try{await (0,n.apiJson)(`/api/store/pages/${r.id}`,{method:"PATCH",body:JSON.stringify({title:r.title,slug:r.slug,body:r.body,isPublished:r.isPublished})}),q(null),s(null),y({ok:!0,text:"تم الحفظ"}),await z()}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{w(!1)}}}async function C(){w(!0),y(null);try{let a=new Set(c.map(a=>a.slug)),b=c.length+1;for(;a.has(`page-${b}`);)b+=1;let{page:d}=await (0,n.apiJson)("/api/store/pages",{method:"POST",body:JSON.stringify({slug:`page-${b}`,title:"صفحة جديدة",body:"",sortOrder:(c.length+1)*10})});await z(),A(d)}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّرت الإضافة"})}finally{w(!1)}}async function D(b){if(await a({title:`حذف \xab${b.title}\xbb؟`,body:"الصفحة ورابطها يختفيان من المتجر. أي رابط يشير إليها من قائمة أو تذييل سيصبح معطّلاً.",tone:"danger",confirmLabel:"احذف"}))try{await (0,n.apiJson)(`/api/store/pages/${b.id}`,{method:"DELETE"}),p===b.id&&(q(null),s(null)),await z()}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر الحذف"})}}return((0,o.useLiveRefresh)(z),t)?(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"الصفحات والسياسات",line:"كلام المتجر عن نفسه: من نحن، الشروط، الخصوصية، الاستبدال، تواصل معنا.",note:x&&(0,b.jsxs)("span",{className:`text-xs ${x.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[x.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),x.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",onClick:()=>void C(),disabled:v,children:[(0,b.jsx)(d.RiAddCircleLine,{className:"h-4 w-4"})," صفحة جديدة"]}),help:(0,b.jsx)("p",{children:"مراجعة الإعلانات على فيسبوك وتيكتوك تطلب بعض هذه الصفحات منشورة. أُنشئت لك بنصّ مبدئي فيه اسم متجرك — اقرأها وعدّلها لتطابق ما تفعله فعلاً، ثم انشرها."})}),j.length>0&&(0,b.jsxs)("div",{className:"flex items-start gap-2 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3",children:[(0,b.jsx)(d.RiShieldFlashLine,{className:"mt-0.5 h-4 w-4 shrink-0 text-[var(--sys-warning)]"}),(0,b.jsxs)("div",{className:"text-xs leading-relaxed text-[var(--sys-warning)]",children:[(0,b.jsx)("p",{className:"font-bold",children:j.length===bk.length?"لم تُنشر بعد أيٌّ من الصفحات التي تطلبها مراجعة الإعلانات.":"صفحات تطلبها مراجعة الإعلانات ما زالت مسوّدة:"}),(0,b.jsxs)("p",{className:"mt-0.5",children:[j.map(a=>bj[a]).join(" · ")," — أُنشئت لك بنصّ مبدئي فيه اسم متجرك. اقرأها وعدّلها لتطابق ما تفعله فعلاً، ثم انشرها. بدونها قد تُرفض حملتك على فيسبوك وتيكتوك."]})]})]}),(0,b.jsx)("div",{className:"space-y-2",children:c.map(a=>(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)("span",{className:"text-sm font-bold text-[var(--sys-heading)]",children:a.title}),(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-2 py-0.5 text-xs text-[var(--sys-muted-foreground)]",children:bj[a.kind]}),a.isPublished?(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-success)]/10 px-2 py-0.5 text-xs font-semibold text-[var(--sys-success)]",children:"منشورة"}):(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-warning)]/15 px-2 py-0.5 text-xs font-semibold text-[var(--sys-warning)]",children:"مسوّدة"}),(0,b.jsxs)("span",{className:"text-xs text-[var(--sys-muted)]",dir:"ltr",children:["/s/",f,"/pages/",a.slug]}),(0,b.jsxs)("div",{className:"ms-auto flex items-center gap-1",children:[a.isPublished&&(0,b.jsx)("a",{href:`/s/${f}/pages/${a.slug}`,target:"_blank",rel:"noopener noreferrer",className:"rounded-lg p-1.5 text-[var(--sys-foreground)] hover:bg-[var(--sys-surface-strong)]",title:"افتحها كما يراها الزبون",children:(0,b.jsx)(d.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})}),(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",onClick:()=>p===a.id?q(null):A(a),children:p===a.id?"إغلاق":"تحرير"}),!bk.includes(a.kind)&&(0,b.jsx)("button",{type:"button",onClick:()=>void D(a),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10","aria-label":"حذف",title:"حذف",children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),p===a.id&&r&&(0,b.jsxs)("div",{className:"mt-3 space-y-3 border-t border-[var(--sys-border)] pt-3",children:[(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:bn,children:"العنوان"}),(0,b.jsx)(aV.Input,{maxLength:120,value:r.title,onChange:a=>s({...r,title:a.target.value})})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:bn,children:"الرابط (slug)"}),(0,b.jsx)(aV.Input,{dir:"ltr",maxLength:40,value:r.slug,onChange:a=>s({...r,slug:a.target.value}),helperText:"أحرف إنجليزية صغيرة وأرقام وشرطات"})]})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:bn,children:"النصّ"}),(0,b.jsx)("textarea",{rows:14,maxLength:2e4,value:r.body,onChange:a=>s({...r,body:a.target.value}),className:"w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 py-2 text-sm leading-7 focus:border-[var(--sys-primary)] focus:outline-none"}),(0,b.jsx)("span",{className:"mt-1 block text-xs text-[var(--sys-muted)]",children:"نصّ فقط — سطر فارغ يفصل فقرة عن فقرة. لا وسوم ولا سكربتات: صفحة كلام، لا صفحة تصميم."})]}),(0,b.jsxs)("div",{className:"flex flex-wrap items-center justify-between gap-2",children:[(0,b.jsxs)("label",{className:"flex items-center gap-2 text-xs text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"checkbox",checked:r.isPublished,onChange:a=>s({...r,isPublished:a.target.checked}),className:"h-4 w-4 accent-[var(--sys-primary)]"}),"منشورة — يراها الزبون"]}),(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",onClick:()=>{q(null),s(null)},children:"إلغاء"}),(0,b.jsxs)(k.Button,{size:"sm",disabled:v,onClick:()=>void B(),children:[v&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," حفظ"]})]})]})]})]},a.id))})]})}var bp=a.i(925771),bq=a.i(446810);let br="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function bs(){let[a,c]=(0,g.useState)(null),[e,f]=(0,g.useState)(""),[h,i]=(0,g.useState)(""),[j,l]=(0,g.useState)(1),[m,p]=(0,g.useState)(!0),[q,r]=(0,g.useState)(null),[s,t]=(0,g.useState)(null),[u,v]=(0,g.useState)(null),w=(0,g.useCallback)(async()=>{p(!0);try{let a=new URLSearchParams({page:String(j)});e&&a.set("status",e),h.trim()&&a.set("q",h.trim()),c(await (0,n.apiJson)(`/api/reviews?${a.toString()}`))}catch(a){t({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{p(!1)}},[j,e,h]);async function x(a){r(a);try{let b=await (0,n.apiJson)(`/api/reviews/${a}`,{method:"PATCH",body:JSON.stringify({action:"publish"})});t({ok:!0,text:b.switchedToAuto?`نُشر — وصار هذا المنتج يعرض آراء المشترين تلقائياً (${bq.AUTO_SWITCH_FLOOR} تقييمات مؤكَّدة).`:"نُشر الرأي."}),await w()}catch(a){t({ok:!1,text:a instanceof Error?a.message:"تعذّر النشر"})}finally{r(null)}}async function y(){if(u){r(u.id);try{await (0,n.apiJson)(`/api/reviews/${u.id}`,{method:"PATCH",body:JSON.stringify({action:"hide",reason:u.reason,note:u.note||void 0})}),t({ok:!0,text:"أُخفي الرأي، والسبب مسجَّل."}),v(null),await w()}catch(a){t({ok:!1,text:a instanceof Error?a.message:"تعذّر الإخفاء"})}finally{r(null)}}}async function z(a,b){r(a);try{await (0,n.apiJson)("/api/reviews/mode",{method:"PUT",body:JSON.stringify({productId:a,mode:b})}),t({ok:!0,text:"تغيّر مصدر آراء هذا المنتج."}),await w()}catch(a){t({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{r(null)}}return(0,o.useLiveRefresh)(w,{key:`${j}\xb7${e}\xb7${h}`}),(0,b.jsxs)("div",{className:"space-y-5",children:[(0,b.jsx)(bp.PageHeader,{title:"الآراء",description:"ما كتبه المشترون بعد التسليم. تنشر، أو تخفي بسبب — ولا يُحذف رأي."}),(0,b.jsx)("div",{className:br,children:a?.shown.show&&null!==a.shown.average?(0,b.jsxs)("p",{className:"text-sm",children:["المعدّل المعروض: ",(0,b.jsx)("strong",{className:"text-lg",children:a.shown.average})," من 5 — على"," ",a.shown.count," رأياً منشوراً."]}):(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:["ما في معدّل معروض بعد: المعدّل يظهر على صفحة المنتج من ",bq.MIN_SHOWN_FOR_AVERAGE," آراء منشورة وفوق. المعروض الآن ",a?.shown.count??0,"."]})}),(0,b.jsxs)("div",{className:"flex flex-wrap items-end gap-3",children:[(0,b.jsx)(aV.Select,{label:"الحالة",value:e,onChange:a=>{l(1),f(a.target.value)},className:"max-w-xs",options:[{value:"",label:`الكل (${a?.pagination.total??0})`},...bq.REVIEW_STATUSES.map(b=>({value:b,label:`${bq.REVIEW_STATUS_LABEL[b]} (${a?.tally?.[b]??0})`}))]}),(0,b.jsx)(aV.Input,{label:"بحث",placeholder:"اسم أو محافظة أو كلمة من النص",value:h,onChange:a=>{l(1),i(a.target.value)},className:"max-w-xs"})]}),s&&(0,b.jsx)("p",{role:"status",className:`text-sm font-medium ${s.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:s.text}),m?(0,b.jsxs)("p",{className:"flex items-center gap-2 text-note text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"جارٍ التحميل…"]}):a?.reviews.length?(0,b.jsx)("ul",{className:"space-y-3",children:a.reviews.map(a=>(0,b.jsxs)("li",{className:br,children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-start justify-between gap-3",children:[(0,b.jsxs)("div",{className:"min-w-0 space-y-1",children:[(0,b.jsxs)("p",{className:"flex flex-wrap items-center gap-2 text-sm font-bold",children:[a.rating," / 5 — ",a.productName,a.verified&&(0,b.jsxs)("span",{className:"inline-flex items-center gap-1 rounded-full bg-[var(--sys-success)]/10 px-2 py-0.5 text-xs font-bold text-[var(--sys-success)]",children:[(0,b.jsx)(d.RiShieldCheckLine,{className:"h-4 w-4"}),"مشتري مؤكَّد"]}),(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-surface)] px-2 py-0.5 text-xs font-medium",children:bq.REVIEW_STATUS_LABEL[a.status]??a.status})]}),(0,b.jsx)("p",{className:"whitespace-pre-wrap text-sm",children:a.text||"— بلا نص —"}),(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:[[a.firstName,a.city].filter(Boolean).join(" · ")||"بلا اسم"," — ",a.at," —"," ",bq.REVIEW_SOURCE_LABEL[a.source]??a.source,a.hasProof&&" — معه إثبات خاص (لا يُعرض للزوّار)",!a.consent&&" — صاحبه ما وافق على النشر"]}),"HIDDEN"===a.status&&a.hiddenReason&&(0,b.jsxs)("p",{className:"text-note text-[var(--sys-destructive)]",children:["مخفي: ",bq.HIDE_REASON_LABEL[a.hiddenReason]??a.hiddenReason,a.hiddenByName?` — ${a.hiddenByName}`:""]})]}),(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)(aV.Select,{label:"مصدر آراء المنتج",value:a.productReviewMode,disabled:q===a.productId,onChange:b=>void z(a.productId,b.target.value),className:"max-w-xs",options:bq.REVIEW_MODES.map(a=>({value:a,label:bq.REVIEW_MODE_LABEL[a]}))}),"PUBLISHED"!==a.status&&(0,b.jsxs)(k.Button,{variant:"primary",size:"sm",disabled:q===a.id||!a.consent,onClick:()=>void x(a.id),children:[(0,b.jsx)(d.RiRocketLine,{className:"h-4 w-4"}),"نشر"]}),"HIDDEN"!==a.status&&(0,b.jsxs)(k.Button,{variant:"outline",size:"sm",disabled:q===a.id,onClick:()=>v({id:a.id,reason:"ABUSE",note:""}),children:[(0,b.jsx)(d.RiEyeOffLine,{className:"h-4 w-4"}),"إخفاء"]})]})]}),u?.id===a.id&&(0,b.jsxs)("div",{className:"mt-3 space-y-3 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-3",children:[(0,b.jsx)(aV.Select,{label:"سبب الإخفاء — مطلوب، ويُسجَّل",value:u.reason,onChange:a=>v({...u,reason:a.target.value}),className:"max-w-xs",options:bq.HIDE_REASONS.map(a=>({value:a,label:bq.HIDE_REASON_LABEL[a]}))}),(0,b.jsx)(aV.Input,{label:"تفصيل (اختياري)",value:u.note,maxLength:300,onChange:a=>v({...u,note:a.target.value})}),(0,b.jsxs)("div",{className:"flex gap-2",children:[(0,b.jsx)(k.Button,{variant:"danger",size:"sm",disabled:q===a.id,onClick:()=>void y(),children:"إخفاء وتسجيل السبب"}),(0,b.jsx)(k.Button,{variant:"ghost",size:"sm",onClick:()=>v(null),children:"تراجع"})]})]})]},a.id))}):(0,b.jsx)("div",{className:br,children:(0,b.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:"ما وصل أي رأي بعد. الرابط بيوصل الزبون من صفحة تتبّع الطلب بعد التسليم، أو تنسخه من الطلب وتبعته بواتساب."})}),a&&a.pagination.totalPages>1&&(0,b.jsxs)("div",{className:"flex items-center gap-3",children:[(0,b.jsx)(k.Button,{variant:"outline",size:"sm",disabled:j<=1,onClick:()=>l(a=>Math.max(1,a-1)),children:"السابق"}),(0,b.jsxs)("span",{className:"text-note text-[var(--sys-muted-foreground)]",children:["صفحة ",a.pagination.page," من ",a.pagination.totalPages]}),(0,b.jsx)(k.Button,{variant:"outline",size:"sm",disabled:j>=a.pagination.totalPages,onClick:()=>l(a=>a+1),children:"التالي"})]})]})}let bt=["HEADER","MAIN","FOOTER","ABOUT","POLICIES"],bu={HEADER:{label:"قائمة الترويسة",hint:"الروابط القليلة أعلى كل صفحة"},MAIN:{label:"القائمة الرئيسية",hint:"قائمة المتجر الكاملة"},FOOTER:{label:"التذييل",hint:"أسفل كل صفحة — مكان الصفحات القانونية"},ABOUT:{label:"عن المتجر",hint:"من نحن، القصة، تواصل معنا"},POLICIES:{label:"الشروط والسياسات",hint:"الخصوصية، الاستبدال، الشروط"}},bv=au.z.object({label:au.z.string().trim().min(1).max(60),href:au.z.string().trim().min(1).max(300).regex(/^(\/(?![/\\])[^\s]*|https?:\/\/[^\s]+)$/,"رابط غير صالح"),visible:au.z.boolean().default(!0)}),bw=au.z.array(bv).max(30);function bx(a,b){return`/s/${a}/pages/${b}`}function by(){let[a,c]=(0,g.useState)(null),[e,f]=(0,g.useState)([]),[h,i]=(0,g.useState)(""),[j,m]=(0,g.useState)("HEADER"),[p,q]=(0,g.useState)(!0),[r,s]=(0,g.useState)(null),[t,u]=(0,g.useState)(null),v=(0,g.useCallback)(async()=>{q(!0);try{let a=await (0,n.apiJson)("/api/store/menus");c(a.menus),f(a.pages),i(a.storeSlug)}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{q(!1)}},[]);function w(a,b){c(c=>c?{...c,[a]:b}:c)}async function x(b){if(a){s(b),u(null);try{await (0,n.apiJson)(`/api/store/menus?key=${b}`,{method:"PUT",body:JSON.stringify({items:a[b]})}),u({ok:!0,text:`تم حفظ \xab${bu[b].label}\xbb`})}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{s(null)}}}if((0,o.useLiveRefresh)(v),p||!a)return(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let y=a[j]??[];return(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"القوائم",line:"أين يذهب الزبون من كل صفحة في متجرك.",note:t&&(0,b.jsxs)("span",{className:`text-xs ${t.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[t.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),t.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:r===j,onClick:()=>void x(j),children:[r===j&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"احفظ «",bu[j].label,"»"]}),secondary:(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",disabled:y.length>=30,onClick:()=>w(j,[...y,{label:"",href:"",visible:!0}]),children:[(0,b.jsx)(d.RiAddCircleLine,{className:"h-4 w-4"})," أضف عنصراً"]}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"الوجهة تُختار من صفحات متجرك، أو تُكتب لرابط خارجي. المسار المكتوب من الذاكرة هو مسار يُعطب بصمت: الزبون يرى رابطاً ميّتاً، وأنت لا ترى شيئاً."}),(0,b.jsx)("p",{children:"الرابط الخارجي يبدأ بـ https. مسار داخلي يبدأ بشرطة مائلة واحدة — شرطتان تعني موقعاً آخر، وهي مرفوضة."}),(0,b.jsx)("p",{children:"صفحة ما زالت مسوّدة يمكن الربط بها، وتُوسم بذلك: من يبني التذييل قبل نشر السياسات أمرٌ عادي، ومنعه يجبره على ترتيبٍ مقلوب."})]})}),(0,b.jsx)("nav",{className:"flex flex-wrap gap-1 border-b border-[var(--sys-border)]",children:bt.map(c=>(0,b.jsxs)("button",{type:"button",onClick:()=>m(c),className:`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-xs font-semibold transition ${j===c?"border-[var(--sys-primary)] text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-foreground)]"}`,children:[bu[c].label,(a[c]?.length??0)>0&&(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-1.5 text-xs text-[var(--sys-muted-foreground)]",children:a[c].length})]},c))}),(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,b.jsx)("p",{className:"mb-3 text-xs text-[var(--sys-muted)]",children:bu[j].hint}),(0,b.jsxs)("div",{className:"space-y-2",children:[0===y.length&&(0,b.jsx)("p",{className:"rounded-lg border border-dashed border-[var(--sys-border)] p-4 text-center text-xs text-[var(--sys-muted)]",children:"لا عناصر في هذه القائمة بعد."}),y.map((a,c)=>{let f=e.find(b=>bx(h,b.slug)===a.href);return(0,b.jsxs)("div",{className:"space-y-2 rounded-lg border border-[var(--sys-border)] p-2.5",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)(aV.Input,{className:"max-w-[200px]",placeholder:"العنوان الذي يقرأه الزبون",maxLength:60,value:a.label,onChange:a=>{let b=[...y];b[c]={...b[c],label:a.target.value},w(j,b)}}),(0,b.jsxs)(aV.Select,{className:"max-w-[220px] text-xs",value:f?f.slug:"__external",onChange:a=>{let b=[...y];b[c]={...b[c],href:"__external"===a.target.value?"":bx(h,a.target.value)},w(j,b)},children:[(0,b.jsx)("option",{value:"__external",children:"رابط خارجي…"}),e.map(a=>(0,b.jsxs)("option",{value:a.slug,children:[a.title,!a.isPublished&&" (مسوّدة)"]},a.slug))]}),!f&&(0,b.jsx)(aV.Input,{className:"max-w-[240px]",dir:"ltr",placeholder:"https://…",maxLength:300,value:a.href,onChange:a=>{let b=[...y];b[c]={...b[c],href:a.target.value},w(j,b)}}),(0,b.jsxs)("div",{className:"ms-auto flex items-center gap-0.5",children:[(0,b.jsx)("button",{type:"button",title:a.visible?"يظهر — اضغط للإخفاء":"مخفي — اضغط للإظهار",onClick:()=>{let a=[...y];a[c]={...a[c],visible:!a[c].visible},w(j,a)},className:`min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 hover:bg-[var(--sys-surface-strong)] ${a.visible?"text-[var(--sys-success)]":"text-[var(--sys-muted)]"}`,children:a.visible?(0,b.jsx)(d.RiEyeLine,{className:"h-4 w-4"}):(0,b.jsx)(d.RiEyeOffLine,{className:"h-4 w-4"})}),(0,b.jsx)("button",{type:"button",disabled:0===c,onClick:()=>{let a=[...y];[a[c-1],a[c]]=[a[c],a[c-1]],w(j,a)},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30","aria-label":"حرّكه لأعلى",children:(0,b.jsx)(d.RiArrowUpLine,{className:"h-4 w-4"})}),(0,b.jsx)("button",{type:"button",disabled:c===y.length-1,onClick:()=>{let a=[...y];[a[c+1],a[c]]=[a[c],a[c+1]],w(j,a)},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-muted-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-30","aria-label":"حرّكه لأسفل",children:(0,b.jsx)(d.RiArrowDownLine,{className:"h-4 w-4"})}),(0,b.jsx)("button",{type:"button",onClick:()=>w(j,y.filter((a,b)=>b!==c)),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10","aria-label":"حذف",children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),f&&(0,b.jsxs)("p",{className:"text-xs text-[var(--sys-muted)]",dir:"ltr",children:[a.href,!f.isPublished&&(0,b.jsx)("span",{dir:"rtl",className:"ms-2 text-[var(--sys-warning)]",children:"— الصفحة مسوّدة، الرابط معطّل حتى تُنشر"})]})]},c)})]})]})]})}au.z.object({items:bw});var bz=a.i(749512);let bA="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",bB={select:"اختيار واحد",multi:"اختيار متعدّد",number:"رقم",text:"نصّ (يُعرض ويُبحَث، ولا يُصفّى به)"};function bC(){let[a,c]=(0,g.useState)([]),[e,f]=(0,g.useState)([]),[h,i]=(0,g.useState)(60),[j,m]=(0,g.useState)(12),[p,q]=(0,g.useState)(!0),[r,s]=(0,g.useState)(!1),[t,u]=(0,g.useState)(null),v=(0,g.useCallback)(async()=>{q(!0);try{let a=await (0,n.apiJson)("/api/store/search");c(a.synonyms),f(a.categories),i(a.maxSynonyms),m(a.maxFields)}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{q(!1)}},[]);async function w(){s(!0),u(null);try{await (0,n.apiJson)("/api/store/search",{method:"PUT",body:JSON.stringify({synonyms:a.filter(a=>a.from.trim()&&a.to.trim()),categories:Object.fromEntries(e.map(a=>[a.id,a.fields]))})}),u({ok:!0,text:"تم الحفظ"}),await v()}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{s(!1)}}(0,o.useLiveRefresh)(v);let x=(a,b,c)=>f(d=>d.map(d=>d.id===a?{...d,fields:d.fields.map((a,d)=>d===b?{...a,...c}:a)}:d));return p?(0,b.jsxs)("div",{className:"p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"inline h-4 w-4 animate-spin"})," جارٍ التحميل…"]}):(0,b.jsxs)("div",{className:"space-y-5 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"البحث والفلاتر",line:"كلمات متجرك المترادفة، وخصائص كل فئة التي يفلتر بها الزبون.",note:t&&(0,b.jsx)("span",{className:`text-xs font-medium ${t.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,role:"status",children:t.text}),primary:(0,b.jsx)(k.Button,{size:"sm",onClick:w,disabled:r,children:r?"جارٍ الحفظ…":"احفظ البحث"}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"كلمتان يعاملهما متجرك على أنهما الشيء نفسه — مثل «طنين» و«صفير الأذن». يعمل الاتجاهان معاً، فمن يكتب أيّاً منهما يجد الآخر."}),(0,b.jsxs)("p",{children:[(0,b.jsx)("b",{className:"text-[var(--sys-foreground)]",children:"لا تحتاج كتابة اختلافات الإملاء:"})," «اذن» تجد «الأُذُن» أصلاً، والهمزات والتشكيل والتاء المربوطة كلّها موحّدة قبل البحث."]}),(0,b.jsx)("p",{children:"الخصائص تُعرض للفئات التي يحملها هذا المتجر فقط — الجدول على مستوى الشركة، وعرضه كلّه يدعوك لوصف رفوف متجر آخر."}),(0,b.jsxs)("p",{children:["«مناسب لـ» و«المكوّنات» لدواء، و«المقاس» و«الخامة» لقميص."," ",(0,b.jsx)("b",{className:"text-[var(--sys-foreground)]",children:"والفلتر يعرض الخيارات التي تحملها منتجاتك فعلاً"}),"، لا كل ما كُتب هنا: خيارٌ لا منتجَ يحمله طريقٌ مسدود."]})]})}),(0,b.jsxs)("section",{className:`${bA} space-y-4`,children:[(0,b.jsx)("h2",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"كلمات المتجر"}),(0,b.jsxs)("div",{className:"space-y-2",children:[a.map((a,e)=>(0,b.jsxs)("div",{className:"flex items-end gap-2",children:[(0,b.jsx)(aV.Input,{label:0===e?"الكلمة":void 0,value:a.from,onChange:a=>c(b=>b.map((b,c)=>c===e?{...b,from:a.target.value}:b))}),(0,b.jsx)("span",{className:"pb-2.5 text-[var(--sys-muted-foreground)]",children:"↔"}),(0,b.jsx)(aV.Input,{label:0===e?"وتعني أيضاً":void 0,value:a.to,onChange:a=>c(b=>b.map((b,c)=>c===e?{...b,to:a.target.value}:b))}),(0,b.jsx)(k.Button,{variant:"secondary",size:"sm","aria-label":`حذف الزوج ${e+1}`,onClick:()=>c(a=>a.filter((a,b)=>b!==e)),children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]},e)),0===a.length&&(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا كلمات بعد."})]}),(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",disabled:a.length>=h,onClick:()=>c(a=>[...a,{from:"",to:""}]),children:[(0,b.jsx)(d.RiAddLine,{className:"h-4 w-4"})," أضف زوجاً"]})]}),(0,b.jsxs)("section",{className:`${bA} space-y-4`,children:[(0,b.jsxs)("div",{children:[(0,b.jsx)("h2",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"خصائص كل فئة"}),(0,b.jsx)("p",{className:"mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:"الأسئلة التي يُوصَف بها كل صنف — تُجاب على صفحة المنتج، وتصير فلاتر في المتجر."})]}),0===e.length&&(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا فئات بعد — أسنِد فئةً إلى منتج وستظهر هنا."}),e.map(a=>(0,b.jsxs)("div",{className:"space-y-3 rounded-lg border border-[var(--sys-border)] p-3",children:[(0,b.jsxs)("div",{className:"flex items-center justify-between",children:[(0,b.jsx)("h3",{className:"text-sm font-bold text-[var(--sys-heading)]",children:a.name}),(0,b.jsxs)(k.Button,{variant:"secondary",size:"sm",disabled:a.fields.length>=j,onClick:()=>f(b=>b.map(b=>b.id===a.id?{...b,fields:[...b.fields,{key:`field_${b.fields.length+1}`,label:"",kind:"select",options:[],unit:""}]}:b)),children:[(0,b.jsx)(d.RiAddLine,{className:"h-4 w-4"})," أضف حقلاً"]})]}),0===a.fields.length&&(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لا حقول لهذه الفئة."}),a.fields.map((c,e)=>(0,b.jsxs)("div",{className:"grid gap-2 md:grid-cols-[1fr_1fr_2fr_auto]",children:[(0,b.jsx)(aV.Input,{label:"الاسم الظاهر",value:c.label,onChange:b=>x(a.id,e,{label:b.target.value})}),(0,b.jsx)(aV.Select,{label:"النوع",value:c.kind,onChange:b=>x(a.id,e,{kind:b.target.value}),children:bz.FIELD_KINDS.map(a=>(0,b.jsx)("option",{value:a,children:bB[a]},a))}),"number"===c.kind?(0,b.jsx)(aV.Input,{label:"الوحدة",placeholder:"مل · غم · سم",value:c.unit,onChange:b=>x(a.id,e,{unit:b.target.value})}):"text"===c.kind?(0,b.jsx)("p",{className:"self-end pb-2.5 text-xs text-[var(--sys-muted-foreground)]",children:"نصّ حرّ — لا خيارات، ولا يُصفّى به."}):(0,b.jsx)(aV.Input,{label:"الخيارات، مفصولة بفاصلة",value:c.options.join("، "),onChange:b=>x(a.id,e,{options:b.target.value.split(/[،,]/).map(a=>a.trim()).filter(Boolean)})}),(0,b.jsx)(k.Button,{variant:"secondary",size:"sm","aria-label":`حذف حقل ${c.label||e+1}`,onClick:()=>f(b=>b.map(b=>b.id===a.id?{...b,fields:b.fields.filter((a,b)=>b!==e)}:b)),children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]},e))]},a.id))]})]})}function bD(){let[a,c]=(0,g.useState)([]),[e,f]=(0,g.useState)("ar"),[h,i]=(0,g.useState)("ar"),[j,m]=(0,g.useState)("rtl"),[p,q]=(0,g.useState)(!0),[r,s]=(0,g.useState)(!1),[t,u]=(0,g.useState)(null),v=(0,g.useCallback)(async()=>{q(!0);try{let a=await (0,n.apiJson)("/api/store/language");c(a.available),f(a.language),i(a.language),m(a.dir)}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{q(!1)}},[]);async function w(){s(!0),u(null);try{let a=await (0,n.apiJson)("/api/store/language",{method:"PUT",body:JSON.stringify({language:e})});i(a.language),m(a.dir),u({ok:!0,text:"تم الحفظ — صفحات المتجر تُعرض بهذه اللغة واتجاهها"})}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{s(!1)}}if((0,o.useLiveRefresh)(v),p)return(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let x=a.find(a=>a.code===e);return(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"اللغة",line:"اللغة التي تُكتب بها صفحات متجرك، والاتجاه الذي تُقرأ به.",note:t&&(0,b.jsxs)("span",{className:`text-xs ${t.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[t.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),t.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:r||e===h,onClick:()=>void w(),children:[r&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," حفظ اللغة"]}),secondary:e!==h?(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",onClick:()=>f(h),children:"تراجع"}):null,help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{className:"font-bold text-[var(--sys-foreground)]",children:"لغات إضافية — غير متاحة بعد، وهذا ما تحتاجه"}),(0,b.jsx)("p",{children:"لغة ثانية ليست خانة تُضاف: تعني نسخة ثانية من كل نصّ يراه الزبون — اسم كل منتج ووصفه، كلمات كل قسم في الصفحات، الصفحات الثابتة الخمس، ونصوص الدفع والتأكيد. تحتاج مخزن ترجمة لكل حقل، ومحرّراً بجانب كل حقل، وقاعدة لما تفعله الصفحة حين تنقص ترجمة."}),(0,b.jsx)("p",{children:"لم نضع لك زرّاً يضيف «English» بينما يبقى المتجر يجيب بالعربية — كنت ستكتشف ذلك من زبون. حين تقرّر أنّك تحتاجها فعلاً، هي مشروع مستقل وليست حقلاً في هذه الشاشة."})]})}),(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4",children:[(0,b.jsx)("p",{className:"mb-3 text-sm font-bold text-[var(--sys-heading)]",children:"اللغة الافتراضية"}),(0,b.jsx)("div",{className:"grid gap-2 sm:grid-cols-2 lg:grid-cols-3",children:a.map(a=>(0,b.jsxs)("button",{type:"button",onClick:()=>f(a.code),className:`flex items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-start transition ${e===a.code?"border-[var(--sys-primary)] bg-[var(--sys-primary)]/5":"border-[var(--sys-border)] hover:border-[var(--sys-primary)]/40"}`,children:[(0,b.jsx)("span",{className:"text-sm font-medium text-[var(--sys-heading)]",dir:a.dir,children:a.label}),(0,b.jsx)("span",{className:"rounded-full bg-[var(--sys-surface-strong)] px-2 py-0.5 text-xs font-semibold text-[var(--sys-muted-foreground)]",children:"rtl"===a.dir?"من اليمين":"من اليسار"})]},a.code))}),(0,b.jsxs)("p",{className:"mt-3 text-xs text-[var(--sys-muted-foreground)]",children:["الاتجاه يتبع اللغة: «",x?.label,"» تُقرأ"," ",(0,b.jsx)("strong",{children:x?.dir==="rtl"?"من اليمين إلى اليسار":"من اليسار إلى اليمين"}),". لا يُضبط منفصلاً حتى لا يتناقض الاثنان."]}),(0,b.jsxs)("p",{className:"mt-3 text-xs text-[var(--sys-muted)]",children:["المحفوظ حالياً: ",a.find(a=>a.code===h)?.label," (","rtl"===j?"RTL":"LTR",")"]})]})]})}let bE="rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-4";function bF({label:a,value:c}){let[e,f]=(0,g.useState)(!1);return(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsx)("p",{className:"mb-1 text-xs font-medium text-[var(--sys-muted-foreground)]",children:a}),(0,b.jsxs)("div",{className:"flex items-center gap-1",children:[(0,b.jsx)("code",{dir:"ltr",className:"min-w-0 flex-1 truncate rounded-md border border-[var(--sys-border)] bg-[var(--sys-surface)] px-2 py-1.5 text-xs text-[var(--sys-heading)]",title:c,children:c}),(0,b.jsx)("button",{type:"button",onClick:()=>{navigator.clipboard?.writeText(c).then(()=>{f(!0),setTimeout(()=>f(!1),1500)})},className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 shrink-0 rounded-md border border-[var(--sys-border)] p-1.5 text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]","aria-label":`انسخ ${a}`,children:e?(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):(0,b.jsx)(d.RiFileCopyLine,{className:"h-4 w-4"})})]})]})}function bG(){let a=(0,h.useConfirm)(),[c,e]=(0,g.useState)(null),[i,m]=(0,g.useState)(""),[p,q]=(0,g.useState)(!0),[r,s]=(0,g.useState)(!1),[t,u]=(0,g.useState)(null),v=(0,g.useCallback)(async()=>{q(!0);try{let a=await (0,n.apiJson)("/api/store/domain");e(a),m(a.domain??"")}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{q(!1)}},[]);async function w(a,b){s(!0),u(null);try{let c=await a();e(c),m(c.domain??""),b&&u({ok:!0,text:b})}catch(a){u({ok:!1,text:a instanceof Error?a.message:"تعذّر التنفيذ"})}finally{s(!1)}}async function x(){await a({title:"فصل النطاق؟",body:"سيعود متجرك إلى عنوانه الداخلي فقط، وكل من يفتح النطاق لن يجد شيئاً حتى تعيد ربطه.",tone:"danger",confirmLabel:"افصله"})&&await w(()=>(0,n.apiJson)("/api/store/domain",{method:"PUT",body:JSON.stringify({domain:""})}))}if((0,o.useLiveRefresh)(v),p||!c)return(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let y=c.lastCheck,z=!!c.verifiedAt,A=(0,j.publicAddress)("",{kind:"store",slug:c.slug,domain:c.domain,domainVerifiedAt:c.verifiedAt});return(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"الدومين",line:`عنوان المتجر الذي يراه الزبون. عنوانه الداخلي ${c.publicPath} يبقى يعمل دائماً.`,note:t&&(0,b.jsxs)("span",{className:`text-xs ${t.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[t.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),t.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:r||i.trim()===(c.domain??""),onClick:()=>void w(()=>(0,n.apiJson)("/api/store/domain",{method:"PUT",body:JSON.stringify({domain:i.trim()})}),"تم ربط النطاق — أضف السجلّين ثم اضغط «تحقّق الآن»"),children:[r&&(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," اربط النطاق"]}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"الشراء من هنا غير متاح: يحتاج حساباً ومفتاحاً عند مُسجِّل نطاقات، وهذا ما لم يُربط بالنظام بعد. اشترِ النطاق من أي مُسجِّل، ثم اربطه هنا — الخطوات واحدة أيًّا كان."}),(0,b.jsx)("p",{children:"النطاق لا يصبح عنوان متجرك حتى يَنجح فحص DNS حقيقي. قبل ذلك يُعرض العنوان الداخلي، لأنّ رابطاً قد لا يُفتح أسوأُ من لا رابط."}),(0,b.jsx)("p",{children:"السجلّات تُضاف في لوحة إدارة النطاق عند مُسجِّلك — أيّ سجلِّ توجيهٍ يقبله لهذا النطاق — وانتشارها قد يستغرق من دقائق إلى ساعات. لا نعرض تعليمات مُسجِّلٍ بعينه: القيم واحدة، ومكان إدخالها يختلف من لوحة إلى أخرى."})]})}),(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("div",{className:bE,children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"النطاق"}),(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)(aV.Input,{className:"max-w-[320px]",dir:"ltr",placeholder:"shop.example.com",maxLength:253,value:i,onChange:a=>m(a.target.value)}),c.domain&&(0,b.jsx)("button",{type:"button",disabled:r,onClick:()=>void x(),className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10 disabled:opacity-40","aria-label":"افصل النطاق",title:"افصل النطاق",children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]})]}),!c.storefrontEnabled&&(0,b.jsx)("p",{className:"mt-2 text-xs text-[var(--sys-warning)]",children:"واجهة هذا المتجر مطفأة — النطاق لن يعرض شيئاً حتى تُشغّلها من «البلدان والمتاجر»."})]}),(0,b.jsxs)("div",{className:bE,children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"عنوان متجرك الآن"}),(0,b.jsx)("div",{className:"mt-2",children:(0,b.jsx)(bF,{label:"DOMAIN"===A.source?"نطاقك":"العنوان الداخلي",value:A.url})}),A.pending&&(0,b.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-warning)]",children:A.pending.reason}),"DOMAIN"===A.source&&(0,b.jsxs)("p",{className:"mt-2 text-xs text-[var(--sys-muted-foreground)]",dir:"ltr",children:[c.publicPath,(0,b.jsx)("span",{dir:"rtl",children:" — العنوان الداخلي يبقى يعمل أيضاً"})]})]}),c.domain&&(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("div",{className:bE,children:[(0,b.jsxs)("div",{className:"mb-3 flex flex-wrap items-center justify-between gap-2",children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"حالة التحقّق"}),(0,b.jsxs)(k.Button,{size:"sm",variant:"secondary",disabled:r,onClick:()=>void w(()=>(0,n.apiJson)("/api/store/domain",{method:"POST"})),children:[r?(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,b.jsx)(d.RiRefreshLine,{className:"h-4 w-4"}),"تحقّق الآن"]})]}),y?(0,b.jsxs)("div",{className:"space-y-2",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsx)("span",{className:`rounded-full px-2.5 py-0.5 text-xs font-bold ${z?"bg-[var(--sys-success)]/10 text-[var(--sys-success)]":"FAILED"===y.status?"bg-[var(--sys-destructive)]/10 text-[var(--sys-destructive)]":"bg-[var(--sys-warning)]/15 text-[var(--sys-warning)]"}`,children:z?"متحقَّق":"FAILED"===y.status?"فشل":"بانتظار"}),(0,b.jsxs)("span",{className:"text-xs text-[var(--sys-muted-foreground)]",children:["آخر فحص: ",(0,f.arDateTime)(y.checkedAt)]})]}),(0,b.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-foreground)]",children:y.detail}),(0,b.jsxs)("ul",{className:"space-y-1 text-xs",children:[(0,b.jsxs)("li",{className:`flex items-center gap-1.5 ${y.ownership?"text-[var(--sys-success)]":"text-[var(--sys-muted-foreground)]"}`,children:[y.ownership?(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}):(0,b.jsx)(d.RiCheckboxBlankCircleLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}),"ملكية النطاق (سجل TXT)"]}),(0,b.jsxs)("li",{className:`flex items-center gap-1.5 ${y.routing?"text-[var(--sys-success)]":"text-[var(--sys-muted-foreground)]"}`,children:[y.routing?(0,b.jsx)(d.RiCheckLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}):(0,b.jsx)(d.RiCheckboxBlankCircleLine,{className:"h-4 w-4 shrink-0","aria-hidden":!0}),"توجيه النطاق إلينا (سجل ",c.target?.kind??"A/CNAME",")"]}),(0,b.jsxs)("li",{className:"flex items-center gap-1.5 text-[var(--sys-muted-foreground)]",children:["VALID"===y.ssl?(0,b.jsx)(d.RiShieldCheckLine,{className:"h-4 w-4 text-[var(--sys-success)]"}):"INVALID"===y.ssl?(0,b.jsx)(d.RiShieldFlashLine,{className:"h-4 w-4 text-[var(--sys-destructive)]"}):(0,b.jsx)(d.RiShieldKeyholeLine,{className:"h-4 w-4 text-[var(--sys-muted)]"}),"شهادة SSL:"," ","VALID"===y.ssl?"صالحة":"INVALID"===y.ssl?"غير صالحة":"غير معروفة",y.sslDetail&&(0,b.jsxs)("span",{className:"text-[var(--sys-muted)]",children:[" — ",y.sslDetail]})]})]})]}):(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted-foreground)]",children:"لم يُجرَ فحص بعد. أضف السجلّين أدناه ثم اضغط «تحقّق الآن»."})]}),(0,b.jsxs)("div",{className:bE,children:[(0,b.jsx)("p",{className:"text-sm font-bold text-[var(--sys-heading)]",children:"السجلّات المطلوبة"}),(0,b.jsxs)("p",{className:"mb-3 mt-1 text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:["أضف سجل TXT ",(0,b.jsx)("strong",{children:"وواحداً"})," من سجلّي التوجيه، ثم اضغط «تحقّق الآن»."]}),0!==c.records.length&&c.target?(0,b.jsx)("div",{className:"space-y-3",children:c.records.map((a,c)=>(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] p-2.5",children:[(0,b.jsxs)("div",{className:"grid gap-2 sm:grid-cols-4",children:[(0,b.jsx)(bF,{label:"النوع",value:a.type}),(0,b.jsx)(bF,{label:"الاسم",value:a.name}),(0,b.jsx)(bF,{label:"القيمة",value:a.value}),(0,b.jsx)(bF,{label:"TTL",value:a.ttl})]}),a.note&&(0,b.jsx)("p",{className:"mt-1.5 text-xs text-[var(--sys-muted)]",children:a.note})]},c))}):(0,b.jsxs)("p",{className:"rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3 text-xs leading-relaxed text-[var(--sys-warning)]",children:["لم يُضبط عنوان التطبيق على الخادم (",(0,b.jsx)("code",{dir:"ltr",children:"APP_DOMAIN"})," أو"," ",(0,b.jsx)("code",{dir:"ltr",children:"APP_PUBLIC_IP"}),")، فلا قيمةَ توجيهٍ نعطيكها — ولن نخترع واحدة."]})]})]})]})]})}var bH=a.i(404269),bI=a.i(570110);function bJ(){let a=(0,h.useConfirm)(),[c,e]=(0,g.useState)([]),[f,i]=(0,g.useState)(null),[j,m]=(0,g.useState)(!0),[p,q]=(0,g.useState)(!1),[r,s]=(0,g.useState)(null),t=(0,g.useCallback)(async()=>{m(!0);try{let a=await (0,n.apiJson)("/api/store/redirects");e(a.redirects)}catch(a){s({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}finally{m(!1)}},[]);async function u(a,b){q(!0),s(null);try{await a(),b&&s({ok:!0,text:b}),await t()}catch(a){s({ok:!1,text:a instanceof Error?a.message:"تعذّر التنفيذ"})}finally{q(!1)}}async function v(b){await a({title:b.suggested?"تجاهل هذا الاقتراح؟":`حذف التحويل من ${b.from}؟`,body:b.suggested?"العنوان القديم سيبقى يعطي «غير موجود» لكل من يفتحه — وهذا هو المطلوب إن كنت غيّرت الرابط لتهرب من حملة.":"كل من يفتح العنوان القديم سيحصل على «غير موجود» بدل أن يُحوَّل.",tone:"danger",confirmLabel:b.suggested?"تجاهل":"احذف"})&&await u(()=>(0,n.apiJson)(`/api/store/redirects/${b.id}`,{method:"DELETE"}))}if((0,o.useLiveRefresh)(t),j)return(0,b.jsxs)("div",{className:"flex items-center gap-2 p-6 text-sm text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiLoader4Line,{className:"h-4 w-4 animate-spin"})," جارٍ التحميل…"]});let w=c.filter(a=>a.suggested),x=c.filter(a=>!a.suggested);return(0,b.jsxs)("div",{className:"space-y-4 pt-4",dir:"rtl",children:[(0,b.jsx)(l,{title:"المسارات",line:"عنوان قديم ما زال يأتيك منه زوّار — إلى أين تُرسلهم.",note:r&&(0,b.jsxs)("span",{className:`text-xs ${r.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:[r.ok&&(0,b.jsx)(d.RiCheckLine,{className:"mb-0.5 ml-1 inline h-4 w-4"}),r.text]}),primary:(0,b.jsxs)(k.Button,{size:"sm",disabled:p||!!f,onClick:()=>i({from:"/lp/",to:"/lp/",kind:302}),children:[(0,b.jsx)(d.RiAddCircleLine,{className:"h-4 w-4"})," تحويل جديد"]}),help:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)("p",{children:"302 مؤقّت ويمكن الرجوع عنه في أي وقت. 301 دائم، وتحفظه المتصفحات ومحرّكات البحث مدّة طويلة — فالخطأ فيه يصعب التراجع عنه على الأجهزة التي حفظته. ابدأ بـ302 إن لم تكن واثقاً."}),(0,b.jsx)("p",{children:"الاقتراحات تأتي وحدها حين تغيّر رابط صفحة: الإعلان ما زال يشير إلى القديم، وكل نقرة عليه مدفوعة سلفاً."})]})}),w.length>0&&(0,b.jsxs)("section",{className:"space-y-2 rounded-lg border border-[var(--sys-warning)]/40 bg-[var(--sys-warning)]/10 p-3",children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-xs font-bold text-[var(--sys-warning)]",children:[(0,b.jsx)(d.RiSparkling2Line,{className:"h-4 w-4"}),1===w.length?"اقتراح ينتظر قرارك":`${w.length} اقتراحات تنتظر قرارك`]}),(0,b.jsx)("p",{className:"text-xs leading-relaxed text-[var(--sys-warning)]",children:"كل نقرة على العنوان القديم مدفوعة سلفاً وتصل الآن إلى «غير موجود»."}),w.map(a=>(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2 rounded-lg bg-[var(--sys-card)] p-2.5",children:[(0,b.jsx)("code",{className:"text-xs text-[var(--sys-muted-foreground)]",dir:"ltr",children:a.from}),(0,b.jsx)("span",{className:"text-[var(--sys-muted)]",children:"←"}),(0,b.jsx)("code",{className:"text-xs font-semibold text-[var(--sys-heading)]",dir:"ltr",children:a.to}),(0,b.jsxs)("div",{className:"ms-auto flex items-center gap-1.5",children:[(0,b.jsx)(k.Button,{size:"sm",disabled:p,onClick:()=>{u(()=>(0,n.apiJson)(`/api/store/redirects/${a.id}`,{method:"PATCH",body:JSON.stringify({accept:!0})}),"صار التحويل يعمل")},children:"حوّلها"}),(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",disabled:p,onClick:()=>void v(a),children:"تجاهل"})]})]},a.id))]}),f&&(0,b.jsxs)("div",{className:"rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] p-3",children:[(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-3",children:[(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"من (المسار القديم)"}),(0,b.jsx)(aV.Input,{dir:"ltr",maxLength:200,value:f.from,onChange:a=>i({...f,from:a.target.value})})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"إلى"}),(0,b.jsx)(aV.Input,{dir:"ltr",maxLength:300,value:f.to,onChange:a=>i({...f,to:a.target.value})})]}),(0,b.jsxs)("label",{className:"block",children:[(0,b.jsx)("span",{className:"mb-1.5 block text-xs font-medium text-[var(--sys-heading)]",children:"النوع"}),(0,b.jsxs)(aV.Select,{value:String(f.kind),onChange:a=>i({...f,kind:301===Number(a.target.value)?301:302}),children:[(0,b.jsx)("option",{value:"302",children:"302 — مؤقّت"}),(0,b.jsx)("option",{value:"301",children:"301 — دائم"})]})]})]}),(0,b.jsx)("p",{className:"mt-2 text-xs leading-relaxed text-[var(--sys-muted)]",children:"302 مؤقّت ويُرجَع عنه في أي وقت. 301 دائم وتحفظه المتصفحات طويلاً."}),(0,b.jsxs)("div",{className:"mt-2 flex items-center justify-end gap-2",children:[(0,b.jsx)(k.Button,{variant:"secondary",size:"sm",onClick:()=>i(null),children:"إلغاء"}),(0,b.jsx)(k.Button,{size:"sm",disabled:p,onClick:()=>void(f&&u(async()=>{await (0,n.apiJson)("/api/store/redirects",{method:"POST",body:JSON.stringify(f)}),i(null)},"أُضيف التحويل")),children:"أضف"})]})]}),(0,b.jsx)("div",{className:"overflow-hidden rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)]",children:(0,b.jsx)(bH.Rows,{rows:x,keyOf:a=>a.id,columns:[{key:"c0",label:"من",primary:!0,render:a=>(0,b.jsx)(b.Fragment,{children:(0,b.jsx)("code",{className:"text-xs",children:a.from})})},{key:"c1",label:"إلى",primary:!0,render:a=>(0,b.jsx)(b.Fragment,{children:(0,b.jsx)("code",{className:"text-xs",children:a.to})})},{key:"c2",label:"النوع",align:"end",render:a=>a.kind},{key:"c3",label:"الزيارات",align:"end",render:a=>a.hits.toLocaleString("ar-u-nu-latn")},{key:"c4",label:"الحالة",render:a=>(0,b.jsx)(b.Fragment,{children:(0,b.jsx)("span",{className:`rounded-full px-2 py-0.5 text-xs font-semibold ${a.isActive?"bg-[var(--sys-success)]/10 text-[var(--sys-success)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:a.isActive?"يعمل":"موقوف"})})},{key:"c5",label:"إجراءات",render:a=>(0,b.jsx)(b.Fragment,{children:(0,b.jsxs)("div",{className:"flex items-center gap-1",children:[(0,b.jsx)("button",{type:"button",disabled:p,onClick:()=>{u(()=>(0,n.apiJson)(`/api/store/redirects/${a.id}`,{method:"PATCH",body:JSON.stringify({isActive:!a.isActive})}))},title:a.isActive?"أوقفه":"شغّله",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-foreground)] hover:bg-[var(--sys-surface-strong)] disabled:opacity-40",children:(0,b.jsx)(d.RiShutDownLine,{className:"h-4 w-4"})}),(0,b.jsx)("button",{type:"button",disabled:p,onClick:()=>void v(a),"aria-label":"حذف",title:"حذف",className:"min-h-11 min-w-11 md:min-h-0 md:min-w-0 rounded-lg p-1.5 text-[var(--sys-destructive)] hover:bg-[var(--sys-destructive)]/10 disabled:opacity-40",children:(0,b.jsx)(d.RiDeleteBinLine,{className:"h-4 w-4"})})]})})}],empty:(0,b.jsx)(bI.EmptyState,{title:"لا مساراتٍ مُحوَّلة",why:"التحويل يُبقي رابطاً قديماً يعمل بعد تغيير المسار. أضِف واحداً حين تُغيّر عنوان صفحة."})})}),(0,b.jsx)("p",{className:"text-xs text-[var(--sys-muted)]",children:"عدد الزيارات تقديري: يُحتسب بعد إرسال الزائر، فلا ينتظر أحد على عدّاد."})]})}let bK={"front/home":()=>(0,b.jsx)(y,{}),"front/look":()=>(0,b.jsx)(bc,{}),"content/pages":()=>(0,b.jsx)(bo,{}),"content/reviews":()=>(0,b.jsx)(bs,{}),"content/menus":()=>(0,b.jsx)(by,{}),"content/search":()=>(0,b.jsx)(bC,{}),"content/languages":()=>(0,b.jsx)(bD,{}),"address/domain":()=>(0,b.jsx)(bG,{}),"address/routes":()=>(0,b.jsx)(bJ,{})};a.s(["StoreAdminScreen",0,function({tab:a,section:f,allowed:g}){if(!a||!f)return(0,b.jsx)("div",{className:"p-4 sm:p-6",children:(0,b.jsx)(q,{})});let h=e.STORE_TABS.find(b=>b.key===a),i=g.find(b=>b.tab===a),j=h.sections.filter(a=>i?.sections.includes(a.key)),k=bK[`${a}/${f}`];return(0,b.jsxs)("div",{dir:"rtl",children:[(0,b.jsx)("nav",{className:"flex items-center gap-1 px-4 pt-3 text-xs text-[var(--sys-muted-foreground)] sm:px-6",children:(0,b.jsxs)(c.default,{href:"/store",className:"tap-safe inline-flex min-h-11 items-center gap-1 font-semibold text-[var(--sys-primary)] hover:underline md:min-h-0",children:[(0,b.jsx)(d.RiArrowRightSLine,{className:"h-4 w-4 icon-mirror"}),"كل المتاجر"]})}),(0,b.jsx)("div",{role:"tablist","aria-label":"إدارة المتجر",className:"flex gap-1 overflow-x-auto border-b border-[var(--sys-border)] px-4 sm:px-6",children:e.STORE_TABS.filter(a=>g.some(b=>b.tab===a.key)).map(d=>{let f=d.key===a;return(0,b.jsx)(c.default,{href:(0,e.storeTabHref)(d.key),role:"tab","aria-selected":f,className:`-mb-px shrink-0 whitespace-nowrap border-b-2 px-3 py-3 text-sm transition-colors ${f?"border-[var(--sys-primary)] font-semibold text-[var(--sys-primary)]":"border-transparent text-[var(--sys-muted-foreground)] hover:text-[var(--sys-heading)]"}`,children:d.label},d.key)})}),j.length>1&&(0,b.jsx)("div",{className:"flex flex-wrap gap-1.5 px-4 pt-3 sm:px-6",children:j.map(d=>{let g=d.key===f;return(0,b.jsx)(c.default,{href:(0,e.storeTabHref)(a,d.key),"aria-current":g?"page":void 0,className:`tap-safe inline-flex min-h-11 items-center rounded-full px-3 text-xs font-bold md:min-h-0 md:py-1.5 ${g?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"border border-[var(--sys-border)] text-[var(--sys-muted-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]"}`,children:d.label},d.key)})}),(0,b.jsx)("div",{className:"min-w-0",children:k?k():null})]})}],451421)}];

//# sourceMappingURL=src_components_store-admin_StoreAdminScreen_tsx_13b0z8t._.js.map
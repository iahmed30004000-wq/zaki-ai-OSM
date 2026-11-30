(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,90317,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0});var n={bindSnapshot:function(){return d},createAsyncLocalStorage:function(){return l},createSnapshot:function(){return u}};for(var a in n)Object.defineProperty(r,a,{enumerable:!0,get:n[a]});let s=Object.defineProperty(Error("Invariant: AsyncLocalStorage accessed in runtime where it is not available"),"__NEXT_ERROR_CODE",{value:"E504",enumerable:!1,configurable:!0});class o{disable(){throw s}getStore(){}run(){throw s}exit(){throw s}enterWith(){throw s}static bind(e){return e}}let i="u">typeof globalThis&&globalThis.AsyncLocalStorage;function l(){return i?new i:new o}function d(e){return i?i.bind(e):o.bind(e)}function u(){return i?i.snapshot():function(e,...t){return e(...t)}}},242344,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"workAsyncStorageInstance",{enumerable:!0,get:function(){return n}});let n=(0,e.r(90317).createAsyncLocalStorage)()},563599,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"workAsyncStorage",{enumerable:!0,get:function(){return n.workAsyncStorageInstance}});let n=e.r(242344)},309885,(e,t,r)=>{"use strict";function n(e){return e.split("/").map(e=>encodeURIComponent(e)).join("/")}Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"encodeURIPath",{enumerable:!0,get:function(){return n}})},667585,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"BailoutToCSR",{enumerable:!0,get:function(){return a}});let n=e.r(132061);function a({reason:e,children:t}){if("u"<typeof window)throw Object.defineProperty(new n.BailoutToCSRError(e),"__NEXT_ERROR_CODE",{value:"E394",enumerable:!1,configurable:!0});return t}},652157,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"PreloadChunks",{enumerable:!0,get:function(){return l}});let n=e.r(843476),a=e.r(174080),s=e.r(563599),o=e.r(309885),i=e.r(543369);function l({moduleIds:e}){if("u">typeof window)return null;let t=s.workAsyncStorage.getStore();if(void 0===t)return null;let r=[];if(t.reactLoadableManifest&&e){let n=t.reactLoadableManifest;for(let t of e){if(!n[t])continue;let e=n[t].files;r.push(...e)}}if(0===r.length)return null;let d=(0,i.getAssetTokenQuery)();return(0,n.jsx)(n.Fragment,{children:r.map(e=>{let r=`${t.assetPrefix}/_next/${(0,o.encodeURIPath)(e)}${d}`;return e.endsWith(".css")?(0,n.jsx)("link",{precedence:"dynamic",href:r,rel:"stylesheet",as:"style",nonce:t.nonce},e):((0,a.preload)(r,{as:"script",fetchPriority:"low",nonce:t.nonce}),null)})})}},869093,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"default",{enumerable:!0,get:function(){return d}});let n=e.r(843476),a=e.r(271645),s=e.r(667585),o=e.r(652157);function i(e){return{default:e&&"default"in e?e.default:e}}let l={loader:()=>Promise.resolve(i(()=>null)),loading:null,ssr:!0},d=function(e){let t={...l,...e},r=(0,a.lazy)(()=>t.loader().then(i)),d=t.loading;function u(e){let i=d?(0,n.jsx)(d,{isLoading:!0,pastDelay:!0,error:null}):null,l=!t.ssr||!!t.loading,u=l?a.Suspense:a.Fragment,c=t.ssr?(0,n.jsxs)(n.Fragment,{children:["u"<typeof window?(0,n.jsx)(o.PreloadChunks,{moduleIds:t.modules}):null,(0,n.jsx)(r,{...e})]}):(0,n.jsx)(s.BailoutToCSR,{reason:"next/dynamic",children:(0,n.jsx)(r,{...e})});return(0,n.jsx)(u,{...l?{fallback:i}:{},children:c})}return u.displayName="LoadableComponent",u}},770703,(e,t,r)=>{"use strict";Object.defineProperty(r,"__esModule",{value:!0}),Object.defineProperty(r,"default",{enumerable:!0,get:function(){return a}});let n=e.r(555682)._(e.r(869093));function a(e,t){let r={};"function"==typeof e&&(r.loader=e);let a={...r,...t};return(0,n.default)({...a,modules:a.loadableGenerated?.modules})}("function"==typeof r.default||"object"==typeof r.default&&null!==r.default)&&void 0===r.default.__esModule&&(Object.defineProperty(r.default,"__esModule",{value:!0}),Object.assign(r.default,r),t.exports=r.default)},559149,e=>{"use strict";var t=e.i(843476),r=e.i(271645),n=e.i(421739);let a="salesflow.labelSize",s=n.LABEL_SIZES[0].key,o={key:s,custom:{width:100,height:150}};function i(e,t){let r=Number(e);return!Number.isFinite(r)||r<=0?t:Math.min(300,Math.max(40,Math.round(r)))}function l(e){return{width:i(e.width,o.custom.width),height:i(e.height,o.custom.height)}}function d(){try{let e=localStorage.getItem(a);if(!e)return o;let t=JSON.parse(e);return{key:"string"==typeof t.key?t.key:s,custom:l({width:Number(t.custom?.width),height:Number(t.custom?.height)})}}catch{return o}}let u=new Set,c=null;function h(){return null===c&&(c=d()),c}function f(e){for(let t of(c=e,u))t()}function m(e){u.add(e);let t=e=>{e.key===a&&f(d())};return window.addEventListener("storage",t),()=>{u.delete(e),window.removeEventListener("storage",t)}}let p=()=>o;function b(){let e,t=(0,r.useSyncExternalStore)(m,h,p),s=(0,r.useCallback)(e=>{try{localStorage.setItem(a,JSON.stringify(e))}catch{}f(e)},[]),o=(e=n.LABEL_SIZES.find(e=>e.key===t.key))?{width:e.width,height:e.height,sheetWidth:e.sheet?.width,sheetHeight:e.sheet?.height}:l(t.custom);return{stored:t,dims:o,label:n.LABEL_SIZES.find(e=>e.key===t.key)?.label??`${o.width}\xd7${o.height} مم`,setKey:e=>s({...t,key:e}),setCustom:e=>s({...t,custom:e})}}let x="w-full h-11 md:h-10 px-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] text-xs text-[var(--sys-foreground)] focus:outline-none focus:border-[var(--sys-primary)]";function g(){let{dims:e,label:r}=b(),n=e.sheetWidth??e.width,a=e.sheetHeight??e.height,s=Math.max(1,Math.floor(n/e.width)),o=Math.max(1,Math.floor(a/e.height));return(0,t.jsxs)("figure",{className:"mt-2 flex items-center gap-3",children:[(0,t.jsx)("div",{className:"shrink-0 border border-[var(--sys-border-strong)] bg-[var(--sys-card)]",style:{width:`${.35*n}mm`,height:`${.35*a}mm`},children:(0,t.jsx)("div",{className:"grid h-full w-full",style:{gridTemplateColumns:`repeat(${s}, 1fr)`,gridTemplateRows:`repeat(${o}, 1fr)`},children:Array.from({length:s*o},(e,r)=>(0,t.jsx)("span",{className:"border border-dashed border-[var(--sys-primary)]/40"},r))})}),(0,t.jsxs)("figcaption",{className:"text-xs leading-relaxed text-[var(--sys-muted-foreground)]",children:[r,(0,t.jsxs)("span",{className:"block",dir:"ltr","data-testid":"preview-mm",children:[e.width,"×",e.height," mm"]}),s*o>1&&(0,t.jsxs)("span",{className:"block",children:[s*o," لكل ورقة"]})]})]})}e.s(["LabelSizePicker",0,function({compact:e,className:a}){let{stored:s,dims:o,setKey:i,setCustom:d}=b(),u=(0,r.useId)(),c=(0,r.useId)(),h=()=>d(l(s.custom)),f=e=>({type:"number",inputMode:"numeric",min:40,max:300,step:1,value:s.custom[e],onChange:t=>d({...s.custom,[e]:Number(t.target.value)}),onBlur:h}),m="custom"===s.key&&o.width<60?(0,t.jsxs)("p",{className:"text-xs text-[var(--sys-warning)] mt-1",children:["عرض أقل من ",60," مم — الباركود ممكن ما يقرأه الماسح."]}):null,p=(0,t.jsxs)("select",{value:s.key,onChange:e=>i(e.target.value),title:"مقاس البوليصة — يُحفظ على هذا الجهاز","aria-label":"مقاس البوليصة",className:e?`${x} w-auto max-w-[13rem]`:x,children:[n.LABEL_SIZES.map(e=>(0,t.jsx)("option",{value:e.key,children:e.label},e.key)),(0,t.jsx)("option",{value:"custom",children:"مقاس مخصص"})]});return e?(0,t.jsxs)("div",{className:a,children:[p,"custom"===s.key&&(0,t.jsxs)("span",{className:"ms-2 inline-flex items-center gap-1",dir:"ltr",children:[(0,t.jsx)("label",{htmlFor:u,className:"text-xs text-[var(--sys-muted)]",children:"العرض (مم)"}),(0,t.jsx)("input",{...f("width"),id:u,className:`${x} w-16`}),(0,t.jsx)("span",{className:"text-xs text-[var(--sys-muted)]",children:"×"}),(0,t.jsx)("label",{htmlFor:c,className:"text-xs text-[var(--sys-muted)]",children:"الطول (مم)"}),(0,t.jsx)("input",{...f("height"),id:c,className:`${x} w-16`})]}),m]}):(0,t.jsxs)("div",{className:a,children:[(0,t.jsx)("label",{className:"block text-xs text-[var(--sys-muted-foreground)] mb-1",children:"مقاس البوليصة"}),p,"custom"===s.key&&(0,t.jsxs)("div",{className:"grid grid-cols-2 gap-2 mt-2",dir:"ltr",children:[(0,t.jsxs)("div",{children:[(0,t.jsx)("label",{htmlFor:u,className:"block text-xs text-[var(--sys-muted-foreground)] mb-1",children:"العرض (مم)"}),(0,t.jsx)("input",{...f("width"),id:u,className:x})]}),(0,t.jsxs)("div",{children:[(0,t.jsx)("label",{htmlFor:c,className:"block text-xs text-[var(--sys-muted-foreground)] mb-1",children:"الطول (مم)"}),(0,t.jsx)("input",{...f("height"),id:c,className:x})]})]}),m,(0,t.jsx)(g,{}),(0,t.jsx)("p",{className:"text-xs text-[var(--sys-muted)] mt-1",children:"يُحفظ على هذا الجهاز ويُستعمل في كل شاشات الطباعة."})]})},"useLabelSize",0,b])},208855,e=>{"use strict";var t=e.i(843476),r=e.i(271645),n=e.i(41931),a=e.i(356866),s=e.i(339964);e.s(["EditingStoreBar",0,function(){let[e,o]=(0,r.useState)([]),[i,l]=(0,r.useState)(null),[d,u]=(0,r.useState)(null),[c,h]=(0,r.useState)(!1),f=(0,r.useCallback)(async()=>{try{let e=await (0,n.apiJson)("/api/context");o(e.stores||[]),l(e.selection?.storeId??null),u(e.selection?.countryId??null)}catch{}},[]);if((0,r.useEffect)(()=>{f()},[f]),!i)return null;let m=e.find(e=>e.id===i);async function p(e){if(e&&e!==i&&d){h(!0);try{await (0,n.apiJson)("/api/context",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({countryId:d,storeId:e})}),window.location.reload()}catch{h(!1)}}}return(0,t.jsxs)(s.Card,{plain:!0,className:"mb-3 flex flex-wrap items-center gap-2 px-3 py-2",children:[(0,t.jsxs)("span",{className:"flex min-w-0 items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[(0,t.jsx)(a.RiStore2Line,{className:"h-4 w-4 shrink-0 text-[var(--sys-primary)]"}),"عم تعدّل: ",(0,t.jsx)("span",{className:"truncate",children:m?.name??"…"})]}),e.length>1&&(0,t.jsx)("select",{"aria-label":"بدّل المتجر",value:i,disabled:c,onChange:e=>void p(e.target.value),className:"h-11 md:h-10 min-w-0 max-w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-surface)] px-2 text-sm text-[var(--sys-heading)] disabled:opacity-50",children:e.map(e=>(0,t.jsx)("option",{value:e.id,children:e.name},e.id))})]})}])},291183,e=>{"use strict";var t=e.i(843476),r=e.i(271645),n=e.i(881654);let a="__other",s="block text-xs font-medium text-[var(--sys-foreground)]",o="mt-1 block h-10 w-full rounded-lg border border-[var(--sys-border)] bg-[var(--sys-card)] px-3 text-sm focus:outline-none focus:border-[var(--sys-primary)]";e.s(["CurrencyPicker",0,function({value:e,onChange:i,className:l=""}){let[d,u]=(0,r.useState)(!1),c=e.code.trim().toUpperCase(),h=null===(0,n.minorUnitFor)(c)&&(d||""!==c),f=(0,n.minorUnitFor)(c);return(0,t.jsxs)("div",{className:`grid grid-cols-[1fr_7rem] gap-2 ${l}`,children:[(0,t.jsxs)("label",{className:s,children:["العملة ",(0,t.jsx)("span",{className:"text-[var(--sys-destructive)]",children:"*"}),(0,t.jsxs)("select",{required:!0,value:h?a:c,onChange:e=>(e=>{if(e===a){u(!0),i({code:"",minorUnit:null});return}u(!1),i({code:e,minorUnit:(0,n.minorUnitFor)(e)})})(e.target.value),className:o,children:[(0,t.jsx)("option",{value:"",disabled:!0,children:"اختر العملة"}),n.CURRENCIES.map(e=>(0,t.jsxs)("option",{value:e.code,children:[e.ar," (",e.code,")"]},e.code)),(0,t.jsx)("option",{value:a,children:"عملة أخرى…"})]}),h&&(0,t.jsx)("input",{autoFocus:d,required:!0,dir:"ltr",maxLength:3,"aria-label":"رمز العملة (ISO)",placeholder:"ISO — مثل GBP",value:e.code,onChange:t=>{let r=t.target.value.toUpperCase();i({code:r,minorUnit:(0,n.minorUnitFor)(r)??e.minorUnit})},className:o})]}),(0,t.jsxs)("label",{className:s,children:["الخانات العشرية ",(0,t.jsx)("span",{className:"text-[var(--sys-destructive)]",children:"*"}),(0,t.jsxs)("select",{required:!0,value:e.minorUnit??"",onChange:t=>i({...e,minorUnit:Number(t.target.value)}),className:o,children:[(0,t.jsx)("option",{value:"",disabled:!0,children:"—"}),[0,1,2,3,4].map(e=>(0,t.jsxs)("option",{value:e,children:[e,f===e?" — الرسمي":""]},e))]})]}),null!==f&&null!==e.minorUnit&&e.minorUnit!==f&&(0,t.jsxs)("p",{className:"col-span-2 text-xs text-[var(--sys-warning)]",children:["الرسمي لـ ",c," هو ",f," — كل مبلغ في هذا البلد سيُقرَّب على ما تختاره."]})]})},"currencyChoiceReady",0,function(e){return/^[A-Za-z]{3}$/.test(e.code.trim())&&null!==e.minorUnit}])},537757,e=>{"use strict";var t=e.i(843476),r=e.i(34035);e.s(["PageHeader",0,function({title:e,description:n,actions:a,children:s}){return(0,t.jsxs)("header",{className:"mb-5 flex flex-col gap-3 md:flex-row md:items-start md:justify-between",children:[(0,t.jsxs)("div",{className:"min-w-0",children:[(0,t.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,t.jsx)("h1",{className:"text-xl font-bold text-[var(--sys-heading)]",children:e}),(0,t.jsx)(r.GuideButton,{}),s]}),n&&(0,t.jsx)("p",{className:"mt-1 max-w-2xl text-note text-[var(--sys-muted-foreground)]",children:n})]}),a&&(0,t.jsx)("div",{className:"flex min-w-0 flex-wrap items-center gap-2",children:a})]})}])},933966,e=>{"use strict";var t=e.i(843476),r=e.i(537757);let n={full:"",wide:"max-w-6xl",medium:"max-w-4xl",narrow:"max-w-3xl"};e.s(["PageShell",0,function({title:e,description:a,actions:s,badge:o,toolbar:i,filters:l,width:d="full",children:u}){return(0,t.jsxs)("div",{className:`min-w-0 ${n[d]}`.trim(),children:[(0,t.jsx)(r.PageHeader,{title:e,description:a,actions:s,children:o}),i&&(0,t.jsx)("div",{className:"mb-4 flex min-w-0 flex-wrap items-center gap-2",children:i}),l&&(0,t.jsx)("div",{className:"mb-4 min-w-0",children:l}),(0,t.jsx)("div",{className:"min-w-0 space-y-6",children:u})]})}])},266748,e=>{"use strict";e.i(247167);var t=e.i(843476),r=e.i(271645),n=e.i(207670);e.s(["Segmented",0,function({options:e,value:a,onChange:s,size:o="md",disabled:i=!1,className:l,...d}){let u=(0,r.useRef)([]),c=t=>i||!!e[t]?.disabled;(0,r.useEffect)(()=>{},[e.length]);let h=e.findIndex((e,t)=>e.value===a&&!c(t)),f=e.findIndex((e,t)=>!c(t)),m=-1!==h?h:f,p=t=>{t<0||c(t)||(u.current[t]?.focus(),e[t].value!==a&&s(e[t].value))},b=(t,r)=>{for(let n=1;n<=e.length;n++){let a=((t+r*n)%e.length+e.length)%e.length;if(!c(a))return a}return -1};return(0,t.jsx)("div",{role:"radiogroup",onKeyDown:t=>{var r;let n,a=t.target.closest('[role="radio"]');if(!a)return;let s=Number(a.dataset.i),o=(r=t.currentTarget,"rtl"===(n=r.closest("[dir]")?.getAttribute("dir"))||"ltr"!==n&&"ltr"!==getComputedStyle(r).direction),i=-1;if("ArrowDown"===t.key)i=b(s,1);else if("ArrowUp"===t.key)i=b(s,-1);else if("ArrowLeft"===t.key)i=b(s,o?1:-1);else if("ArrowRight"===t.key)i=b(s,o?-1:1);else if("Home"===t.key)i=f;else{if("End"!==t.key)return;i=e.reduce((e,t,r)=>c(r)?e:r,-1)}t.preventDefault(),p(i)},className:(0,n.default)("inline-flex max-w-full gap-0.5 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] p-0.5",l),...d,children:e.map((e,r)=>{let s=r===h||-1===h&&e.value===a;return(0,t.jsxs)("button",{ref:e=>{u.current[r]=e},"data-i":r,type:"button",role:"radio","aria-checked":s,disabled:c(r),tabIndex:r===m?0:-1,onClick:()=>p(r),className:(0,n.default)("min-w-0 flex-1 rounded-md px-3 py-1 text-center font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50","sm"===o?"min-h-11 md:min-h-0 md:py-2 text-xs":"min-h-11 md:min-h-10 text-sm",s?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"text-[var(--sys-muted-foreground)] hover:text-[var(--sys-heading)]"),children:[e.label,void 0!==e.count&&(0,t.jsx)("span",{className:"ms-1.5 tabular-nums text-xs opacity-80",children:e.count})]},e.value)})})}])},398053,e=>{"use strict";var t=e.i(843476),r=e.i(271645),n=e.i(207670),a=e.i(356866),s=e.i(338632);e.s(["Switch",0,function({checked:e,onChange:o,label:i,hint:l,error:d,failureText:u="تعذّر الحفظ، حاول مرة ثانية",disabled:c,id:h,className:f,"aria-describedby":m,...p}){let b=(0,r.useId)(),x=h||p.name||b,g=`${x}-note`,[y,v]=(0,r.useState)(!1),[w,j]=(0,r.useState)(!1),k=(0,r.useRef)(!0),N=(0,r.useRef)(!1);(0,r.useEffect)(()=>()=>{k.current=!1},[]);let S=()=>{(0,s.hapticRefuse)(),k.current&&j(!0)},C=d||(w?u:void 0),E=C||l,A=[E?g:void 0,m].filter(Boolean).join(" ")||void 0,P=!!c||y;return(0,t.jsxs)("div",{className:(0,n.default)("min-w-0",f),children:[(0,t.jsxs)("label",{htmlFor:x,className:(0,n.default)("inline-flex min-h-11 max-w-full items-start gap-3 py-2.5 md:min-h-0 md:py-2"),style:{cursor:P?"not-allowed":"pointer"},children:[(0,t.jsxs)("span",{className:"relative inline-flex h-6 w-11 shrink-0",children:[(0,t.jsx)("input",{...p,id:x,type:"checkbox",role:"switch",checked:e,"aria-checked":e,disabled:c,"aria-disabled":y||void 0,"aria-busy":y||void 0,"aria-describedby":A,onChange:e=>{let t;if(c||N.current)return;let r=e.target.checked;j(!1);try{t=o(r)}catch{S();return}t&&"function"==typeof t.then&&(N.current=!0,v(!0),t.then(()=>{(0,s.hapticConfirm)()}).catch(S).finally(()=>{N.current=!1,k.current&&v(!1)}))},style:{appearance:"none",WebkitAppearance:"none",borderRadius:"9999px",cursor:"inherit",opacity:P?.5:1,backgroundColor:e?"var(--sys-primary)":"var(--sys-border-input)"},className:"h-6 w-11 shrink-0 transition-colors"}),(0,t.jsx)("span",{"aria-hidden":!0,style:{insetInlineStart:e?"1.375rem":"0.125rem"},className:"pointer-events-none absolute top-0.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--sys-card)]",children:y&&(0,t.jsx)(a.RiLoader4Line,{className:"h-4 w-4 animate-spin text-[var(--sys-muted-foreground)]"})})]}),null!=i&&!1!==i&&(0,t.jsx)("span",{className:"min-w-0 text-sm leading-6 text-[var(--sys-heading)]",children:i})]}),E&&(0,t.jsx)("p",{id:g,role:C?"alert":void 0,className:(0,n.default)("text-xs mt-1",C?"text-[var(--sys-destructive)]":"text-[var(--sys-muted-foreground)]"),children:E}),(0,t.jsx)("span",{role:"status",className:"sr-only",children:y?"جارٍ الحفظ":""})]})}])},421739,e=>{"use strict";e.i(247167);let t=["212222","222122","222221","121223","121322","131222","122213","122312","132212","221213","221312","231212","112232","122132","122231","113222","123122","123221","223211","221132","221231","213212","223112","312131","311222","321122","321221","312212","322112","322211","212123","212321","232121","111323","131123","131321","112313","132113","132311","211313","231113","231311","112133","112331","132131","113123","113321","133121","313121","211331","231131","213113","213311","213131","311123","311321","331121","312113","312311","332111","314111","221411","431111","111224","111422","121124","121421","141122","141221","112214","112412","122114","122411","142112","142211","241211","221114","413111","241112","134111","111242","121142","121241","114212","124112","124211","411212","421112","421211","212141","214121","412121","111143","111341","131141","114113","114311","411113","411311","113141","114131","311141","411131","211412","211214","211232","2331112"];function r(e){return String(e??"").replace(/[^\x20-\x7E]/g,"").slice(0,40)||"0"}e.s(["LABEL_SIZES",0,[{key:"100x150",label:"100×150 مم (حراري)",width:100,height:150},{key:"100x100",label:"100×100 مم (حراري)",width:100,height:100},{key:"a6",label:"A6 على ورقة A4 (4 لكل ورقة)",width:105,height:148,sheet:{width:210,height:297}},{key:"a5",label:"A5 على ورقة A4 (2 لكل ورقة)",width:210,height:148,sheet:{width:210,height:297}},{key:"a4",label:"A4 كاملة (بوليصة لكل ورقة)",width:210,height:297,sheet:{width:210,height:297}}],"code128Bars",0,function(e){let n=r(e),a=[104],s=104;[...n].forEach((e,t)=>{let r=e.charCodeAt(0)-32;a.push(r),s+=r*(t+1)}),a.push(s%103),a.push(106);let o=[];for(let e of a)for(let r of t[e]??t[0])o.push(Number(r));return o},"encodableCode128",0,r,"isTinyPaper",0,(e,t)=>e<70||t<70])},527311,e=>{"use strict";let t={SINGLE_PRODUCT:"Single Product",MULTI_PRODUCT:"متعدد المنتجات"};e.s(["STORE_TYPE_LABEL",0,t,"storeTypeLabel",0,function(e){return"SINGLE_PRODUCT"===e?t.SINGLE_PRODUCT:t.MULTI_PRODUCT}])},865128,e=>{"use strict";let t=`
function wbxFit(doc) {
  var win = doc.defaultView;
  var root = doc.querySelector('[data-wbx]');
  if (!root || !win) return;
  var MM = 96 / 25.4;
  /* Half a CSS pixel: what rounding is worth. */
  var TOL = 0.5;
  var STACKED = new RegExp('\\\\p{M}{4,}', 'u');
  /* Parts with a frame of their own: what they hold stays inside it. */
  var FRAMED = '.wb-cod, .wb-ticket, .wb-pill, .wb-over, .wb-sheet';
  /* On design \xabأ\xbb and on a continuation sheet a long store name ends in dots by design; no courier part does, and on
     \xabتصميمي\xbb nothing does. */
  var DOTTED = '.wb:not(.wb-custom) .wb-brand';
  var pen = doc.createElement('canvas').getContext('2d');
  var refused = '';
  var why = '';

  /*
   * Where the first or the last line of a run of text stands: an empty mark set beside it rests on that line. A font's
   * own measures cannot say it — they differ between the machine's fonts, and between a font and its stand-in.
   */
  function baseline(node, after) {
    var parent = node.parentNode;
    if (/flex|grid/.test(win.getComputedStyle(parent).display)) return null;
    var mark = doc.createElement('i');
    mark.setAttribute('style', 'display:inline-block;width:0;height:0;margin:0;padding:0;border:0;vertical-align:baseline');
    parent.insertBefore(mark, after ? node.nextSibling : node);
    var y = mark.getBoundingClientRect().bottom;
    parent.removeChild(mark);
    return y;
  }

  /*
   * The room a run of text takes: across, the rectangles the browser gave it; down, how far its letters and marks really
   * reach. Null when nothing of it is drawn, or when this browser cannot say (then nothing is trusted).
   */
  function reach(node) {
    var range = doc.createRange();
    range.selectNodeContents(node);
    var rects = Array.prototype.filter.call(range.getClientRects(), function (r) { return r.width > 0; });
    if (!rects.length) return null;
    var got = {
      left: Math.min.apply(null, rects.map(function (r) { return r.left; })),
      right: Math.max.apply(null, rects.map(function (r) { return r.right; })),
      top: Math.min.apply(null, rects.map(function (r) { return r.top; })),
      bottom: Math.max.apply(null, rects.map(function (r) { return r.bottom; })),
    };
    var first = pen ? baseline(node, false) : -Infinity;
    /* No line to stand a mark on: the whole rectangle the browser gave the letters has to be inside. */
    if (first === null) return got;
    if (!pen) return { left: got.left, right: got.right, top: -Infinity, bottom: Infinity };
    var style = win.getComputedStyle(node.parentElement);
    pen.font = style.fontStyle + ' ' + style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
    var m = pen.measureText(node.textContent);
    got.top = first - m.actualBoundingBoxAscent;
    got.bottom = baseline(node, true) + m.actualBoundingBoxDescent;
    return got;
  }

  /* The runs of text under \`frame\` that are looked at, gathered first: the marks set beside them come and go. */
  function words(frame) {
    var walker = doc.createTreeWalker(frame, 4);
    var nodes = [];
    var node;
    while ((node = walker.nextNode())) {
      if (node.textContent.trim() && !node.parentElement.closest('svg') && !node.parentElement.closest(DOTTED)) nodes.push(node);
    }
    return nodes;
  }

  function within(got, box, what) {
    var past = [box.left - got.left, got.right - box.right, box.top - got.top, got.bottom - box.bottom];
    if (past.every(function (p) { return p <= TOL; })) return true;
    why = what + ' past ' + past.map(function (p) { return p.toFixed(1); }).join(',');
    return false;
  }

  function ruled(style, side) {
    return style['border' + side + 'Style'] !== 'none' && parseFloat(style['border' + side + 'Width']) > 0;
  }

  /* The framed part inside \`frame\` that holds \`el\`, if one does. */
  function frameOf(frame, el) {
    var found = el.closest(FRAMED);
    return found && found !== frame && frame.contains(found) ? found.getBoundingClientRect() : null;
  }

  /*
   * Everything drawn under \`frame\` — every rule, outline and picture, and the ink of every letter — stays inside \`box\`,
   * and inside its own framed part. An element's own rectangle without a rule is not ink: only its sides are held to.
   */
  function holds(frame, box) {
    var all = frame.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var el = all[i];
      if (el.ownerSVGElement) continue;
      var r = el.getBoundingClientRect();
      if (!r.width && !r.height) continue;
      var style = win.getComputedStyle(el);
      /* An outline is drawn outside its element's rectangle (the offer ticket's dashed one). */
      var ring = style.outlineStyle === 'none' ? 0 : (parseFloat(style.outlineWidth) || 0) + (parseFloat(style.outlineOffset) || 0);
      var picture = /^(svg|img)$/i.test(el.tagName);
      var limits = [box, frameOf(frame, el.parentElement)];
      var drawnRect = {
        left: r.left - ring,
        right: r.right + ring,
        /* Without a rule, an outline or a picture, its top and bottom are not ink: its letters are looked at below. */
        top: picture || ring || ruled(style, 'Top') ? r.top - ring : Infinity,
        bottom: picture || ring || ruled(style, 'Bottom') ? r.bottom + ring : -Infinity,
      };
      for (var k = 0; k < limits.length; k++) {
        if (limits[k] && !within(drawnRect, limits[k], 'part ' + el.getAttribute('class'))) return false;
      }
      if (el.clientWidth && !el.matches(DOTTED)) {
        var wide = el.scrollWidth - el.clientWidth > 1;
        if (wide || (style.overflowY !== 'visible' && el.scrollHeight - el.clientHeight > 1)) {
          why = 'overflow ' + el.getAttribute('class');
          return false;
        }
      }
    }
    return words(frame).every(function (n) {
      var got = reach(n);
      var own = frameOf(frame, n.parentElement);
      return !got || (within(got, box, 'words') && (!own || within(got, own, 'framed words')));
    });
  }

  /*
   * Letters that stand high (a hamza on its alef, in some fonts) can reach past one edge of a box that has room at the
   * other: the box's parts are then set so their ink is in its middle, and looked at again.
   */
  function centred(box, outer) {
    var top = Infinity;
    var bottom = -Infinity;
    words(box).forEach(function (n) {
      var got = reach(n);
      if (got) {
        top = Math.min(top, got.top);
        bottom = Math.max(bottom, got.bottom);
      }
    });
    var by = (outer.top - top + (outer.bottom - bottom)) / 2;
    if (!isFinite(by) || !by) return false;
    var parts = Array.prototype.slice.call(box.children);
    parts.forEach(function (p) { p.style.position = 'relative'; p.style.top = by + 'px'; });
    if (holds(box, outer)) return true;
    parts.forEach(function (p) { p.style.position = ''; p.style.top = ''; });
    return false;
  }

  /* One box of \xabتصميمي\xbb: its words are looked at in a box a little narrower than it is, so the printer has room. */
  function boxHolds(box) {
    /* A divider is one rule, as thick on every paper; the thinnest box it may have is thinner than it. */
    if (box.classList.contains('wbx-line')) return true;
    var outer = box.getBoundingClientRect();
    if (!outer.width || !outer.height) return false;
    var drawn = ['wbx-barcode', 'wbx-qr', 'wbx-logo'].some(function (c) { return box.classList.contains(c); });
    var was = box.style.width;
    if (!drawn) box.style.width = outer.width - Math.max(0.6 * MM, outer.width * 0.015) + 'px';
    var ok = holds(box, outer) || (!drawn && centred(box, outer));
    box.style.width = was;
    return ok;
  }

  function sectionHolds(section) {
    var outer = section.getBoundingClientRect();
    if (!outer.width || !outer.height || STACKED.test(section.textContent)) return false;
    if (section.classList.contains('wb-custom')) {
      return Array.prototype.every.call(section.querySelectorAll(':scope > .wbx'), function (box) {
        why = '';
        var ok = boxHolds(box);
        if (!ok) refused = box.className + ' (' + why + ')';
        return ok;
      });
    }
    return holds(section, outer);
  }

  /* The orders, in the order they were asked for, each with the sheets that print it. */
  var slots = [];
  Array.prototype.forEach.call(root.querySelectorAll('[data-wbx-slot]'), function (s) {
    var i = Number(s.getAttribute('data-wbx-slot'));
    var slot = slots[i] || (slots[i] = { ref: '', sections: [], custom: false });
    slot.sections.push(s);
    if (s.hasAttribute('data-wbx-ref')) slot.ref = s.getAttribute('data-wbx-ref');
  });

  var probe = doc.createElement('div');
  probe.className = 'wbx-probe';
  doc.body.appendChild(probe);
  Array.prototype.forEach.call(doc.querySelectorAll('template[data-wbx-try]'), function (t) {
    var slot = slots[Number(t.getAttribute('data-wbx-try'))];
    probe.textContent = '';
    probe.appendChild(doc.importNode(t.content, true));
    var sheets = Array.prototype.slice.call(probe.children);
    var ok = false;
    refused = '';
    try { ok = Boolean(slot) && sheets.length > 0 && sheets.every(sectionHolds); } catch (e) { ok = false; refused = String(e); }
    /* Which part refused it, for whoever opens the page to find out why. */
    if (!ok) t.setAttribute('data-wbx-refused', refused || 'sheet');
    if (!ok) return;
    sheets.forEach(function (s) { probe.removeChild(s); });
    slot.sections = sheets;
    slot.custom = true;
  });
  probe.remove();

  /* An order left on design \xabأ\xbb is looked at too: words longer than that paper holds are said, never passed in silence. */
  var left = [];
  var long = [];
  slots.forEach(function (slot) {
    if (slot.custom) return;
    left.push(slot.ref);
    if (!slot.sections.every(sectionHolds)) long.push(slot.ref);
  });

  /* The pages again, as the server fills them: a run never splits an order, and each run starts a page. */
  var perPage = Number(root.getAttribute('data-per-page')) || 1;
  var chunk = Number(root.getAttribute('data-chunk')) || 50;
  var runs = [];
  slots.forEach(function (slot, i) {
    var run = runs[runs.length - 1];
    if (!run || run.sections.length + slot.sections.length > chunk) runs.push((run = { sections: [], from: i + 1, to: i + 1 }));
    Array.prototype.push.apply(run.sections, slot.sections);
    run.to = i + 1;
  });
  var pages = doc.createDocumentFragment();
  var count = 0;
  runs.forEach(function (run, r) {
    for (var at = 0; at < run.sections.length; at += perPage) {
      var page = doc.createElement('div');
      page.className = 'page';
      page.setAttribute('data-run', String(r));
      run.sections.slice(at, at + perPage).forEach(function (s) { page.appendChild(s); });
      pages.appendChild(page);
      count++;
    }
  });
  root.textContent = '';
  root.appendChild(pages);

  function say(selector, text) {
    var el = doc.querySelector(selector);
    if (!el) return;
    el.textContent = text;
    el.hidden = !text;
  }
  say('[data-wbx-pages]', count + ' ' + (count === 1 ? 'صفحة' : 'صفحات'));
  var extra = slots.reduce(function (n, slot) { return n + slot.sections.length - 1; }, 0);
  say('[data-wbx-extra]', extra ? 'منها أوراق محتويات إضافية: ' + extra : '');

  var holder = doc.querySelector('[data-wbx-runs]');
  if (holder) {
    var many = runs.length > 1;
    holder.textContent = '';
    holder.hidden = !many;
    var hint = doc.querySelector('[data-wbx-hint]');
    if (hint) hint.hidden = !many;
    var all = doc.querySelector('.bar .primary');
    if (all) all.textContent = many ? 'اطبع الكل' : 'اطبع';
    if (many) {
      runs.forEach(function (run, r) {
        var b = doc.createElement('button');
        b.type = 'button';
        b.className = 'run';
        b.textContent = run.from + '–' + run.to;
        b.addEventListener('click', function () {
          doc.body.setAttribute('data-run', String(r));
          win.print();
          b.classList.add('done');
        });
        holder.appendChild(b);
      });
      var rules = doc.createElement('style');
      rules.textContent = '@media print { ' + runs.map(function (run, r) {
        return 'body[data-run="' + r + '"] .page:not([data-run="' + r + '"]) { display: none; }';
      }).join(' ') + ' }';
      doc.head.appendChild(rules);
    }
  }

  var notes = [];
  if (left.length) notes.push('انطبعت ' + left.length + ' بتصميم \xabأ\xbb لأنو كلامها ما وسع بمربّعات \xabتصميمي\xbb: ' + left.join('، '));
  if (long.length) notes.push('وراجع هدول قبل ما تلزقهم، كلامهم أطول من الورقة حتى بتصميم \xabأ\xbb: ' + long.join('، '));
  say('[data-wbx-note]', notes.join(' — '));
  doc.documentElement.setAttribute('data-wbx-done', 'yes');
}

/* After the page's own fonts are in: a width measured in a stand-in font is not the width that prints. */
function wbxPage(doc) {
  var fonts = doc.fonts;
  var ready = fonts
    ? Promise.all(Array.from(fonts, function (f) { return f.load().catch(function () {}); })).then(function () { return fonts.ready; })
    : Promise.resolve();
  return ready.then(function () { wbxFit(doc); });
}
`;e.s(["fitWaybillPreview",0,function(e){return e?.querySelector("[data-wbx]")?Function("doc",`${t}
return wbxPage(doc);`)(e):Promise.resolve()}])}]);
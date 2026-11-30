(globalThis.TURBOPACK||(globalThis.TURBOPACK=[])).push(["object"==typeof document?document.currentScript:void 0,631035,911148,293514,e=>{"use strict";var a=e.i(843476),t=e.i(271645),r=e.i(356866),i=e.i(659544),n=e.i(958651),s=e.i(432098),o=e.i(175379);let l=e=>new Date(e.getFullYear(),e.getMonth(),e.getDate()).getTime(),d=e=>{let a=new Date(e);return`${a.getFullYear()}-${a.getMonth()}-${a.getDate()}`};function c(e,a=new Date){let t=new Date(e),r=Math.round((l(a)-l(t))/864e5);return 0===r?"اليوم":1===r?"أمس":(0,o.arDate)(t)}let p=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];function w(e){let a=new Map;for(let t of e){if("REACTION"!==t.messageType||!t.reactionToId)continue;let e=`${t.reactionToId}|${t.direction}`,r=a.get(e);(!r||new Date(t.createdAt).getTime()>=new Date(r.createdAt).getTime())&&a.set(e,t)}let t=new Map;for(let e of a.values()){if(!e.text)continue;let a=t.get(e.reactionToId)??[];a.push({emoji:e.text,mine:"OUTBOUND"===e.direction}),t.set(e.reactionToId,a)}return t}function x(e){if(!Number.isFinite(e)||e<0)return"0:00";let a=Math.floor(e);return`${Math.floor(a/60)}:${String(a%60).padStart(2,"0")}`}function h(e){return!e||e<=0?"":e>=1048576?`${(e/1048576).toFixed(1)} م.ب`:`${Math.max(1,Math.round(e/1024))} ك.ب`}let g=(e,a)=>`https://www.google.com/maps?q=${e},${a}`;e.s(["dayKey",0,d,"dayLabel",0,c,"formatBytes",0,h,"formatDuration",0,x,"initials",0,function(e,a){let t=(e||"").trim().split(/\s+/).filter(Boolean);return t.length>=2?(Array.from(t[0])[0]+Array.from(t[1])[0]).toUpperCase():1===t.length?Array.from(t[0]).slice(0,2).join("").toUpperCase():String(a??"").replace(/\D/g,"").slice(-2)||"؟"},"latestStamp",0,function(e){let a=0;for(let t of e){let e=new Date(t.updatedAt||t.createdAt).getTime();Number.isFinite(e)&&e>a&&(a=e)}return a?new Date(a).toISOString():""},"listTime",0,function(e,a=new Date){if(!e)return"";let t=new Date(e);if(Number.isNaN(t.getTime()))return"";let r=Math.round((l(a)-l(t))/864e5);return r<=0?(0,o.arTime)(t):1===r?"أمس":r<7?p[t.getDay()]:`${t.getDate()}/${t.getMonth()+1}/${String(t.getFullYear()).slice(-2)}`},"mapLink",0,g,"mergeMessages",0,function(e,a){if(0===a.length)return e;let t=new Map(e.map(e=>[e.id,e]));for(let e of a)t.set(e.id,{...t.get(e.id),...e});return[...t.values()].sort((e,a)=>new Date(e.createdAt).getTime()-new Date(a.createdAt).getTime())},"reactionsByTarget",0,w],911148);let m={TEXT:"رسالة",IMAGE:"صورة",AUDIO:"رسالة صوتية",VIDEO:"فيديو",DOCUMENT:"ملف",STICKER:"ملصق",LOCATION:"موقع",CONTACTS:"جهة اتصال",REACTION:"تفاعل",INTERACTIVE:"رد على زر",BUTTON:"رد على زر",TEMPLATE:"قالب",UNSUPPORTED:"رسالة غير مدعومة"};var u=e.i(440746);let f=[1,1.5,2];function b({src:e,voice:s,mine:o}){let l=(0,t.useRef)(null),[d,c]=(0,t.useState)(!1),[p,w]=(0,t.useState)(0),[h,g]=(0,t.useState)(0),[m,u]=(0,t.useState)(1),[F,v]=(0,t.useState)(!1);(0,t.useEffect)(()=>{let e=l.current;if(!e)return;let a=()=>w(e.currentTime),t=()=>g(Number.isFinite(e.duration)?e.duration:0),r=()=>{c(!1),w(0)},i=()=>c(!1),n=()=>{c(!0),document.querySelectorAll("audio").forEach(a=>{a!==e&&a.pause()})},s=()=>v(!0);return e.addEventListener("timeupdate",a),e.addEventListener("loadedmetadata",t),e.addEventListener("durationchange",t),e.addEventListener("ended",r),e.addEventListener("pause",i),e.addEventListener("play",n),e.addEventListener("error",s),()=>{e.removeEventListener("timeupdate",a),e.removeEventListener("loadedmetadata",t),e.removeEventListener("durationchange",t),e.removeEventListener("ended",r),e.removeEventListener("pause",i),e.removeEventListener("play",n),e.removeEventListener("error",s)}},[]);let y=h||0;return(0,a.jsxs)("div",{className:"flex items-center gap-2 min-w-0 w-56 max-w-full",dir:"ltr",children:[(0,a.jsx)("audio",{ref:l,src:e,preload:"none",className:"hidden"}),(0,a.jsx)("span",{"aria-hidden":"true",className:`shrink-0 w-9 h-9 rounded-full flex items-center justify-center ${o?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:(0,a.jsx)(r.RiMicLine,{className:"w-4 h-4"})}),(0,a.jsx)(n.IconButton,{size:"sm",label:d?"إيقاف مؤقت":s?"تشغيل الرسالة الصوتية":"تشغيل الملف الصوتي",onClick:()=>{let e=l.current;e&&(e.paused?(v(!1),e.playbackRate=m,e.play().catch(()=>v(!0))):e.pause())},className:"shrink-0",children:d?(0,a.jsx)(r.RiPauseLine,{className:"w-5 h-5"}):(0,a.jsx)(r.RiPlayLine,{className:"w-5 h-5"})}),(0,a.jsxs)("div",{className:"flex-1 min-w-0",children:[(0,a.jsx)("input",{type:"range",min:0,max:y||1,step:.1,value:Math.min(p,y||1),disabled:!y,"aria-label":"موضع التشغيل",onChange:e=>{let a=Number(e.target.value);l.current&&(l.current.currentTime=a),w(a)},className:"w-full h-1.5 accent-[var(--sys-primary)] cursor-pointer disabled:cursor-default"}),(0,a.jsxs)("div",{className:"flex items-center justify-between text-note text-[var(--sys-muted-foreground)] tabular-nums",children:[(0,a.jsx)("span",{children:F?"تعذّر التشغيل":x(d||p?p:y)}),y>0&&(0,a.jsx)("span",{children:x(y)})]})]}),(0,a.jsxs)(i.Button,{variant:"quiet",size:"sm",onClick:()=>{let e=f[(f.indexOf(m)+1)%f.length];u(e),l.current&&(l.current.playbackRate=e)},"aria-label":`سرعة التشغيل ${m}\xd7`,className:"shrink-0 tabular-nums",children:[m,"×"]})]})}let F=e=>m[e]??m.UNSUPPORTED;function v(e){let a=(e||"").trim();if(!a||a.length>24||!/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D}|\s)+$/u.test(a))return!1;let t=a.match(/\p{Extended_Pictographic}/gu)??[];return t.length>=1&&t.length<=3}function y({status:e,error:t}){return"FAILED"===e?(0,a.jsx)("span",{className:"inline-flex items-center text-[var(--sys-destructive)]",title:t||"لم تُرسل","aria-label":t?`لم تُرسل: ${t}`:"لم تُرسل",role:"img",children:(0,a.jsx)(r.RiErrorWarningLine,{})}):"READ"===e?(0,a.jsx)(r.RiCheckDoubleLine,{role:"img","aria-label":"قُرئت",className:"wa-tick-read"}):"DELIVERED"===e?(0,a.jsx)(r.RiCheckDoubleLine,{role:"img","aria-label":"وصلت",className:"wa-tick"}):"SENT"===e?(0,a.jsx)(r.RiCheckLine,{role:"img","aria-label":"أُرسلت",className:"wa-tick"}):(0,a.jsx)(r.RiTimeLine,{role:"img","aria-label":"قيد الإرسال",className:"wa-tick"})}function k({state:e,onRetry:t}){return(0,a.jsxs)("div",{className:"wa-card",children:[(0,a.jsx)(r.RiErrorWarningLine,{className:"w-4 h-4 shrink-0"}),(0,a.jsx)("span",{className:"flex-1 text-note",children:"TOO_LARGE"===e?"الملف أكبر من الحد الذي نحفظه":"تعذّر تحميل الملف من واتساب"}),"FAILED"===e&&(0,a.jsx)(i.Button,{variant:"quiet",size:"sm",onClick:t,className:"shrink-0",children:"إعادة المحاولة"})]})}function j({m:e,mine:i,onOpenImage:n}){let[s,o]=(0,t.useState)(0),[l,d]=(0,t.useState)(!1),c=e.media,p=c?s?`${c.url}?retry=${s}`:c.url:"",w=()=>{d(!1),o(e=>e+1)},x=c&&("TOO_LARGE"===c.state||l)?"TOO_LARGE"===c.state?"TOO_LARGE":"FAILED":null,m=e.text?(0,a.jsx)("p",{className:"wa-text",dir:"auto",children:e.text}):null;switch(e.messageType){case"IMAGE":if(!c)break;return(0,a.jsxs)(a.Fragment,{children:[x?(0,a.jsx)(k,{state:x,onRetry:w}):(0,a.jsx)("a",{href:p,target:"_blank",rel:"noopener noreferrer",onClick:a=>{a.preventDefault(),n(p,e.text)},className:"wa-media focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]","aria-label":"فتح الصورة",children:(0,a.jsx)("img",{src:p,alt:e.text||"صورة",loading:"lazy",onError:()=>d(!0)})}),m]});case"STICKER":if(!c)break;return x?(0,a.jsx)(k,{state:x,onRetry:w}):(0,a.jsx)("img",{src:p,alt:"ملصق",loading:"lazy",onError:()=>d(!0),className:"block object-contain",style:{width:128,height:128}});case"AUDIO":if(!c)break;return x?(0,a.jsx)(k,{state:x,onRetry:w}):(0,a.jsx)(b,{src:p,voice:c.voice,mine:i});case"VIDEO":if(!c)break;return(0,a.jsxs)(a.Fragment,{children:[x?(0,a.jsx)(k,{state:x,onRetry:w}):(0,a.jsx)("span",{className:"wa-media",children:(0,a.jsx)("video",{src:p,controls:!0,preload:"metadata",onError:()=>d(!0),children:(0,a.jsx)("track",{kind:"captions"})})}),m]});case"DOCUMENT":if(!c)break;return(0,a.jsxs)(a.Fragment,{children:[x?(0,a.jsx)(k,{state:x,onRetry:w}):(0,a.jsxs)("div",{className:"wa-card",children:[(0,a.jsx)("span",{className:"wa-card-ic",children:(0,a.jsx)(r.RiFileTextLine,{className:"w-5 h-5"})}),(0,a.jsxs)("div",{className:"flex-1 min-w-0",children:[(0,a.jsx)("b",{dir:"auto",children:c.fileName||"ملف"}),(0,a.jsx)("small",{dir:"ltr",children:[(c.mimeType||"").split("/")[1]?.split(";")[0]?.toUpperCase(),h(c.size)].filter(Boolean).join(" · ")})]}),(0,a.jsx)("a",{href:`${c.url}?download=1`,download:c.fileName||!0,"aria-label":"تنزيل الملف",title:"تنزيل الملف",className:"shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--sys-primary)] hover:bg-[var(--sys-primary-soft)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]",children:(0,a.jsx)(r.RiDownloadLine,{className:"w-5 h-5"})})]}),m]});case"LOCATION":if(!e.location)break;return(0,a.jsxs)("a",{href:g(e.location.latitude,e.location.longitude),target:"_blank",rel:"noopener noreferrer",className:"wa-card focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]",children:[(0,a.jsx)("span",{className:"wa-card-ic",children:(0,a.jsx)(r.RiMapPinLine,{className:"w-5 h-5"})}),(0,a.jsxs)("span",{className:"flex-1 min-w-0",children:[(0,a.jsx)("b",{dir:"auto",children:e.location.name||"موقع مُرسَل"}),(0,a.jsx)("small",{dir:"auto",children:e.location.address||`${e.location.latitude.toFixed(5)}, ${e.location.longitude.toFixed(5)}`}),(0,a.jsx)("small",{children:"فتح على الخريطة"})]})]});case"CONTACTS":if(!e.contacts?.length)break;return(0,a.jsx)("div",{className:"space-y-1.5",children:e.contacts.map((e,t)=>(0,a.jsxs)("div",{className:"wa-card",children:[(0,a.jsx)("span",{className:"wa-card-ic",children:(0,a.jsx)(r.RiUserLine,{className:"w-5 h-5"})}),(0,a.jsxs)("span",{className:"flex-1 min-w-0",children:[(0,a.jsx)("b",{dir:"auto",children:e.name||"جهة اتصال"}),e.phones.map(e=>(0,a.jsx)("small",{dir:"ltr",children:e},e))]})]},t))});case"INTERACTIVE":case"BUTTON":return(0,a.jsxs)(a.Fragment,{children:[(0,a.jsxs)("p",{className:"flex items-center gap-1 text-note text-[var(--sys-muted-foreground)]",children:[(0,a.jsx)(r.RiReplyLine,{className:"w-4 h-4"})," ",F(e.messageType)]}),(0,a.jsx)("p",{className:"wa-text font-semibold",dir:"auto",children:e.text||"—"})]});case"UNSUPPORTED":return(0,a.jsx)("p",{className:"italic text-[var(--sys-muted-foreground)]",children:"رسالة لا يعرضها واتساب للأعمال — افتحها من هاتف الزبون إن لزم."})}return"TEXT"===e.messageType||"TEMPLATE"===e.messageType||e.text?(0,a.jsx)("p",{className:`wa-text${v(e.text)?" big":""}`,dir:"auto",children:e.text||""}):(0,a.jsx)("p",{className:"italic text-[var(--sys-muted-foreground)]",children:F(e.messageType)})}function E({message:e,reactions:i=[],onOpenImage:n,onReact:s,first:l=!0,botName:d}){let c="OUTBOUND"===e.direction,[p,w]=(0,t.useState)(!1),x="STICKER"===e.messageType||"TEXT"===e.messageType&&v(e.text),h=i.find(e=>e.mine)?.emoji??null,g=c?"out":"in";return(0,a.jsxs)("div",{className:`wa-msg ${g}${l?" first":""}`,"data-message-id":e.id,children:[c&&s&&(0,a.jsx)(N,{picking:p,setPicking:w,onPick:a=>s(e.id,a===h?"":a)}),(0,a.jsxs)("div",{className:`wa-holder${i.length?" reacted":""}`,children:[(0,a.jsxs)("div",{className:`wa-b ${g}${x?" bare":l?" tail":""}`,children:[c&&e.byBot&&(0,a.jsxs)("span",{className:"wa-by",children:[(0,a.jsx)(r.RiSparkling2Line,{"aria-hidden":"true"}),d||"البوت"]}),e.replyTo&&(0,a.jsxs)("div",{className:"wa-quote",children:[(0,a.jsx)("b",{children:"OUTBOUND"===e.replyTo.direction?"أنت":"الزبون"}),(0,a.jsx)("span",{dir:"auto",children:e.replyTo.text||F(e.replyTo.messageType)})]}),(0,a.jsx)(j,{m:e,mine:c,onOpenImage:n}),(0,a.jsxs)("span",{className:"wa-meta",children:[(0,a.jsx)("span",{children:(0,o.arTime)(e.createdAt)}),c&&(0,a.jsx)(y,{status:e.status,error:e.statusError})]})]}),i.length>0&&(0,a.jsx)("div",{className:`wa-reacts ${g}`,children:i.map(e=>(0,a.jsx)("span",{role:"img","aria-label":e.mine?`تفاعلك ${e.emoji}`:`تفاعل الزبون ${e.emoji}`,children:e.emoji},`${e.emoji}-${e.mine}`))})]}),!c&&s&&(0,a.jsx)(N,{picking:p,setPicking:w,onPick:a=>s(e.id,a===h?"":a)})]})}function N({picking:e,setPicking:t,onPick:i}){return(0,a.jsxs)("div",{className:"wa-react relative shrink-0","data-open":e?"true":"false",children:[(0,a.jsx)(n.IconButton,{size:"sm",label:"تفاعل مع الرسالة",onClick:()=>t(!e),"aria-expanded":e,children:(0,a.jsx)(r.RiEmotionLine,{className:"w-4 h-4"})}),e&&(0,a.jsx)("div",{role:"group","aria-label":"اختر تفاعلاً",className:"absolute bottom-full mb-1 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 p-1 rounded-full bg-[var(--sys-card)] shadow-overlay",children:u.QUICK_REACTIONS.map(e=>(0,a.jsx)(n.IconButton,{size:"sm",label:`تفاعل ${e}`,onClick:()=>{t(!1),i(e)},children:(0,a.jsx)("span",{className:"text-lg leading-none",children:e})},e))})]})}e.s(["ThreadView",0,function({messages:e,hasOlder:o,loadingOlder:l,onLoadOlder:p,onReact:x,botName:h,botTyping:g=!1}){let m=(0,t.useRef)(null),u=(0,t.useRef)(!0),[f,b]=(0,t.useState)(!1),[F,v]=(0,t.useState)(null),y=(0,t.useMemo)(()=>w(e),[e]),k=(0,t.useMemo)(()=>e.filter(e=>"REACTION"!==e.messageType||!e.reactionToId),[e]),j=k.length?k[k.length-1].id:"",N=k.length?k[0].id:"",T=(0,t.useRef)(N),C=(0,t.useRef)(0);return(0,t.useLayoutEffect)(()=>{let e=m.current;e&&(T.current&&N!==T.current&&C.current?e.scrollTop=e.scrollHeight-C.current+e.scrollTop:u.current&&(e.scrollTop=e.scrollHeight),T.current=N,C.current=e.scrollHeight)},[j,N,g]),(0,t.useEffect)(()=>{let e=m.current;if(!e)return;let a=()=>{let a=e.scrollHeight-e.scrollTop-e.clientHeight<80;u.current=a,b(!a),C.current=e.scrollHeight};return e.addEventListener("scroll",a,{passive:!0}),()=>e.removeEventListener("scroll",a)},[]),(0,a.jsxs)("div",{className:"wa-wall",children:[(0,a.jsxs)("div",{ref:m,className:"wa-scroll",dir:"ltr","aria-live":"polite","aria-relevant":"additions",children:[o&&(0,a.jsx)("div",{className:"flex justify-center pb-2",children:(0,a.jsx)(i.Button,{variant:"secondary",size:"sm",onClick:p,loading:l,children:"عرض الرسائل الأقدم"})}),k.map((e,r)=>{let i=0===r||d(e.createdAt)!==d(k[r-1].createdAt),n=i||k[r-1].direction!==e.direction;return(0,a.jsxs)(t.default.Fragment,{children:[i&&(0,a.jsx)("div",{className:"wa-day",role:"separator","aria-label":c(e.createdAt),dir:"rtl",children:c(e.createdAt)}),(0,a.jsx)(E,{message:e,first:n,botName:h,reactions:y.get(e.id),onOpenImage:(e,a)=>v({src:e,caption:a}),onReact:"REACTION"===e.messageType?void 0:x})]},e.id)}),g&&(0,a.jsxs)("div",{className:"wa-typing",role:"status","aria-label":`${h||"البوت"} يكتب…`,children:[(0,a.jsxs)("span",{className:"wa-by",children:[(0,a.jsx)(r.RiSparkling2Line,{"aria-hidden":"true"}),h||"البوت"]}),(0,a.jsxs)("span",{className:"wa-dots","aria-hidden":"true",children:[(0,a.jsx)("i",{}),(0,a.jsx)("i",{}),(0,a.jsx)("i",{})]})]})]}),f&&(0,a.jsx)("div",{className:"wa-jump",children:(0,a.jsx)(n.IconButton,{variant:"secondary",label:"الانتقال إلى أحدث رسالة",className:"shadow-overlay rounded-full",onClick:()=>{let e=m.current;e&&e.scrollTo({top:e.scrollHeight,behavior:"smooth"})},children:(0,a.jsx)(r.RiArrowDownLine,{className:"w-5 h-5"})})}),(0,a.jsx)(s.Modal,{isOpen:!!F,onClose:()=>v(null),title:"صورة",maxWidth:"4xl",children:F&&(0,a.jsxs)("figure",{className:"flex flex-col items-center gap-3",children:[(0,a.jsx)("img",{src:F.src,alt:F.caption||"صورة",className:"max-h-[75vh] w-auto max-w-full rounded-lg object-contain"}),F.caption&&(0,a.jsx)("figcaption",{className:"text-sm text-[var(--sys-heading)] whitespace-pre-wrap break-words",dir:"auto",children:F.caption}),(0,a.jsx)("a",{href:`${F.src}${F.src.includes("?")?"&":"?"}download=1`,className:"text-sm font-semibold text-[var(--sys-primary)] hover:underline",children:"تنزيل الصورة"})]})})]})}],631035);let T="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 26c0-6 5-10 11-10h16c6 0 11 4 11 10v7c0 6-5 10-11 10H33l-9 7v-7c-4-2-6-5-6-9z'/%3E%3Ccircle cx='132' cy='28' r='8'/%3E%3Cpath d='M98 74l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z'/%3E%3Cpath d='M30 120c-5-7 5-14 10-7 5-7 15 0 10 7l-10 10z'/%3E%3Cpath d='M128 128h26M141 115v26'/%3E%3Cpath d='M52 72q9-9 18 0t18 0'/%3E%3Crect x='146' y='70' width='20' height='14' rx='4'/%3E%3Cpath d='M76 160l9-9 9 9'/%3E%3Cpath d='M8 166h18'/%3E%3Ccircle cx='96' cy='126' r='3'/%3E%3Cpath d='M160 160a10 10 0 1 1-10-10'/%3E%3C/svg%3E",C=`
.wa{--wa-wall:light-dark(#efeae2,#0b141a);--wa-doodle:light-dark(#c9bfae,#2a3942);--wa-in:light-dark(#ffffff,#202c33);
  --wa-out:light-dark(#d9fdd3,#005c4b);--wa-ink:light-dark(#111b21,#e9edef);--wa-meta:light-dark(#667781,#8696a0);
  --wa-tick:#53bdeb;--wa-green:light-dark(#008069,#00a884);--wa-send:#00a884;--wa-on-send:#ffffff;
  --wa-badge:light-dark(#25d366,#00a884);--wa-on-badge:light-dark(#ffffff,#111b21);--wa-bar:light-dark(#f0f2f5,#202c33);
  --wa-panel:light-dark(#ffffff,#111b21);--wa-line:light-dark(#e9edef,#222d34);--wa-hover:light-dark(#f5f6f6,#202c33);
  --wa-active:light-dark(#f0f2f5,#2a3942);--wa-chip:light-dark(#ffffff,#182229);--wa-input:light-dark(#ffffff,#2a3942);
  --wa-bot:light-dark(#6d28d9,#c4b5fd);--wa-bot-soft:light-dark(#ede9fe,#2e1065);--wa-shadow:light-dark(#0b141a21,#00000059);
  --wa-note:light-dark(#fff5c4,#3a3520);--wa-note-ink:light-dark(#54656f,#e9edef);--wa-warn:light-dark(#b45309,#fbbf24);
  --wa-av:light-dark(#dfe5e7,#2a3942);--wa-av-ink:light-dark(#54656f,#d1d7db);--wa-bot-av:light-dark(#00a884,#00a884);
  color:var(--wa-ink)}
.wa *{box-sizing:border-box}

/* ── the list ── */
.wa-list{background:var(--wa-panel)}
.wa-search{background:var(--wa-bar);border:0;border-radius:8px;color:var(--wa-ink)}
.wa-search::placeholder{color:var(--wa-meta)}
.wa-row{display:flex;align-items:center;gap:12px;width:100%;padding:0 12px;text-align:right;background:transparent;border:0;cursor:pointer;color:inherit}
.wa-row:hover{background:var(--wa-hover)}
.wa-row[aria-current="true"]{background:var(--wa-active)}
.wa-row:focus-visible{outline:2px solid var(--wa-green);outline-offset:-2px}
.wa-row-body{flex:1;min-width:0;padding:12px 0;border-bottom:1px solid var(--wa-line)}
.wa-row-top,.wa-row-bottom{display:flex;align-items:center;justify-content:space-between;gap:8px}
.wa-name{font-size:16px;font-weight:500;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:var(--wa-ink)}
.wa-time{flex:none;font-size:12px;color:var(--wa-meta);font-variant-numeric:tabular-nums}
.wa-time.unread{color:var(--wa-badge);font-weight:600}
.wa-prev{display:flex;align-items:center;gap:4px;min-width:0;font-size:14px;color:var(--wa-meta)}
.wa-prev span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-prev.typing{color:var(--wa-green);font-weight:500}
.wa-unread{flex:none;min-width:20px;height:20px;padding:0 6px;border-radius:999px;background:var(--wa-badge);color:var(--wa-on-badge);font-size:12px;font-weight:700;display:inline-flex;align-items:center;justify-content:center}
.wa-tags{display:flex;align-items:center;gap:4px;flex:none}
.wa-tag{display:inline-flex;align-items:center;gap:3px;height:20px;padding:0 7px;border-radius:999px;font-size:11.5px;font-weight:600;white-space:nowrap}
.wa-tag.bot{background:var(--wa-bot-soft);color:var(--wa-bot)}
.wa-tag.hand{background:var(--wa-note);color:var(--wa-warn)}
.wa-sub{font-size:12px;color:var(--wa-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;margin-top:2px}

/* ── avatars ── */
.wa-av{flex:none;width:49px;height:49px;border-radius:50%;background:var(--wa-av);color:var(--wa-av-ink);display:grid;place-items:center;font-weight:700;font-size:16px;position:relative}
.wa-av.sm{width:40px;height:40px;font-size:15px}
.wa-av.lg{width:80px;height:80px;font-size:26px}
.wa-av.bot{background:var(--wa-bot-av);color:var(--wa-on-send)}

/* ── the open conversation ── */
.wa-pane{flex-direction:column;min-height:0;background:var(--wa-wall)}
.wa-head{display:flex;align-items:center;gap:10px;padding:8px 14px;min-height:60px;background:var(--wa-bar);border-bottom:1px solid var(--wa-line);flex:none}
.wa-head-name{font-size:16px;font-weight:600;color:var(--wa-ink);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-head-sub{font-size:13px;color:var(--wa-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;display:flex;align-items:center;gap:6px}
.wa-head-sub .on{color:var(--wa-green);font-weight:600}
.wa-head-sub .off{color:var(--wa-warn);font-weight:600}
.wa-head-sub .bot{color:var(--wa-bot);font-weight:600;display:inline-flex;align-items:center;gap:3px}
.wa-wall{position:relative;flex:1;min-height:0;background:var(--wa-wall);isolation:isolate}
.wa-wall::before{content:"";position:absolute;inset:0;z-index:-1;background:var(--wa-doodle);opacity:.38;pointer-events:none;
  -webkit-mask:url("${T}") 0 0/180px 180px repeat;mask:url("${T}") 0 0/180px 180px repeat}
.wa-scroll{height:100%;overflow-y:auto;padding:12px 6% 14px;display:flex;flex-direction:column;gap:2px;overscroll-behavior:contain}
.wa-day{align-self:center;margin:8px 0 6px;background:var(--wa-chip);color:var(--wa-meta);font-size:12.5px;font-weight:500;padding:5px 12px;border-radius:8px;box-shadow:0 1px .5px var(--wa-shadow)}
.wa-msg{display:flex;align-items:flex-end;gap:4px}
.wa-msg.out{justify-content:flex-end}
.wa-msg.in{justify-content:flex-start}
.wa-msg.first{margin-top:8px}
.wa-holder{position:relative;max-width:min(78%,560px)}
.wa-holder.reacted{margin-bottom:14px}
.wa-b{position:relative;padding:6px 9px 8px;border-radius:8px;font-size:14.2px;line-height:1.45;color:var(--wa-ink);box-shadow:0 1px .5px var(--wa-shadow);overflow-wrap:anywhere}
.wa-b::after{content:"";display:block;clear:both}
.wa-b.in{background:var(--wa-in)}
.wa-b.out{background:var(--wa-out)}
.wa-b.bare{background:transparent;box-shadow:none;padding:2px}
.wa-b.in.tail{border-top-left-radius:0}
.wa-b.out.tail{border-top-right-radius:0}
.wa-b.tail::before{content:"";position:absolute;top:0;width:8px;height:13px}
.wa-b.in.tail::before{left:-8px;background:linear-gradient(to bottom left,var(--wa-in) 50%,transparent 50%)}
.wa-b.out.tail::before{right:-8px;background:linear-gradient(to bottom right,var(--wa-out) 50%,transparent 50%)}
.wa-b.bare::before{display:none}
.wa-b .wa-text{white-space:pre-wrap;margin:0}
.wa-b .wa-text.big{font-size:36px;line-height:1.2}
.wa-meta{float:right;display:inline-flex;align-items:center;gap:3px;margin:8px 0 -5px 12px;font-size:11px;line-height:1;color:var(--wa-meta);font-variant-numeric:tabular-nums;direction:ltr;position:relative;top:2px}
.wa-meta svg{width:16px;height:16px}
.wa-tick-read{color:var(--wa-tick)}
.wa-tick{color:var(--wa-meta)}
.wa-by{display:flex;align-items:center;gap:3px;font-size:12.5px;font-weight:700;color:var(--wa-bot);margin-bottom:2px;direction:rtl}
.wa-by svg{width:16px;height:16px}
.wa-quote{margin:0 0 5px;padding:5px 8px;border-radius:6px;border-inline-start:4px solid var(--wa-green);background:var(--wa-bar);font-size:12.5px}
.wa-quote b{display:block;color:var(--wa-green);font-weight:600}
.wa-quote span{display:block;color:var(--wa-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-card{display:flex;align-items:center;gap:10px;padding:8px;border-radius:6px;background:var(--wa-bar);min-width:0;color:inherit;text-decoration:none}
.wa-card-ic{flex:none;width:40px;height:40px;border-radius:6px;display:grid;place-items:center;background:var(--wa-chip);color:var(--wa-green)}
.wa-card b{display:block;font-size:14px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-card small{display:block;font-size:12px;color:var(--wa-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-media{display:block;border-radius:6px;overflow:hidden;margin:-3px -6px 4px}
.wa-media img,.wa-media video{display:block;max-height:300px;width:auto;max-width:100%;object-fit:cover}
.wa-reacts{position:absolute;bottom:-14px;display:flex;align-items:center;gap:2px;padding:2px 6px;border-radius:999px;background:var(--wa-chip);box-shadow:0 1px 2px var(--wa-shadow);font-size:14px;line-height:1.2}
.wa-reacts.out{right:8px}
.wa-reacts.in{left:8px}
.wa-react{opacity:0;transition:opacity .15s}
.wa-msg:hover .wa-react,.wa-react[data-open="true"],.wa-react:focus-within{opacity:1}
.wa-typing{align-self:flex-end;display:flex;flex-direction:column;gap:2px;margin-top:8px;padding:6px 12px 9px;border-radius:8px;border-top-right-radius:0;background:var(--wa-out);box-shadow:0 1px .5px var(--wa-shadow);position:relative}
.wa-typing::before{content:"";position:absolute;top:0;right:-8px;width:8px;height:13px;background:linear-gradient(to bottom right,var(--wa-out) 50%,transparent 50%)}
.wa-dots{display:flex;gap:4px;padding:4px 0 0}
.wa-dots i{width:7px;height:7px;border-radius:50%;background:var(--wa-meta);animation:wa-dot 1s infinite}
.wa-dots i:nth-child(2){animation-delay:.15s}.wa-dots i:nth-child(3){animation-delay:.3s}
@keyframes wa-dot{0%,60%,100%{opacity:.3}30%{opacity:1}}
.wa-jump{position:absolute;bottom:12px;right:14px}

/* ── notes inside the conversation ── */
.wa-note{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:8px 14px;background:var(--wa-note);color:var(--wa-note-ink);font-size:13px;border-top:1px solid var(--wa-line)}
.wa-note p{flex:1;min-width:12rem;margin:0;line-height:1.5}
.wa-note svg{flex:none;color:var(--wa-warn)}

/* ── the reply box ── */
.wa-foot{flex:none;background:var(--wa-bar);padding:6px 10px 8px;border-top:1px solid var(--wa-line)}
.wa-compose{display:flex;align-items:flex-end;gap:8px}
.wa-pill{flex:1;min-width:0;display:flex;align-items:flex-end;gap:2px;background:var(--wa-input);border-radius:24px;padding:3px 6px;box-shadow:0 1px .5px var(--wa-shadow)}
.wa-pill textarea{flex:1;min-width:0;resize:none;border:0;outline:none;background:transparent;color:var(--wa-ink);font:inherit;font-size:15px;line-height:1.4;padding:9px 6px;max-height:128px}
.wa-pill textarea::placeholder{color:var(--wa-meta)}
.wa-pill .wa-ib{color:var(--wa-meta);background:transparent;border-radius:50%}
.wa-pill .wa-ib:hover{color:var(--wa-ink);background:var(--wa-hover)}
.wa-send{flex:none;width:46px;height:46px;min-width:46px;border-radius:50%;background:var(--wa-send);color:var(--wa-on-send);border:0;box-shadow:0 1px 2px var(--wa-shadow)}
.wa-send:hover{filter:brightness(1.06);background:var(--wa-send)}
.wa-send:disabled{opacity:.55}
.wa-attach{margin-bottom:6px;display:flex;align-items:center;gap:10px;padding:8px;border-radius:10px;background:var(--wa-input)}
.wa-err{margin-bottom:6px}

/* ── the bot's practice chat ── */
.wa-sandbox{border:1px solid var(--wa-line);border-radius:12px;overflow:hidden;display:flex;flex-direction:column;height:min(560px,70vh)}
.wa-trace{font-size:11.5px;color:var(--wa-meta);align-self:center;max-width:92%;text-align:center;background:var(--wa-chip);border-radius:8px;padding:3px 10px;margin:4px 0;direction:ltr;overflow-wrap:anywhere}
.wa-trace.bad{color:var(--wa-warn)}
@media (prefers-reduced-motion:reduce){.wa-dots i{animation:none}.wa-react{transition:none}}

/* ── a phone (the owner, 27/11: \xabحسّن واجهة واتساب الشات بنسخة الموبايل\xbb) ──
   The list takes the screen under a short header; an open conversation takes the WHOLE screen, over the app's bars, as
   WhatsApp does — under the kit's dialogs (z-50), so \xab⋮\xbb and \xabمحادثة جديدة\xbb still open above it. */
.wa-mob{display:none}
@media (max-width:1023.98px){
  .wa-top p{display:none}
  .wa-desk{display:none}
  .wa-mob{display:inline-flex}
  .wa-list{border-radius:12px;overflow:visible}
  .wa-panes,.wa-rows{overflow:visible}
  .wa-panes{padding-inline:8px}
  .wa-pane.wa-full{position:fixed;inset:0;z-index:45;border-radius:0;border:0;height:100dvh;
    padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
  .wa-pane.wa-full .wa-head{min-height:56px;padding:6px 8px}
  .wa-scroll{padding:10px 3% 12px}
  .wa-holder{max-width:86%}
  .wa-foot{padding:6px 6px 8px}
  .wa-head-sub{font-size:12px}
}
/* A narrow desk (a laptop, a half window): three columns left the conversation a strip. The customer column steps aside and
   \xab⋮\xbb brings it, as on a phone. */
@media (min-width:1024px) and (max-width:1279.98px){
  .wa-panes{grid-template-columns:300px 1fr}
  .wa-side{display:none}
  .wa-mob{display:inline-flex}
}
`;e.s(["WaStyle",0,function(){return(0,a.jsx)("style",{children:C})}],293514)},440746,e=>{"use strict";let a=e=>e.trim().split(/\s+/).map(e=>String.fromCodePoint(...e.split("-").map(e=>parseInt(e,16)))),t=[{key:"faces",label:"وجوه",emojis:a("1F600 1F603 1F604 1F601 1F606 1F605 1F602 1F923 1F60A 1F607 1F642 1F609 1F60C 1F60D 1F970 1F618 1F60B 1F61B 1F61C 1F92A 1F917 1F92D 1F914 1F910 1F610 1F611 1F636 1F60F 1F612 1F644 1F62C 1F634 1F637 1F912 1F973 1F60E 1F913 1F615 1F61F 1F641 1F62E 1F62F 1F632 1F633 1F97A 1F622 1F62D 1F631 1F616 1F61E 1F613 1F629 1F624 1F621 1F92F")},{key:"hands",label:"إيماءات",emojis:a("1F44D 1F44E 1F44C 270C-FE0F 1F91E 1F91F 1F919 1F44B 1F64F 1F44F 1F64C 1F450 1F932 1F91D 1F4AA 270B 1F590-FE0F 261D-FE0F 1F446 1F447 1F448 1F449 270D-FE0F 1FAF6 1F90C 1F440 1F64B 1F646 1F645 1F937 1F926")},{key:"hearts",label:"قلوب",emojis:a("2764-FE0F 1F9E1 1F49B 1F49A 1F499 1F49C 1F90D 1F5A4 1F90E 1F494 2763-FE0F 1F495 1F49E 1F493 1F497 1F496 1F498 1F49D 2665-FE0F 1F339 1F337 1F490 2728 2B50 1F31F 1F525 1F4AF")},{key:"shop",label:"تسوّق",emojis:a("1F6CD-FE0F 1F6D2 1F4E6 1F381 1F69A 1F6F5 1F3E0 1F3EA 1F4B0 1F4B5 1F4B3 1F9FE 1F3F7-FE0F 1F4DE 1F4F1 260E-FE0F 1F4CD 1F5FA-FE0F 23F0 231B 1F4C5 2705 2611-FE0F 2714-FE0F 274C 2757 2753 26A0-FE0F 1F514 1F4E2 1F195 1F193 1F4B8")},{key:"things",label:"أشياء",emojis:a("1F457 1F45A 1F455 1F456 1F454 1F460 1F45F 1F45C 1F45B 1F392 1F453 1F576-FE0F 231A 1F48D 1F484 1F9F4 1F9FC 1FA92 1F48A 1F9F8 1F380 1F4F7 1F4BB 1F3A7 1F50C 1F50B 1F511 2702-FE0F 1F4DD 1F4CE")},{key:"nature",label:"طبيعة وطعام",emojis:a("2600-FE0F 1F319 26C5 1F327-FE0F 2744-FE0F 1F308 1F338 1F33A 1F33B 1F340 1F334 1F34E 1F34A 1F34B 1F349 1F347 1F353 1F352 1F951 1F354 1F355 1F370 1F382 1F36B 1F36C 2615 1F375 1F964 1F389 1F38A")}],r=a("1F44D 2764-FE0F 1F602 1F62E 1F622 1F64F");e.s(["EMOJI_GROUPS",0,t,"QUICK_REACTIONS",0,r])}]);
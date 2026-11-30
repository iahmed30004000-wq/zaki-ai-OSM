module.exports=[90098,93224,234054,a=>{"use strict";var b=a.i(187924),c=a.i(572131),d=a.i(369880),e=a.i(396438),f=a.i(575731),g=a.i(448313),h=a.i(890075);let i=a=>new Date(a.getFullYear(),a.getMonth(),a.getDate()).getTime(),j=a=>{let b=new Date(a);return`${b.getFullYear()}-${b.getMonth()}-${b.getDate()}`};function k(a,b=new Date){let c=new Date(a),d=Math.round((i(b)-i(c))/864e5);return 0===d?"اليوم":1===d?"أمس":(0,h.arDate)(c)}let l=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"];function m(a){let b=new Map;for(let c of a){if("REACTION"!==c.messageType||!c.reactionToId)continue;let a=`${c.reactionToId}|${c.direction}`,d=b.get(a);(!d||new Date(c.createdAt).getTime()>=new Date(d.createdAt).getTime())&&b.set(a,c)}let c=new Map;for(let a of b.values()){if(!a.text)continue;let b=c.get(a.reactionToId)??[];b.push({emoji:a.text,mine:"OUTBOUND"===a.direction}),c.set(a.reactionToId,b)}return c}function n(a){if(!Number.isFinite(a)||a<0)return"0:00";let b=Math.floor(a);return`${Math.floor(b/60)}:${String(b%60).padStart(2,"0")}`}function o(a){return!a||a<=0?"":a>=1048576?`${(a/1048576).toFixed(1)} م.ب`:`${Math.max(1,Math.round(a/1024))} ك.ب`}let p=(a,b)=>`https://www.google.com/maps?q=${a},${b}`;a.s(["dayKey",0,j,"dayLabel",0,k,"formatBytes",0,o,"formatDuration",0,n,"initials",0,function(a,b){let c=(a||"").trim().split(/\s+/).filter(Boolean);return c.length>=2?(Array.from(c[0])[0]+Array.from(c[1])[0]).toUpperCase():1===c.length?Array.from(c[0]).slice(0,2).join("").toUpperCase():String(b??"").replace(/\D/g,"").slice(-2)||"؟"},"latestStamp",0,function(a){let b=0;for(let c of a){let a=new Date(c.updatedAt||c.createdAt).getTime();Number.isFinite(a)&&a>b&&(b=a)}return b?new Date(b).toISOString():""},"listTime",0,function(a,b=new Date){if(!a)return"";let c=new Date(a);if(Number.isNaN(c.getTime()))return"";let d=Math.round((i(b)-i(c))/864e5);return d<=0?(0,h.arTime)(c):1===d?"أمس":d<7?l[c.getDay()]:`${c.getDate()}/${c.getMonth()+1}/${String(c.getFullYear()).slice(-2)}`},"mapLink",0,p,"mergeMessages",0,function(a,b){if(0===b.length)return a;let c=new Map(a.map(a=>[a.id,a]));for(let a of b)c.set(a.id,{...c.get(a.id),...a});return[...c.values()].sort((a,b)=>new Date(a.createdAt).getTime()-new Date(b.createdAt).getTime())},"reactionsByTarget",0,m],93224);let q={TEXT:"رسالة",IMAGE:"صورة",AUDIO:"رسالة صوتية",VIDEO:"فيديو",DOCUMENT:"ملف",STICKER:"ملصق",LOCATION:"موقع",CONTACTS:"جهة اتصال",REACTION:"تفاعل",INTERACTIVE:"رد على زر",BUTTON:"رد على زر",TEMPLATE:"قالب",UNSUPPORTED:"رسالة غير مدعومة"};var r=a.i(478580);let s=[1,1.5,2];function t({src:a,voice:g,mine:h}){let i=(0,c.useRef)(null),[j,k]=(0,c.useState)(!1),[l,m]=(0,c.useState)(0),[o,p]=(0,c.useState)(0),[q,r]=(0,c.useState)(1),[u,v]=(0,c.useState)(!1);(0,c.useEffect)(()=>{let a=i.current;if(!a)return;let b=()=>m(a.currentTime),c=()=>p(Number.isFinite(a.duration)?a.duration:0),d=()=>{k(!1),m(0)},e=()=>k(!1),f=()=>{k(!0),document.querySelectorAll("audio").forEach(b=>{b!==a&&b.pause()})},g=()=>v(!0);return a.addEventListener("timeupdate",b),a.addEventListener("loadedmetadata",c),a.addEventListener("durationchange",c),a.addEventListener("ended",d),a.addEventListener("pause",e),a.addEventListener("play",f),a.addEventListener("error",g),()=>{a.removeEventListener("timeupdate",b),a.removeEventListener("loadedmetadata",c),a.removeEventListener("durationchange",c),a.removeEventListener("ended",d),a.removeEventListener("pause",e),a.removeEventListener("play",f),a.removeEventListener("error",g)}},[]);let w=o||0;return(0,b.jsxs)("div",{className:"flex items-center gap-2 min-w-0 w-56 max-w-full",dir:"ltr",children:[(0,b.jsx)("audio",{ref:i,src:a,preload:"none",className:"hidden"}),(0,b.jsx)("span",{"aria-hidden":"true",className:`shrink-0 w-9 h-9 rounded-full flex items-center justify-center ${h?"bg-[var(--sys-primary)] text-[var(--sys-primary-foreground)]":"bg-[var(--sys-surface-strong)] text-[var(--sys-muted-foreground)]"}`,children:(0,b.jsx)(d.RiMicLine,{className:"w-4 h-4"})}),(0,b.jsx)(f.IconButton,{size:"sm",label:j?"إيقاف مؤقت":g?"تشغيل الرسالة الصوتية":"تشغيل الملف الصوتي",onClick:()=>{let a=i.current;a&&(a.paused?(v(!1),a.playbackRate=q,a.play().catch(()=>v(!0))):a.pause())},className:"shrink-0",children:j?(0,b.jsx)(d.RiPauseLine,{className:"w-5 h-5"}):(0,b.jsx)(d.RiPlayLine,{className:"w-5 h-5"})}),(0,b.jsxs)("div",{className:"flex-1 min-w-0",children:[(0,b.jsx)("input",{type:"range",min:0,max:w||1,step:.1,value:Math.min(l,w||1),disabled:!w,"aria-label":"موضع التشغيل",onChange:a=>{let b=Number(a.target.value);i.current&&(i.current.currentTime=b),m(b)},className:"w-full h-1.5 accent-[var(--sys-primary)] cursor-pointer disabled:cursor-default"}),(0,b.jsxs)("div",{className:"flex items-center justify-between text-note text-[var(--sys-muted-foreground)] tabular-nums",children:[(0,b.jsx)("span",{children:u?"تعذّر التشغيل":n(j||l?l:w)}),w>0&&(0,b.jsx)("span",{children:n(w)})]})]}),(0,b.jsxs)(e.Button,{variant:"quiet",size:"sm",onClick:()=>{let a=s[(s.indexOf(q)+1)%s.length];r(a),i.current&&(i.current.playbackRate=a)},"aria-label":`سرعة التشغيل ${q}\xd7`,className:"shrink-0 tabular-nums",children:[q,"×"]})]})}let u=a=>q[a]??q.UNSUPPORTED;function v(a){let b=(a||"").trim();if(!b||b.length>24||!/^(?:\p{Extended_Pictographic}|\p{Emoji_Modifier}|\u{FE0F}|\u{200D}|\s)+$/u.test(b))return!1;let c=b.match(/\p{Extended_Pictographic}/gu)??[];return c.length>=1&&c.length<=3}function w({status:a,error:c}){return"FAILED"===a?(0,b.jsx)("span",{className:"inline-flex items-center text-[var(--sys-destructive)]",title:c||"لم تُرسل","aria-label":c?`لم تُرسل: ${c}`:"لم تُرسل",role:"img",children:(0,b.jsx)(d.RiErrorWarningLine,{})}):"READ"===a?(0,b.jsx)(d.RiCheckDoubleLine,{role:"img","aria-label":"قُرئت",className:"wa-tick-read"}):"DELIVERED"===a?(0,b.jsx)(d.RiCheckDoubleLine,{role:"img","aria-label":"وصلت",className:"wa-tick"}):"SENT"===a?(0,b.jsx)(d.RiCheckLine,{role:"img","aria-label":"أُرسلت",className:"wa-tick"}):(0,b.jsx)(d.RiTimeLine,{role:"img","aria-label":"قيد الإرسال",className:"wa-tick"})}function x({state:a,onRetry:c}){return(0,b.jsxs)("div",{className:"wa-card",children:[(0,b.jsx)(d.RiErrorWarningLine,{className:"w-4 h-4 shrink-0"}),(0,b.jsx)("span",{className:"flex-1 text-note",children:"TOO_LARGE"===a?"الملف أكبر من الحد الذي نحفظه":"تعذّر تحميل الملف من واتساب"}),"FAILED"===a&&(0,b.jsx)(e.Button,{variant:"quiet",size:"sm",onClick:c,className:"shrink-0",children:"إعادة المحاولة"})]})}function y({m:a,mine:e,onOpenImage:f}){let[g,h]=(0,c.useState)(0),[i,j]=(0,c.useState)(!1),k=a.media,l=k?g?`${k.url}?retry=${g}`:k.url:"",m=()=>{j(!1),h(a=>a+1)},n=k&&("TOO_LARGE"===k.state||i)?"TOO_LARGE"===k.state?"TOO_LARGE":"FAILED":null,q=a.text?(0,b.jsx)("p",{className:"wa-text",dir:"auto",children:a.text}):null;switch(a.messageType){case"IMAGE":if(!k)break;return(0,b.jsxs)(b.Fragment,{children:[n?(0,b.jsx)(x,{state:n,onRetry:m}):(0,b.jsx)("a",{href:l,target:"_blank",rel:"noopener noreferrer",onClick:b=>{b.preventDefault(),f(l,a.text)},className:"wa-media focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]","aria-label":"فتح الصورة",children:(0,b.jsx)("img",{src:l,alt:a.text||"صورة",loading:"lazy",onError:()=>j(!0)})}),q]});case"STICKER":if(!k)break;return n?(0,b.jsx)(x,{state:n,onRetry:m}):(0,b.jsx)("img",{src:l,alt:"ملصق",loading:"lazy",onError:()=>j(!0),className:"block object-contain",style:{width:128,height:128}});case"AUDIO":if(!k)break;return n?(0,b.jsx)(x,{state:n,onRetry:m}):(0,b.jsx)(t,{src:l,voice:k.voice,mine:e});case"VIDEO":if(!k)break;return(0,b.jsxs)(b.Fragment,{children:[n?(0,b.jsx)(x,{state:n,onRetry:m}):(0,b.jsx)("span",{className:"wa-media",children:(0,b.jsx)("video",{src:l,controls:!0,preload:"metadata",onError:()=>j(!0),children:(0,b.jsx)("track",{kind:"captions"})})}),q]});case"DOCUMENT":if(!k)break;return(0,b.jsxs)(b.Fragment,{children:[n?(0,b.jsx)(x,{state:n,onRetry:m}):(0,b.jsxs)("div",{className:"wa-card",children:[(0,b.jsx)("span",{className:"wa-card-ic",children:(0,b.jsx)(d.RiFileTextLine,{className:"w-5 h-5"})}),(0,b.jsxs)("div",{className:"flex-1 min-w-0",children:[(0,b.jsx)("b",{dir:"auto",children:k.fileName||"ملف"}),(0,b.jsx)("small",{dir:"ltr",children:[(k.mimeType||"").split("/")[1]?.split(";")[0]?.toUpperCase(),o(k.size)].filter(Boolean).join(" · ")})]}),(0,b.jsx)("a",{href:`${k.url}?download=1`,download:k.fileName||!0,"aria-label":"تنزيل الملف",title:"تنزيل الملف",className:"shrink-0 inline-flex items-center justify-center w-11 h-11 rounded-lg text-[var(--sys-primary)] hover:bg-[var(--sys-primary-soft)] focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]",children:(0,b.jsx)(d.RiDownloadLine,{className:"w-5 h-5"})})]}),q]});case"LOCATION":if(!a.location)break;return(0,b.jsxs)("a",{href:p(a.location.latitude,a.location.longitude),target:"_blank",rel:"noopener noreferrer",className:"wa-card focus:outline-none focus-visible:ring-2 focus-visible:ring-[var(--sys-primary)]",children:[(0,b.jsx)("span",{className:"wa-card-ic",children:(0,b.jsx)(d.RiMapPinLine,{className:"w-5 h-5"})}),(0,b.jsxs)("span",{className:"flex-1 min-w-0",children:[(0,b.jsx)("b",{dir:"auto",children:a.location.name||"موقع مُرسَل"}),(0,b.jsx)("small",{dir:"auto",children:a.location.address||`${a.location.latitude.toFixed(5)}, ${a.location.longitude.toFixed(5)}`}),(0,b.jsx)("small",{children:"فتح على الخريطة"})]})]});case"CONTACTS":if(!a.contacts?.length)break;return(0,b.jsx)("div",{className:"space-y-1.5",children:a.contacts.map((a,c)=>(0,b.jsxs)("div",{className:"wa-card",children:[(0,b.jsx)("span",{className:"wa-card-ic",children:(0,b.jsx)(d.RiUserLine,{className:"w-5 h-5"})}),(0,b.jsxs)("span",{className:"flex-1 min-w-0",children:[(0,b.jsx)("b",{dir:"auto",children:a.name||"جهة اتصال"}),a.phones.map(a=>(0,b.jsx)("small",{dir:"ltr",children:a},a))]})]},c))});case"INTERACTIVE":case"BUTTON":return(0,b.jsxs)(b.Fragment,{children:[(0,b.jsxs)("p",{className:"flex items-center gap-1 text-note text-[var(--sys-muted-foreground)]",children:[(0,b.jsx)(d.RiReplyLine,{className:"w-4 h-4"})," ",u(a.messageType)]}),(0,b.jsx)("p",{className:"wa-text font-semibold",dir:"auto",children:a.text||"—"})]});case"UNSUPPORTED":return(0,b.jsx)("p",{className:"italic text-[var(--sys-muted-foreground)]",children:"رسالة لا يعرضها واتساب للأعمال — افتحها من هاتف الزبون إن لزم."})}return"TEXT"===a.messageType||"TEMPLATE"===a.messageType||a.text?(0,b.jsx)("p",{className:`wa-text${v(a.text)?" big":""}`,dir:"auto",children:a.text||""}):(0,b.jsx)("p",{className:"italic text-[var(--sys-muted-foreground)]",children:u(a.messageType)})}function z({message:a,reactions:e=[],onOpenImage:f,onReact:g,first:i=!0,botName:j}){let k="OUTBOUND"===a.direction,[l,m]=(0,c.useState)(!1),n="STICKER"===a.messageType||"TEXT"===a.messageType&&v(a.text),o=e.find(a=>a.mine)?.emoji??null,p=k?"out":"in";return(0,b.jsxs)("div",{className:`wa-msg ${p}${i?" first":""}`,"data-message-id":a.id,children:[k&&g&&(0,b.jsx)(A,{picking:l,setPicking:m,onPick:b=>g(a.id,b===o?"":b)}),(0,b.jsxs)("div",{className:`wa-holder${e.length?" reacted":""}`,children:[(0,b.jsxs)("div",{className:`wa-b ${p}${n?" bare":i?" tail":""}`,children:[k&&a.byBot&&(0,b.jsxs)("span",{className:"wa-by",children:[(0,b.jsx)(d.RiSparkling2Line,{"aria-hidden":"true"}),j||"البوت"]}),a.replyTo&&(0,b.jsxs)("div",{className:"wa-quote",children:[(0,b.jsx)("b",{children:"OUTBOUND"===a.replyTo.direction?"أنت":"الزبون"}),(0,b.jsx)("span",{dir:"auto",children:a.replyTo.text||u(a.replyTo.messageType)})]}),(0,b.jsx)(y,{m:a,mine:k,onOpenImage:f}),(0,b.jsxs)("span",{className:"wa-meta",children:[(0,b.jsx)("span",{children:(0,h.arTime)(a.createdAt)}),k&&(0,b.jsx)(w,{status:a.status,error:a.statusError})]})]}),e.length>0&&(0,b.jsx)("div",{className:`wa-reacts ${p}`,children:e.map(a=>(0,b.jsx)("span",{role:"img","aria-label":a.mine?`تفاعلك ${a.emoji}`:`تفاعل الزبون ${a.emoji}`,children:a.emoji},`${a.emoji}-${a.mine}`))})]}),!k&&g&&(0,b.jsx)(A,{picking:l,setPicking:m,onPick:b=>g(a.id,b===o?"":b)})]})}function A({picking:a,setPicking:c,onPick:e}){return(0,b.jsxs)("div",{className:"wa-react relative shrink-0","data-open":a?"true":"false",children:[(0,b.jsx)(f.IconButton,{size:"sm",label:"تفاعل مع الرسالة",onClick:()=>c(!a),"aria-expanded":a,children:(0,b.jsx)(d.RiEmotionLine,{className:"w-4 h-4"})}),a&&(0,b.jsx)("div",{role:"group","aria-label":"اختر تفاعلاً",className:"absolute bottom-full mb-1 left-1/2 -translate-x-1/2 z-10 flex items-center gap-0.5 p-1 rounded-full bg-[var(--sys-card)] shadow-overlay",children:r.QUICK_REACTIONS.map(a=>(0,b.jsx)(f.IconButton,{size:"sm",label:`تفاعل ${a}`,onClick:()=>{c(!1),e(a)},children:(0,b.jsx)("span",{className:"text-lg leading-none",children:a})},a))})]})}a.s(["ThreadView",0,function({messages:a,hasOlder:h,loadingOlder:i,onLoadOlder:l,onReact:n,botName:o,botTyping:p=!1}){let q=(0,c.useRef)(null),r=(0,c.useRef)(!0),[s,t]=(0,c.useState)(!1),[u,v]=(0,c.useState)(null),w=(0,c.useMemo)(()=>m(a),[a]),x=(0,c.useMemo)(()=>a.filter(a=>"REACTION"!==a.messageType||!a.reactionToId),[a]),y=x.length?x[x.length-1].id:"",A=x.length?x[0].id:"",B=(0,c.useRef)(A),C=(0,c.useRef)(0);return(0,c.useLayoutEffect)(()=>{let a=q.current;a&&(B.current&&A!==B.current&&C.current?a.scrollTop=a.scrollHeight-C.current+a.scrollTop:r.current&&(a.scrollTop=a.scrollHeight),B.current=A,C.current=a.scrollHeight)},[y,A,p]),(0,c.useEffect)(()=>{let a=q.current;if(!a)return;let b=()=>{let b=a.scrollHeight-a.scrollTop-a.clientHeight<80;r.current=b,t(!b),C.current=a.scrollHeight};return a.addEventListener("scroll",b,{passive:!0}),()=>a.removeEventListener("scroll",b)},[]),(0,b.jsxs)("div",{className:"wa-wall",children:[(0,b.jsxs)("div",{ref:q,className:"wa-scroll",dir:"ltr","aria-live":"polite","aria-relevant":"additions",children:[h&&(0,b.jsx)("div",{className:"flex justify-center pb-2",children:(0,b.jsx)(e.Button,{variant:"secondary",size:"sm",onClick:l,loading:i,children:"عرض الرسائل الأقدم"})}),x.map((a,d)=>{let e=0===d||j(a.createdAt)!==j(x[d-1].createdAt),f=e||x[d-1].direction!==a.direction;return(0,b.jsxs)(c.default.Fragment,{children:[e&&(0,b.jsx)("div",{className:"wa-day",role:"separator","aria-label":k(a.createdAt),dir:"rtl",children:k(a.createdAt)}),(0,b.jsx)(z,{message:a,first:f,botName:o,reactions:w.get(a.id),onOpenImage:(a,b)=>v({src:a,caption:b}),onReact:"REACTION"===a.messageType?void 0:n})]},a.id)}),p&&(0,b.jsxs)("div",{className:"wa-typing",role:"status","aria-label":`${o||"البوت"} يكتب…`,children:[(0,b.jsxs)("span",{className:"wa-by",children:[(0,b.jsx)(d.RiSparkling2Line,{"aria-hidden":"true"}),o||"البوت"]}),(0,b.jsxs)("span",{className:"wa-dots","aria-hidden":"true",children:[(0,b.jsx)("i",{}),(0,b.jsx)("i",{}),(0,b.jsx)("i",{})]})]})]}),s&&(0,b.jsx)("div",{className:"wa-jump",children:(0,b.jsx)(f.IconButton,{variant:"secondary",label:"الانتقال إلى أحدث رسالة",className:"shadow-overlay rounded-full",onClick:()=>{let a=q.current;a&&a.scrollTo({top:a.scrollHeight,behavior:"smooth"})},children:(0,b.jsx)(d.RiArrowDownLine,{className:"w-5 h-5"})})}),(0,b.jsx)(g.Modal,{isOpen:!!u,onClose:()=>v(null),title:"صورة",maxWidth:"4xl",children:u&&(0,b.jsxs)("figure",{className:"flex flex-col items-center gap-3",children:[(0,b.jsx)("img",{src:u.src,alt:u.caption||"صورة",className:"max-h-[75vh] w-auto max-w-full rounded-lg object-contain"}),u.caption&&(0,b.jsx)("figcaption",{className:"text-sm text-[var(--sys-heading)] whitespace-pre-wrap break-words",dir:"auto",children:u.caption}),(0,b.jsx)("a",{href:`${u.src}${u.src.includes("?")?"&":"?"}download=1`,className:"text-sm font-semibold text-[var(--sys-primary)] hover:underline",children:"تنزيل الصورة"})]})})]})}],90098);let B="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 26c0-6 5-10 11-10h16c6 0 11 4 11 10v7c0 6-5 10-11 10H33l-9 7v-7c-4-2-6-5-6-9z'/%3E%3Ccircle cx='132' cy='28' r='8'/%3E%3Cpath d='M98 74l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z'/%3E%3Cpath d='M30 120c-5-7 5-14 10-7 5-7 15 0 10 7l-10 10z'/%3E%3Cpath d='M128 128h26M141 115v26'/%3E%3Cpath d='M52 72q9-9 18 0t18 0'/%3E%3Crect x='146' y='70' width='20' height='14' rx='4'/%3E%3Cpath d='M76 160l9-9 9 9'/%3E%3Cpath d='M8 166h18'/%3E%3Ccircle cx='96' cy='126' r='3'/%3E%3Cpath d='M160 160a10 10 0 1 1-10-10'/%3E%3C/svg%3E",C=`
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
  -webkit-mask:url("${B}") 0 0/180px 180px repeat;mask:url("${B}") 0 0/180px 180px repeat}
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
`;a.s(["WaStyle",0,function(){return(0,b.jsx)("style",{children:C})}],234054)}];

//# sourceMappingURL=src_components_whatsapp_ThreadView_tsx_0c9lv00._.js.map
module.exports=[144092,772153,914876,e=>{"use strict";var t=e.i(209301),r=e.i(549627),n=e.i(72732),o=e.i(130689),a=o,i=e.i(469719);let s=Object.freeze({tall:"الطولي",wide:"العرضي"}),l=e=>e.width>e.height?"wide":"tall",d=["name","phones","address","cod","barcode","logo","storeName","courierName","ref","items","offer","note","qr","supportPhone","text","line"],c=(e,t,r={})=>({ar:e,size:t,required:!1,most:1,align:null!==t,...r}),h=Object.freeze({name:c("اسم الزبون",{start:14,min:13,max:40},{required:!0}),phones:c("أرقام الهاتف",{start:17,min:12,max:40},{required:!0}),address:c("العنوان",{start:11,min:9,max:30},{required:!0}),cod:c("المبلغ عند الاستلام",{start:24,min:15,max:60},{required:!0,align:!1}),barcode:c("باركود شركة الشحن",null,{required:!0}),logo:c("الشعار",null,{align:!0}),storeName:c("اسم المتجر",{start:13,min:7,max:40}),courierName:c("اسم شركة الشحن",{start:10,min:7,max:30}),ref:c("رقم الطلب",{start:10,min:7,max:30}),items:c("المنتجات والكميات",{start:11,min:8,max:24},{align:!1}),offer:c("بطاقة العرض",{start:10.5,min:8,max:24}),note:c("ملاحظة الزبون",{start:9,min:7.5,max:20}),qr:c("رمز QR لرقم الطلب",null),supportPhone:c("رقم الاستفسار",{start:9,min:7,max:24}),text:c("نص حر",{start:10,min:7,max:40},{most:4}),line:c("خط فاصل",null,{most:8})}),p=d.filter(e=>h[e].required),u=i.z.number().int(),m=i.z.strictObject({v:i.z.literal(1),paper:i.z.strictObject({width:u.min(70).max(300),height:u.min(70).max(300)}),blocks:i.z.array(i.z.strictObject({type:i.z.string(),x:u,y:u,w:u,h:u,size:i.z.number().optional(),align:i.z.enum(["right","center","left"]).optional(),hidden:i.z.boolean().optional(),text:i.z.string().max(240).optional()})).max(28)}),f=(e,t)=>e.x<t.x+t.w&&t.x<e.x+e.w&&e.y<t.y+t.h&&t.y<e.y+e.h,b=/[\p{Cc}\p{Zl}\p{Zp}\p{Bidi_Control}]/u;e.s(["BLOCK_INFO",0,h,"GRID",0,1e3,"ORIENTATIONS",0,["tall","wide"],"ORIENTATION_AR",0,s,"orientationOf",0,l,"parseLayout",0,function(e){let t=(e,t)=>({ok:!1,code:e,errorAr:t}),r=m.safeParse(e);if(!r.success)return r.error.issues.some(e=>"paper"===e.path[0])?t("BAD_PAPER","مقاس ورقة التصميم لازم يكون بالمليمتر، من 70 لـ300."):t("INVALID_LAYOUT","التصميم مش مفهوم: في خانة ناقصة أو زايدة.");let n=[];for(let e of r.data.blocks){let r;if(!d.includes(e.type))return t("UNKNOWN_BLOCK","في قطعة بالتصميم مش من قطع البوليصة.");let o=e.type,a=h[o];if(a.required&&e.hidden)return t("REQUIRED_LOCKED",`\xab${a.ar}\xbb ما بتنخفى: شركة الشحن بتشتغل عليها.`);if(e.x<0||e.y<0||e.w<5||e.h<5||e.x+e.w>1e3||e.y+e.h>1e3)return t("OUT_OF_PAPER",`\xab${a.ar}\xbb طالعة برّا الورقة أو مربّعها صغير كتير.`);if(void 0!==e.size){if(!a.size)return t("INVALID_LAYOUT",`\xab${a.ar}\xbb ما إلها حجم خط.`);if(e.size<a.size.min||e.size>a.size.max||!Number.isInteger(2*e.size))return t("BAD_SIZE",`حجم خط \xab${a.ar}\xbb لازم يكون من ${a.size.min} لـ${a.size.max}.`)}if(void 0!==e.align&&!a.align)return t("INVALID_LAYOUT",`\xab${a.ar}\xbb ما إلها محاذاة.`);if("text"===o){let n=function(e){if("string"!=typeof e)return null;let t=e.split(/\r?\n/).map(e=>e.trim()).filter(Boolean);if(!t.length||t.length>3||t.some(e=>b.test(e)))return null;let r=t.join("\n");return r.length<=120?r:null}(e.text);if(null===n)return t("BAD_TEXT","النص الحر لازم يكون من حرف لـ120 حرف، وعلى 3 أسطر بالكتير.");r=n}else if(void 0!==e.text)return t("INVALID_LAYOUT",`\xab${a.ar}\xbb ما بتقبل نص.`);n.push({type:o,x:e.x,y:e.y,w:e.w,h:e.h,...void 0!==e.size?{size:e.size}:{},...void 0!==e.align?{align:e.align}:{},...e.hidden?{hidden:!0}:{},...void 0!==r?{text:r}:{}})}let o=p.find(e=>!n.some(t=>t.type===e));if(o)return t("MISSING_REQUIRED",`\xab${h[o].ar}\xbb لازم تكون بالتصميم: شركة الشحن بتشتغل عليها.`);for(let e of d){let r=n.filter(t=>t.type===e).length,o=h[e];if(r>o.most)return t("DUPLICATE_BLOCK",1===o.most?`\xab${o.ar}\xbb مكرّرة.`:`\xab${o.ar}\xbb: بالكتير ${o.most}.`)}let[a]=function(e){let t=[];for(let r=0;r<e.length;r++)for(let n=r+1;n<e.length;n++)!e[r].hidden&&!e[n].hidden&&f(e[r],e[n])&&t.push([r,n]);return t}(n);return a?t("OVERLAP",`\xab${h[n[a[0]].type].ar}\xbb و\xab${h[n[a[1]].type].ar}\xbb فوق بعض. بعّدهم.`):{ok:!0,value:{v:1,paper:{width:r.data.paper.width,height:r.data.paper.height},blocks:n}}}],772153);let g={ء:[.45,.45],آ:[.32,.32],أ:[.32,.32],ؤ:[.54,.54],إ:[.32,.32],ئ:[.46,.98],ا:[.32,.32],ب:[.46,.94],ة:[.6,.6],ت:[.46,.94],ث:[.46,.94],ج:[.76,.76],ح:[.76,.76],خ:[.76,.76],د:[.55,.55],ذ:[.55,.55],ر:[.47,.47],ز:[.47,.47],س:[1.18,1.42],ش:[1.18,1.42],ص:[1.04,1.43],ض:[1.04,1.43],ط:[.87,.87],ظ:[.87,.87],ع:[.62,.72],غ:[.62,.72],ـ:[.3,.3],ف:[.62,1.03],ق:[.62,1],ك:[.63,.86],ل:[.44,.78],م:[.67,.69],ن:[.44,.79],ه:[.62,.62],و:[.54,.54],ى:[.46,.98],ي:[.47,.98],پ:[.46,.94],چ:[.76,.76],ژ:[.47,.47],گ:[.65,1.02]},w=/\p{M}|\p{Cf}/u,x=/\p{Extended_Pictographic}|\p{Regional_Indicator}/u,y=e=>e<592||e>=1536&&e<=1791;function v(e,t,r){let n=(0,o.ems)(t,r);return n>0?e/Math.max(1,function(e,t){let r=[...e],n=0;for(let e=0;e<r.length;e++){let o=r[e],a=g[o];if(a){let o=e+1;for(;o<r.length&&w.test(r[o]);)o++;n+=a[o<r.length&&g[r[o]]?0:1]*(t?1:.9)}else" "===o?n+=.34:w.test(o)?n+=0:x.test(o)?n+=1.4:"﷽"===o?n+=7:"W"===o||"m"===o||"%"===o?n+=t?1.2:1:"M"===o||"w"===o||"@"===o||"—"===o?n+=.95:o>="A"&&o<="Z"?n+=t?.78:.72:y(o.codePointAt(0))?n+=t?.66:.6:n+=1.5}return n}(t,r)/n):e}let $=e=>e-Math.max(.8,.02*e);function k(e){let t=(0,n.todaysBarcode)(e);return{width:t.width,bar:Math.max(t.bar,(0,a.barHeight)((0,a.paperOf)(e)))}}let A={storeName:"storeName",courierName:"courierName",ref:"ref",items:"items",note:"note",qr:"qr",supportPhone:"supportPhone",offer:"offer"};function M(e,t,r){let n=h[t.type].size,o=r?a.COURIER_FLOOR[r]*e.paper.floor:n.min;var i=Math.max(o,(t.size??n.start)*(0,a.clamp)(e.paper.base,.72,2.2)),s=!0===e.opts.atStartSize;let l=[];for(let e=i;e>o+.001;e-=.5)l.push(e*a.PT_MM);return s?[l[0]??o*a.PT_MM]:(l.push(o*a.PT_MM),l)}let O=(e,t={})=>(function(e,t,r={}){let n=(0,a.sizesAt)(e,t,1);return{...n,of:e=>r[e]??n.of(e)}})(e.paper,(0,a.clamp)(e.paper.base,.72,2.2),t);function q(e,t,r,n){let o=e=>e&&e.h<=r.h-.3?e.html:null,i=v($(r.w),n.text,n.bold),s=Math.max(0,...n.text.split(/\s+/).map(e=>(0,a.ems)(e,n.bold)));for(let r of e){let e=s*r<=i-(n.frame??0)?o(t(r,i)):null;if(null!==e)return e}return o(t(e[e.length-1],r.w-.3))}let E=(e,t)=>({text:e,bold:!0,frame:t}),S=(e,t,r)=>({...r(t),html:r(e.w-.3).html}),T=(e,t,r,n=a.LH)=>({html:e,h:t*r*n}),z=e=>e.list.map(e=>`${e.name} ${e.variant??""}`).join(" ");function P(e,t,r,o,i,s={}){var l;let d,c,p,u={paper:d=(0,a.paperOf)(r),x:d.pad,y:d.pad,w:r.width-2*d.pad-2*a.OUTLINE_MM,h:r.height-2*d.pad-2*a.OUTLINE_MM},m=(0,a.orderOf)(t,o,i),f={o:m,paper:u.paper,size:r,opts:s},b=e.blocks.map((e,t)=>({b:e,index:t,box:{x:(0,a.r2)(e.x/1e3*u.w),y:(0,a.r2)(e.y/1e3*u.h),w:(0,a.r2)(e.w/1e3*u.w),h:(0,a.r2)(e.h/1e3*u.h)}})).filter(e=>{var t;let r;return!e.b.hidden&&(t=e.b.type,!(r=A[t])||i?.[r]!==!1)}),g=e=>b.find(t=>t.b.type===e),w=new Map,x=[],y=(e,t)=>{null===t?x.push(e.b.type):w.set(e.index,t)},N=g("offer"),C={...m,offer:null,ticketAt:-1},L=N?function(e,t,r){let{offer:n,ticketAt:o,list:i}=e.o;if(!n)return"";let s=i.length>1?`${n} — ${i[o].name}`:n;return q(M(e,t),(t,n)=>{let o=S(r,n,r=>(0,a.ticket)(s,O(e,{offer:t}),r));return o.w<=n?o:null},r,E(s))}(f,N.b,N.box):null,I=void 0!==N&&null!==L,R=!N||I?C:m,j=g("items"),_=j&&m.list.length?function(e,t,r,n){let o,i=(o=e.paper,{...o,orient:r.h>=.8*r.w?"tall":r.w>=1.15*r.h?"wide":"square"}),s=(t,o)=>{let s=(0,a.sizesAt)(e.paper,t,1);return(1===n.list.length?(0,a.single)(n,i,s,o,r.h-.3):null)??(0,a.list)(n,i,s,o,r.h-.3)},l=v($(r.w),z(n),!0),d=function(e,t){let r=h.items.size,n=(0,a.clamp)(e.paper.base*(t.size??r.start)/r.start,.72,2.2),o=[];for(let e=n;e>.72;e=(0,a.r2)(e-.03))o.push(e);return o.push(.72),e.opts.atStartSize?[o[0]]:o}(e,t);for(let e of d){let t=s(e,l);if(t)return t.html}return s(d[d.length-1],r.w-.3)?.html??null}(f,j.b,j.box,R):"",D=void 0!==j&&null===_;N&&y(N,I?L:j?"":null);let F=g("note"),B=F?function(e,t,r){if(!e.o.note)return"";let o=`ملاحظة: ${e.o.note}`;return q(M(e,t),(t,r)=>({html:`<p class="wb-note" style="font-size:${(0,a.r2)(t)}mm"><b>ملاحظة:</b> ${(0,n.esc)(e.o.note)}</p>`,h:(0,a.lines)(o,t,r,!1)*t*a.LH+.9}),r,{text:o,bold:!1})}(f,F.b,F.box):"",H=void 0!==F&&null===B,W=D?N?m:C:{...m,list:[],offer:null,ticketAt:-1},U={...u.paper,iw:v($(u.paper.iw),`${z(W)} ${H?m.note:""}`,!0)},Y=D||H?(0,a.contentsPages)(W,U,H).map(e=>e.html):[];if(j)if(D){let e=(0,a.sizesAt)(u.paper,.72,1);y(j,Y.length?(0,a.pointer)(m,e,j.box.w-.3,j.box.h-.3,Y.length)?.html??null:null)}else y(j,_);F&&y(F,H?Y.length?(l=F.box,c=Y.length>1?"ملاحظة الزبون بالأوراق التالية":"ملاحظة الزبون بالورقة الثانية",p=7.5*a.PT_MM,(0,a.lines)(c,p,l.w-.3,!0)*p*a.LH<=l.h-.3?`<p class="wb-elsewhere" style="font-size:${(0,a.r2)(p)}mm">${c}</p>`:null):null:B);let K=void 0!==g("ref");for(let e of b){let{b:t,box:r}=e;switch(t.type){case"name":y(e,function(e,t,r){return q(M(e,t,"name"),(t,r)=>T((0,a.nameHtml)(e.o.l.name,t),(0,a.lines)(e.o.l.name,t,r,!0),t),r,E(e.o.l.name))}(f,t,r));break;case"phones":y(e,function(e,t,r){let n=e.o.l.phones.filter(Boolean);if(!n.length)return"";let o=Math.max(1,...n.map(a.phoneEms)),i=O(e).floorOf("phone"),s=r.w-.3;return q(M(e,t,"phone"),e=>{let t=Math.max(i,(0,a.r2)(Math.min(e,s/(1.05*o)))),r=(0,a.packRows)(n.map(e=>(0,a.phoneEms)(e)*t),s,4);return T((0,a.phonesHtml)(n,t,e=>(0,a.phoneEms)(e)*t>s),r,t,1.2)},r,E(""))}(f,t,r));break;case"address":y(e,function(e,t,r){let{gov:n,rest:o}=(0,a.splitPlace)(e.o.l.place),i=O(e).floorOf("place");return q(M(e,t,"place"),(e,t)=>{let r=Math.max(i,(0,a.r2)(.87*e)),s=(0,a.wrapRuns)([{text:n,size:e,bold:!0},{text:o?`— ${o}`:"",size:r,bold:!1}],t);return T((0,a.placeHtml)(n,o,e,r),s,e)},r,E(e.o.l.place))}(f,t,r));break;case"cod":y(e,function(e,t,r){let n=r.h>=.45*r.w?["stack","bar"]:["bar","stack"];for(let o of M(e,t,"amount")){let t=O(e,{amount:o,codLabel:Math.max(7*a.PT_MM,.32*o),currency:Math.max(7.5*a.PT_MM,.36*o)});for(let o of n){let n=(0,a.cod)(e.o,t,r.w-.3-2*("bar"===o),o);if(n.h<=r.h-.3&&!n.html.includes("wb-long"))return n.html}}return null}(f,t,r));break;case"barcode":y(e,function(e,t){let r=k(e.size);if(t.w<r.width+1.6-.05)return null;let n=O(e),o=(0,a.barcode)(e.o,e.paper,n,t.w,0).h,i=(0,a.r2)(t.h-o-.3);return i<r.bar?null:(0,a.barcode)(e.o,e.paper,n,t.w,i).html}(f,r));break;case"qr":y(e,function(e,t,r){let n=O(e),o=r?.85*n.of("caption")*a.LH:0,i=(0,a.r2)(Math.min(t.w,t.h-o)-.3);return i>=13?(0,a.qrFigure)(e.o,e.paper,n,i,r).html:null}(f,r,!K));break;case"logo":y(e,function(e,t){let r=e.o.store.logoUrl;return r?t.w>=5&&t.h>=4?`<img class="logo wb-logo" src="${(0,n.esc)(r)}" alt="">`:null:""}(f,r));break;case"storeName":y(e,function(e,t,r){let o=e.o.show.storeName?e.o.store.name:"";return o?q(M(e,t),(e,t)=>T(`<strong class="wb-brand" style="font-size:${(0,a.r2)(e)}mm">${(0,n.esc)(o)}</strong>`,(0,a.lines)(o,e,t,!0),e),r,E(o)):""}(f,t,r));break;case"courierName":y(e,function(e,t,r){return e.o.l.courier?q(M(e,t),(t,n)=>S(r,n,r=>(0,a.pill)(e.o.l.courier,t,r)),r,E(e.o.l.courier,7)):""}(f,t,r));break;case"ref":y(e,function(e,t,r){return q(M(e,t),(t,n)=>S(r,n,r=>(0,a.refPart)(e.o,O(e,{ref:t}),r)),r,E(e.o.l.ref))}(f,t,r));break;case"supportPhone":y(e,function(e,t,r){let n=e.o.store.supportPhone;if(!n)return"";let o=`للاستفسار ${n}`;return q(M(e,t),(t,r)=>({html:(0,a.supportPart)(e.o,O(e,{foot:t})).html,h:(0,a.lines)(o,t,r,!0)*t*a.LH}),r,E(o))}(f,t,r));break;case"text":y(e,function(e,t,r){let o=(t.text??"").split("\n");return q(M(e,t),(e,t)=>{let r=o.reduce((r,n)=>r+(0,a.lines)(n,e,t,!0),0);return T(`<p class="wbx-words" dir="auto" style="font-size:${(0,a.r2)(e)}mm">${o.map(n.esc).join("<br>")}</p>`,r,e)},r,E(o.join(" ")))}(f,t,r));break;case"line":y(e,r.w>=r.h?'<span class="wbx-rule-across"></span>':'<span class="wbx-rule-down"></span>')}}let V=b.map(e=>({index:e.index,type:e.b.type,box:e.box,html:w.get(e.index)??""})),Q=b.map(e=>{var t,r,n,o;return t=e.b,r=e.box,n=u,o=w.get(e.index)??"",`<div class="wbx wbx-${t.type}${t.align?` wbx-to-${t.align}`:""}" style="left:${(0,a.r2)(n.x+r.x)}mm;top:${(0,a.r2)(n.y+r.y)}mm;width:${r.w}mm;height:${r.h}mm">${o}</div>`}).join("");return{main:`<section class="label wb wb-custom wb-${u.paper.orient}" data-order="${(0,n.esc)(t.orderId)}">${Q}</section>`,more:Y,blocks:V,tight:[...new Set(x)]}}function N(e,t,r,n,o){let a=P(e,t,r,n,o);return a.tight.length?null:{main:a.main,more:a.more}}let C=`  /* The same widths on the screen that measures and on the paper that prints. */
  .label.wb.wb-custom { display: block; position: relative; text-rendering: geometricPrecision; }
  /* Where the browser draws a label to measure it, unseen. */
  .wbx-probe { position: fixed; top: 0; left: 0; visibility: hidden; }
  [data-wbx-runs][hidden] { display: none; }
  .wb-custom > .wbx { position: absolute; display: flex; flex-direction: column; justify-content: center; min-width: 0;
                      overflow-wrap: anywhere; text-align: right; }
  .wbx-to-center { text-align: center; }
  .wbx-to-left { text-align: left; }
  .wbx .wb-phones { justify-content: flex-end; width: 100%; }
  .wbx-to-center .wb-phones { justify-content: center; }
  .wbx-to-left .wb-phones { justify-content: flex-start; }
  .wbx .wb-brand { white-space: normal; overflow: visible; }
  .wbx > .wb-pill, .wbx > .wb-ticket { align-self: flex-start; }
  .wbx-to-center > .wb-pill, .wbx-to-center > .wb-ticket { align-self: center; }
  .wbx-to-left > .wb-pill, .wbx-to-left > .wb-ticket { align-self: flex-end; }
  .wbx-ref > .wb-ref { display: block; }
  .wbx-cod > .wb-cod { height: 100%; justify-content: center; align-content: center; }
  .wbx-cod > .wb-cod-bar { justify-content: space-between; }
  .wbx-barcode > .wb-bc { width: 100%; }
  .wbx-qr { align-items: center; }
  .wbx-logo > .wb-logo { width: 100%; height: 100%; object-position: right center; }
  .wbx-logo.wbx-to-center > .wb-logo { object-position: center; }
  .wbx-logo.wbx-to-left > .wb-logo { object-position: left center; }
  .wbx-words { font-weight: bold; }
  .wbx-rule-across { display: block; width: 100%; border-top: 0.5mm solid #000; }
  .wbx-rule-down { display: block; align-self: center; height: 100%; border-left: 0.5mm solid #000; }
`,L={courier:"شركة التوصيل السريع",ref:"ORD-2026-00000",courierCode:"7446100000000",qrSvg:'<svg viewBox="0 0 29 29"></svg>'},I=Array.from({length:10},(e,t)=>({name:`منتج تجريبي رقم ${t+1} للعناية بالبشرة`,qty:0===t?95:1,shape:"jar",...0===t?{main:!0}:{}})),R=[{...L,orderId:"reference-1",name:"أم محمد",phones:["0900000000"],place:"دمشق — المزة، شارع تجريبي، بناء 1",items:[{name:"منتج تجريبي",qty:3}],note:"الاتصال قبل الوصول",cod:"25.00 USD",parcel:{lines:[{name:"منتج تجريبي",qty:3,shape:"bottle",main:!0}],offer:"قطعتين + قطعة هدية"}},{...L,orderId:"reference-2",name:"نور الهدى عبد الكريم الحلبي",phones:["0900 000 000","+963900000001"],place:"ريف دمشق — صحنايا، الشارع العام، مقابل الصيدلية الكبيرة، خلف المدرسة الثانوية، بناء رقم 12، الطابق الرابع، الباب الأيسر",items:I.map(e=>({name:e.name,qty:e.qty})),note:"الاتصال قبل الوصول بساعة، والتسليم بعد الظهر فقط لو سمحتم",cod:"1,250,000.00 SYP",parcel:{lines:I,offer:"قطعتين + قطعة هدية"}}];function j(e,t,r,n){return[...new Set(R.flatMap(o=>P(e,o,t,r,n).tight))]}function _(e,t){let r=e.map(e=>`\xab${h[e].ar}\xbb`).join("، "),n="";if(e.includes("barcode")){let e,r,o,i,s=(e=k(t),r=(0,a.paperOf)(t),o=(0,a.orderOf)(R[0],{name:""}),i=(0,a.barcode)(o,r,(0,a.sizesAt)(r,(0,a.clamp)(r.base,.72,2.2),1),e.width+1.6,0).h,{width:e.width+1.6,height:e.bar+i+.3});n=` (مربّع الباركود لازم يكون على الأقل ${Math.ceil(s.width)} مم عرض و${Math.ceil(s.height)} مم طول)`}return`على ورقة ${t.width}\xd7${t.height} مم ما بيوسع بأصغر خط مسموح: ${r}. كبّر المربّع أو صغّر خطّه${n}.`}e.s(["CUSTOM_CSS",0,C,"customOrder",0,N,"layoutProblems",0,j,"pickLayout",0,function(e,r,n,o){let a="فبينطبع عليه «التصميم الأساسي»";if((0,t.isTinyPaper)(r.width,r.height))return{why:{code:"TINY_PAPER",errorAr:`هالمقاس صغير (أقل من 70 مم)، ${a}؛ \xabتصميمي\xbb بيطلع من 70\xd770 مم وطالع.`}};let i=l(r),d=e?.[i];if(!d)return{why:{code:"NO_LAYOUT",errorAr:`ما في \xabتصميمي\xbb محفوظ للورق ${s[i]}، ${a}. افتح \xabصمّم بإيدك\xbb واحفظ تصميم ${s[i]}.`}};let c=j(d,r,n,o);return c.length?{why:{code:"LAYOUT_TOO_SMALL",errorAr:`هون بينطبع \xabالتصميم الأساسي\xbb بدل تصميمك ${s[i]}. ${_(c,r)}`}}:{layout:d}},"problemsAr",0,_],914876);let D=`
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
`,F={tiny:{qr:!1,items:0,note:0,place:1},compact:{qr:!0,items:12,note:1,place:3},standard:{qr:!0,items:12,note:2,place:3},large:{qr:!0,items:12,note:3,place:3}},B={body:n.FLOOR_PT.body,brand:10,courier:8,courierRef:9,name:n.FLOOR_PT.name,phones:n.FLOOR_PT.phones,codLabel:8,codAmount:n.FLOOR_PT.codAmount+1,caption:8,foot:8,tag:7},H=25.4/72,W=1.35,U=25.4/96,Y={regular:.55,bold:.6,digits:.65},K={regular:.6,bold:.68},V=(e,t,r=W)=>e*H*r*t,Q=(e,t,r)=>e*H*t*r;function G(e,t,r,n){let o=(e.match(/[A-Za-z]/g)??[]).length;return Q(t,r,1)*(o*K[n]+(e.length-o)*Y[n])}let Z=(e,t)=>e<=t?1:Math.ceil(e/(.9*t)),J=e=>Math.round(100*e)/100;function X(e,t,r,n=!1){let o,a=t.phones.filter(Boolean).join("  ·  "),i=Q(B.codLabel,r,n?3.4:9.3)+t.cod.length*Q(B.codAmount,r,Y.digits)+4.4*r+1.2+2;return{place:Z(G(t.place,B.body,r,"bold"),e.innerW),note:t.note?Z(G("ملاحظة: "+t.note,B.body,r,"regular"),e.innerW):0,phones:a?(o=a.length,Math.max(1,Math.ceil(o*(Q(B.phones,r,Y.digits)+.11)/e.innerW))):0,cod:i>e.innerW?2:1,name:Z(G(t.name,B.name,r,"bold"),e.innerW)}}function ee(e,t,r,n){let o=X(e,t,r,n.codShort),a=V(B.body,r),i=(n.head?(n.tight?Math.max(V(B.brand,r),V(B.courierRef,r)):Math.max(V(B.courier,r)+V(B.courierRef,r),7*r))+1.2*r+.5:0)+((1===o.cod?V(B.codAmount,r):V(B.codAmount,r)+V(B.codLabel,r))+2*(n.tight?.5:1.2)*r+1.2)+(Math.max(e.bar,n.qr?e.qr:0)+V(B.caption,r)+.4)+(n.foot?V(B.foot,r)+.8*r+.3:0)+5*(n.tight?.6:1.4)*r+(Math.min(2,o.name)*V(B.name,r,1.2)+o.phones*V(B.phones,r)),s=Math.min(n.place,o.place),l=n.body?Math.min(n.note,o.note):0,d=i+(s+l+(n.body&&!1!==n.list?0===n.items?1:Math.min(n.items,t.items)+ +(t.items>n.items):0))*a+(l>0?.8*r:0)+(n.body?+r+.3:0);return{reserved:i,full:d,lines:o}}function et(e,r){var o,a,i,s;let l,d=function(e){let{width:r,height:n}=e;return(0,t.isTinyPaper)(r,n)?"tiny":r<95||n<110?"compact":Math.min(r,n)>=140?"large":"standard"}(e),c=F[d],h=(0,n.codeScale)(e),p=J(3.5*h),u={size:e,tier:d,c:h,qr:c.qr?J(22*h):0,bar:J(14*h),pad:p,innerW:e.width-2*p-2*U,usable:e.height-2*p-2*U},m=r??{name:"عبد الرحمن محمد الشمري",phones:["0791234567","0781111111"],place:"ع".repeat(400),note:F[d].note>0?"ع".repeat(400):null,items:F[d].items+1,cod:"1,250.000 JOD",foot:!0},f="tiny"===d?{...m,phones:m.phones.slice(0,1)}:m,b=Math.max(1,(0,n.legacyScale)(e)),g={head:!f.noHead,tight:!1,body:!f.noItems||!!f.note&&c.note>0,codShort:!1,qr:c.qr&&!f.noQr,foot:f.foot&&"tiny"!==d,place:c.place,note:f.note?c.note:0,items:0===c.items?0:Math.min(c.items,Math.max(1,f.items)),list:!f.noItems},w=(e,t)=>ee(u,f,e,t).full<=u.usable-1,x=g,y=b;if(w(y,x)){let e=Math.max(2,X(u,f,b).name),t=Math.max(b,Math.min(n.MAX_SCALE,u.innerW/60));for(;y+.01<=t;){let t=J(y+.01);if(!w(t,x)||X(u,f,t).name>e)break;y=t}}else{for(let e of function*(e){let t={...e};for(t.foot&&(yield t={...t,foot:!1});t.items>4;)yield t={...t,items:t.items-1};for(;t.note>1;)yield t={...t,note:t.note-1};for(;t.items>2;)yield t={...t,items:t.items-1};t.note>0&&(yield t={...t,note:0}),t.items>1&&(yield t={...t,items:1}),t.place>2&&(yield t={...t,place:2}),t.tight||(yield t={...t,tight:!0}),t.place>1&&(yield t={...t,place:1}),t.items>0&&(yield t={...t,items:0}),t.qr&&(yield t={...t,qr:!1}),t.body&&(yield t={...t,body:!1}),t.head&&(yield t={...t,head:!1}),t.codShort||(yield t={...t,codShort:!0})}(g))if(w(y,x=e))break;let t=(0,n.legacyScale)(e);for(;!w(y,x)&&y-.01>=t;)y=J(y-.01)}let v=ee(u,f,y,x);return{tier:d,fit:y,codes:h,qr:x.qr?u.qr:0,bar:u.bar,pad:p,items:x.items,note:x.note,place:x.place,head:x.head,tight:x.tight,body:x.body,codShort:x.codShort,foot:x.foot,nameLines:v.lines.name,qrCaptionPt:x.qr?(o=u.qr,a=f.ref??"",i=y,s=h,l=Math.max(1,a.length),J(Math.max(7*s,Math.min(B.caption*i,(o-.08*l)/(.68*l*H))))):0,pt:{body:J(B.body*y),name:J(B.name*y),phones:J(B.phones*y),codAmount:J(B.codAmount*y)},usableMm:u.usable,reservedMm:v.reserved,fullMm:v.full}}function er(e,t){return{name:e.name,ref:e.ref,phones:e.phones,place:e.place,note:e.note,items:e.items.length,cod:e.cod,foot:!!t.supportPhone}}function en(e){let t=e.sheetWidth??e.width,r=e.sheetHeight??e.height;return Math.max(1,Math.max(1,Math.floor(t/e.width))*Math.max(1,Math.floor(r/e.height)))}let eo=`  .label { overflow: hidden; display: grid; gap: calc(1.4mm * var(--s));
           /* Header, COD, codes and footer always take their full height.
              The recipient block and the contents give way — never the
              barcode. Each part names its row, so a label that leaves the
              header off does not slide the recipient into the header's row. */
           grid-template-rows: auto minmax(0, max-content) minmax(0, 1fr) auto auto auto;
           border: 1px dashed #000; color: #000; background: #fff;
           font-size: calc(${B.body}pt * var(--s)); line-height: ${W}; }
  .label > .head { grid-row: 1; } .label > .who { grid-row: 2; } .label > .body { grid-row: 3; }
  .label > .cod { grid-row: 4; } .label > .codes { grid-row: 5; } .label > .foot { grid-row: 6; }

  .head { display: flex; justify-content: space-between; align-items: center; gap: 2mm;
          padding-bottom: calc(1.2mm * var(--s)); border-bottom: 0.5mm solid #000; }
  .brand { display: flex; align-items: center; gap: 1.5mm; min-width: 0; }
  .brand strong { font-size: calc(${B.brand}pt * var(--s)); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .logo { height: calc(7mm * var(--s)); max-width: calc(22mm * var(--s)); object-fit: contain; }
  .courier { display: flex; flex-direction: column; align-items: flex-end; flex-shrink: 0;
             font-size: calc(${B.courier}pt * var(--s)); }
  .courier b { font-size: calc(${B.courierRef}pt * var(--s)); letter-spacing: .3px; }
  /* A short paper: the header on one line, the rows closer together. */
  .label.tight { gap: calc(0.6mm * var(--s)); }
  .tight .logo, .tight .courier span { display: none; }
  .tight .cod { padding-top: calc(0.5mm * var(--s)); padding-bottom: calc(0.5mm * var(--s)); }

  .who { overflow: hidden; }
  .who p { margin: 0; }
  /* The name wraps to a second line rather than lose its end — an
     ellipsis cut the family name, and in this right-to-left box the START
     of a Latin name. dir="auto" on the element sets a Latin name left to right. */
  .name { font-size: calc(${B.name}pt * var(--s)); font-weight: bold; line-height: 1.2;
          display: -webkit-box; -webkit-box-orient: vertical; -webkit-line-clamp: 2;
          overflow: hidden; overflow-wrap: anywhere; }
  .phones { font-size: calc(${B.phones}pt * var(--s)); font-weight: bold; letter-spacing: .4px; text-align: right; }
  .place { font-weight: bold; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }

  .body { overflow: hidden; border-top: 0.3mm solid #000; padding-top: calc(1mm * var(--s)); }
  .items { margin: 0; padding: 0; list-style: none; }
  .items li { display: flex; align-items: baseline; gap: 1.5mm; }
  .items .iname { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .items .qty { flex-shrink: 0; }
  .tag { flex-shrink: 0; border: 0.3mm solid #000; border-radius: 0.8mm; padding: 0 1mm;
         font-size: calc(${B.tag}pt * var(--s)); font-weight: bold; }
  .count { margin: 0; font-weight: bold; }
  .note { margin: calc(0.8mm * var(--s)) 0 0; display: -webkit-box; -webkit-box-orient: vertical; overflow: hidden; }

  /* The number the driver collects: a thick black frame, black bold type. */
  .cod { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; column-gap: 2mm;
         border: 0.6mm solid #000; border-radius: 1mm; background: #fff; color: #000; font-weight: bold;
         padding: calc(1.2mm * var(--s)) calc(2.2mm * var(--s)); font-size: calc(${B.codLabel}pt * var(--s)); }
  .cod strong { font-size: calc(${B.codAmount}pt * var(--s)); letter-spacing: .3px; white-space: nowrap; }

  /* The gap beside the QR follows the codes, not the type: a bigger name
     must not take width from the barcode's bars. */
  .codes { display: flex; align-items: flex-end; gap: calc(2.5mm * var(--c)); }
  figure { margin: 0; text-align: center; }
  .barcode { flex: 1; min-width: 0; }
  .qr { flex-shrink: 0; width: var(--qr); }
  .qr svg { display: block; width: var(--qr); height: var(--qr); }
  .qr figcaption { font-size: var(--qrcap); letter-spacing: .3px; }
  figcaption { font-size: calc(${B.caption}pt * var(--s)); font-weight: bold; letter-spacing: 1px; margin-top: 0.4mm;
               white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .foot { font-size: calc(${B.foot}pt * var(--s)); text-align: center; border-top: 0.3mm solid #000;
          padding-top: calc(0.8mm * var(--s)); }
`;e.s(["renderLabelSheet",0,function(e,r,a){let i,s,l,d,c=r.sheetWidth??r.width,h=r.sheetHeight??r.height,p=en(r),u=a.design||a.custom?(i=en(r),s=[],l=[],d=0,e.forEach((e,t)=>{let i=(0,o.designOrder)(a.design??"a",e,r,a.store,a.show),c=a.custom?N(a.custom,e,r,a.store,a.show):null;c&&l.push(`<template data-wbx-try="${t}">${c.main}${c.more.join("")}</template>`),d+=i.more.length;let h=[i.main,...i.more];a.custom&&(h=h.map((r,o)=>r.replace("<section ",`<section data-wbx-slot="${t}"${0===o?` data-wbx-ref="${(0,n.esc)(e.ref)}"`:""} `)));let p=s[s.length-1];(!p||p.sections.length+h.length>50)&&s.push(p={sections:[],from:t+1,to:t+1}),p.sections.push(...h),p.to=t+1}),{sheets:s.flatMap((e,t)=>Array.from({length:Math.ceil(e.sections.length/i)},(r,n)=>`<div class="page" data-run="${t}">${e.sections.slice(n*i,(n+1)*i).join("")}</div>`)),ranges:s.map(e=>({from:e.from,to:e.to})),extra:d,tries:l}):null,m=u?u.sheets.length:Math.ceil(e.length/p),f=et(r),b="pdf"===a.mode,g=u?u.sheets:[];for(let o=0;!u&&o<m;o++){let i=e.slice(o*p,(o+1)*p),s=Math.floor(o*p/50);g.push(`<div class="page" data-run="${s}">${i.map(e=>(function(e,r,o,a){let{l:i,store:s,need:l}=function(e,t,r){if(!r)return{l:e,store:t,need:er(e,t)};let n=r.note?e:{...e,note:null},o=r.supportPhone?t:{...t,supportPhone:null},a=er(n,o);return r.qr||(a.noQr=!0),r.items||(a.noItems=!0),o.logoUrl||r.storeName||r.courierName||r.ref||(a.noHead=!0),{l:n,store:o,need:a}}(e,o,a),d=et(r,l),c=!l.noItems,h=i.note&&d.note>0?`<p class="note" style="-webkit-line-clamp:${d.note}"><b>ملاحظة:</b> ${(0,n.esc)(i.note)}</p>`:"",p=d.tier,u=(0,t.encodableCode128)(i.courierCode),m=s.logoUrl&&"tiny"!==p?`<img class="logo" src="${(0,n.esc)(s.logoUrl)}" alt="">`:"",f=("tiny"===p?i.phones.slice(0,1):i.phones).filter(Boolean);return`<section class="label${d.tight?" tight":""}" data-order="${(0,n.esc)(i.orderId)}" style="--s: ${d.fit}${d.qr>0?`; --qr: ${d.qr}mm; --qrcap: ${d.qrCaptionPt}pt`:""}">
  ${d.head?`<header class="head">
    <div class="brand">${m}${a?.storeName===!1?"":`<strong>${(0,n.esc)(s.name)}</strong>`}</div>
    <div class="courier">${a?.courierName===!1?"":`<span>${(0,n.esc)(i.courier)}</span>`}${a?.ref===!1?"":`<b dir="ltr">${(0,n.esc)(i.ref)}</b>`}</div>
  </header>`:""}
  <div class="who">
    <p class="name" dir="auto">${(0,n.esc)(i.name)}</p>
    ${f.length?`<p class="phones" dir="ltr">${f.map(n.esc).join("  ·  ")}</p>`:""}
    <p class="place" style="-webkit-line-clamp:${d.place}">${(0,n.esc)(i.place)}</p>
  </div>
  ${d.body&&(c||h)?`<div class="body">
    ${c?function(e,t){if(0===t){let t=e.reduce((e,t)=>e+t.qty,0);return`<p class="count">${t} ${1===t?"قطعة":"قطع"}</p>`}let r=e.slice(0,t),o=e.length-r.length;return'<ul class="items">'+r.map(e=>`<li><span class="iname">${(0,n.esc)(e.name)}</span>`+(e.addOn?'<span class="tag">إضافة</span>':"")+`<b class="qty">\xd7${e.qty}</b></li>`).join("")+(o>0?`<li class="more">و${o} ${1===o?"صنف آخر":"أصناف أخرى"}</li>`:"")+"</ul>"}(i.items,d.items):""}
    ${h}
  </div>`:""}
  <div class="cod"><span>${d.codShort?"المبلغ":"المبلغ عند الاستلام"}</span><strong dir="ltr">${(0,n.esc)(i.cod)}</strong></div>
  <div class="codes">
    <figure class="barcode">${(0,n.barcodeSvg)(i.courierCode,d.bar)}<figcaption dir="ltr">${(0,n.esc)(u)}</figcaption></figure>
    ${d.qr>0?`<figure class="qr">${i.qrSvg}<figcaption dir="ltr">${(0,n.esc)(i.ref)}</figcaption></figure>`:""}
  </div>
  ${s.supportPhone&&d.foot?`<footer class="foot">للاستفسار: <span dir="ltr">${(0,n.esc)(s.supportPhone)}</span></footer>`:""}
</section>`})(e,r,a.store,a.show)).join("")}</div>`)}let w=!!a.custom,x=b?1:u?u.ranges.length:Math.ceil(e.length/50),y=x>1,v=y?Array.from({length:x},(e,t)=>`body[data-run="${t}"] .page:not([data-run="${t}"]) { display: none; }`).join(" "):"",$=y?Array.from({length:x},(t,r)=>{let n=u?u.ranges[r].from:50*r+1,o=u?u.ranges[r].to:Math.min((r+1)*50,e.length);return`<button type="button" class="run" data-print-run="${r}">${n}–${o}</button>`}).join(""):"",k=a.skipped??[],A=a.outsideTheRule??[],M=a.title??`بوالص الشحن — ${e.length}`;return`<!DOCTYPE html>
<html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${(0,n.esc)(M)}</title>
<style>
  @page { size: ${c}mm ${h}mm; margin: 0; }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: #e9edf2; }
  body { font-family: Tahoma, "Segoe UI", Arial, sans-serif; color: #000; }

  .bar { position: sticky; top: 0; z-index: 1; display: flex; flex-wrap: wrap; align-items: center; gap: 10px;
         padding: 10px 16px; background: #121926; color: #fff; font-size: 14px; }
  .bar button { font: inherit; font-weight: bold; padding: 8px 18px; border: 0; border-radius: 8px;
                background: #fff; color: #121926; cursor: pointer; }
  .bar .primary { margin-inline-start: auto; }
  .bar .muted { opacity: .72; font-size: 12px; }
  .setup { margin: 0; padding: 10px 16px; background: #fff7e6; color: #6b4d12;
           font-size: 13px; line-height: 1.7; border-bottom: 1px solid #e8d9b5; }
  .setup strong { color: #4a350b; }
  @media print { .setup { display: none; } }
  .bar .run { padding: 6px 12px; background: #364152; color: #fff; font-weight: normal; }
  .bar .run.done { background: #00994d; }
  .bar .runs { display: flex; gap: 6px; flex-wrap: wrap; }
  .skipped { background: #fff4e5; color: #7a4b00; font-size: 12px; padding: 8px 16px; }
  .outside { background: #e8f1fb; color: #1d4a7a; font-size: 12px; padding: 8px 16px; }

  .page { width: ${c}mm; height: ${h}mm; margin: 10px auto; background: #fff;
          display: grid; grid-template-columns: repeat(auto-fill, ${r.width}mm);
          grid-auto-rows: ${r.height}mm; align-content: start; overflow: hidden;
          box-shadow: 0 1px 4px rgba(0,0,0,.12); contain: layout paint; }

  /* ── one label ──
     LABEL_CSS: every colour in it is black or white, and no white is ever
     drawn on black — Chrome prints without background graphics unless it
     is told otherwise, and then white-on-black is white on nothing. */
${u?`${(0,o.designCss)(r)}${a.custom?C:""}`:`${eo}
  .label { --s: ${f.fit}; --c: ${f.codes}; --qr: ${f.qr}mm;
           width: ${r.width}mm; height: ${r.height}mm; padding: ${f.pad}mm; }`}

  @media print {
    ${v}
    html, body { background: #fff; }
    .bar, .skipped, .outside { display: none; }
    .page { margin: 0; box-shadow: none; break-after: page; }
    .page:last-child { break-after: auto; }
    .label { border-color: transparent; }
    /* Nothing on the label leans on a background; this only keeps the
       white page white if a printer driver is set to save toner. */
    .label, .label * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
    /* A thermal head prints black or nothing: a coloured logo becomes noise. */
    .logo { filter: grayscale(1) contrast(1.15); }
  }
</style></head>
<body>
<div class="bar">
  <strong>${e.length} بوليصة</strong>
  <span class="muted"${w?" data-wbx-pages":""}>${m} ${1===m?"صفحة":"صفحات"}</span>${w?`
  <span class="muted" data-wbx-extra${u?.extra?"":" hidden"}>منها أوراق محتويات إضافية: ${u?.extra}</span>`:u?.extra?`
  <span class="muted">منها أوراق محتويات إضافية: ${u.extra}</span>`:""}
  ${b?'<span class="muted">اختر «حفظ بصيغة PDF» في نافذة الطباعة — الحفظ لا يعلّم الطلبات مطبوعة.</span>':w?`<span class="muted" data-wbx-hint${y?"":" hidden"}>اطبعها على دفعات:</span><span class="runs" data-wbx-runs${y?"":" hidden"}>${$}</span>`:y?`<span class="muted">اطبعها على دفعات:</span><span class="runs">${$}</span>`:""}
  <button type="button" class="primary" data-print-run="all">${b?"حفظ PDF":y?"اطبع الكل":"اطبع"}</button>
</div>
${b?"":`
<!--
  THE PART OF THE SETUP THIS PAGE CANNOT DO ITSELF.

  The sheet declares its own @page size, and a browser still prints it onto
  whatever paper the dialog has selected — and a thermal printer still needs
  the roll size set in its driver. Nothing here can reach either.

  So it is said where the person is standing, at the moment they press
  print, instead of in a help page nobody opens. Once, above the button,
  not a dialog they have to dismiss on every batch.
-->
<div class="setup">
  <strong>قبل أن تضغط \xabاطبع\xbb:</strong>
  في نافذة الطباعة اختر حجم الورق <strong>${c}\xd7${h} مم</strong> أو \xabافتراضي\xbb، واضبط الهوامش على
  <strong>بلا</strong> (None) ومقياس الطباعة على <strong>100٪</strong>.
  ${c<=110&&h<=160?"وللطابعة الحرارية: مقاس الرول يُضبط في تعريف الطابعة نفسها — لا تستطيع هذه الصفحة ضبطه.":""}
</div>`}
${k.length?`<div class="skipped">لم تُطبع ${k.length}: ${k.map(e=>`${(0,n.esc)(e.orderNumber)} (${(0,n.esc)(e.reason)})`).join("، ")}</div>`:""}
${A.length?`<div class="outside">طُبعت ${A.length} بصلاحية \xabالبوالص بكل الأحوال\xbb رغم القاعدة: ${A.map(e=>`${(0,n.esc)(e.orderNumber)} (${(0,n.esc)(e.reason)})`).join("، ")} — نسخ ورقية فقط، ما بتنسجّل مطبوعة وما بتختم الطلب.</div>`:""}
${a.notice?`<div class="outside">${(0,n.esc)(a.notice)}</div>
`:""}${u&&w?`<div class="outside" data-wbx-note>\xabتصميمي\xbb لسا ما انفحص على هالصفحة، فاللي بينطبع هلق هو تصميم \xabأ\xbb.</div>
<div data-wbx data-per-page="${p}" data-chunk="50">
${g.join("\n")}
</div>
${u.tries.join("\n")}
<script>${D}
wbxPage(document);
</script>`:g.join("\n")}
<script>
  (function () {
    var body = document.body;
    var PDF = ${b?"true":"false"};
    var TOKEN = ${JSON.stringify(a.token)};
    var STAMP = ${JSON.stringify(a.stampUrl)};

    /** The orders on the pages about to print: one run, or all of them. */
    function printingOrderIds() {
      var run = body.getAttribute('data-run');
      var pages = document.querySelectorAll(run === null ? '.page' : '.page[data-run="' + run + '"]');
      var ids = [];
      pages.forEach(function (p) {
        p.querySelectorAll('[data-order]').forEach(function (l) { ids.push(l.getAttribute('data-order')); });
      });
      return ids;
    }

    // Printing commits the label; opening, reloading and saving a PDF do not.
    // beforeprint catches the button, the runs and Ctrl+P alike. keepalive
    // lets the report finish while the print dialog holds the page.
    window.addEventListener('beforeprint', function () {
      if (PDF) return;
      var ids = printingOrderIds();
      if (!ids.length) return;
      try {
        fetch(STAMP, {
          method: 'POST',
          keepalive: true,
          credentials: 'same-origin',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ t: TOKEN, orderIds: ids }),
        });
      } catch (e) { /* the label still prints; the next print reports it */ }
    });
    window.addEventListener('afterprint', function () { body.removeAttribute('data-run'); });

    document.querySelectorAll('[data-print-run]').forEach(function (b) {
      b.addEventListener('click', function () {
        var run = b.getAttribute('data-print-run');
        if (run === 'all') body.removeAttribute('data-run'); else body.setAttribute('data-run', run);
        window.print();
        if (run !== 'all') b.classList.add('done');
      });
    });
  })();
</script>
</body></html>`},"storeLogoForPrint",0,function(e){let t=String(e??"").trim();return t.startsWith(r.STORE_LOGO_PREFIX)||t.startsWith("/api/media/")?t:null}],144092)}];

//# sourceMappingURL=src_lib_label-sheet_ts_1b9ku8w._.js.map
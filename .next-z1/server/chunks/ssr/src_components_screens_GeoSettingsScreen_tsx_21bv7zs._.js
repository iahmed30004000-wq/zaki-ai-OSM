module.exports=[474925,a=>{"use strict";var b=a.i(187924),c=a.i(572131),d=a.i(50944),e=a.i(291938),f=a.i(544394),g=a.i(326063),h=a.i(811638);let i=/^([01]\d|2[0-3]):[0-5]\d$/;function j(a){return"string"==typeof a&&i.test(a)?60*Number(a.slice(0,2))+Number(a.slice(3,5)):null}var k=a.i(592105),l=a.i(369880),m=a.i(24189),n=a.i(62067);function o({store:a}){return(0,b.jsxs)(n.Card,{padding:"md",className:"space-y-4",children:[(0,b.jsx)(m.EditingStoreBar,{}),(0,b.jsxs)("div",{className:"flex flex-wrap items-start justify-between gap-2",children:[(0,b.jsxs)("div",{className:"min-w-0",children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[(0,b.jsx)(l.RiStore2Line,{className:"h-4 w-4 text-[var(--sys-primary)]"}),"واجهة متجر ",a.name]}),(0,b.jsx)("p",{className:"mt-0.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"يعرض منتجات هذا المتجر ويستقبل الطلبات بنفس مسار صفحات الهبوط — نفس العروض، نفس نموذج الطلب، نفس التحقق."})]}),a.storefrontEnabled&&(0,b.jsxs)("a",{href:`/s/${a.slug}`,target:"_blank",rel:"noopener noreferrer",className:"inline-flex shrink-0 items-center gap-1.5 text-note font-bold text-[var(--sys-primary)] hover:underline",children:[(0,b.jsx)(l.RiExternalLinkLine,{className:"icon-mirror h-4 w-4"})," افتح المتجر"]})]}),(0,b.jsxs)("a",{href:"/store",className:"flex items-center justify-between gap-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-note text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsxs)("span",{className:"flex items-center gap-1.5",children:[(0,b.jsx)(l.RiStore2Line,{className:"h-4 w-4"}),"الفتح والإغلاق والسطر التعريفي والنبذة"]}),(0,b.jsx)("span",{className:"font-semibold",children:"في «المتجر» ←"})]}),(0,b.jsxs)("div",{children:[(0,b.jsx)("span",{className:"mb-1.5 block text-note font-medium text-[var(--sys-heading)]",children:"نطاق خاص"}),(0,b.jsx)(n.Card,{plain:!0,padding:"sm",children:(0,b.jsxs)("p",{className:"text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:[a.domain?(0,b.jsx)("span",{dir:"ltr",className:"font-medium text-[var(--sys-foreground)]",children:a.domain}):"لا نطاق خاص."," ","يُضبط من"," ",(0,b.jsx)("a",{href:"/store?tab=address&sec=domain",className:"font-medium text-[var(--sys-primary)] hover:underline",children:"«المتجر ← العنوان»"})," ","— هناك يُفحص الـDNS فعلاً ويُعاد التحقق عند كل تغيير."]})})]}),"SINGLE_PRODUCT"===a.type&&!a.landingPageId&&(0,b.jsxs)("p",{className:"rounded-lg border border-[var(--sys-warning)]/50 bg-[var(--sys-warning-soft)] px-3 py-2 text-note leading-relaxed text-[var(--sys-warning)]",children:["هذا المتجر واجهتُه صفحةُ هبوط، ولم تُختَر صفحةٌ بعد — فلا شيء يُعرض لزائره."," ",(0,b.jsx)("a",{href:"/store",className:"font-semibold underline",children:"اختر صفحته الآن"})]}),"SINGLE_PRODUCT"===a.type&&a.landingPageId&&(0,b.jsxs)("p",{className:"rounded-lg bg-[var(--sys-surface-strong)] px-3 py-2 text-note leading-relaxed text-[var(--sys-foreground)]",children:["واجهة هذا المتجر صفحة هبوط — ألوانها وخطها ونصوصها تُعدَّل من"," ",(0,b.jsx)("a",{href:"/store",className:"font-semibold text-[var(--sys-primary)] hover:underline",children:"المتجر ← بطاقة المتجر"}),". اللون والنصوص هنا لا تظهر عليها؛ الشعار ورقم الدعم يُطبعان على البوالص."]}),(0,b.jsxs)("a",{href:"/store?tab=front&sec=look",className:"flex items-center justify-between gap-2 rounded-lg border border-[var(--sys-border)] bg-[var(--sys-surface)] px-3 py-2.5 text-note text-[var(--sys-foreground)] hover:border-[var(--sys-primary)] hover:text-[var(--sys-primary)]",children:[(0,b.jsxs)("span",{className:"flex items-center gap-1.5",children:[(0,b.jsx)(l.RiPaletteLine,{className:"h-4 w-4"}),"الألوان والخطوط والترويسة والتذييل وشكل الدفع"]}),(0,b.jsx)("span",{className:"font-semibold",children:"في «المتجر ← الواجهة» ←"})]})]})}var p=a.i(179021),q=a.i(918604),r=a.i(396438),s=a.i(575731);let t={logo:{title:"شعار المتجر",hint:"يظهر في واجهة المتجر، وفي تذييل صفحاته، وعلى البوالص. صورة مربّعة بخلفية فاتحة تُقرأ أوضح على الطابعة الحرارية.",upload:"رفع شعار",failed:"تعذر رفع الشعار",confirmTitle:"إزالة الشعار؟",confirmBody:"يختفي من واجهة المتجر ومن البوالص، ويبقى اسم المتجر وحده.",removeTitle:"إزالة الشعار",removeFailed:"تعذر إزالة الشعار"},waybillLogo:{title:"شعار البوليصة",hint:"بينطبع على البوليصة بس، مش بالمتجر. بالأبيض والأسود أوضح على الطابعة الحرارية. JPG أو PNG أو WEBP، لحد 2 ميجابايت.",upload:"رفع شعار",failed:"تعذر رفع الشعار",confirmTitle:"إزالة شعار البوليصة؟",confirmBody:"البوليصة بترجع تطبع شعار المتجر.",removeTitle:"إزالة شعار البوليصة",removeFailed:"تعذر إزالة الشعار"},favicon:{title:"أيقونة المتصفح",hint:"تظهر في تبويب المتصفح لصفحات المتجر وصفحات الهبوط. صورة مربّعة بسيطة؛ بدونها يظهر الشعار.",upload:"رفع أيقونة",failed:"تعذر رفع الأيقونة",confirmTitle:"إزالة الأيقونة؟",confirmBody:"يعود تبويب المتصفح لعرض الشعار.",removeTitle:"إزالة الأيقونة",removeFailed:"تعذر إزالة الأيقونة"}};function u({storeId:a,kind:d,value:e,onChange:f}){let g=(0,q.useToast)(),[h,i]=(0,c.useState)(!1),j=(0,c.useRef)(null),k=(0,p.useConfirm)(),m=t[d],n="waybillLogo"===d?`/api/geo/stores/${a}/waybill/logo`:`/api/geo/stores/${a}/${d}`;async function o(a){i(!0);try{let b=new FormData;b.append("file",a);let c=await fetch(n,{method:"POST",body:b,credentials:"same-origin"}),e=await c.json().catch(()=>({}));if(!c.ok)throw Error(e.error||m.failed);f(e[d])}catch(a){g.failed(a instanceof Error?a.message:m.failed)}finally{i(!1),j.current&&(j.current.value="")}}async function v(){if(await k({title:m.confirmTitle,body:m.confirmBody,confirmLabel:"أزل",tone:"danger"})){i(!0);try{if(!(await fetch(n,{method:"DELETE",credentials:"same-origin"})).ok)throw Error(m.removeFailed);f(null)}catch(a){g.failed(a instanceof Error?a.message:m.removeFailed)}finally{i(!1)}}}return(0,b.jsxs)("div",{className:"flex items-center gap-3",children:[(0,b.jsx)("div",{className:`flex shrink-0 items-center justify-center overflow-hidden border border-[var(--sys-border)] bg-[var(--sys-card)] ${"favicon"===d?"h-10 w-10 rounded-lg":"h-14 w-14 rounded-lg"}`,children:e?(0,b.jsx)("img",{src:e,alt:"",className:"h-full w-full object-contain"}):(0,b.jsx)(l.RiImageAddLine,{className:"h-5 w-5 text-[var(--sys-muted)]"})}),(0,b.jsxs)("div",{className:"min-w-0 flex-1",children:[(0,b.jsx)("p",{className:"text-note font-semibold text-[var(--sys-heading)]",children:m.title}),(0,b.jsx)("p",{className:"text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:m.hint})]}),(0,b.jsx)("input",{ref:j,type:"file",accept:"image/png,image/jpeg,image/webp",className:"hidden","aria-label":m.upload,onChange:a=>{let b=a.target.files?.[0];b&&o(b)}}),(0,b.jsxs)("div",{className:"flex shrink-0 gap-1.5",children:[(0,b.jsxs)(r.Button,{type:"button",variant:"secondary",size:"sm",onClick:()=>j.current?.click(),disabled:h,children:[h?(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin"}):(0,b.jsx)(l.RiImageAddLine,{className:"h-4 w-4"}),e?"تغيير":m.upload]}),e&&(0,b.jsx)(s.IconButton,{type:"button",size:"sm",label:m.removeTitle,onClick:()=>void v(),disabled:h,children:(0,b.jsx)(l.RiDeleteBinLine,{className:"h-4 w-4"})})]})]})}let v=["EXTERNAL","API"],w={EXTERNAL:{label:"تطبيق خارجي (رابط wa.me)",hint:"الزر بيفتح واتساب على الرقم اللي بتكتبه هون، والمحادثة بتكون برّا النظام. إذا تركته فاضي بينفتح على هاتف الدعم."},API:{label:"واتساب بزنس API (صندوق الواتس بالنظام)",hint:"الزر بيفتح واتساب على رقم الشغل المربوط بالنظام، والرسالة بتوصل لصندوق الواتس هون، وبيرد عليها الفريق أو البوت."}};function x(a){return"string"==typeof a&&v.includes(a)?a:"EXTERNAL"}function y({store:a,onSaved:d}){var f,g;let[h,i]=(0,c.useState)(x(a.whatsappMode)),[j,k]=(0,c.useState)(a.whatsappNumber??""),[m,n]=(0,c.useState)(void 0),[o,p]=(0,c.useState)(!1),[q,s]=(0,c.useState)(null);(0,c.useEffect)(()=>{i(x(a.whatsappMode)),k(a.whatsappNumber??"")},[a]),(0,c.useEffect)(()=>{let a=!0;return(0,e.apiJson)("/api/whatsapp/connection").then(b=>a&&n("CONNECTED"===b.status?b.connection?.phoneNumber??null:null),()=>a&&n(null)),()=>{a=!1}},[]);let t=h!==x(a.whatsappMode)||j.trim()!==(a.whatsappNumber??""),u=(f={whatsappMode:h,whatsappNumber:j,supportPhone:a.supportPhone},g=m??null,"API"===x(f.whatsappMode)&&g?.trim()?g.trim():f.whatsappNumber?.trim()||f.supportPhone?.trim()||null);async function z(){p(!0),s(null);try{await (0,e.apiJson)(`/api/geo/stores/${a.id}`,{method:"PATCH",body:JSON.stringify({whatsappMode:h,whatsappNumber:j.trim()||null})}),s({ok:!0,text:"تم الحفظ"}),d?.()}catch(a){s({ok:!1,text:a instanceof Error?a.message:"تعذر الحفظ"})}finally{p(!1)}}return(0,b.jsxs)("div",{className:"space-y-3 border-t border-[var(--sys-border)] pt-3",children:[(0,b.jsxs)("div",{children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[(0,b.jsx)(l.RiWhatsappLine,{className:"h-4 w-4 text-[var(--sys-success)]"}),"زر واتساب بالمتجر"]}),(0,b.jsx)("p",{className:"mt-0.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"اختار وين بتروح رسالة الزبون لما يكبس زر الواتساب بالمتجر وصفحات المنتجات."})]}),(0,b.jsx)("div",{className:"space-y-2",role:"radiogroup","aria-label":"طريقة زر الواتساب",children:v.map(c=>(0,b.jsxs)("label",{className:"flex items-start gap-2 text-sm text-[var(--sys-foreground)]",children:[(0,b.jsx)("input",{type:"radio",name:`wa-mode-${a.id}`,value:c,checked:h===c,onChange:()=>i(c),className:"mt-1"}),(0,b.jsxs)("span",{children:[(0,b.jsx)("span",{className:"font-semibold",children:w[c].label}),(0,b.jsx)("span",{className:"mt-0.5 block text-note text-[var(--sys-muted-foreground)]",children:w[c].hint})]})]},c))}),"EXTERNAL"===h&&(0,b.jsxs)("label",{className:"block text-note font-medium text-[var(--sys-foreground)]",children:["رقم الواتساب",(0,b.jsx)("input",{value:j,onChange:a=>k(a.target.value),dir:"ltr",inputMode:"tel",maxLength:24,placeholder:a.supportPhone||"+963 9xx xxx xxx",className:"mt-1 block h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-left text-sm focus:border-[var(--sys-primary)] focus:outline-none"}),(0,b.jsx)("span",{className:"mt-1 block text-note text-[var(--sys-muted)]",children:"مع رمز البلد. إذا تركته فاضي بيفتح على هاتف الدعم."})]}),"API"===h&&null===m&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-warning)]",children:"ما في رقم واتساب API مربوط أو معروف لهلأ، فالزر مؤقتًا بيفتح على الرقم الخارجي. بيتعبّى رقم الشغل لحاله مع أول رسالة بتوصل على صندوق الواتس."}),void 0!==m&&(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:["الزبون رح يوصل لـ: ",(0,b.jsx)("span",{dir:"ltr",className:"font-mono",children:u??"—"}),!u&&" (ما في رقم، والزر ما رح يبين)"]}),(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsxs)(r.Button,{type:"button",onClick:()=>void z(),disabled:!t||o,children:[o&&(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"احفظ زر الواتساب"]}),q&&(0,b.jsx)("span",{className:`text-note ${q.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:q.text})]})]})}function z({store:a,onSaved:d}){let[f,g]=(0,c.useState)(a.name),[h,i]=(0,c.useState)(a.supportPhone??""),[j,k]=(0,c.useState)(a.logo??null),[m,o]=(0,c.useState)(a.favicon??null),[p,q]=(0,c.useState)(!1),[s,t]=(0,c.useState)(null);(0,c.useEffect)(()=>{g(a.name),i(a.supportPhone??""),k(a.logo??null),o(a.favicon??null)},[a]);let v=f.trim()!==a.name,w=h.trim()!==(a.supportPhone??"");async function x(){q(!0),t(null);try{let b={};v&&(b.name=f.trim()),w&&(b.supportPhone=h.trim()||null),await (0,e.apiJson)(`/api/geo/stores/${a.id}`,{method:"PATCH",body:JSON.stringify(b)}),t({ok:!0,text:"تم الحفظ"}),d?.()}catch(a){t({ok:!1,text:a instanceof Error?a.message:"تعذر الحفظ"})}finally{q(!1)}}return(0,b.jsxs)(n.Card,{padding:"md",className:"space-y-4",children:[(0,b.jsxs)("div",{children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[(0,b.jsx)(l.RiVerifiedBadgeLine,{className:"h-4 w-4 text-[var(--sys-primary)]"}),"هوية المتجر"]}),(0,b.jsx)("p",{className:"mt-0.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"تُكتب هنا مرة واحدة، وتقرؤها صفحات المتجر والبوالص واختيار المتجر."})]}),(0,b.jsxs)("div",{className:"grid gap-3 sm:grid-cols-2",children:[(0,b.jsxs)("label",{className:"block text-note font-medium text-[var(--sys-foreground)]",children:["اسم المتجر",(0,b.jsx)("input",{value:f,onChange:a=>g(a.target.value),maxLength:80,className:"mt-1 block h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-sm focus:border-[var(--sys-primary)] focus:outline-none"})]}),(0,b.jsxs)("label",{className:"block text-note font-medium text-[var(--sys-foreground)]",children:["هاتف الدعم",(0,b.jsx)("input",{value:h,onChange:a=>i(a.target.value),dir:"ltr",inputMode:"tel",maxLength:24,placeholder:"0999 000 000",className:"mt-1 block h-11 md:h-10 w-full rounded-lg border border-[var(--sys-border-input)] bg-[var(--sys-card)] px-3 text-left text-sm focus:border-[var(--sys-primary)] focus:outline-none"}),(0,b.jsx)("span",{className:"mt-1 block text-note text-[var(--sys-muted)]",children:"يظهر للزبون في المتجر وتذييل الصفحات، ويُطبع على البوليصة."})]})]}),(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsxs)(r.Button,{type:"button",onClick:()=>void x(),disabled:!(v||w)||p||f.trim().length<2,children:[p&&(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"حفظ"]}),s&&(0,b.jsx)("span",{className:`text-note ${s.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:s.text})]}),(0,b.jsxs)("div",{className:"space-y-3 border-t border-[var(--sys-border)] pt-3",children:[(0,b.jsx)(u,{storeId:a.id,kind:"logo",value:j,onChange:a=>{k(a),d?.()}}),(0,b.jsx)(u,{storeId:a.id,kind:"favicon",value:m,onChange:a=>{o(a),d?.()}})]}),(0,b.jsx)(y,{store:a,onSaved:d})]})}var A=a.i(819721),B=a.i(626497),C=a.i(98107),D=a.i(375780),E=a.i(225768);let F=`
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
`,G=(0,A.default)(async()=>{},{loadableGenerated:{modules:[479569]},ssr:!1,loading:()=>(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin","aria-label":"جارٍ فتح المحرّر"})}),H=(a,b,c)=>({hide:a,logo:b,..."classic"===c?{}:{design:c}}),I=[{value:"store",label:"شعار المتجر"},{value:"own",label:"شعار خاص"},{value:"none",label:"بلا شعار"}];function J({storeId:a,mayManage:d}){let[f,g]=(0,c.useState)(null),[h,i]=(0,c.useState)(null),[j,k]=(0,c.useState)([]),[m,o]=(0,c.useState)("store"),[p,q]=(0,c.useState)("classic"),[s,t]=(0,c.useState)(null),[v,w]=(0,c.useState)(!1),[x,y]=(0,c.useState)(null),[z,A]=(0,c.useState)(null),[K,L]=(0,c.useState)(null),[M,N]=(0,c.useState)(null),[O,P]=(0,c.useState)(!1),[Q,R]=(0,c.useState)(0),{dims:S}=(0,D.useLabelSize)(),{width:T,height:U,sheetWidth:V,sheetHeight:W}=S;async function X(){try{let b=await (0,e.apiJson)(`/api/geo/stores/${a}/waybill`);g(a=>a?{...a,designs:b.designs}:a),R(a=>a+1)}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر التحميل"})}}if((0,c.useEffect)(()=>{let b=!0;return(0,e.apiJson)(`/api/geo/stores/${a}/waybill`).then(a=>{b&&(g(a),k(a.settings.hide),o(a.settings.logo),q(a.settings.design??"classic"),t(a.ownLogo))}).catch(a=>b&&i(a instanceof Error?a.message:"تعذّر التحميل")),()=>{b=!1}},[a]),(0,c.useEffect)(()=>{if(!f)return;let b=!0,c=setTimeout(async()=>{try{let c=await (0,e.apiFetch)(`/api/geo/stores/${a}/waybill/preview`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...H(j,m,p),width:T,height:U,sheetWidth:V,sheetHeight:W})});if(!b)return;if(!c.ok)return void L(await (0,e.saidBy)(c,"تعذّرت المعاينة"));L(null);let d=c.headers.get("X-Waybill-Note");N(d?decodeURIComponent(d):null),A(await c.text())}catch(a){b&&L(a instanceof Error?a.message:"تعذّرت المعاينة")}},300);return()=>{b=!1,clearTimeout(c)}},[f,a,j,m,p,s,T,U,V,W,Q]),h)return(0,b.jsx)(n.Card,{padding:"md",children:(0,b.jsx)("p",{className:"text-note text-[var(--sys-destructive)]",children:h})});if(!f)return(0,b.jsx)(n.Card,{padding:"md",children:(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin","aria-label":"جارٍ التحميل"})});let Y=f.settings.design??"classic",Z=m!==f.settings.logo||p!==Y||j.join(",")!==f.settings.hide.join(","),$="store"===m&&"classic"===p&&0===j.length,_="classic"===p?f.elements:[...f.elements,...f.designElements??[]];async function aa(b){w(!0),y(null);try{let c=await (0,e.apiJson)(`/api/geo/stores/${a}/waybill`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)});g(a=>a?{...a,settings:c.settings}:a),k(c.settings.hide),o(c.settings.logo),q(c.settings.design??"classic"),y({ok:!0,text:"تم الحفظ — البوالص اللي بتنطبع من هلق بتطلع هيك"})}catch(a){y({ok:!1,text:a instanceof Error?a.message:"تعذّر الحفظ"})}finally{w(!1)}}return(0,b.jsxs)(n.Card,{padding:"md",className:"space-y-4",children:[(0,b.jsxs)("div",{children:[(0,b.jsxs)("p",{className:"flex items-center gap-1.5 text-sm font-bold text-[var(--sys-heading)]",children:[(0,b.jsx)(l.RiPrinterLine,{className:"h-4 w-4 text-[var(--sys-primary)]"}),"البوليصة المطبوعة"]}),(0,b.jsx)("p",{className:"mt-0.5 text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"شو بينطبع على بوليصة هالمتجر (الطباعة وحفظ PDF). ملف الإكسل لشركة الشحن ما بيتغيّر."})]}),(0,b.jsxs)("div",{className:"grid gap-3 lg:grid-cols-2",children:[(0,b.jsxs)("div",{className:"space-y-3",children:[f.designs&&(0,b.jsxs)("div",{className:"space-y-2 border-b border-[var(--sys-border)] pb-3",children:[(0,b.jsx)("p",{className:"text-note font-semibold text-[var(--sys-heading)]",children:"التصميم"}),(0,b.jsx)(C.Segmented,{"aria-label":"تصميم البوليصة",options:f.designs.map(a=>({value:a.value,label:a.ar})),value:p,onChange:a=>q(a),disabled:!d}),d&&(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-2",children:[(0,b.jsxs)(r.Button,{type:"button",variant:"secondary",onClick:()=>P(!0),children:[(0,b.jsx)(l.RiPencilLine,{className:"h-4 w-4"}),"صمّم بإيدك"]}),(0,b.jsx)("span",{className:"text-note text-[var(--sys-muted-foreground)]",children:"اسحب القطع وحطّها وين ما بدك، وبينضاف خيار «تصميمي»."})]}),"classic"!==p&&(0,b.jsx)("p",{className:"text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"عدد القطع كبير وواضح للمغلّف، وإذا ما وسعت الورقة كل المنتجات بتطلع ورقة تانية لنفس الطلب. شكل القطعة وكلمتها (عبوة، قطّارة، زوج…) بينختاروا من صفحة كل منتج."})]}),(0,b.jsxs)("div",{className:"space-y-2",children:[(0,b.jsx)("p",{className:"text-note font-semibold text-[var(--sys-heading)]",children:"الشعار"}),(0,b.jsx)(C.Segmented,{"aria-label":"شعار البوليصة",options:I.map(a=>"own"!==a.value||s?a:{...a,disabled:!0}),value:m,onChange:a=>o(a),disabled:!d}),"store"===m&&!f.storeLogo&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:"المتجر ما إلو شعار لسا — ارفعو من «هوية المتجر» فوق."}),d&&(0,b.jsx)(u,{storeId:a,kind:"waybillLogo",value:s,onChange:a=>{t(a),o(a?"own":"own"===m?"store":m),g(b=>b?{...b,settings:{...b.settings,logo:a?"own":"own"===b.settings.logo?"store":b.settings.logo}}:b)}})]}),(0,b.jsxs)("div",{className:"space-y-2 border-t border-[var(--sys-border)] pt-3",children:[(0,b.jsx)("p",{className:"text-note font-semibold text-[var(--sys-heading)]",children:"العناصر"}),_.map(c=>(0,b.jsx)(B.Checkbox,{id:`waybill-${a}-${c.key}`,checked:c.locked||!j.includes(c.key),onChange:a=>{let b;return b=c.key,k(c=>a?c.filter(a=>a!==b):[...c,b])},disabled:c.locked||!d,label:c.ar,hint:c.locked?f.lockedReason:void 0},c.key))]}),d&&(0,b.jsxs)("div",{className:"flex items-center gap-2",children:[(0,b.jsxs)(r.Button,{type:"button",onClick:()=>void aa(H(j,m,p)),disabled:!Z||v,children:[v&&(0,b.jsx)(l.RiLoader4Line,{className:"h-4 w-4 animate-spin"}),"حفظ"]}),(0,b.jsx)(r.Button,{type:"button",variant:"secondary",onClick:()=>void aa({hide:[],logo:"store"}),disabled:v||$&&!Z&&"store"===f.settings.logo,children:"رجّع متل الأول"}),x&&(0,b.jsx)("span",{className:`text-note ${x.ok?"text-[var(--sys-success)]":"text-[var(--sys-destructive)]"}`,children:x.text})]})]}),(0,b.jsxs)("div",{className:"space-y-2",children:[(0,b.jsxs)("p",{className:"text-note font-semibold text-[var(--sys-heading)]",children:["معاينة — ",S.width,"×",S.height," مم (مقاس الطباعة على هالجهاز)"]}),M&&(0,b.jsx)("p",{role:"status",className:"text-note leading-relaxed text-[var(--sys-destructive)]",children:M}),("a"===p||"b"===p)&&(0,E.isTinyPaper)(T,U)&&(0,b.jsx)("p",{className:"text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"هالمقاس صغير (أقل من 70 مم)، فبينطبع عليه «التصميم الأساسي»؛ التصميم المختار بيطلع من 70×70 مم وطالع."}),K&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-destructive)]",children:K}),z&&(0,b.jsx)(n.Card,{plain:!0,className:"overflow-hidden",children:(0,b.jsx)("iframe",{title:"معاينة البوليصة",sandbox:"allow-same-origin",srcDoc:z,onLoad:a=>{var b;b=a.currentTarget.contentDocument,b?.querySelector("[data-wbx]")?Function("doc",`${F}
return wbxPage(doc);`)(b):Promise.resolve()},className:"block h-[60vh] w-full"})})]})]}),O&&(0,b.jsx)(G,{storeId:a,hide:j,logo:m,device:{width:T,height:U},onClose:()=>P(!1),onSaved:()=>void X()})]})}var K=a.i(94988),L=a.i(438681);function M({countryId:a,countryName:d,mayManage:f}){let g=(0,q.useToast)(),h=(0,p.useAsk)(),[i,j]=(0,c.useState)(null),[k,m]=(0,c.useState)(null),[o,s]=(0,c.useState)(""),[t,u]=(0,c.useState)(null),[v,w]=(0,c.useState)({}),[x,y]=(0,c.useState)(null),z=(0,c.useCallback)(async()=>{try{let b=await (0,e.apiJson)(`/api/geo/warehouses?countryId=${encodeURIComponent(a)}`);j(b.warehouses),m(null)}catch(a){m(a?.message||"تعذّر تحميل المخازن")}},[a]);(0,c.useEffect)(()=>{z()},[z]);let A=async b=>{if(b.preventDefault(),!(o.trim().length<2)){u(null);try{await (0,e.apiJson)("/api/geo/warehouses",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({countryId:a,name:o.trim()})}),s(""),g.done(`انضاف المخزن \xab${o.trim()}\xbb`),await z()}catch(a){u(a?.message||"تعذّرت الإضافة")}}},B=async(a,b)=>{w(b=>({...b,[a.id]:""}));try{await (0,e.apiJson)(`/api/geo/warehouses/${a.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(b)})}catch(b){w(c=>({...c,[a.id]:b?.message||"تعذّر الحفظ"}))}await z()},C=async a=>{let b=await h({title:`اسم جديد للمخزن \xab${a.name}\xbb`,confirmLabel:"احفظ الاسم",input:{label:"اسم المخزن",initial:a.name,required:!0,maxLength:60}});null!==b&&b.trim()!==a.name&&await B(a,{name:b.trim()})};return(0,b.jsxs)(n.Card,{plain:!0,padding:"sm",children:[(0,b.jsx)("p",{className:"text-note font-medium text-[var(--sys-foreground)] mb-2",children:"المخازن"}),k&&(0,b.jsx)("p",{role:"alert",className:"text-note text-[var(--sys-destructive)] mb-2",children:k}),i?.length===0&&(0,b.jsxs)("p",{className:"max-w-prose text-note leading-relaxed text-[var(--sys-muted-foreground)] mb-3",children:["ما في مخازن بـ",d,". المخزن مكان بتنحط فيه بضاعة أي متجر بهالبلد، وإله أمين أو أكتر. تعريفه ما بيحرّك ولا قطعة: رصيد كل متجر بيضل متل ما هو لحد «توزيع الرصيد على المخازن»."]}),i&&i.length>0&&(0,b.jsx)("ul",{className:"divide-y divide-[var(--sys-border)] mb-3",children:i.map(a=>(0,b.jsxs)("li",{className:"py-3",children:[(0,b.jsxs)("div",{className:"flex flex-wrap items-center gap-3",children:[(0,b.jsx)(l.RiArchiveLine,{className:"w-4 h-4 text-[var(--sys-muted-foreground)]","aria-hidden":!0}),(0,b.jsxs)("div",{className:"flex-1 min-w-[150px]",children:[(0,b.jsxs)("p",{className:"text-sm font-medium text-[var(--sys-heading)]",children:[a.name,!a.isActive&&(0,b.jsx)("span",{className:"text-note text-[var(--sys-destructive)]",children:" · موقوف"})]}),a.keepers&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:a.keepers.length>0?`الأمناء: ${a.keepers.map(a=>a.name).join("، ")}`:"بلا أمين"})]}),f&&(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(r.Button,{type:"button",size:"sm",variant:"secondary",onClick:()=>C(a),children:"تغيير الاسم"}),(0,b.jsx)(r.Button,{type:"button",size:"sm",variant:x===a.id?"primary":"secondary","aria-expanded":x===a.id,onClick:()=>y(b=>b===a.id?null:a.id),children:"الأمناء"})]})]}),f&&(0,b.jsx)("div",{className:"mt-2",children:(0,b.jsx)(L.Switch,{id:`warehouse-active-${a.id}`,checked:a.isActive,onChange:b=>B(a,{isActive:b}),label:"المخزن شغّال"})}),v[a.id]&&(0,b.jsx)("p",{role:"alert",className:"mt-1 text-note text-[var(--sys-destructive)]",children:v[a.id]}),f&&x===a.id&&(0,b.jsx)(N,{warehouse:a,onClose:()=>y(null),onSaved:async()=>{y(null),await z()}})]},a.id))}),f&&(0,b.jsxs)("form",{onSubmit:A,className:"flex flex-wrap items-end gap-2",children:[(0,b.jsx)("div",{className:"flex-1 min-w-[150px]",children:(0,b.jsx)(K.Input,{label:`مخزن جديد بـ${d}`,value:o,onChange:a=>s(a.target.value),placeholder:"اسم المخزن",maxLength:60,error:t??void 0})}),(0,b.jsxs)(r.Button,{type:"submit",variant:"secondary",disabled:o.trim().length<2,children:[(0,b.jsx)(l.RiAddCircleLine,{className:"w-4 h-4"})," إضافة"]})]})]})}function N({warehouse:a,onClose:d,onSaved:f}){let[g,h]=(0,c.useState)(null),[i,j]=(0,c.useState)(new Set),[k,l]=(0,c.useState)(null);(0,c.useEffect)(()=>{let b=!0;return(0,e.apiJson)(`/api/geo/warehouses/${a.id}/keepers`).then(a=>{b&&(h(a),j(new Set(a.keepers.map(a=>a.id))))}).catch(a=>b&&l(a?.message||"تعذّر تحميل الأمناء")),()=>{b=!1}},[a.id]);let m=async()=>{l(null);try{await (0,e.apiJson)(`/api/geo/warehouses/${a.id}/keepers`,{method:"PUT",headers:{"Content-Type":"application/json"},body:JSON.stringify({userIds:[...i]})}),await f()}catch(a){l(a?.message||"تعذّر الحفظ")}},o=[...(g?.keepers.filter(a=>!a.reachesCountry)??[]).map(a=>({...a,lost:!0})),...g?.candidates??[]];return(0,b.jsxs)(n.Card,{plain:!0,padding:"sm",className:"mt-3",children:[(0,b.jsx)("p",{className:"max-w-prose text-note leading-relaxed text-[var(--sys-muted-foreground)] mb-2",children:"الأمين بيشوف بس المخازن اللي هو أمينها. اللي بيوصلوا لبلد هالمخزن بس بيطلعوا هون."}),k&&(0,b.jsx)("p",{role:"alert",className:"text-note text-[var(--sys-destructive)] mb-2",children:k}),g&&0===o.length&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)] mb-2",children:"ما في حدا بيوصل لهالبلد. أعطِ الموظف البلد من صفحته أول."}),(0,b.jsx)("div",{className:"grid gap-1",children:o.map(c=>(0,b.jsx)(B.Checkbox,{id:`keeper-${a.id}-${c.id}`,checked:i.has(c.id),onChange:a=>j(b=>{let d=new Set(b);return a?d.add(c.id):d.delete(c.id),d}),label:c.name,hint:c.lost?"ما عاد بيوصل لبلد هالمخزن":void 0},c.id))}),(0,b.jsxs)("div",{className:"mt-3 flex flex-wrap gap-2",children:[(0,b.jsx)(r.Button,{type:"button",disabled:!g,onClick:m,children:"احفظ الأمناء"}),(0,b.jsx)(r.Button,{type:"button",variant:"secondary",onClick:d,children:"إلغاء"})]})]})}var O=a.i(291635),P=a.i(816558),Q=a.i(620928),R=a.i(938178);let S=["الأحد","الاثنين","الثلاثاء","الأربعاء","الخميس","الجمعة","السبت"],T="salesflow.geoExplain";function U({blockers:a,onDelete:c}){if(!a)return null;if(a.length>0){let c=a.slice(0,3).map(a=>a.text).join(" · "),d=a.length-3;return(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:["لا يُحذف — ",c,d>0?` و${d} غيرها`:""]})}return(0,b.jsxs)(r.Button,{type:"button",variant:"danger",size:"sm",onClick:c,children:[(0,b.jsx)(l.RiDeleteBinLine,{className:"w-4 h-4"})," حذف المتجر — لا شيء مُدخَل عليه"]})}function V({countryId:a,onChanged:d}){let f=(0,q.useToast)(),g=(0,p.useConfirm)(),[h,i]=(0,c.useState)(null),[j,k]=(0,c.useState)(null),[m,o]=(0,c.useState)(""),[t,u]=(0,c.useState)(null),v=(0,c.useCallback)(async()=>{try{let b=await (0,e.apiJson)(`/api/geo/countries/${a}/regions`);i(b.regions),k(b.usage??null)}catch(a){u(a?.message||"تعذر تحميل المحافظات")}},[a]);(0,c.useEffect)(()=>{v()},[v]);let w=async b=>{if(b.preventDefault(),m.trim())try{await (0,e.apiJson)(`/api/geo/countries/${a}/regions`,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({name:m.trim()})}),o(""),await v()}catch(a){f.failed(a?.message||"تعذر الإضافة")}},x=async b=>{if(await g({title:`حذف المحافظة \xab${b.name}\xbb؟`,body:"ما عليها طلب ولا أجرة توصيل، فتُحذف من القائمة نهائياً.",tone:"danger",confirmLabel:"احذف"})){try{await (0,e.apiJson)(`/api/geo/countries/${a}/regions/${b.id}`,{method:"DELETE"}),f.done(`حُذفت المحافظة \xab${b.name}\xbb`)}catch(a){f.failed(a?.message||"تعذّر الحذف")}await v(),d?.()}};return(0,b.jsxs)(n.Card,{plain:!0,padding:"sm",children:[(0,b.jsx)("p",{className:"text-note font-medium text-[var(--sys-foreground)] mb-2",children:"المحافظات"}),t&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-destructive)] mb-2",children:t}),(0,b.jsxs)("div",{className:"flex flex-wrap gap-1.5 mb-3",children:[(h??[]).map(a=>{let c=j?.[a.id];return(0,b.jsxs)("span",{title:c&&c.length>0?`لا تُحذف — ${c.map(a=>a.text).join(" · ")}`:void 0,className:"inline-flex items-center gap-1 px-2.5 py-1 rounded-md bg-[var(--sys-surface)] border border-[var(--sys-border)] text-note text-[var(--sys-foreground)]",children:[a.name,c&&0===c.length&&(0,b.jsx)(s.IconButton,{type:"button",size:"sm",label:`حذف المحافظة ${a.name}`,onClick:()=>x(a),children:(0,b.jsx)(l.RiCloseLine,{className:"w-4 h-4"})})]},a.id)}),h?.length===0&&(0,b.jsx)("span",{className:"text-note text-[var(--sys-muted-foreground)]",children:"لا محافظاتٍ لهذا البلد — وبلا محافظةٍ لا تُحسب أجرةُ توصيلٍ ولا يُقاس أداءُ منطقة. أضِفها من الحقل أدناه."})]}),j&&(0,b.jsx)("p",{className:"text-note text-[var(--sys-muted-foreground)] mb-3",children:"تظهر علامة الحذف على المحافظة التي لا طلب عليها ولا أجرة توصيل — وحدها تُحذف."}),(0,b.jsxs)("form",{onSubmit:w,className:"flex gap-2",children:[(0,b.jsx)("input",{value:m,onChange:a=>o(a.target.value),placeholder:"اسم المحافظة",className:"flex-1 h-11 md:h-10 px-3 rounded-lg border border-[var(--sys-border-input)] text-sm focus:outline-none focus:border-[var(--sys-primary)]"}),(0,b.jsx)(r.Button,{type:"submit",variant:"secondary",children:"إضافة"})]})]})}function W({onCancel:a,onDone:d}){let f=(0,q.useToast)(),[g,h]=(0,c.useState)({code:"",name:""}),[i,j]=(0,c.useState)({code:"",minorUnit:null}),[l,m]=(0,c.useState)(null),[o,p]=(0,c.useState)(!1),s=g.name.trim().length>=2&&/^[A-Za-z]{2}$/.test(g.code.trim())&&(0,k.currencyChoiceReady)(i),t=async a=>{if(a.preventDefault(),s){p(!0);try{await (0,e.apiJson)("/api/geo/countries",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({code:g.code.trim().toUpperCase(),name:g.name.trim(),currencyCode:i.code.trim().toUpperCase(),minorUnit:i.minorUnit})}),d()}catch(a){f.failed(a?.message||"تعذر إضافة البلد")}finally{p(!1)}}};return(0,b.jsx)(n.Card,{padding:"md",children:(0,b.jsxs)("form",{onSubmit:t,className:"grid gap-3 md:grid-cols-4",children:[l&&(0,b.jsx)("p",{className:"md:col-span-4 text-sm text-[var(--sys-destructive)]",children:l}),(0,b.jsx)(K.Input,{label:"الاسم",value:g.name,onChange:a=>h({...g,name:a.target.value}),required:!0}),(0,b.jsx)(K.Input,{label:"الرمز (حرفان)",value:g.code,onChange:a=>h({...g,code:a.target.value}),dir:"ltr",required:!0}),(0,b.jsx)(k.CurrencyPicker,{value:i,onChange:j,className:"md:col-span-2"}),(0,b.jsxs)("div",{className:"md:col-span-4 flex gap-2",children:[(0,b.jsx)(r.Button,{type:"submit",disabled:o||!s,children:o?"جارٍ الحفظ…":"حفظ"}),(0,b.jsx)(r.Button,{type:"button",variant:"secondary",onClick:a,children:"إلغاء"})]})]})})}function X({countryId:a,currencyCode:d,minorUnit:f,onCancel:g,onDone:i}){let j=(0,q.useToast)(),[k,l]=(0,c.useState)({name:"",slug:"",type:"MULTI_PRODUCT",isTest:!1}),[m,o]=(0,c.useState)(null),[p,s]=(0,c.useState)(!1),t=async b=>{b.preventDefault(),s(!0);try{await (0,e.apiJson)("/api/geo/stores",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({countryId:a,name:k.name.trim(),slug:k.slug.trim().toLowerCase(),type:k.type,isTest:k.isTest})}),i()}catch(a){j.failed(a?.message||"تعذر إضافة المتجر")}finally{s(!1)}};return(0,b.jsx)(n.Card,{plain:!0,padding:"sm",children:(0,b.jsxs)("form",{onSubmit:t,className:"grid gap-3 md:grid-cols-3",children:[m&&(0,b.jsx)("p",{className:"md:col-span-3 text-sm text-[var(--sys-destructive)]",children:m}),(0,b.jsx)("div",{className:"md:col-span-3",children:(0,b.jsx)(n.Card,{plain:!0,padding:"sm",children:(0,b.jsxs)("p",{className:"text-note text-[var(--sys-foreground)]",children:["العملة: ",(0,b.jsx)("b",{children:(0,h.currencyLabel)(d)})," · ",f," خانات عشرية — موروثة من البلد ولا تُغيَّر هنا.",(0,b.jsx)("span",{className:"block mt-0.5 text-[var(--sys-muted-foreground)]",children:"عملة المحفظة تُختار منفصلة عند إنشائها من المال ← المحافظ والحركات."})]})})}),(0,b.jsx)(K.Input,{label:"اسم المتجر",value:k.name,onChange:a=>l({...k,name:a.target.value}),required:!0}),(0,b.jsx)(K.Input,{label:"المعرّف",value:k.slug,onChange:a=>l({...k,slug:a.target.value}),dir:"ltr",required:!0}),(0,b.jsx)("p",{className:"rounded-lg bg-[var(--sys-surface)] px-3 py-2 text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"النوع: متعدد المنتجات — صفحة رئيسية بالمنتجات."}),(0,b.jsx)("div",{className:"md:col-span-3",children:(0,b.jsx)(Y,{checked:k.isTest,onChange:a=>l({...k,isTest:a})})}),(0,b.jsxs)("div",{className:"md:col-span-3 flex gap-2",children:[(0,b.jsx)(r.Button,{type:"submit",disabled:p,children:p?"جارٍ الحفظ…":"حفظ"}),(0,b.jsx)(r.Button,{type:"button",variant:"secondary",onClick:g,children:"إلغاء"})]})]})})}function Y({checked:a,onChange:d,disabled:e,explain:f=!0,children:g}){let h=(0,c.useId)(),i=(0,c.useId)();return(0,b.jsxs)("div",{children:[(0,b.jsx)(B.Checkbox,{id:i,checked:a,disabled:e,"aria-describedby":f?h:void 0,onChange:a=>d(a),label:"منصّة تجريب"}),f&&(0,b.jsx)("p",{id:h,className:"max-w-prose text-note text-[var(--sys-muted-foreground)]",children:"طلباتها بتنعمل وبتتأكد متل أي متجر، وبتنحكم بشاشة منصّة التجريب — وما بتنفتح للزوّار أبداً."}),g]})}function Z({store:a,mayManage:d,onSaved:f,explain:g}){let[h,i]=(0,c.useState)(!1),[j,k]=(0,c.useState)(null),l=a._count?.orders??0,m=!!a.isTest,n=async b=>{if(d){i(!0),k(null);try{await (0,e.apiJson)(`/api/geo/stores/${a.id}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({isTest:b})}),await f()}catch(a){k(a?.message||"تعذّر الحفظ")}finally{i(!1)}}};return(0,b.jsx)("div",{className:"mt-2",children:(0,b.jsxs)(Y,{checked:m,disabled:!d||h,onChange:n,explain:g,children:[l>0&&(0,b.jsx)("p",{className:"max-w-prose text-note text-[var(--sys-muted-foreground)]",children:m?`على المتجر ${l} طلب: إذا شلت العلامة، بترجع طلباته تنعدّ بأرقام الشركة وبتطلع من شاشة المنصّة.`:`على المتجر ${l} طلب: إذا علّمته منصّة تجريب، بتطلع طلباته من أرقام الشركة وبتنعدّ بشاشة المنصّة.`}),j&&(0,b.jsx)("p",{role:"alert",className:"text-note text-[var(--sys-destructive)]",children:j})]})})}function $({label:a,value:d,dir:e,onSave:f}){let[g,h]=(0,c.useState)(d);return(0,b.jsx)(K.Input,{label:a,value:g,dir:e,onChange:a=>h(a.target.value),onBlur:()=>g!==d&&f(g)})}function _({label:a,value:c,onSave:d}){return(0,b.jsx)(K.Input,{label:a,type:"time",defaultValue:c,onBlur:async a=>{let b=a.target;b.value!==c&&(await d(b.value)||(b.value=c))},dir:"ltr"})}function aa({code:a,minorUnit:d,orders:e,onSave:f}){let[g,i]=(0,c.useState)({code:a,minorUnit:d});(0,c.useEffect)(()=>i({code:a,minorUnit:d}),[a,d]);let j=g.code.trim().toUpperCase()!==a||g.minorUnit!==d;return e>0?(0,b.jsx)("div",{className:"md:col-span-2",children:(0,b.jsx)(n.Card,{plain:!0,padding:"sm",children:(0,b.jsxs)("p",{className:"text-note text-[var(--sys-foreground)]",children:["العملة: ",(0,b.jsx)("b",{children:(0,h.currencyLabel)(a)})," · ",d," خانات عشرية",(0,b.jsxs)("span",{className:"ms-2 text-note text-[var(--sys-muted)]",children:["لا تتغيّر بعد أول طلب — على هذا البلد ",e," طلباً مسجّلاً بها."]})]})})}):(0,b.jsxs)("div",{className:"md:col-span-2 flex flex-wrap items-start gap-2",children:[(0,b.jsx)(k.CurrencyPicker,{value:g,onChange:i,className:"min-w-[260px] flex-1"}),(0,b.jsx)(r.Button,{type:"button",className:"mt-5",disabled:!j||!(0,k.currencyChoiceReady)(g),onClick:()=>f(g.code.trim().toUpperCase(),g.minorUnit),children:"حفظ العملة"}),(0,b.jsx)("p",{className:"w-full text-note text-[var(--sys-muted)]",children:"تُصحَّح حتى أول طلب في هذا البلد، ثم تُقفل."})]})}a.s(["GeoSettingsScreen",0,function(){let a=(0,q.useToast)(),h=(0,p.useAsk)(),i=(0,d.useRouter)(),{currentUser:k}=(0,f.useApp)(),m=(0,g.userCan)(k,"geo.manage"),[s,t]=(0,c.useState)(null),[u,v]=(0,c.useState)(null),[w,x]=(0,c.useState)(null),[y,A]=(0,c.useState)(null),[C,D]=(0,c.useState)(null),[E,F]=(0,c.useState)(null),[G,H]=(0,c.useState)(!0);(0,c.useEffect)(()=>H(function(){try{return"0"!==window.localStorage.getItem(T)}catch{return!0}}()),[]);let I=(0,c.useCallback)(async()=>{try{let a=await (0,e.apiJson)("/api/geo/countries");v(a.countries)}catch(a){x(a?.message||"تعذر تحميل البلدان")}if(m)try{let a=await (0,e.apiJson)("/api/geo/stores/usage");t(Object.fromEntries(Object.entries(a.stores).map(([a,b])=>[a,b.blockers])))}catch{t(null)}},[m]);(0,R.useLiveRefresh)(I),(0,c.useEffect)(()=>{let a=new URLSearchParams(window.location.search).get("store");a&&F(a)},[]);let K=async(b,c)=>{try{return await (0,e.apiJson)(`/api/geo/countries/${b}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(c)}),await I(),!0}catch(b){return a.failed(b?.message||"تعذر الحفظ"),!1}},N=async(b,c,d)=>{var e,f;let g,h,i=(e="workHoursStart"===c?d:b.workHoursStart,f="workHoursEnd"===c?d:b.workHoursEnd,g=j(e),h=j(f),null===g||null===h?"وقت الدوام غير صالح — اكتبه بصيغة HH:mm بين 00:00 و23:59 (مثل 09:00)":g>=h?"بداية الدوام يجب أن تكون قبل نهايته — لا يوجد دوام ليلي ولا يصح أن يتساوى الوقتان":null);return i?(a.failed(i),!1):K(b.id,{[c]:d})},Y=async(b,c)=>{try{await (0,e.apiJson)(`/api/geo/stores/${b}`,{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify(c)}),await I()}catch(b){a.failed(b?.message||"تعذر الحفظ")}},ab=async b=>{let c=await h({title:`حذف المتجر \xab${b.name}\xbb؟`,body:"يُحذف نهائياً مع هويّته (الشعار والألوان والنصوص) وصفحاته المسوّدة. ما عليه طلب ولا منتج ولا عميل. لا يمكن التراجع.",tone:"danger",confirmLabel:"احذف المتجر",input:{label:"اكتب اسم المتجر للتأكيد",placeholder:b.name,required:!0}});if(null!==c)try{await (0,e.apiJson)(`/api/geo/stores/${b.id}`,{method:"DELETE",headers:{"Content-Type":"application/json"},body:JSON.stringify({confirm:c})}),a.done(`حُذف المتجر \xab${b.name}\xbb`),await I(),i.refresh()}catch(b){a.failed(b?.message||"تعذّر حذف المتجر"),await I()}};return u?(0,b.jsxs)(P.PageShell,{title:(0,Q.routeLabel)("/settings/geo"),description:"المتجر يرث كل الإعدادات من بلده.",width:"medium",actions:(0,b.jsxs)(b.Fragment,{children:[(0,b.jsx)(r.Button,{type:"button",variant:"secondary","aria-expanded":G,onClick:()=>{let a=!G;H(a);try{window.localStorage.setItem(T,a?"1":"0")}catch{}},children:G?"إخفاء الشرح":"إظهار الشرح"}),(0,b.jsxs)(r.Button,{type:"button",onClick:()=>D("country"),children:[(0,b.jsx)(l.RiAddCircleLine,{className:"w-4 h-4"})," بلد جديد"]})]}),children:[w&&(0,b.jsx)("p",{className:"text-sm text-[var(--sys-destructive)] bg-[var(--sys-destructive-soft)] border border-[var(--sys-destructive-border)] rounded-lg p-3",children:w}),"country"===C&&(0,b.jsx)(W,{onCancel:()=>D(null),onDone:async()=>{D(null),await I()}}),u.map(a=>(0,b.jsxs)(n.Card,{children:[(0,b.jsxs)("header",{className:"flex items-center gap-3 p-4 border-b border-[var(--sys-border)]",children:[(0,b.jsx)("span",{className:"w-10 h-10 rounded-lg bg-[var(--sys-surface)] border border-[var(--sys-border)] flex items-center justify-center",children:(0,b.jsx)(l.RiEarthLine,{className:"w-5 h-5 text-[var(--sys-primary)]"})}),(0,b.jsxs)("div",{className:"flex-1 min-w-0",children:[(0,b.jsxs)("p",{className:"text-sm font-semibold text-[var(--sys-heading)]",children:[a.name," ",(0,b.jsx)("span",{className:"text-note text-[var(--sys-muted)]",dir:"ltr",children:a.code})]}),(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",children:[a.currencyCode," · ",a.minorUnit," خانات · ",a.stores.length," متجر · ",a._count.regions," محافظة",!a.isActive&&(0,b.jsx)("span",{className:"text-[var(--sys-destructive)]",children:" · غير مفعّل"})]})]}),(0,b.jsx)(r.Button,{type:"button",variant:"quiet",size:"sm","aria-expanded":y===a.id,onClick:()=>A(y===a.id?null:a.id),children:y===a.id?"إخفاء":"الإعدادات"})]}),y===a.id&&(0,b.jsxs)("div",{className:"p-4 grid gap-3 md:grid-cols-2 border-b border-[var(--sys-border)] bg-[var(--sys-surface)]",children:[(0,b.jsx)(aa,{code:a.currencyCode,minorUnit:a.minorUnit,orders:a._count.orders??0,onSave:(b,c)=>K(a.id,{currencyCode:b,minorUnit:c})}),(0,b.jsx)(_,{label:"بداية الدوام",value:a.workHoursStart,onSave:b=>N(a,"workHoursStart",b)}),(0,b.jsx)(_,{label:"نهاية الدوام",value:a.workHoursEnd,onSave:b=>N(a,"workHoursEnd",b)}),(0,b.jsxs)("div",{className:"md:col-span-2",children:[(0,b.jsx)("p",{className:"text-note font-medium text-[var(--sys-foreground)] mb-2",children:"أيام العطلة"}),(0,b.jsx)("div",{className:"flex flex-wrap gap-2",children:S.map((c,d)=>{let e=a.weekendDays.includes(d);return(0,b.jsx)(r.Button,{type:"button",size:"sm",variant:e?"primary":"secondary","aria-pressed":e,onClick:()=>K(a.id,{weekendDays:e?a.weekendDays.filter(a=>a!==d):[...a.weekendDays,d]}),children:c},c)})})]}),(0,b.jsx)($,{label:"بادئة رقم الطلب",value:a.orderPrefix,dir:"ltr",onSave:b=>K(a.id,{orderPrefix:b.toUpperCase()})}),(0,b.jsx)($,{label:"المنطقة الزمنية",value:a.timezone,dir:"ltr",onSave:b=>K(a.id,{timezone:b})}),(0,b.jsx)(L.Switch,{id:`negative-stock-${a.id}`,checked:a.allowNegativeStock,onChange:b=>K(a.id,{allowNegativeStock:b}),label:"السماح بالمخزون السالب (يُطبّق عند إنشاء الشحنة)"}),(0,b.jsx)(L.Switch,{id:`country-active-${a.id}`,checked:a.isActive,onChange:b=>K(a.id,{isActive:b}),label:"البلد مفعّل"}),(0,b.jsx)("div",{className:"md:col-span-2",children:(0,b.jsx)(V,{countryId:a.id,onChanged:I})})]}),(0,b.jsxs)("ul",{className:"divide-y divide-[var(--sys-border)]",children:[a.stores.map(a=>(0,b.jsxs)(c.default.Fragment,{children:[(0,b.jsxs)("li",{className:"flex flex-wrap items-center gap-3 p-4",children:[(0,b.jsx)("span",{className:"w-8 h-8 rounded-lg bg-[var(--sys-surface)] border border-[var(--sys-border)] flex items-center justify-center overflow-hidden",children:a.logo?(0,b.jsx)("img",{src:a.logo,alt:"",className:"h-full w-full object-contain"}):(0,b.jsx)(l.RiStore2Line,{className:"w-4 h-4 text-[var(--sys-muted-foreground)]"})}),(0,b.jsxs)("div",{className:"flex-1 min-w-[150px]",children:[(0,b.jsx)("p",{className:"text-sm font-medium text-[var(--sys-heading)]",children:a.name}),(0,b.jsxs)("p",{className:"text-note text-[var(--sys-muted-foreground)]",dir:"ltr",children:["/",a.slug," · ",(0,O.storeTypeLabel)(a.type),a.isTest?" · منصّة تجريب":""]}),(0,b.jsx)(B.Checkbox,{id:`includes-delivery-${a.id}`,checked:!!a.priceIncludesDelivery,onChange:b=>Y(a.id,{priceIncludesDelivery:b}),label:"السعر المُعلن يشمل التوصيل","aria-describedby":G?`includes-delivery-${a.id}-said`:void 0}),G&&(0,b.jsx)("p",{id:`includes-delivery-${a.id}-said`,className:"max-w-prose text-note leading-relaxed text-[var(--sys-muted-foreground)]",children:"شغّله إذا كل طلباتك توصيلها مجاني: بيشمل طلبات تلجرام وطلبات الأنظمة الخارجية وصفحات البيع. بيغيّر ربحك، لأنو أجرة التوصيل بتنخصم من الإيراد. والاستثناء بإيدك: الطلب اللي بتضيفه يدوي أو بالذكاء أو من شيت (استيراد) بتحدد فيه «شامل» أو لأ بخانة «شامل التوصيل» (مفعّلة افتراضياً). وبصفحة البيع بتفك علامة «السعر شامل التوصيل» عن العرض: ولو كل عروض سلّة الزبون غير مؤشَّرة بتنضاف الأجرة. الطلبات اللي انكتبت قبل ما تغيّره بتضل متل ما هي."}),(0,b.jsx)(Z,{store:a,mayManage:m,onSaved:I,explain:G})]}),(0,b.jsx)(r.Button,{type:"button",size:"sm",variant:E===a.id?"primary":"secondary","aria-expanded":E===a.id,onClick:()=>F(b=>b===a.id?null:a.id),children:"الهوية والواجهة"}),(0,b.jsx)(r.Button,{type:"button",size:"sm",variant:"ACTIVE"===a.status?"secondary":"danger",onClick:()=>Y(a.id,{status:"ACTIVE"===a.status?"PAUSED":"ACTIVE"}),children:"ACTIVE"===a.status?"إيقاف مؤقت":"تفعيل"}),m&&s?.[a.id]&&(0,b.jsx)("div",{className:"w-full",children:(0,b.jsx)(U,{blockers:s[a.id],onDelete:()=>ab(a)})})]}),E===a.id&&(0,b.jsxs)("li",{className:"space-y-3 bg-[var(--sys-surface)] p-4",children:[(0,b.jsx)(z,{store:a,onSaved:I}),(0,b.jsx)(J,{storeId:a.id,mayManage:m}),(0,b.jsx)(o,{store:a,onSaved:I})]})]},a.id)),(0,b.jsx)("li",{className:"p-3",children:C===a.id?(0,b.jsx)(X,{countryId:a.id,currencyCode:a.currencyCode,minorUnit:a.minorUnit,onCancel:()=>D(null),onDone:async()=>{D(null),await I()}}):(0,b.jsxs)(r.Button,{type:"button",variant:"secondary",className:"w-full",onClick:()=>D(a.id),children:[(0,b.jsx)(l.RiAddCircleLine,{className:"w-4 h-4"})," متجر في ",a.name]})})]}),(0,b.jsx)("div",{className:"p-3 border-t border-[var(--sys-border)]",children:(0,b.jsx)(M,{countryId:a.id,countryName:a.name,mayManage:m})})]},a.id))]}):(0,b.jsxs)("div",{className:"flex items-center justify-center gap-2 text-[var(--sys-muted-foreground)] text-sm py-16",children:[(0,b.jsx)(l.RiLoader4Line,{className:"w-4 h-4 animate-spin"})," جارٍ التحميل…"]})}],474925)}];

//# sourceMappingURL=src_components_screens_GeoSettingsScreen_tsx_21bv7zs._.js.map
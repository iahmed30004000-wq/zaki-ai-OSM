/**
 * THE INBOX'S WHATSAPP LOOK (the owner, 2026-11-26: «يكون مشابه للواتساب جدا»), and the bot's practice chat.
 *
 * One string, drawn in a `<style>` by the inbox and by the practice chat only (`WaStyle`), every rule under `.wa` — nothing
 * here reaches another screen, and nothing is in the stylesheet every page loads. This FILE is excluded from Tailwind's scan
 * (`@source not` in `globals.css`), so no word below can grow the shared utility sheet (`quality-gates.test.ts`).
 *
 * Every colour is a custom property declared on `.wa` with `light-dark()`: the palettes declare their `color-scheme`, so the
 * light and dark looks follow the theme the person chose, with no colour in a component (`system-themes.test.ts`). They are
 * WhatsApp's own colours — the wallpaper, the green of our bubbles, the white of theirs, the blue of a read tick — a brand's
 * look, like the WhatsApp green the colour guard already allows by name.
 *
 * Unlayered on purpose: the kit's buttons carry utility classes, which live in a cascade layer, so a rule here wins over
 * them without `!important` where the look needs it (the round green send button, the icons inside the pill).
 */
const DOODLE =
  "data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180' viewBox='0 0 180 180' fill='none' stroke='black' stroke-width='1.6' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='M18 26c0-6 5-10 11-10h16c6 0 11 4 11 10v7c0 6-5 10-11 10H33l-9 7v-7c-4-2-6-5-6-9z'/%3E%3Ccircle cx='132' cy='28' r='8'/%3E%3Cpath d='M98 74l4 9 10 1-7 7 2 10-9-5-9 5 2-10-7-7 10-1z'/%3E%3Cpath d='M30 120c-5-7 5-14 10-7 5-7 15 0 10 7l-10 10z'/%3E%3Cpath d='M128 128h26M141 115v26'/%3E%3Cpath d='M52 72q9-9 18 0t18 0'/%3E%3Crect x='146' y='70' width='20' height='14' rx='4'/%3E%3Cpath d='M76 160l9-9 9 9'/%3E%3Cpath d='M8 166h18'/%3E%3Ccircle cx='96' cy='126' r='3'/%3E%3Cpath d='M160 160a10 10 0 1 1-10-10'/%3E%3C/svg%3E";

export const WA_CSS = `
.wa{--wa-wall:light-dark(#efeae2,#0b141a);--wa-doodle:light-dark(#c9bfae,#2a3942);--wa-in:light-dark(#ffffff,#202c33);
  --wa-out:light-dark(#d9fdd3,#005c4b);--wa-ink:light-dark(#111b21,#e9edef);--wa-meta:light-dark(#667781,#8696a0);
  --wa-tick:#53bdeb;--wa-green:light-dark(#008069,#00a884);--wa-send:#00a884;--wa-on-send:#ffffff;
  --wa-badge:light-dark(#25d366,#00a884);--wa-on-badge:light-dark(#ffffff,#111b21);--wa-bar:light-dark(#f0f2f5,#202c33);
  --wa-panel:light-dark(#ffffff,#111b21);--wa-line:light-dark(#e9edef,#222d34);--wa-hover:light-dark(#f5f6f6,#202c33);
  --wa-active:light-dark(#f0f2f5,#2a3942);--wa-chip:light-dark(#ffffff,#182229);--wa-input:light-dark(#ffffff,#2a3942);
  --wa-bot:light-dark(#6d28d9,#c4b5fd);--wa-bot-soft:light-dark(#ede9fe,#2e1065);--wa-shadow:light-dark(#0b141a21,#00000059);
  --wa-note:light-dark(#fff5c4,#3a3520);--wa-note-ink:light-dark(#54656f,#e9edef);--wa-warn:light-dark(#b45309,#fbbf24);
  --wa-av:light-dark(#dfe5e7,#2a3942);--wa-av-ink:light-dark(#54656f,#d1d7db);--wa-bot-av:light-dark(#00a884,#00a884);
  --wa-chip-on:light-dark(#d9fdd3,#0a332c);--wa-chip-on-ink:light-dark(#008069,#d9fdd3);
  --wa-bad:light-dark(#fde8e8,#3b1d1d);--wa-bad-ink:light-dark(#b42318,#fca5a5);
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
  -webkit-mask:url("${DOODLE}") 0 0/180px 180px repeat;mask:url("${DOODLE}") 0 0/180px 180px repeat}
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

/* ── the inbox as an app (the owner, 3/12/2026: «يكون زي الواتساب تماما») ── */
.wa .wa-ib{color:var(--wa-meta);background:transparent;border-radius:50%}
.wa .wa-ib:hover{color:var(--wa-ink);background:var(--wa-hover)}
.wa .wa-ib.wa-bot-on{color:var(--wa-bot)}
.wa-list{position:relative}
.wa-panes{grid-template-rows:minmax(0,1fr)}
.wa-side-head{display:flex;align-items:center;gap:6px;min-height:60px;padding:8px 10px 4px 14px;flex:none}
.wa-app-title{margin:0;font-size:22px;font-weight:700;color:var(--wa-green);letter-spacing:0}
.wa-home{display:none;align-items:center;justify-content:center;width:40px;height:40px;border-radius:50%;color:var(--wa-ink)}
.wa-home:hover{background:var(--wa-hover)}
.wa-conn{display:inline-flex;align-items:center;gap:5px;font-size:12px;color:var(--wa-meta);white-space:nowrap}
.wa-conn i{width:8px;height:8px;border-radius:50%;background:var(--wa-warn)}
.wa-conn.on i{background:var(--wa-badge)}
.wa-side-tools{display:grid;gap:8px;padding:4px 12px 8px;flex:none}
.wa-side-tools .wa-search{border-radius:999px;height:40px}
.wa .wa-chips{display:flex;flex-wrap:nowrap;gap:8px;overflow-x:auto;border:0;background:transparent;padding:0 0 2px;scrollbar-width:none}
.wa .wa-chips::-webkit-scrollbar{display:none}
.wa .wa-chips [role="radio"]{flex:none;min-height:34px;padding:0 14px;border-radius:999px;background:var(--wa-bar);color:var(--wa-meta);font-size:14px;font-weight:500;white-space:nowrap}
.wa .wa-chips [role="radio"]:hover{color:var(--wa-ink)}
.wa .wa-chips [role="radio"][aria-checked="true"]{background:var(--wa-chip-on);color:var(--wa-chip-on-ink)}
.wa .wa-chips [role="radio"] span span{font-size:12px}
.wa .wa-fab{display:none}
.wa-hello{background:var(--wa-bar)}
.wa-hello::before{display:none}
.wa-hello-foot{position:absolute;bottom:24px;inset-inline:0;display:flex;align-items:center;justify-content:center;gap:5px;margin:0;font-size:12.5px;color:var(--wa-meta)}
.wa-sys{display:flex;align-items:flex-start;gap:6px;align-self:center;max-width:min(560px,92%);margin:10px auto;padding:7px 12px;border-radius:8px;background:var(--wa-note);color:var(--wa-note-ink);font-size:12.5px;line-height:1.55;text-align:center;box-shadow:0 1px .5px var(--wa-shadow)}
.wa-sys svg{flex:none;margin-top:2px}
.wa-closed{display:flex;flex-wrap:wrap;align-items:center;gap:8px 10px;padding:8px 12px;border-radius:10px;background:var(--wa-input);color:var(--wa-ink);font-size:13px}
.wa-closed>svg{color:var(--wa-warn)}
.wa-alert{display:flex;align-items:center;justify-content:space-between;gap:8px;padding:6px 10px;border-radius:10px;background:var(--wa-bad);color:var(--wa-bad-ink);font-size:13px}
.wa-chip-warn{display:inline-flex;align-items:center;gap:4px;flex:none;padding:4px 10px;border-radius:999px;background:var(--wa-note);color:var(--wa-warn);font-size:12.5px;font-weight:600}
.wa-assign{display:flex;align-items:center;gap:8px;padding:6px 14px;background:var(--wa-panel);border-bottom:1px solid var(--wa-line);flex:none}
.wa-side-bar{display:flex;align-items:center;gap:8px;min-height:60px;padding:8px 12px;background:var(--wa-bar);border-bottom:1px solid var(--wa-line);font-size:15px;font-weight:600}
.wa-side{background:var(--wa-panel)}

/* ── «محادثة جديدة» (NewChatPanel.tsx) ── */
.wa-new{display:flex;flex-direction:column;height:100%;min-height:0;overflow-y:auto;background:var(--wa-panel)}
.wa-new-head{display:flex;align-items:center;gap:8px;min-height:60px;padding:8px 10px;background:var(--wa-bar);border-bottom:1px solid var(--wa-line);flex:none}
.wa-new-title{margin:0;font-size:18px;font-weight:700;color:var(--wa-ink)}
.wa-new-sub{margin:0;font-size:12.5px;color:var(--wa-meta)}
.wa-new-form{display:grid;gap:12px;padding:16px 14px 8px}
.wa-new-field{display:grid;gap:6px;font-size:13px;font-weight:500;color:var(--wa-meta)}
.wa-new-field input{height:46px;width:100%;padding:0 12px;border-radius:10px;border:1px solid var(--wa-line);background:var(--wa-input);color:var(--wa-ink);font-size:16px;outline:none}
.wa-new-field input:focus{border-color:var(--wa-green)}
.wa-new-err{display:flex;align-items:center;gap:6px;margin:0;padding:6px 10px;border-radius:8px;background:var(--wa-bad);color:var(--wa-bad-ink);font-size:13px}
.wa .wa-new-go,.wa .wa-new-row{display:flex;justify-content:flex-start;width:100%;height:auto;min-height:64px;padding:8px 6px;border-radius:10px;background:transparent;color:var(--wa-ink);font-weight:400;text-align:start}
.wa .wa-new-go>span:first-child,.wa .wa-new-row>span:first-child{display:flex;align-items:center;gap:12px;width:100%;min-width:0}
.wa .wa-new-go:hover,.wa .wa-new-row:hover{background:var(--wa-hover)}
.wa-new-go-text{display:grid;min-width:0;text-align:start}
.wa-new-go-text b{font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-new-go-text small{font-size:12.5px;color:var(--wa-meta);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.wa-av.go{background:var(--wa-send);color:var(--wa-on-send)}
.wa-new-list{padding:0 8px 8px}
.wa-new-cap{margin:6px 8px;font-size:13px;font-weight:600;color:var(--wa-green)}
.wa .wa-new-row{min-height:60px}
.wa-new-closed{margin-inline-start:auto;flex:none;padding:2px 8px;border-radius:999px;background:var(--wa-bar);color:var(--wa-meta);font-size:11.5px}
.wa-new-note{margin:auto 16px 16px;padding-top:12px;font-size:12.5px;line-height:1.6;color:var(--wa-meta);text-align:center}

/* ── a desk: one frame, as WhatsApp Web draws it — the list, the conversation, and the customer's card when it is open ── */
@media (min-width:1024px){
  .wa-panes{grid-template-columns:minmax(300px,380px) minmax(0,1fr);margin:0 16px 16px;border:1px solid var(--wa-line);border-radius:12px;background:var(--wa-panel)}
  .wa-panes>.zk-card{border:0;border-radius:0;box-shadow:none}
  .wa-panes>.wa-list{border-inline-end:1px solid var(--wa-line)}
  .wa-panes>.wa-side{border-inline-start:1px solid var(--wa-line)}
}
@media (min-width:1280px){
  .wa-panes.with-info{grid-template-columns:minmax(300px,380px) minmax(0,1fr) 340px}
}

/* ── a phone (the owner, 27/11 and 3/12: «متوافقة مع الموبايل … زي الواتساب تماما») ──
   The inbox is the WHOLE screen, over the app's bars, as the WhatsApp app is: its own bar with the way back into the system, the
   search, the chips, the rows, and the round «محادثة جديدة». An open conversation and «محادثة جديدة» are drawn over it the same
   way — under the kit's dialogs (z-50), so «⋮» still opens above them. */
.wa-mob{display:none}
@media (max-width:1023.98px){
  .wa-app{position:fixed;inset:0;z-index:45;background:var(--wa-panel);padding-top:env(safe-area-inset-top)}
  .wa-top{display:none}
  .wa-desk,.wa-desk-ib{display:none}
  .wa-mob{display:inline-flex}
  .wa-panes{overflow:hidden}
  .wa-panes>.zk-card{border:0;border-radius:0;box-shadow:none}
  .wa-list{height:100%}
  .wa-rows{overscroll-behavior:contain;padding-bottom:calc(88px + env(safe-area-inset-bottom))}
  .wa .wa-fab{display:inline-flex;position:absolute;bottom:calc(18px + env(safe-area-inset-bottom));inset-inline-end:16px;z-index:2;
    width:56px;height:56px;min-width:56px;border-radius:16px;background:var(--wa-send);color:var(--wa-on-send);border:0;box-shadow:0 3px 8px var(--wa-shadow)}
  .wa .wa-fab:hover{background:var(--wa-send);filter:brightness(1.06)}
  .wa-pane.wa-full{position:fixed;inset:0;z-index:46;border-radius:0;border:0;height:100dvh;
    padding-top:env(safe-area-inset-top);padding-bottom:env(safe-area-inset-bottom)}
  .wa-pane.wa-full .wa-head{min-height:56px;padding:6px 8px}
  .wa-new{padding-bottom:env(safe-area-inset-bottom)}
  .wa-scroll{padding:10px 3% 12px}
  .wa-holder{max-width:86%}
  .wa-foot{padding:6px 6px 8px}
  .wa-head-sub{font-size:12px}
}
/* A narrow desk (a laptop, a half window): three columns left the conversation a strip. The customer's card steps aside and
   «⋮» brings it, as on a phone. */
@media (min-width:1024px) and (max-width:1279.98px){
  .wa-side{display:none}
  .wa-mob{display:inline-flex}
  .wa-head .wa-desk-ib{display:none}
}
`;

module.exports=[6878,e=>{e.v(e=>Promise.resolve().then(()=>e(493458)))},887692,e=>{e.v(e=>Promise.resolve().then(()=>e(79832)))},338533,e=>{e.v(e=>Promise.resolve().then(()=>e(224359)))},596394,e=>{"use strict";var t=e.i(843793);let n=["htmlContent","cssContent","pageSettings","builderMode","theme","sections"],s=`jsonb_build_object(${n.map(e=>`'${e}', "${e}"`).join(", ")})`,a=`md5(COALESCE("contentDraft", ${s}::text))`,i=e=>n.map(t=>`"${t}" = CASE WHEN "${e}" IS NULL THEN "${t}" ELSE "${e}"::json->>'${t}' END`).join(", ");async function o(e){let s=(await t.db.$queryRawUnsafe(`SELECT "contentDraft", "contentPrevious", "contentPublishedAt", ${a} AS "base" FROM "landing_pages" WHERE "id" = $1`,e))[0];return s?{base:s.base,draft:function(e){if("string"!=typeof e||!e)return null;try{let t=JSON.parse(e),s={};for(let e of n)e in t&&(s[e]="string"==typeof t[e]?t[e]:null);return Object.keys(s).length>0?s:null}catch{return null}}(s.contentDraft),hasUnpublished:!!s.contentDraft,canRevert:!!s.contentPrevious,publishedAt:s.contentPublishedAt}:{draft:null,hasUnpublished:!1,canRevert:!1,publishedAt:null}}async function r(e,a,i){let o=n.filter(e=>void 0!==a[e]);if(0!==o.length){if(!i)return void await t.db.$executeRawUnsafe(`UPDATE "landing_pages" SET ${o.map((e,t)=>`"${e}" = $${t+2}`).join(", ")}, "contentDraft" = NULL WHERE "id" = $1`,e,...o.map(e=>a[e]??null));await t.db.$executeRawUnsafe(`UPDATE "landing_pages"
        SET "contentDraft" = (COALESCE("contentDraft"::jsonb, ${s}) || $2::jsonb)::text
      WHERE "id" = $1`,e,JSON.stringify(Object.fromEntries(o.map(e=>[e,a[e]??null]))))}}async function l(e,i,o){let r=n.filter(e=>void 0!==i[e]);if(0===r.length){let n=(await t.db.$queryRawUnsafe(`SELECT "isPublished", ${a} AS "base" FROM "landing_pages" WHERE "id" = $1 AND ${a} = $2`,e,o))[0];return n?{ok:!0,wroteDraft:!!n.isPublished,base:n.base}:{ok:!1}}let l=r.length+3,E=(await t.db.$queryRawUnsafe(`UPDATE "landing_pages" SET
       ${r.map((e,t)=>`"${e}" = CASE WHEN "isPublished" THEN "${e}" ELSE $${t+3}::text END`).join(", ")},
       "contentDraft" = CASE WHEN "isPublished"
         THEN (COALESCE("contentDraft"::jsonb, ${s}) || $2::jsonb)::text
         ELSE NULL END
     WHERE "id" = $1 AND ${a} = $${l}
     RETURNING "isPublished", ${a} AS "base"`,e,JSON.stringify(Object.fromEntries(r.map(e=>[e,i[e]??null]))),...r.map(e=>i[e]??null),o))[0];return E?{ok:!0,wroteDraft:!!E.isPublished,base:E.base}:{ok:!1}}async function E(e,n){let o=await t.db.$executeRawUnsafe(`UPDATE "landing_pages" SET
       "contentPrevious" = CASE WHEN "contentDraft" IS NULL THEN "contentPrevious" ELSE ${s}::text END,
       ${i("contentDraft")},
       "contentDraft" = NULL,
       "contentPublishedAt" = NOW()
     WHERE "id" = $1${void 0===n?"":` AND ${a} = $2`}`,e,...void 0===n?[]:[n]);return void 0===n||o>0}async function u(e,n){return await t.db.$executeRawUnsafe(`UPDATE "landing_pages" SET
       "contentPrevious" = ${s}::text,
       ${i("contentPrevious")},
       "contentDraft" = NULL,
       "contentPublishedAt" = NOW()
     WHERE "id" = $1 AND "contentPrevious" IS NOT NULL${void 0===n?"":` AND ${a} = $2`}`,e,...void 0===n?[]:[n])>0}e.s(["PAGE_BASE_PATTERN",0,/^[0-9a-f]{32}$/,"PAGE_CHANGED_AR",0,"تغيّرت الصفحة من نافذة أخرى — أعد التحميل","draftState",0,o,"publishContent",0,E,"revertContent",0,u,"saveContent",0,r,"saveContentIfBase",0,l])},829301,e=>{e.v(e=>Promise.resolve().then(()=>e(749656)))},991073,e=>{e.v(t=>Promise.all(["server/chunks/src_lib_preview-mode_ts_1ot9vrz._.js"].map(t=>e.l(t))).then(()=>t(322018)))}];

//# sourceMappingURL=_1ix84i6._.js.map
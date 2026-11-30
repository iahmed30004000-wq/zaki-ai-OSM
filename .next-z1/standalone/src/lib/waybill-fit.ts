/**
 * ═══════════════════════════════════════════════════════════════════════
 * «تصميمي» IS MEASURED ON THE PAPER IT PRINTS ON, BEFORE IT PRINTS.
 *
 * The page is built on the server, where a text's width can only be guessed — and a guess a fifth short is a name printed
 * over the phone number beside it, in a box of its own. So the server's page holds EVERY ORDER AS DESIGN «أ», and each
 * order «تصميمي» may hold waits beside it, unseen (`<template data-wbx-try>`). The browser that prints draws that label
 * with its own fonts and looks:
 *
 *   every part inside its own box — its elements, and the ink of its letters and marks — with a little room to spare;
 *   nothing inside a part sticking out of its own frame; no continuation sheet running off its paper;
 *   no pile of marks on one letter, which no box can be promised to hold.
 *
 * Only an order that holds takes its place. Any other stays design «أ», and the page names it, on screen. A browser that
 * runs none of this prints design «أ» for every order. Nothing is ever clipped to make it fit.
 *
 * PLAIN BROWSER SCRIPT IN A STRING: the print page carries it as it is, and the two preview frames, where no script runs,
 * have it run for them from the screen that shows them (`fitWaybillPreview`). It imports nothing.
 * ═══════════════════════════════════════════════════════════════════════
 */
export const WAYBILL_FIT_JS = `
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
  /* On design «أ» and on a continuation sheet a long store name ends in dots by design; no courier part does, and on
     «تصميمي» nothing does. */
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

  /* One box of «تصميمي»: its words are looked at in a box a little narrower than it is, so the printer has room. */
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

  /* An order left on design «أ» is looked at too: words longer than that paper holds are said, never passed in silence. */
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
  if (left.length) notes.push('انطبعت ' + left.length + ' بتصميم «أ» لأنو كلامها ما وسع بمربّعات «تصميمي»: ' + left.join('، '));
  if (long.length) notes.push('وراجع هدول قبل ما تلزقهم، كلامهم أطول من الورقة حتى بتصميم «أ»: ' + long.join('، '));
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
`;

/** What the page says until it has measured, and for good in a browser that cannot. */
export const NOT_MEASURED_AR = '«تصميمي» لسا ما انفحص على هالصفحة، فاللي بينطبع هلق هو تصميم «أ».';

/**
 * The same look for a preview frame, where no script runs: the screen that shows the frame runs it on the frame's
 * document once that has loaded.
 */
export function fitWaybillPreview(doc: Document | null | undefined): Promise<void> {
  if (!doc?.querySelector('[data-wbx]')) return Promise.resolve();
  const run = new Function('doc', `${WAYBILL_FIT_JS}\nreturn wbxPage(doc);`) as (d: Document) => Promise<void>;
  return run(doc);
}

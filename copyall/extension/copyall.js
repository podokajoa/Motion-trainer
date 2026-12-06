/* 전체 복사 (CopyAll) — 페이지의 모든 글을 서식째 모읍니다.
   내부 스크롤 박스, 가로 스크롤, 잘린(overflow) 글, iframe, shadow DOM, 가상 스크롤 목록까지.
   북마클릿과 크롬 확장 프로그램이 같은 코드를 씁니다. 모든 처리는 이 브라우저 안에서만. */
(function () {
  'use strict';
  if (window.__copyall && window.__copyall.version) return;

  var VERSION = '1.0';
  var HOST_ID = '__copyall_host';
  var SKIP = { SCRIPT: 1, STYLE: 1, NOSCRIPT: 1, TEMPLATE: 1, SVG: 1, CANVAS: 1, VIDEO: 1, AUDIO: 1, OBJECT: 1, EMBED: 1, HEAD: 1, META: 1, LINK: 1, TITLE: 1, BASE: 1, PARAM: 1, SOURCE: 1, TRACK: 1, MAP: 1, AREA: 1, DIALOG_: 1 };
  var TAGMAP = {
    H1: 'h1', H2: 'h2', H3: 'h3', H4: 'h4', H5: 'h5', H6: 'h6', P: 'p', BLOCKQUOTE: 'blockquote', PRE: 'pre',
    UL: 'ul', OL: 'ol', LI: 'li', TABLE: 'table', THEAD: 'thead', TBODY: 'tbody', TFOOT: 'tfoot', TR: 'tr', TD: 'td', TH: 'th',
    CAPTION: 'p', HR: 'hr', BR: 'br', A: 'a', B: 'b', STRONG: 'b', I: 'i', EM: 'i', CITE: 'i', U: 'u', INS: 'u', S: 's', DEL: 's', STRIKE: 's',
    CODE: 'code', KBD: 'code', SAMP: 'code', TT: 'code', SUP: 'sup', SUB: 'sub', MARK: 'mark', DL: 'dl', DT: 'dt', DD: 'dd',
    FIGCAPTION: 'p', SUMMARY: 'p', LEGEND: 'p', ADDRESS: 'p'
  };
  var BLOCK = { h1: 1, h2: 1, h3: 1, h4: 1, h5: 1, h6: 1, p: 1, div: 1, blockquote: 1, pre: 1, ul: 1, ol: 1, li: 1, table: 1, thead: 1, tbody: 1, tfoot: 1, tr: 1, td: 1, th: 1, hr: 1, dl: 1, dt: 1, dd: 1, img: 0 };
  var KEEP_EMPTY = { br: 1, hr: 1, img: 1, td: 1, th: 1, tr: 1 };
  var PRE_WS = { pre: 1, 'pre-wrap': 1, 'pre-line': 1, 'break-spaces': 1 };

  function shadowOf(el) {
    try {
      if (typeof chrome !== 'undefined' && chrome.dom && chrome.dom.openOrClosedShadowRoot) {
        var r = chrome.dom.openOrClosedShadowRoot(el); if (r) return r;
      }
    } catch (e) {}
    return el.shadowRoot || null;
  }
  function frameDoc(el) { try { var d = el.contentDocument; return d && d.body ? d : null; } catch (e) { return null; } }
  function styleOf(el) { var w = el.ownerDocument.defaultView || window; return w.getComputedStyle(el); }
  function n(t, c, a) { return { t: t, c: c || [], a: a || null }; }
  function isBlock(x) { return x && typeof x === 'object' && BLOCK[x.t] === 1; }
  function hasText(list) {
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (typeof x === 'string') { if (/\S/.test(x)) return true; }
      else if (x.t === 'img' || x.t === 'hr' || hasText(x.c)) return true;
    }
    return false;
  }
  function textLen(list) {
    var s = 0;
    for (var i = 0; i < list.length; i++) { var x = list[i]; s += typeof x === 'string' ? x.replace(/\s+/g, '').length : textLen(x.c); }
    return s;
  }

  /* ---------------- 모으기 ---------------- */
  function collect(opts) {
    opts = opts || {};
    var stats = { scrollBoxes: 0, hScroll: 0, tables: 0, frames: 0, blockedFrames: [], shadow: 0, hiddenChars: 0, virtual: 0 };
    var virtualMap = opts.virtualMap || new Map();
    var rootDoc = opts.doc || document;
    var baseFont = 16;
    try { baseFont = parseFloat(styleOf(rootDoc.body).fontSize) || 16; } catch (e) {}

    function walkChildren(nodes, ctx, out) {
      for (var i = 0; i < nodes.length; i++) {
        var r = walk(nodes[i], ctx);
        if (r) { if (Array.isArray(r)) { for (var j = 0; j < r.length; j++) out.push(r[j]); } else out.push(r); }
      }
      return out;
    }

    function walk(node, ctx) {
      if (node.nodeType === 3) {
        var s = node.nodeValue;
        if (!s) return null;
        if (ctx.hidden) { stats.hiddenChars += s.replace(/\s+/g, '').length; return null; }
        if (ctx.pre) return s.replace(/\r\n?/g, '\n').replace(/\u00a0/g, ' ');
        s = s.replace(/[ \t\n\r\f]+/g, ' ').replace(/\u00a0/g, ' ');
        return s;
      }
      if (node.nodeType === 11) return walkChildren(node.childNodes, ctx, []);
      if (node.nodeType !== 1) return null;
      var el = node, tag = el.tagName.toUpperCase();
      if (el.id === HOST_ID) return null;
      if (SKIP[tag]) return null;

      var cs;
      try { cs = styleOf(el); } catch (e) { cs = null; }
      var c2 = { pre: ctx.pre, bold: ctx.bold, ital: ctx.ital, und: ctx.und, hidden: ctx.hidden, depth: ctx.depth + 1 };

      // 숨김 처리
      var hiddenHere = false;
      if (cs) {
        if (cs.display === 'none' && tag !== 'SLOT') hiddenHere = true;
        else if (cs.visibility === 'hidden' || cs.visibility === 'collapse') hiddenHere = true;
        else if (cs.position === 'absolute' && el.offsetWidth <= 1 && el.offsetHeight <= 1 && cs.overflow === 'hidden') hiddenHere = true; // 화면낭독기 전용 글
      }
      if (el.hidden && tag !== 'SLOT') hiddenHere = true;
      if (hiddenHere && !opts.includeHidden) { c2.hidden = true; }

      // 스크롤 박스 세기 (글은 DOM에 다 있으므로 그대로 모음)
      if (cs && !c2.hidden) {
        var oy = cs.overflowY, ox = cs.overflowX;
        if ((oy === 'auto' || oy === 'scroll' || oy === 'hidden' || oy === 'overlay') && el.scrollHeight > el.clientHeight + 4) stats.scrollBoxes++;
        if ((ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'overlay') && el.scrollWidth > el.clientWidth + 4) stats.hScroll++;
      }

      // 가상 스크롤로 사라졌던 줄을 대신 넣기
      if (virtualMap.has(el) && !c2.hidden) {
        var lines = virtualMap.get(el);
        return n('div', lines.map(function (l) { return n('div', [l]); }));
      }

      // iframe
      if (tag === 'IFRAME' || tag === 'FRAME') {
        if (c2.hidden) return null;
        stats.frames++;
        var fd = frameDoc(el);
        if (!fd) { stats.blockedFrames.push(el.src || el.getAttribute('src') || '(주소 없음)'); return n('frame', [], { src: el.src || '' }); }
        var fr = walkChildren(fd.body.childNodes, { pre: false, bold: false, ital: false, und: false, hidden: false, depth: 0 }, []);
        return hasText(fr) ? n('div', fr) : null;
      }

      // 입력 칸
      if (tag === 'TEXTAREA') {
        if (c2.hidden) { stats.hiddenChars += (el.value || '').length; return null; }
        return el.value ? n('pre', [el.value]) : null;
      }
      if (tag === 'INPUT' || tag === 'SELECT') {
        if (tag === 'SELECT') { var o = el.options && el.options[el.selectedIndex]; return o && !c2.hidden ? o.text : null; }
        var ty = (el.type || 'text').toLowerCase();
        if (!c2.hidden && el.value && /^(text|search|url|email|tel|number)$/.test(ty)) return el.value;
        return null;
      }
      if (tag === 'IMG') {
        if (c2.hidden) return null;
        if (opts.images && el.currentSrc) return n('img', [], { src: el.currentSrc || el.src, alt: el.alt || '' });
        return null;
      }

      // 종류 정하기
      var t = TAGMAP[tag] || null;
      var role = el.getAttribute && el.getAttribute('role');
      var disp = cs ? cs.display : 'inline';
      if (!t && role) {
        if (role === 'heading') { var lv = parseInt(el.getAttribute('aria-level'), 10) || 2; t = 'h' + Math.min(6, Math.max(1, lv)); }
        else if (role === 'table' || role === 'grid' || role === 'treegrid') t = 'table';
        else if (role === 'row') t = 'tr';
        else if (role === 'columnheader' || role === 'rowheader') t = 'th';
        else if (role === 'cell' || role === 'gridcell') t = 'td';
        else if (role === 'rowgroup') t = 'tbody';
        else if (role === 'list') t = 'ul';
        else if (role === 'listitem') t = 'li';
      }
      if (!t) {
        if (disp === 'table' || disp === 'inline-table') t = 'table';
        else if (disp === 'table-row') t = 'tr';
        else if (disp === 'table-cell') t = 'td';
        else if (disp === 'table-row-group' || disp === 'table-header-group' || disp === 'table-footer-group') t = 'tbody';
        else if (disp === 'list-item') t = 'li';
        else if (disp === 'contents') t = 'frag';
        else if (/^(block|flex|grid|flow-root|table-caption|-webkit-box)$/.test(disp)) t = 'div';
        else t = 'span';
      }
      if (t === 'table') stats.tables++;

      // 글자 모양
      var wraps = [];
      if (/^h[1-6]$/.test(t) || t === 'th' || t === 'b') c2.bold = true;
      if (t === 'i') c2.ital = true;
      if (t === 'pre') c2.pre = true;
      if (cs) {
        var fw = parseInt(cs.fontWeight, 10) || (cs.fontWeight === 'bold' ? 700 : 400);
        if (fw >= 600 && !c2.bold) { wraps.push('b'); c2.bold = true; }
        if ((cs.fontStyle === 'italic' || cs.fontStyle === 'oblique') && !c2.ital && t !== 'i') { wraps.push('i'); c2.ital = true; }
        var td = cs.textDecorationLine || cs.textDecoration || '';
        if (td.indexOf('underline') >= 0 && !c2.und && t !== 'a' && t !== 'u') { wraps.push('u'); c2.und = true; }
        if (PRE_WS[cs.whiteSpace]) {
          // 줄바꿈을 지키는 칸. 고정폭 글꼴이면 코드 상자로
          if (!c2.pre && t === 'div' && /mono|courier|consolas|menlo|d2coding|code/i.test(cs.fontFamily)) t = 'pre';
          c2.pre = true;
        } else if (t !== 'pre' && cs.whiteSpace && !PRE_WS[cs.whiteSpace]) c2.pre = false;
      }

      // 자식 모으기 (shadow DOM / slot 포함)
      var kids = [];
      var sr = shadowOf(el);
      if (sr) { stats.shadow++; walkChildren(sr.childNodes, c2, kids); }
      else if (tag === 'SLOT') {
        var assigned = el.assignedNodes ? el.assignedNodes({ flatten: true }) : [];
        walkChildren(assigned.length ? assigned : el.childNodes, c2, kids);
      } else walkChildren(el.childNodes, c2, kids);

      if (c2.hidden) return null;
      if (!hasText(kids) && !KEEP_EMPTY[t]) return null;

      if (t === 'frag' || t === 'span') return wrapIn(wraps, kids);

      // 큰 글씨 블록 → 제목으로 (헤딩 태그 없이 만든 사이트용)
      if (t === 'div' && cs && !kids.some(isBlock)) {
        var fs = parseFloat(cs.fontSize) || baseFont, len = textLen(kids);
        if (len > 0 && len <= 120) {
          var ratio = fs / baseFont;
          if (ratio >= 1.9) t = 'h1'; else if (ratio >= 1.45) t = 'h2'; else if (ratio >= 1.2 && c2.bold) t = 'h3';
          if (/^h/.test(t)) { wraps = wraps.filter(function (w) { return w !== 'b'; }); }
        }
      }

      var attrs = null;
      if (t === 'a') {
        var href = el.href && typeof el.href === 'string' ? el.href : el.getAttribute('href');
        if (href && !/^javascript:/i.test(href)) attrs = { href: href }; else t = 'span';
        if (t === 'span') return wrapIn(wraps, kids);
      }
      if (t === 'td' || t === 'th') {
        var cspan = parseInt(el.getAttribute('colspan') || el.getAttribute('aria-colspan'), 10), rspan = parseInt(el.getAttribute('rowspan') || el.getAttribute('aria-rowspan'), 10);
        if (cspan > 1 || rspan > 1) attrs = { colspan: cspan > 1 ? cspan : 0, rowspan: rspan > 1 ? rspan : 0 };
      }
      if (t === 'ol') { var st = parseInt(el.getAttribute('start'), 10); if (st > 1) attrs = { start: st }; }

      if (BLOCK[t] === 1 || t === 'frame') {
        // 블록 안 인라인 서식은 안쪽에서 감싸기
        var inner = wraps.length ? (kids.some(isBlock) ? kids : wrapIn(wraps, kids)) : kids;
        var node2 = n(t, inner, attrs);
        // 의미 없는 div 한 겹 벗기기
        if (t === 'div' && inner.length === 1 && isBlock(inner[0])) return inner[0];
        return node2;
      }
      return wrapIn(wraps, [n(t, kids, attrs)]);
    }

    function wrapIn(wraps, kids) {
      if (!wraps.length) return kids;
      if (kids.some(isBlock)) return kids;
      var cur = kids;
      for (var i = wraps.length - 1; i >= 0; i--) cur = [n(wraps[i], cur)];
      return cur;
    }

    var top = rootDoc.body || rootDoc.documentElement;
    var tree = walkChildren(top.childNodes, { pre: false, bold: false, ital: false, und: false, hidden: false, depth: 0 }, []);
    stats.virtual = virtualMap.size;
    return { tree: tree, stats: stats, title: rootDoc.title || '', url: opts.url || location.href };
  }

  /* ---------------- 끝까지 스크롤하며 모으기 ----------------
     게으른 로딩(아래로 내려야 생기는 글)과 가상 스크롤(보이는 줄만 남기는 목록·코드 편집기)을 위해
     스크롤 가능한 모든 칸을 끝까지 내려 보며 지나간 줄을 기록합니다. 끝나면 원래 위치로 돌려 놓습니다. */
  function findScrollers(doc, list) {
    list = list || [];
    function visit(root) {
      var all = root.querySelectorAll('*');
      for (var i = 0; i < all.length; i++) {
        var el = all[i];
        if (el.id === HOST_ID) continue;
        var sr = shadowOf(el); if (sr) visit(sr);
        if (el.tagName === 'IFRAME') { var fd = frameDoc(el); if (fd) { findScrollers(fd, list); } continue; }
        if (el.scrollHeight > el.clientHeight + 4 && el.clientHeight > 0) {
          var cs = styleOf(el);
          if (/(auto|scroll|overlay)/.test(cs.overflowY) && cs.display !== 'none') list.push(el);
        }
      }
    }
    visit(doc);
    var se = doc.scrollingElement || doc.documentElement;
    if (se && se.scrollHeight > se.clientHeight + 4) list.push(se);
    return list;
  }
  function linesOf(el) {
    var tx = (el === el.ownerDocument.scrollingElement ? el.ownerDocument.body : el).innerText || '';
    return tx.split('\n').map(function (s) { return s.replace(/\s+$/, ''); }).filter(function (s) { return /\S/.test(s); });
  }
  function mergeLines(M, S) {
    if (!M.length) return S.slice();
    var t = Math.min(3, M.length), tail = M.slice(-t).join('\u0001');
    for (var j = S.length - t; j >= 0; j--) {
      if (S.slice(j, j + t).join('\u0001') === tail) return M.concat(S.slice(j + t));
    }
    var seen = new Set(M), out = M.slice();
    S.forEach(function (s) { if (!seen.has(s)) { out.push(s); seen.add(s); } });
    return out;
  }
  function sleep(ms) { return new Promise(function (r) { setTimeout(r, ms); }); }

  function deepScroll(onProgress, budgetMs) {
    budgetMs = budgetMs || 45000;
    var t0 = Date.now(), virtualMap = new Map();
    var scrollers = findScrollers(document).slice(0, 80);
    // 바깥 창은 마지막에 (안쪽 칸이 먼저 펼쳐지도록)
    return (async function () {
      for (var k = 0; k < scrollers.length; k++) {
        var el = scrollers[k];
        var isWin = el === el.ownerDocument.scrollingElement;
        var saveT = el.scrollTop, saveL = el.scrollLeft;
        var merged = linesOf(el), steps = 0, lastH = -1, stuck = 0;
        el.scrollTop = 0; await sleep(60);
        merged = mergeLines([], linesOf(el));
        while (steps < 400 && Date.now() - t0 < budgetMs) {
          var before = el.scrollTop;
          el.scrollTop = before + Math.max(40, el.clientHeight * 0.85);
          await sleep(isWin ? 200 : 45);
          merged = mergeLines(merged, linesOf(el));
          steps++;
          if (onProgress) onProgress(k + 1, scrollers.length);
          if (el.scrollTop <= before + 1) {
            if (el.scrollHeight === lastH) { if (++stuck >= 2) break; } else stuck = 0;
            lastH = el.scrollHeight; await sleep(isWin ? 600 : 250);
          }
        }
        // 가로로만 넓은 칸: 오른쪽까지 한 번 밀어 게으른 로딩 깨우기
        if (el.scrollWidth > el.clientWidth + 4) { el.scrollLeft = el.scrollWidth; await sleep(80); }
        el.scrollTop = saveT; el.scrollLeft = saveL;
        await sleep(40);
        if (!isWin) {
          var now = new Set(linesOf(el)), missing = 0;
          merged.forEach(function (l) { if (!now.has(l)) missing++; });
          if (missing >= 3) virtualMap.set(el, merged);
        }
      }
      return virtualMap;
    })();
  }

  /* ---------------- 바꾸기: HTML / 텍스트 / 마크다운 ---------------- */
  function esc(s) { return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;'); }
  function toHTML(list, inPre) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (typeof x === 'string') { out += inPre ? esc(x) : esc(x).replace(/\n/g, '<br>'); continue; }
      var t = x.t, a = x.a || {};
      if (t === 'br') { out += inPre ? '\n' : '<br>'; continue; }
      if (t === 'hr') { out += '<hr>'; continue; }
      if (t === 'img') { out += '<img src="' + esc(a.src) + '" alt="' + esc(a.alt) + '">'; continue; }
      if (t === 'frame') { if (a.html) out += '<div>' + a.html + '</div>'; continue; }
      if (inPre && BLOCK[t] === 1) { out += toHTML(x.c, true) + '\n'; continue; }
      var at = '';
      if (t === 'a') at = ' href="' + esc(a.href) + '"';
      if (a.colspan) at += ' colspan="' + a.colspan + '"';
      if (a.rowspan) at += ' rowspan="' + a.rowspan + '"';
      if (a.start) at += ' start="' + a.start + '"';
      var tg = t === 'div' ? 'div' : t;
      var inner = toHTML(x.c, inPre || t === 'pre');
      if (t === 'pre') inner = inner.replace(/\n+$/, '');
      if (t === 'table') out += '<table border="1" style="border-collapse:collapse">' + inner + '</table>';
      else out += '<' + tg + at + '>' + inner + '</' + tg + '>';
    }
    return out;
  }

  // 텍스트/마크다운: 줄(\u0001)·문단(\u0002) 표시를 넣고 마지막에 정리
  var L = '\u0001', P = '\u0002';
  function render(list, md, st) {
    var out = '';
    for (var i = 0; i < list.length; i++) {
      var x = list[i];
      if (typeof x === 'string') {
        if (st.pre) out += protect(x, st);
        else out += (md ? mdEsc(x) : x).replace(/\n/g, st.cell ? ' ' : (md ? protect('  \n', st) : L));
        continue;
      }
      var t = x.t, a = x.a || {}, c = x.c;
      if (st.pre) { // 코드 안
        if (t === 'br') out += protect('\n', st);
        else if (BLOCK[t] === 1) out += render(c, md, st) + protect('\n', st);
        else out += render(c, md, st);
        continue;
      }
      switch (t) {
        case 'br': out += st.cell ? (md ? '<br>' : ' ') : (md ? protect('  \n', st) : L); break;
        case 'hr': out += P + (md ? '---' : '────────') + P; break;
        case 'img': out += md ? '![' + a.alt + '](' + a.src + ')' : (a.alt ? '[이미지: ' + a.alt + ']' : ''); break;
        case 'frame': if (a.text) out += P + (md ? a.md : a.text) + P; break;
        case 'h1': case 'h2': case 'h3': case 'h4': case 'h5': case 'h6':
          out += P + (md ? '#######'.slice(0, +t[1]) + ' ' : '') + oneLine(render(c, md, { b: true })) + P; break;
        case 'p': case 'dl': out += P + render(c, md, st) + P; break;
        case 'div': case 'dt': case 'tbody': case 'thead': case 'tfoot': out += L + render(c, md, st) + L; break;
        case 'dd': out += L + (md ? ': ' : '  ') + render(c, md, st) + L; break;
        case 'blockquote':
          var q = finish(render(c, md, {}), md);
          out += P + q.split('\n').map(function (l) { return (md ? '> ' : '│ ') + l; }).join('\n') + P; break;
        case 'pre':
          var code = render(c, md, { pre: true });
          out += P + (md ? protect('```\n', st) + code.replace(/(\u0003\d+\u0003)+$/, function (m) { return trimTokNl(m, st); }) + protect('\n```', st) : code) + P; break;
        case 'ul': case 'ol':
          var idx = a.start || 1, items = [];
          c.forEach(function (li) {
            var body = finish(render(typeof li === 'object' && li.t === 'li' ? li.c : [li], md, {}), md, true);
            if (!body) return;
            var mark = t === 'ol' ? (idx++) + '. ' : (md ? '- ' : '• ');
            var pad = new Array(mark.length + 1).join(' ');
            items.push(mark + body.split('\n').map(function (l, k) { return k ? (l ? pad + l : l) : l; }).join('\n'));
          });
          out += P + protect(items.join('\n'), st) + P; break;
        case 'li': out += L + (md ? '- ' : '• ') + render(c, md, st) + L; break;
        case 'table': out += P + protect(table(x, md), st) + P; break;
        case 'tr': case 'td': case 'th': out += L + render(c, md, st) + L; break;
        case 'b': var bi = render(c, md, st); out += md && !st.b && /\S/.test(bi) ? wrapMd('**', bi) : bi; break;
        case 'i': var ii = render(c, md, st); out += md && /\S/.test(ii) ? wrapMd('*', ii) : ii; break;
        case 's': var si = render(c, md, st); out += md && /\S/.test(si) ? wrapMd('~~', si) : si; break;
        case 'code': var ci = render(c, false, { pre: false }); out += md ? '`' + ci.replace(/`/g, '\u02cb') + '`' : ci; break;
        case 'a':
          var ai = render(c, md, st);
          out += md && /\S/.test(ai) && !st.cell_noLink ? '[' + oneLine(ai) + '](' + a.href.replace(/\)/g, '%29') + ')' : ai; break;
        default: out += render(c, md, st);
      }
    }
    return out;
  }
  function wrapMd(m, s) { var lead = s.match(/^\s*/)[0], tail = s.match(/\s*$/)[0]; return lead + m + s.trim() + m + tail; }
  function mdEsc(s) { return s.replace(/([\\`*_\[\]])/g, '\\$1').replace(/^(\s*)([#>+-])(\s)/, '$1\\$2$3').replace(/^(\s*)(\d+)\.(\s)/, '$1$2\\.$3'); }
  function oneLine(s) { return s.replace(/[\u0001\u0002]+/g, ' ').replace(/\s+/g, ' ').trim(); }
  var TOK = [];
  function protect(s, st) { TOK.push(s); return '\u0003' + (TOK.length - 1) + '\u0003'; }
  function trimTokNl(m, st) { return m; }
  function finish(s, md, keepTok) {
    s = s.replace(/[ \t]*([\u0001\u0002]+)[ \t]*/g, function (m, g) { return g.indexOf(P) >= 0 || md ? '\n\n' : '\n'; });
    s = s.replace(/^\s+|\s+$/g, '').replace(/[ \t]{2,}(?!\n)/g, function (m) { return md ? m : ' '; });
    if (!keepTok) s = restore(s);
    else s = restore(s);
    return s.replace(/\n{3,}/g, '\n\n');
  }
  function restore(s) {
    var guard = 0;
    while (/\u0003\d+\u0003/.test(s) && guard++ < 20) s = s.replace(/\u0003(\d+)\u0003/g, function (m, i) { return TOK[+i]; });
    return s;
  }
  function table(x, md) {
    var rows = [];
    (function grab(list) {
      list.forEach(function (r) {
        if (!r || typeof r !== 'object') return;
        if (r.t === 'tr') rows.push(r);
        else if (r.t === 'table') rows.push({ t: 'tr', c: [{ t: 'td', c: [r] }] });
        else grab(r.c);
      });
    })(x.c);
    var grid = [], span = {};
    rows.forEach(function (r, ri) {
      var row = grid[ri] = grid[ri] || [], col = 0;
      var cells = r.c.filter(function (c) { return c && typeof c === 'object' && (c.t === 'td' || c.t === 'th'); });
      if (!cells.length) cells = [{ t: 'td', c: r.c }];
      cells.forEach(function (cell) {
        while (row[col] !== undefined) col++;
        var txt = oneLine(finish(render(cell.c, md, { cell: true, b: cell.t === 'th' }), md)).replace(/\|/g, md ? '\\|' : '|');
        if (!md) txt = txt.replace(/\t/g, ' ');
        var a = cell.a || {}, cs = a.colspan || 1, rs = a.rowspan || 1;
        for (var dr = 0; dr < rs; dr++) {
          var rr = grid[ri + dr] = grid[ri + dr] || [];
          for (var dc = 0; dc < cs; dc++) rr[col + dc] = dr || dc ? '' : txt;
        }
        col += cs;
      });
    });
    var w = 0; grid.forEach(function (r) { w = Math.max(w, r.length); });
    grid = grid.map(function (r) { var o = []; for (var i = 0; i < w; i++) o.push(r[i] === undefined ? '' : r[i]); return o; });
    if (!grid.length) return '';
    if (!md) return grid.map(function (r) { return r.join('\t'); }).join('\n');
    var lines = grid.map(function (r) { return '| ' + r.join(' | ') + ' |'; });
    lines.splice(1, 0, '|' + grid[0].map(function () { return ' --- '; }).join('|') + '|');
    return lines.join('\n');
  }
  function toText(tree) { TOK = []; return finish(render(tree, false, {}), false); }
  function toMarkdown(tree) { TOK = []; return finish(render(tree, true, {}), true); }

  function fillFrames(tree, extras) {
    // 확장 프로그램이 다른 사이트 프레임에서 받아온 내용을 제자리에 넣기
    var used = new Set();
    (function visit(list) {
      list.forEach(function (x) {
        if (!x || typeof x !== 'object') return;
        if (x.t === 'frame') {
          var i = extras.findIndex(function (e, k) { return !used.has(k) && e.url && x.a && x.a.src && (e.url === x.a.src || e.url.split('#')[0] === x.a.src.split('#')[0]); });
          if (i < 0) i = extras.findIndex(function (e, k) { return !used.has(k); });
          if (i >= 0) { used.add(i); x.t = 'div'; x.c = extras[i].tree; x.a = null; }
        } else visit(x.c);
      });
    })(tree);
    extras.forEach(function (e, k) { if (!used.has(k)) tree.push(n('div', e.tree)); });
    return used.size;
  }

  function build(opts) {
    var r = collect(opts);
    if (opts && opts.extraFrames && opts.extraFrames.length) {
      var got = fillFrames(r.tree, opts.extraFrames);
      r.stats.filledFrames = opts.extraFrames.length;
      r.stats.blockedFrames = r.stats.blockedFrames.slice(Math.min(r.stats.blockedFrames.length, opts.extraFrames.length));
    }
    var tree = r.tree;
    if (opts && opts.source) tree = [n('p', [n('a', [r.title || r.url], { href: r.url })]), n('hr')].concat(tree);
    var body = toHTML(tree, false);
    r.html = '<meta charset="utf-8">' + body;
    r.text = toText(tree);
    r.markdown = toMarkdown(tree);
    r.chars = r.text.replace(/\s+/g, '').length;
    return r;
  }

  function frameReport() {
    var covered = true, w = window;
    try { while (w !== w.top) { void w.parent.document.body; w = w.parent; } } catch (e) { covered = false; }
    var r = collect({});
    return { url: location.href, coveredByParent: covered && window !== window.top, tree: r.tree };
  }

  /* ---------------- 클립보드 ---------------- */
  async function copy(data) { // data: {html?, text}
    try {
      if (navigator.clipboard && window.ClipboardItem) {
        var item = {};
        item['text/plain'] = new Blob([data.text], { type: 'text/plain' });
        if (data.html) item['text/html'] = new Blob([data.html], { type: 'text/html' });
        await navigator.clipboard.write([new ClipboardItem(item)]);
        return true;
      }
    } catch (e) {}
    var ok = false;
    function onCopy(ev) {
      ev.stopImmediatePropagation(); ev.preventDefault();
      ev.clipboardData.setData('text/plain', data.text);
      if (data.html) ev.clipboardData.setData('text/html', data.html);
      ok = true;
    }
    window.addEventListener('copy', onCopy, true);
    try { document.execCommand('copy'); } catch (e) {}
    window.removeEventListener('copy', onCopy, true);
    if (!ok) { // 마지막 수단: 숨은 글상자를 선택해서 복사 (서식 없이)
      var ta = document.createElement('textarea'); ta.value = data.text; ta.style.cssText = 'position:fixed;left:-9999px;top:0';
      document.documentElement.appendChild(ta); ta.select();
      try { ok = document.execCommand('copy'); } catch (e) {}
      ta.remove();
    }
    return ok;
  }

  function download(name, mime, content) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([content], { type: mime + ';charset=utf-8' }));
    a.download = name; document.documentElement.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 1500);
  }

  window.__copyall = { version: VERSION, collect: collect, build: build, deepScroll: deepScroll, toText: toText, toMarkdown: toMarkdown, toHTML: toHTML, copy: copy, download: download, frameReport: frameReport, HOST_ID: HOST_ID };
})();

/* 전체 복사 — 화면 오른쪽 위에 뜨는 작은 창 */
(function () {
  'use strict';
  var C = window.__copyall;
  if (!C || C.open) return;

  var CSS = [
    ':host{all:initial}',
    '.box{position:fixed;top:12px;right:12px;z-index:2147483647;width:min(380px,calc(100vw - 24px));max-height:calc(100vh - 24px);overflow:auto;',
    'background:#fff;color:#16181d;border:1px solid #d5d9e0;border-radius:14px;box-shadow:0 10px 40px rgba(0,0,0,.25);',
    'font:14px/1.45 system-ui,-apple-system,"Apple SD Gothic Neo","Malgun Gothic","Noto Sans KR",sans-serif;padding:14px;box-sizing:border-box}',
    '.head{display:flex;align-items:center;justify-content:space-between;margin-bottom:6px}',
    '.title{font-weight:800;font-size:16px}',
    '.x{border:0;background:none;font-size:20px;line-height:1;cursor:pointer;color:#666;padding:4px 6px}',
    '.big{font-size:26px;font-weight:800;letter-spacing:-.5px}',
    '.sub{color:#5b6270;font-size:12.5px;margin:2px 0 10px}',
    '.warn{background:#fff6e0;border:1px solid #f1d38a;border-radius:8px;padding:6px 8px;font-size:12.5px;margin:0 0 10px;color:#6b4e00}',
    '.seg{display:flex;border:1px solid #cfd4dc;border-radius:10px;overflow:hidden;margin-bottom:10px}',
    '.seg button{flex:1;border:0;background:#fff;padding:8px 4px;font:inherit;font-size:13px;cursor:pointer;color:#333}',
    '.seg button+button{border-left:1px solid #cfd4dc}',
    '.seg button.on{background:#16181d;color:#fff;font-weight:700}',
    '.copy{width:100%;border:0;border-radius:10px;background:#2563eb;color:#fff;font:inherit;font-weight:800;font-size:16px;padding:12px;cursor:pointer}',
    '.copy.done{background:#16a34a}',
    '.row{display:flex;gap:6px;margin-top:8px}',
    '.row button{flex:1;border:1px solid #cfd4dc;border-radius:10px;background:#fff;font:inherit;font-size:13px;padding:8px 4px;cursor:pointer;color:#222}',
    '.opts{margin-top:10px;font-size:13px;color:#333}',
    '.opts label{display:flex;gap:6px;align-items:center;margin:4px 0;cursor:pointer}',
    'textarea{width:100%;box-sizing:border-box;height:140px;margin-top:10px;border:1px solid #e1e4ea;border-radius:8px;padding:8px;',
    'font:12px/1.4 ui-monospace,Consolas,monospace;color:#333;background:#fafbfc;resize:vertical}',
    '.busy{opacity:.55;pointer-events:none}'
  ].join('');

  function el(tag, cls, text) { var e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }
  function fmtNum(x) { return String(x).replace(/\B(?=(\d{3})+(?!\d))/g, ','); }

  C.open = function (o) {
    o = o || {};
    var old = document.getElementById(C.HOST_ID); if (old) old.remove();
    var host = document.createElement('div'); host.id = C.HOST_ID;
    var root = host.attachShadow ? host.attachShadow({ mode: 'open' }) : host;
    try { var sh = new CSSStyleSheet(); sh.replaceSync(CSS); root.adoptedStyleSheets = [sh]; }
    catch (e) { var st = document.createElement('style'); st.textContent = CSS; root.appendChild(st); }
    (document.body || document.documentElement).appendChild(host);

    var state = { fmt: 'rich', includeHidden: false, source: false, images: false, virtualMap: null, result: null };
    var box = el('div', 'box'); root.appendChild(box);
    var head = el('div', 'head'); head.appendChild(el('div', 'title', '전체 복사'));
    var x = el('button', 'x', '×'); x.title = '닫기'; x.onclick = function () { host.remove(); }; head.appendChild(x);
    box.appendChild(head);
    var big = el('div', 'big'); var sub = el('div', 'sub'); var warn = el('div', 'warn'); warn.style.display = 'none';
    box.appendChild(big); box.appendChild(sub); box.appendChild(warn);

    var seg = el('div', 'seg');
    [['rich', '서식 그대로'], ['text', '글자만'], ['md', '마크다운']].forEach(function (p) {
      var b = el('button', p[0] === state.fmt ? 'on' : '', p[1]); b.dataset.f = p[0];
      b.onclick = function () { state.fmt = p[0]; [].forEach.call(seg.children, function (c) { c.className = c.dataset.f === state.fmt ? 'on' : ''; }); preview(); };
      seg.appendChild(b);
    });
    box.appendChild(seg);

    var copyBtn = el('button', 'copy', '복사하기'); box.appendChild(copyBtn);
    var row = el('div', 'row');
    var deepBtn = el('button', '', '끝까지 내려보기');
    var saveBtn = el('button', '', '파일로 저장');
    if (!o.noDeep) row.appendChild(deepBtn);
    row.appendChild(saveBtn); box.appendChild(row);

    var opts = el('div', 'opts');
    function chk(key, label) {
      var lb = el('label'); var c = document.createElement('input'); c.type = 'checkbox'; c.checked = state[key];
      c.onchange = function () { state[key] = c.checked; run(); };
      var sp = el('span', '', label); lb.appendChild(c); lb.appendChild(sp); opts.appendChild(lb); return sp;
    }
    var hidLabel = chk('includeHidden', '숨겨진 글도 넣기');
    chk('source', '맨 위에 페이지 제목·주소 넣기');
    chk('images', '이미지도 넣기 (서식 그대로일 때)');
    box.appendChild(opts);
    var ta = el('textarea'); ta.readOnly = true; box.appendChild(ta);

    function current() {
      var r = state.result;
      if (state.fmt === 'rich') return { html: r.html, text: r.text };
      if (state.fmt === 'md') return { text: r.markdown };
      return { text: r.text };
    }
    function preview() { if (state.result) ta.value = current().text.slice(0, 20000); }
    function run() {
      var r = state.result = C.build(Object.assign({ includeHidden: state.includeHidden, source: state.source, images: state.images, virtualMap: state.virtualMap || undefined, extraFrames: o.extraFrames }, o.buildOpts || {}));
      var s = r.stats;
      big.textContent = fmtNum(r.chars) + '자 모음';
      var parts = [];
      if (s.scrollBoxes) parts.push('스크롤 칸 ' + s.scrollBoxes);
      if (s.hScroll) parts.push('가로 스크롤 ' + s.hScroll);
      if (s.tables) parts.push('표 ' + s.tables);
      if (s.frames) parts.push('프레임 ' + s.frames);
      if (s.virtual) parts.push('긴 목록 ' + s.virtual);
      sub.textContent = parts.length ? parts.join(' · ') + ' 포함' : '이 페이지의 글을 모두 모았어요';
      hidLabel.textContent = '숨겨진 글도 넣기' + (s.hiddenChars && !state.includeHidden ? ' (' + fmtNum(s.hiddenChars) + '자 있음)' : '');
      if (s.blockedFrames.length) {
        warn.style.display = '';
        warn.textContent = o.blockedNote ? o.blockedNote.replace('{n}', s.blockedFrames.length) : '다른 사이트에서 불러온 칸 ' + s.blockedFrames.length + '개는 보안 때문에 북마크로는 못 읽어요. 크롬 확장 프로그램 버전을 쓰면 같이 모아요.';
      } else warn.style.display = 'none';
      copyBtn.textContent = '복사하기'; copyBtn.className = 'copy';
      preview();
    }

    copyBtn.onclick = function () {
      C.copy(current()).then(function (ok) {
        copyBtn.textContent = ok ? '복사됐어요! 붙여넣기 하세요' : '복사 실패 — 파일로 저장을 눌러 주세요';
        copyBtn.className = ok ? 'copy done' : 'copy';
      });
    };
    saveBtn.onclick = function () {
      var r = state.result, name = (r.title || 'page').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60) || 'page';
      if (state.fmt === 'rich') C.download(name + '.html', 'text/html', '<!doctype html><html><head><meta charset="utf-8"><title>' + name.replace(/[<>&]/g, ' ') + '</title></head><body>' + r.html.replace('<meta charset="utf-8">', '') + '</body></html>');
      else if (state.fmt === 'md') C.download(name + '.md', 'text/markdown', r.markdown);
      else C.download(name + '.txt', 'text/plain', r.text);
    };
    deepBtn.onclick = function () {
      box.classList.add('busy'); deepBtn.textContent = '내려보는 중…';
      C.deepScroll(function (k, total) { deepBtn.textContent = '내려보는 중… ' + k + '/' + total; }).then(function (vm) {
        state.virtualMap = vm; box.classList.remove('busy'); deepBtn.textContent = '끝까지 내려보기'; run();
        sub.textContent = '끝까지 내려봤어요 · ' + sub.textContent;
      });
    };
    run();
    return state;
  };
})();

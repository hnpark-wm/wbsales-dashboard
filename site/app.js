'use strict';
// 엑셀처럼 보이는 시트 화면 (캔버스로 그림)
(() => {
  const $ = (s) => document.querySelector(s);
  const FONT = '"Malgun Gothic","맑은 고딕","Apple SD Gothic Neo",sans-serif';
  const HEAD_W = 0, HEAD_H = 0; // 엑셀 열 이름·행 번호는 표시하지 않음
  const GRID_LINE = '#e1e3e6';
  let S = null;                 // 시트 정적 정보
  let cells = new Map();        // key r*4096+c -> {v,s,f,e}
  let values = new Map();       // 계산 결과 (수식 셀)
  let showRows = new Set();
  let editable = new Set();     // 화면에서 직접 적는 칸 (월 목표, 2026-12-08)
  const EDIT_FILL = '#fff4c2';
  let showHidden = false;
  let zoom = 1;
  let colX = [], colW = [], rowY = [], rowH = [];
  let totalW = 0, totalH = 0, frozenW = 0, frozenH = 0;
  let sel = { r1: 3, c1: 7, r2: 3, c2: 7 };
  let latest = null;
  const canvas = $('#canvas'), ctx = canvas.getContext('2d'), scroller = $('#scroller'), spacer = $('#spacer');
  const K = (r, c) => r * 4096 + c;
  // 시트 탭 (2026-12-03): /?sheet=업셀링. 기본은 성과 시트
  const SHEET = new URLSearchParams(location.search).get('sheet') || '성과';
  const IS_MAIN = SHEET === '성과';
  const colName = (n) => { let s = ''; while (n > 0) { const r = (n - 1) % 26; s = String.fromCharCode(65 + r) + s; n = Math.floor((n - 1) / 26); } return s; };
  const colNum = (s) => { let n = 0; for (const ch of s) n = n * 26 + ch.charCodeAt(0) - 64; return n; };

  // ---------- 데이터 로드 ----------
  async function loadSheet() {
    const res = await fetch('/api/sheet' + (IS_MAIN ? '' : '?name=' + encodeURIComponent(SHEET)));
    S = await res.json(); if (!res.ok) throw new Error(S.error || '시트를 못 불러왔어');
    renderSheetTabs(S.sheets || ['성과']);
    for (const [addr, v, s, f, e] of S.cells) {
      const m = addr.match(/^([A-Z]+)(\d+)$/);
      cells.set(K(+m[2], colNum(m[1])), { v: e ? { err: v } : v, s, f });
    }
    S.startCol = colNum(((S.topLeft || 'A1').match(/^([A-Z]+)/) || [0, 'A'])[1]);
    S.fc = S.startCol + S.freeze.cols - 1; // 엑셀 틀고정: 화면 시작 열부터 N개 열
    S.colInfo = new Array(S.maxCol + 2).fill(null);
    for (const c of S.cols) for (let i = c.min; i <= c.max && i <= S.maxCol + 1; i++) S.colInfo[i] = c;
    editable = new Set((S.editable || []).map(a => { const m = a.match(/^([A-Z]+)(\d+)$/); return K(+m[2], colNum(m[1])); }));
  }
  async function loadValues() {
    const d = await (await fetch('/api/values' + (IS_MAIN ? '' : '?sheet=' + encodeURIComponent(SHEET)))).json();
    values = new Map();
    for (const [addr, v] of d.values) { const m = addr.match(/^([A-Z]+)(\d+)$/); values.set(K(+m[2], colNum(m[1])), v); }
    showRows = new Set(d.showRows);
    latest = d.latest;
    $('#chipLatest').textContent = '최신 데이터 ' + (d.latest || '-');
    $('#chipCalc').textContent = `계산 ${(d.calcMs / 1000).toFixed(1)}초 · ${new Date(d.calcAt).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`;
    const c = d.counts || {};
    $('#chipRows').textContent = `원본  DB수 ${(c['DB수'] || 0).toLocaleString()}행 · 계약수(일마감) ${(c['계약수(일마감)'] || 0).toLocaleString()}행 · 사용자 ${(c['사용자'] || 0).toLocaleString()}명`;
  }

  function renderSheetTabs(list) {
    const nav = $('#sheetTabs'); if (!nav) return;
    nav.innerHTML = list.map(n => `<a class="sheet-tab" href="${location.pathname + (n === '성과' ? '' : '?sheet=' + encodeURIComponent(n))}"${n === SHEET ? ' aria-current="page"' : ''}>${n.replace(/[&<>"]/g, '')}</a>`).join('');
    nav.hidden = list.length < 2;
    document.title = 'WB 성과리뷰 · ' + (IS_MAIN ? '성과표' : SHEET);
  }

  // ---------- 레이아웃 ----------
  function layout() {
    const n = S.maxCol + 3, m = S.maxRow + 3;
    colX = new Array(n + 1).fill(0); colW = new Array(n + 1).fill(0);
    let x = 0;
    for (let c = 1; c <= n; c++) {
      const ci = S.colInfo[c];
      let w = ci && ci.width ? ci.width : 8.43;
      let px = Math.round((w * 7 + 5) * zoom);
      if (((ci && ci.hidden) || c < S.startCol) && !showHidden) px = 0;
      colX[c] = x; colW[c] = px; x += px;
    }
    colX[n + 1] = x; totalW = x;
    rowY = new Array(m + 1).fill(0); rowH = new Array(m + 1).fill(0);
    let y = 0;
    for (let r = 1; r <= m; r++) {
      const ri = S.rows[r];
      let pt = ri && ri.ht ? ri.ht : S.defaultRowHeight;
      let px = Math.round(pt * 4 / 3 * zoom);
      if (ri && ri.hidden && !showHidden && !showRows.has(r)) px = 0;
      rowY[r] = y; rowH[r] = px; y += px;
    }
    rowY[m + 1] = y; totalH = y;
    frozenW = colX[S.fc + 1]; frozenH = rowY[S.freeze.rows + 1];
    const hw = Math.round(HEAD_W * zoom), hh = Math.round(HEAD_H * zoom);
    spacer.style.width = (hw + totalW) + 'px';
    spacer.style.height = (hh + totalH) + 'px';
    resize();
  }
  function resize() {
    const g = $('#grid').getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const w = scroller.clientWidth, h = scroller.clientHeight;
    canvas.width = Math.floor(w * dpr); canvas.height = Math.floor(h * dpr);
    canvas.style.width = w + 'px'; canvas.style.height = h + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    draw();
  }
  function findIdx(arr, v, n) { let lo = 1, hi = n; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (arr[mid] <= v) lo = mid; else hi = mid - 1; } return lo; }

  // ---------- 셀 정보 ----------
  function styleOf(r, c, cell) {
    let sid = cell ? cell.s : undefined;
    if (sid === undefined || sid === null) { const ri = S.rows[r]; if (ri && ri.style !== undefined) sid = ri.style; else { const ci = S.colInfo[c]; if (ci && ci.style !== null) sid = ci.style; } }
    return S.styles[sid] || S.styles[0] || { fmt: 'General', font: { sz: 11 }, border: {}, align: {} };
  }
  function valueOf(r, c) {
    const k = K(r, c); const cell = cells.get(k);
    if (!cell) return null;
    if (cell.f) return values.has(k) ? values.get(k) : cell.v;
    return cell.v;
  }
  function textOf(r, c) { const cell = cells.get(K(r, c)); const v = valueOf(r, c); if (v === null || v === undefined || v === '') return ''; return xlFormat(v, styleOf(r, c, cell).fmt); }

  // ---------- 그리기 ----------
  let raf = 0;
  function draw() { if (!raf) raf = requestAnimationFrame(() => { raf = 0; paint(); }); }
  function paint() {
    if (!S) return;
    const W = scroller.clientWidth, H = scroller.clientHeight;
    const hw = Math.round(HEAD_W * zoom), hh = Math.round(HEAD_H * zoom);
    const sx = scroller.scrollLeft, sy = scroller.scrollTop;
    ctx.clearRect(0, 0, W, H);
    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, W, H);
    const fc = S.fc, fr = S.freeze.rows;
    const nC = S.maxCol + 2, nR = S.maxRow + 2;
    // 스크롤 영역에서 보이는 범위
    const vx0 = frozenW + sx, vx1 = vx0 + (W - hw - frozenW);
    const vy0 = frozenH + sy, vy1 = vy0 + (H - hh - frozenH);
    const c0 = Math.max(fc + 1, findIdx(colX, vx0, nC)), c1 = Math.min(nC, findIdx(colX, vx1, nC));
    const r0 = Math.max(fr + 1, findIdx(rowY, vy0, nR)), r1 = Math.min(nR, findIdx(rowY, vy1, nR));
    const quads = [
      { rs: 1, re: fr, cs: 1, ce: fc, ox: hw, oy: hh, clip: [hw, hh, frozenW, frozenH] },
      { rs: 1, re: fr, cs: c0, ce: c1, ox: hw - sx, oy: hh, clip: [hw + frozenW, hh, W - hw - frozenW, frozenH] },
      { rs: r0, re: r1, cs: 1, ce: fc, ox: hw, oy: hh - sy, clip: [hw, hh + frozenH, frozenW, H - hh - frozenH] },
      { rs: r0, re: r1, cs: c0, ce: c1, ox: hw - sx, oy: hh - sy, clip: [hw + frozenW, hh + frozenH, W - hw - frozenW, H - hh - frozenH] },
    ];
    for (const q of quads) paintQuad(q);
    // 틀고정 선
    ctx.fillStyle = '#b9bec4';
    if (frozenW) ctx.fillRect(hw + frozenW - 0.5, hh, 1, H);
    if (frozenH) ctx.fillRect(hw, hh + frozenH - 0.5, W, 1);
    paintSelection(hw, hh, sx, sy, W, H);
  }
  function xOf(c, q) { return q.ox + colX[c]; }
  function yOf(r, q) { return q.oy + rowY[r]; }
  function paintQuad(q) {
    const [cx, cy, cw, ch] = q.clip;
    if (cw <= 0 || ch <= 0 || q.re < q.rs || q.ce < q.cs) return;
    ctx.save(); ctx.beginPath(); ctx.rect(cx, cy, cw, ch); ctx.clip();
    // 1) 배경 + 격자
    for (let r = q.rs; r <= q.re; r++) {
      const h = rowH[r]; if (!h) continue; const y = yOf(r, q);
      for (let c = q.cs; c <= q.ce; c++) {
        const w = colW[c]; if (!w) continue; const x = xOf(c, q);
        const st = styleOf(r, c, cells.get(K(r, c)));
        if (st.fill) { ctx.fillStyle = st.fill; ctx.fillRect(x, y, w, h); }
      }
    }
    ctx.fillStyle = GRID_LINE;
    for (let c = q.cs; c <= q.ce + 1; c++) if (colW[c] || c === q.ce + 1) ctx.fillRect(Math.round(xOf(c, q)) - 0.5, cy, 1, ch);
    for (let r = q.rs; r <= q.re + 1; r++) if (rowH[r] || r === q.re + 1) ctx.fillRect(cx, Math.round(yOf(r, q)) - 0.5, cw, 1);
    // 채우기 위로 격자가 보이지 않게 채움 셀은 다시 덮음 (엑셀과 동일)
    for (let r = q.rs; r <= q.re; r++) {
      const h = rowH[r]; if (!h) continue; const y = yOf(r, q);
      for (let c = q.cs; c <= q.ce; c++) {
        const w = colW[c]; if (!w) continue;
        const st = styleOf(r, c, cells.get(K(r, c)));
        if (st.fill) { ctx.fillStyle = st.fill; ctx.fillRect(xOf(c, q), y, w - 0.5, h - 0.5); }
        if (editable.has(K(r, c))) {
          ctx.fillStyle = EDIT_FILL; ctx.fillRect(xOf(c, q), y, w - 0.5, h - 0.5);
          const v = valueOf(r, c);
          if (v === null || v === undefined || v === '') { ctx.save(); ctx.font = `italic ${(10 * 4 / 3 * zoom).toFixed(1)}px ${FONT}`; ctx.fillStyle = '#a07a00'; ctx.textBaseline = 'middle'; ctx.fillText('목표 입력', xOf(c, q) + 3 * zoom, y + h / 2); ctx.restore(); }
        }
      }
    }
    // 2) 글자
    ctx.textBaseline = 'alphabetic';
    for (let r = q.rs; r <= q.re; r++) {
      const h = rowH[r]; if (!h) continue; const y = yOf(r, q);
      for (let c = q.cs; c <= q.ce; c++) {
        const w = colW[c]; if (!w) continue;
        const cell = cells.get(K(r, c)); if (!cell) continue;
        const v = valueOf(r, c); if (v === null || v === undefined || v === '') continue;
        const st = styleOf(r, c, cell);
        let txt = xlFormat(v, st.fmt); if (txt === '') continue;
        const f = st.font || {};
        const px = (f.sz || 11) * 4 / 3 * zoom;
        ctx.font = `${f.i ? 'italic ' : ''}${f.b ? '700 ' : ''}${px.toFixed(1)}px ${FONT}`;
        ctx.fillStyle = (typeof v === 'object' && v.err) ? '#c0392b' : (f.color && f.color !== '#000000' ? f.color : '#1d2430');
        const isNum = typeof v === 'number';
        let al = (st.align && st.align.horizontal) || (isNum ? 'right' : (typeof v === 'boolean' || (typeof v === 'object')) ? 'center' : 'left');
        if (al === 'general') al = isNum ? 'right' : 'left';
        const pad = 3 * zoom;
        let tw = ctx.measureText(txt).width;
        let x = xOf(c, q), avail = w, leftExtra = 0;
        const empty = (rr, cc) => { const nv = valueOf(rr, cc); return nv === null || nv === undefined || nv === ''; };
        if (tw > w - 2 * pad) {
          if (al === 'right') {
            // 오른쪽 정렬(숫자)은 왼쪽 빈 칸으로 넘쳐 보이게
            let cc = c - 1; while (cc >= 1 && w + leftExtra < tw + 2 * pad && empty(r, cc)) { leftExtra += colW[cc]; cc--; }
          } else if (al === 'left') {
            let cc = c + 1; while (cc <= S.maxCol && avail < tw + 2 * pad && empty(r, cc)) { avail += colW[cc]; cc++; }
          }
          // 그래도 안 들어가면 ### 대신 글자를 줄여서 다 보이게
          const room = (al === 'right' ? w + leftExtra : al === 'left' ? avail : w) - 2 * pad;
          if (tw > room && room > 4) {
            const k = Math.max(0.55, room / tw);
            ctx.font = `${f.i ? 'italic ' : ''}${f.b ? '700 ' : ''}${(px * k).toFixed(1)}px ${FONT}`;
            tw = ctx.measureText(txt).width;
          }
        }
        const va = st.align && st.align.vertical;
        const ty = va === 'top' ? y + px + 2 : va === 'center' ? y + h / 2 + px * 0.36 : y + h - Math.max(3, 4 * zoom);
        ctx.save(); ctx.beginPath(); ctx.rect(x - leftExtra, y, Math.max(avail, w) + leftExtra, h); ctx.clip();
        if (al === 'right') ctx.fillText(txt, x + w - pad - tw, ty);
        else if (al === 'center' || al === 'centerContinuous') ctx.fillText(txt, x + (w - tw) / 2, ty);
        else ctx.fillText(txt, x + pad + (st.align && st.align.indent ? st.align.indent * 9 * zoom : 0), ty);
        if (f.u) ctx.fillRect(x + pad, ty + 2, tw, 1);
        ctx.restore();
      }
    }
    // 3) 테두리
    for (let r = q.rs; r <= q.re; r++) {
      const h = rowH[r]; if (!h) continue; const y = yOf(r, q);
      for (let c = q.cs; c <= q.ce; c++) {
        const w = colW[c]; if (!w) continue;
        const st = styleOf(r, c, cells.get(K(r, c))); const b = st.border; if (!b) continue;
        const x = xOf(c, q);
        if (b.top) line(x, y, x + w, y, b.top);
        if (b.bottom) line(x, y + h, x + w, y + h, b.bottom);
        if (b.left) line(x, y, x, y + h, b.left);
        if (b.right) line(x + w, y, x + w, y + h, b.right);
      }
    }
    ctx.restore();
  }
  function line(x1, y1, x2, y2, [style, color]) {
    const wmap = { thin: 1, hair: 1, dotted: 1, dashed: 1, mediumDashed: 2, dashDot: 1, medium: 2, thick: 3, double: 3 };
    const lw = wmap[style] || 1;
    ctx.save(); ctx.strokeStyle = color || '#000'; ctx.lineWidth = lw;
    if (style === 'dotted' || style === 'hair') ctx.setLineDash([1, 2]); else if (/dash/i.test(style)) ctx.setLineDash([4, 2]);
    const o = lw % 2 ? 0.5 : 0;
    ctx.beginPath(); ctx.moveTo(Math.round(x1) - (x1 === x2 ? o : 0), Math.round(y1) - (y1 === y2 ? o : 0)); ctx.lineTo(Math.round(x2) - (x1 === x2 ? o : 0), Math.round(y2) - (y1 === y2 ? o : 0)); ctx.stroke();
    ctx.restore();
  }
  function paintHeaders(hw, hh, sx, sy, c0, c1, r0, r1, W, H) {
    const fc = S.fc, fr = S.freeze.rows;
    ctx.fillStyle = '#f3f4f6'; ctx.fillRect(0, 0, W, hh); ctx.fillRect(0, 0, hw, H);
    ctx.font = `${(11 * zoom).toFixed(1)}px ${FONT}`; ctx.textBaseline = 'middle';
    const inSelC = (c) => c >= Math.min(sel.c1, sel.c2) && c <= Math.max(sel.c1, sel.c2);
    const inSelR = (r) => r >= Math.min(sel.r1, sel.r2) && r <= Math.max(sel.r1, sel.r2);
    const colRanges = [[1, fc, hw], [c0, c1, hw - sx]];
    ctx.save(); ctx.beginPath(); ctx.rect(hw, 0, W - hw, hh); ctx.clip();
    for (const [a, b, ox] of colRanges) {
      for (let c = a; c <= b; c++) {
        const w = colW[c]; if (!w) continue; let x = ox + colX[c];
        if (a === c0 && x < hw + frozenW - 1) continue;
        if (inSelC(c)) { ctx.fillStyle = '#d3eadb'; ctx.fillRect(x, 0, w, hh); ctx.fillStyle = '#1f7a4d'; ctx.fillRect(x, hh - 2, w, 2); }
        ctx.fillStyle = '#d2d6db'; ctx.fillRect(Math.round(x + w) - 0.5, 0, 1, hh);
        ctx.fillStyle = inSelC(c) ? '#17633e' : '#555c66';
        const t = colName(c); const tw = ctx.measureText(t).width; if (tw < w) ctx.fillText(t, x + (w - tw) / 2, hh / 2 + 1);
      }
    }
    ctx.restore();
    ctx.save(); ctx.beginPath(); ctx.rect(0, hh, hw, H - hh); ctx.clip();
    const rowRanges = [[1, fr, hh], [r0, r1, hh - sy]];
    for (const [a, b, oy] of rowRanges) {
      for (let r = a; r <= b; r++) {
        const h = rowH[r]; if (!h) continue; const y = oy + rowY[r];
        if (a === r0 && y < hh + frozenH - 1) continue;
        if (inSelR(r)) { ctx.fillStyle = '#d3eadb'; ctx.fillRect(0, y, hw, h); ctx.fillStyle = '#1f7a4d'; ctx.fillRect(hw - 2, y, 2, h); }
        ctx.fillStyle = '#d2d6db'; ctx.fillRect(0, Math.round(y + h) - 0.5, hw, 1);
        ctx.fillStyle = inSelR(r) ? '#17633e' : '#555c66';
        const t = String(r); const tw = ctx.measureText(t).width; if (h > 8) ctx.fillText(t, (hw - tw) / 2, y + h / 2 + 1);
      }
    }
    ctx.restore();
    ctx.fillStyle = '#d2d6db'; ctx.fillRect(0, hh - 1, W, 1); ctx.fillRect(hw - 1, 0, 1, H);
    ctx.fillStyle = '#e7e9ec'; ctx.fillRect(0, 0, hw - 1, hh - 1);
  }
  function cellRect(r, c, hw, hh, sx, sy) {
    const x = hw + colX[c] - (c > S.fc ? sx : 0);
    const y = hh + rowY[r] - (r > S.freeze.rows ? sy : 0);
    return [x, y];
  }
  function paintSelection(hw, hh, sx, sy, W, H) {
    const ra = Math.min(sel.r1, sel.r2), rb = Math.max(sel.r1, sel.r2), ca = Math.min(sel.c1, sel.c2), cb = Math.max(sel.c1, sel.c2);
    const [x1, y1] = cellRect(ra, ca, hw, hh, sx, sy);
    const [x2a, y2a] = cellRect(rb, cb, hw, hh, sx, sy);
    const x2 = x2a + colW[cb], y2 = y2a + rowH[rb];
    ctx.save(); ctx.beginPath(); ctx.rect(hw, hh, W - hw, H - hh); ctx.clip();
    if (ra !== rb || ca !== cb) { ctx.fillStyle = 'rgba(31,122,77,0.10)'; ctx.fillRect(x1, y1, x2 - x1, y2 - y1); }
    ctx.strokeStyle = '#1f7a4d'; ctx.lineWidth = 2; ctx.strokeRect(x1 + 0.5, y1 + 0.5, x2 - x1 - 1, y2 - y1 - 1);
    ctx.restore();
  }

  // ---------- 선택 / 수식 입력줄 ----------
  function hit(ev) {
    const rect = scroller.getBoundingClientRect();
    const px = ev.clientX - rect.left, py = ev.clientY - rect.top;
    const hw = Math.round(HEAD_W * zoom), hh = Math.round(HEAD_H * zoom);
    const sx = scroller.scrollLeft, sy = scroller.scrollTop;
    if (px > scroller.clientWidth || py > scroller.clientHeight) return null;
    let gx = px - hw, gy = py - hh;
    const header = { col: gy < 0, row: gx < 0 };
    gx = Math.max(0, gx); gy = Math.max(0, gy);
    const ax = gx < frozenW ? gx : gx + sx, ay = gy < frozenH ? gy : gy + sy;
    const c = findIdx(colX, ax, S.maxCol + 2), r = findIdx(rowY, ay, S.maxRow + 2);
    return { r, c, header };
  }
  function updateFx() {
    if (!$('#nameBox')) return updateStat();
    const r = sel.r1, c = sel.c1; const cell = cells.get(K(r, c));
    $('#nameBox').textContent = colName(c) + r;
    const fx = $('#fxText'); fx.innerHTML = '';
    if (!cell) return;
    if (cell.f) {
      fx.textContent = '=' + cell.f;
      const s = document.createElement('span'); s.className = 'val'; s.textContent = '→ ' + (textOf(r, c) || '0'); fx.appendChild(s);
    } else fx.textContent = textOf(r, c);
    updateStat();
  }
  function updateStat() {
    const ra = Math.min(sel.r1, sel.r2), rb = Math.max(sel.r1, sel.r2), ca = Math.min(sel.c1, sel.c2), cb = Math.max(sel.c1, sel.c2);
    const el = $('#selStat'); if (!el) return;
    if (ra === rb && ca === cb) { el.innerHTML = ''; return; }
    let n = 0, cnt = 0, sum = 0;
    for (let r = ra; r <= rb; r++) { if (!rowH[r]) continue; for (let c = ca; c <= cb; c++) { if (!colW[c]) continue; const v = valueOf(r, c); if (v === null || v === undefined || v === '') continue; cnt++; if (typeof v === 'number') { n++; sum += v; } } }
    const fmt = (x) => Math.abs(x) < 10 && !Number.isInteger(x) ? x.toFixed(4) : Math.round(x * 100) / 100 + '';
    el.innerHTML = n ? `<span>평균 <b>${Number(fmt(sum / n)).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}</b></span><span>개수 <b>${cnt}</b></span><span>합계 <b>${Number(fmt(sum)).toLocaleString('ko-KR', { maximumFractionDigits: 4 })}</b></span>` : `<span>개수 <b>${cnt}</b></span>`;
  }
  let dragging = false;
  scroller.addEventListener('mousedown', (ev) => {
    if (ev.offsetX > scroller.clientWidth || ev.offsetY > scroller.clientHeight) return;
    const h = hit(ev); if (!h) return;
    if (h.header.col && !h.header.row) sel = { r1: 1, c1: h.c, r2: S.maxRow, c2: h.c };
    else if (h.header.row && !h.header.col) sel = { r1: h.r, c1: 1, r2: h.r, c2: S.maxCol };
    else if (ev.shiftKey) { sel.r2 = h.r; sel.c2 = h.c; }
    else sel = { r1: h.r, c1: h.c, r2: h.r, c2: h.c };
    dragging = !(h.header.col || h.header.row);
    updateFx(); draw();
  });
  scroller.addEventListener('dblclick', (ev) => { const h = hit(ev); if (h && editable.has(K(h.r, h.c))) openInput(h.r, h.c); });
  scroller.addEventListener('click', (ev) => { const h = hit(ev); if (h && editable.has(K(h.r, h.c)) && sel.r1 === sel.r2 && sel.c1 === sel.c2) toast('목표 칸이야 · 두 번 클릭하거나 숫자를 바로 치면 입력돼'); });

  // ---------- 목표 입력 (월별 구역 노란 칸) ----------
  let inputAt = null;
  function monthLabel(r) { const y = valueOf(r - 1, 4), m = valueOf(r - 1, 5); return (y && m) ? `${y}년 ${m}월` : colName(6) + r; }
  function openInput(r, c, first) {
    inputAt = { r, c };
    const v = valueOf(r, c);
    $('#inTitle').textContent = monthLabel(r) + ' 목표';
    const box = $('#inValue'); box.value = first !== undefined ? first : (typeof v === 'number' ? v : '');
    $('#inErr').textContent = '';
    $('#mInput').hidden = false; box.focus(); if (first === undefined) box.select();
  }
  async function saveInput() {
    if (!inputAt) return;
    const { r, c } = inputAt, raw = $('#inValue').value.trim().replace(/,/g, '');
    if (raw !== '' && !(Number.isFinite(+raw) && +raw >= 0)) { $('#inErr').textContent = '0 이상 숫자만 적어줘 (비우면 목표 삭제)'; return; }
    const btn = $('#inSave'); btn.disabled = true;
    try {
      const res = await fetch('/api/inputs', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ addr: colName(c) + r, value: raw === '' ? null : +raw }) });
      const d = await res.json(); if (!res.ok) throw new Error(d.error);
      const k = K(r, c); cells.set(k, { ...(cells.get(k) || { s: undefined, f: null }), v: d.value });
      closeModals(); await loadValues(); layout(); draw();
      toast(`${monthLabel(r)} 목표 ${d.value === null ? '삭제' : d.value.toLocaleString() + '건'} · 다시 계산 완료`);
    } catch (e) { $('#inErr').textContent = '저장 실패: ' + e.message; }
    btn.disabled = false;
  }
  $('#inSave').addEventListener('click', saveInput);
  $('#inValue').addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); saveInput(); } });

  window.addEventListener('mousemove', (ev) => { if (!dragging) return; const h = hit(ev); if (!h) return; if (h.r !== sel.r2 || h.c !== sel.c2) { sel.r2 = h.r; sel.c2 = h.c; updateStat(); draw(); } });
  window.addEventListener('mouseup', () => { dragging = false; });
  scroller.addEventListener('scroll', draw);
  window.addEventListener('resize', resize);

  function visibleStep(arr, i, d, max) { let j = i + d; while (j >= 1 && j <= max && !arr[j]) j += d; return Math.min(max, Math.max(1, j)); }
  function ensureVisible(r, c) {
    const hw = Math.round(HEAD_W * zoom), hh = Math.round(HEAD_H * zoom);
    const W = scroller.clientWidth - hw - frozenW, H = scroller.clientHeight - hh - frozenH;
    if (c > S.fc) { const x = colX[c] - frozenW; if (x < scroller.scrollLeft) scroller.scrollLeft = x; else if (x + colW[c] > scroller.scrollLeft + W) scroller.scrollLeft = x + colW[c] - W; }
    if (r > S.freeze.rows) { const y = rowY[r] - frozenH; if (y < scroller.scrollTop) scroller.scrollTop = y; else if (y + rowH[r] > scroller.scrollTop + H) scroller.scrollTop = y + rowH[r] - H; }
  }
  window.addEventListener('keydown', (ev) => {
    if (document.querySelector('.modal:not([hidden])')) { if (ev.key === 'Escape') closeModals(); return; }
    if (editable.has(K(sel.r1, sel.c1)) && sel.r1 === sel.r2 && sel.c1 === sel.c2 && !ev.ctrlKey && !ev.metaKey && !ev.altKey) {
      if (/^[0-9]$/.test(ev.key)) { ev.preventDefault(); openInput(sel.r1, sel.c1, ev.key); return; }
      if (ev.key === 'F2') { ev.preventDefault(); openInput(sel.r1, sel.c1); return; }
    }
    const mv = { ArrowUp: [-1, 0], ArrowDown: [1, 0], ArrowLeft: [0, -1], ArrowRight: [0, 1], Enter: [1, 0], Tab: [0, 1] }[ev.key];
    if (mv) {
      ev.preventDefault();
      let r = ev.shiftKey && ev.key.startsWith('Arrow') ? sel.r2 : sel.r1, c = ev.shiftKey && ev.key.startsWith('Arrow') ? sel.c2 : sel.c1;
      if (mv[0]) r = visibleStep(rowH, r, mv[0], S.maxRow); if (mv[1]) c = visibleStep(colW, c, mv[1], S.maxCol);
      if (ev.shiftKey && ev.key.startsWith('Arrow')) { sel.r2 = r; sel.c2 = c; } else sel = { r1: r, c1: c, r2: r, c2: c };
      ensureVisible(r, c); updateFx(); draw();
    }
    if ((ev.ctrlKey || ev.metaKey) && ev.key.toLowerCase() === 'c') { copySel(); ev.preventDefault(); }
  });
  function copySel() {
    const ra = Math.min(sel.r1, sel.r2), rb = Math.max(sel.r1, sel.r2), ca = Math.min(sel.c1, sel.c2), cb = Math.max(sel.c1, sel.c2);
    if ((rb - ra + 1) * (cb - ca + 1) > 200000) return toast('복사 범위가 너무 커');
    const lines = [];
    for (let r = ra; r <= rb; r++) { if (!rowH[r]) continue; const row = []; for (let c = ca; c <= cb; c++) { if (!colW[c]) continue; row.push(textOf(r, c).trim()); } lines.push(row.join('\t')); }
    navigator.clipboard.writeText(lines.join('\n')).then(() => toast('복사했어 (보이는 값 기준)'), () => toast('복사 실패'));
  }
  function jumpLatest() {
    if (!latest) return;
    const target = Math.round(Date.parse(latest + 'T00:00:00Z') / 86400000 + 25569);
    for (let r = 3; r <= S.maxRow; r++) { if (valueOf(r, 6) === target && rowH[r]) { sel = { r1: r, c1: 7, r2: r, c2: 7 }; scroller.scrollTop = Math.max(0, rowY[r] - frozenH - (scroller.clientHeight - frozenH) * 0.6); updateFx(); draw(); return; } }
  }

  // ---------- 상단 버튼 ----------
  $('#chkHidden').addEventListener('change', (e) => { showHidden = e.target.checked; layout(); });
  $('#selZoom').addEventListener('change', (e) => { const r = sel.r1; zoom = +e.target.value; layout(); ensureVisible(r, sel.c1); draw(); });
  $('#btnJump').addEventListener('click', jumpLatest);
  function toast(msg, ms = 2600) { const t = $('#toast'); t.textContent = msg; t.hidden = false; clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), ms); }
  function closeModals() { document.querySelectorAll('.modal').forEach(m => (m.hidden = true)); }
  document.querySelectorAll('[data-close]').forEach(b => b.addEventListener('click', closeModals));
  document.querySelectorAll('.modal').forEach(m => m.addEventListener('mousedown', (e) => { if (e.target === m) closeModals(); }));
  const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
  function loading(on, text) { $('#loading').hidden = !on; if (text) $('#loadingText').textContent = text; }

  // ---------- 업로드 ----------
  const KIND_INFO = {
    'DB수': '그날 분배된 DB 로우',
    '계약수(일마감)': '그날 일마감 계약 로우',
    '사용자': '상담원 명단 (통째로 교체)',
    '오토콜_DB': '보관만 (성과 계산엔 안 씀)',
  };
  let upKind = 'DB수', upToken = null;
  function renderKinds() {
    $('#kindList').innerHTML = Object.keys(KIND_INFO).map(k => `<div class="kind ${k === upKind ? 'on' : ''}" data-k="${esc(k)}">${esc(k)}<small>${esc(KIND_INFO[k])}</small></div>`).join('');
    document.querySelectorAll('.kind').forEach(el => el.addEventListener('click', () => { upKind = el.dataset.k; renderKinds(); }));
  }
  $('#btnUpload').addEventListener('click', () => { resetUpload(); $('#mUpload').hidden = false; });
  function resetUpload() { upToken = null; $('#upStep1').hidden = false; $('#upStep2').hidden = true; $('#upFoot').hidden = true; $('#file').value = ''; renderKinds(); }
  $('#upBack').addEventListener('click', resetUpload);
  const drop = $('#drop');
  ['dragenter', 'dragover'].forEach(e => drop.addEventListener(e, (ev) => { ev.preventDefault(); drop.classList.add('over'); }));
  ['dragleave', 'drop'].forEach(e => drop.addEventListener(e, () => drop.classList.remove('over')));
  drop.addEventListener('drop', (ev) => { ev.preventDefault(); if (ev.dataTransfer.files[0]) sendPreview(ev.dataTransfer.files[0]); });
  $('#file').addEventListener('change', (ev) => { if (ev.target.files[0]) sendPreview(ev.target.files[0]); });
  async function sendPreview(file) {
    const box = $('#upStep2'); $('#upStep1').hidden = true; box.hidden = false; $('#upFoot').hidden = true;
    box.innerHTML = `<div class="ok">${esc(file.name)} 읽는 중...</div>`;
    try {
      const res = await fetch('/api/upload/preview?kind=' + encodeURIComponent(upKind), { method: 'POST', headers: { 'X-Filename': encodeURIComponent(file.name) }, body: file });
      const d = await res.json(); if (!res.ok) throw new Error(d.error);
      upToken = d.token; box.innerHTML = previewHtml(d, file.name); $('#upFoot').hidden = false;
      $('#upCommit').textContent = d.archiveOnly ? '원본 보관하기' : '반영하고 재계산';
    } catch (e) { box.innerHTML = `<div class="err">${esc(e.message)}</div>`; $('#upFoot').hidden = false; $('#upCommit').disabled = true; return; }
    $('#upCommit').disabled = false;
  }
  function previewHtml(d, name) {
    let h = `<div class="sec">${esc(d.kind)} · ${esc(name)}</div>`;
    if (d.archiveOnly) return h + `<div class="ok">${d.rows.toLocaleString()}행 · ${esc(d.message)}</div>`;
    if (d.snapshot) {
      h += `<div class="ok">사용자 ${d.rows.toLocaleString()}명으로 통째로 교체돼 (지금 ${d.before.toLocaleString()}명). 앞으로 올리는 DB·계약 로우의 센터 찾기에 이 명단이 쓰여.</div>`;
    } else {
      const rep = d.dates.filter(x => x.existing > 0);
      h += `<div class="ok">${d.rows.toLocaleString()}행 읽음 · 날짜 ${d.dates.length}개</div>`;
      h += `<table class="t"><tr><th>날짜</th><th class="n">새 로우</th><th class="n">기존 데이터</th><th>처리</th></tr>` +
        d.dates.map(x => `<tr><td>${x.date}</td><td class="n">${x.rows.toLocaleString()}</td><td class="n">${x.existing.toLocaleString()}</td><td>${x.existing ? '<span class="tag rep">기존 것 교체</span>' : '<span class="tag g">새로 추가</span>'}</td></tr>`).join('') + `</table>`;
      if (d.noDate) h += `<div class="warn">날짜가 비어 있는 행 ${d.noDate}개는 그대로 추가돼 (교체 대상 아님).</div>`;
      if (rep.length) h += `<div class="warn">위 날짜에 이미 있는 데이터는 이 파일 내용으로 바뀌어. 날짜가 여러 개 섞여 있으면 그 날짜들 전부 교체되니까 확인해줘.</div>`;
      if (d.unmatchedCount) h += `<div class="warn">사용자 명단에서 센터를 못 찾은 상담원 ${d.unmatchedCount}건 (엑셀에서도 #N/A가 나는 경우): ${d.unmatchedNames.map(esc).join(', ')}</div>`;
    }
    h += `<div class="sec">인식한 열</div><table class="t"><tr><th>엑셀 시트 열</th><th>찾는 머리글</th><th>파일 열</th><th>방법</th></tr>` +
      d.mapping.map(m => `<tr><td>${m.col}</td><td>${esc(m.want)}</td><td>${m.letter} · ${esc(m.found)}</td><td>${m.how === '머리글' ? '<span class="tag g">머리글</span>' : `<span class="tag rep">${esc(m.how)}</span>`}</td></tr>`).join('') + `</table>`;
    return h;
  }
  $('#upCommit').addEventListener('click', async () => {
    if (!upToken) return;
    const btn = $('#upCommit'); btn.disabled = true;
    closeModals(); loading(true, '반영하고 다시 계산하는 중... (몇 초 걸려)');
    try {
      const res = await fetch('/api/upload/commit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token: upToken }) });
      const d = await res.json(); if (!res.ok) throw new Error(d.error);
      await loadValues(); layout(); draw();
      toast(d.batch.archiveOnly ? '원본 파일 보관 완료' : `반영 완료 · ${d.batch.rows.toLocaleString()}행 · 계산 ${(d.calcMs / 1000).toFixed(1)}초`, 3500);
      if (!d.batch.archiveOnly) jumpLatest();
    } catch (e) { toast('실패: ' + e.message, 5000); }
    loading(false); btn.disabled = false;
  });

  // ---------- 이력 ----------
  $('#btnHistory').addEventListener('click', openHistory);
  async function openHistory() {
    $('#mHistory').hidden = false; const box = $('#histBody'); box.innerHTML = '불러오는 중...';
    const list = await (await fetch('/api/batches')).json();
    if (!list.length) { box.innerHTML = '<div class="ok">아직 올린 로우가 없어. 지금 화면은 2611_성과리뷰.xlsx에 있던 데이터 그대로야.</div>'; return; }
    const dRange = (b) => { if (!b.dates || !b.dates.length) return '-'; const f = (n) => new Date(Math.round((n - 25569) * 864e5)).toISOString().slice(0, 10); return b.dates.length === 1 ? f(b.dates[0]) : `${f(b.dates[0])} ~ ${f(b.dates[b.dates.length - 1])} (${b.dates.length}일)`; };
    box.innerHTML = `<table class="t"><tr><th>올린 시각</th><th>시트</th><th>데이터 날짜</th><th class="n">행</th><th>원본 보관 위치</th><th></th></tr>` +
      list.map(b => `<tr><td>${esc(b.uploadedAt)}</td><td>${esc(b.kind)}</td><td>${dRange(b)}</td><td class="n">${(b.rows || 0).toLocaleString()}</td><td><code>${esc(b.archive)}</code></td><td><button class="btn danger" data-del="${b.id}">취소</button></td></tr>`).join('') + '</table>' +
      `<p class="hint">취소하면 그 업로드는 계산에서 빠지고, 교체됐던 날짜는 원래 데이터로 돌아가. 보관된 원본 파일은 지우지 않아.</p>`;
    box.querySelectorAll('[data-del]').forEach(btn => btn.addEventListener('click', async () => {
      if (btn.dataset.armed !== '1') { btn.dataset.armed = '1'; btn.textContent = '정말 취소?'; return; }
      btn.disabled = true; loading(true, '업로드 취소하고 다시 계산하는 중...');
      try { const res = await fetch('/api/batches/' + btn.dataset.del, { method: 'DELETE' }); const d = await res.json(); if (!res.ok) throw new Error(d.error); await loadValues(); layout(); toast('업로드를 취소했어'); }
      catch (e) { toast('실패: ' + e.message, 5000); }
      loading(false); openHistory();
    }));
  }

  // ---------- 시작 ----------
  (async () => {
    try {
      loading(true, '시트 불러오는 중...');
      await loadSheet(); await loadValues();
      try { const w = await (await fetch('/api/whoami')).json(); $('#btnUpload').hidden = !(w.canUpload ?? w.local); document.body.classList.toggle('remote', !(w.canDelete ?? w.local)); } catch (e) { /* 서버에서 최종 권한 확인 */ }
      layout();
      if (IS_MAIN) jumpLatest(); else { sel = { r1: 1, c1: 1, r2: 1, c2: 1 }; draw(); }
      loading(false);
    } catch (e) { $('#loadingText').textContent = '불러오기 실패: ' + e.message; }
  })();
})();

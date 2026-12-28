/*
 * Integration paradigms figure, drawn from scratch as vectors.
 *
 * Top: the three architectures side by side. Same content as the paper's Figure 1
 * (and as vlm-injection.gif, which stays in the repo but is no longer used here),
 * drawn in the site's own visual language rather than tracing the raster figure.
 * Bottom: what the selected paradigm does inside one LLM layer, stepping through
 * its attention one sublayer and one query row at a time, in execution order.
 *
 * Paper equations, for the record:
 *   IN-CT   h0 = [Zv ; Ht], then standard blocks over the joined sequence
 *   LW-GC   h = h + tanh(a) * CA(h, Zv, Zv), then h = h + tanh(b) * FFN(h)
 *   LW-AT   h' = Attn( h, [Zv ; h], [Zv ; h] ), FFNs bypassed for vision
 *
 * Controls: three paradigm chips, and play / pause.
 */
(() => {
  "use strict";

  const P = [
    { key: "IN-CT", color: "#185FA5", cap: "In-context injection" },
    { key: "LW-GC", color: "#1D9E75", cap: "Layer-wise gated cross-attention" },
    { key: "LW-AT", color: "#D85A30", cap: "Layer-wise attention injection" },
  ];

  const OW = 1200, OH = 520;
  const DW = 1240;
  const TOK = 24, TGAP = 8;
  const GRP = 4 * TOK + 3 * TGAP;
  const MT = 12, MG = 3;
  const STEP_MS = 760;

  let uid = 0;

  const S = (tag, props, text) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in props || {}) if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  const el = (tag, props, children) => {
    const n = document.createElement(tag);
    for (const k in props || {}) {
      const v = props[k];
      if (k === "class") n.className = v;
      else if (k === "text") n.textContent = v;
      else if (k.startsWith("on")) n.addEventListener(k.slice(2), v);
      else if (v !== null && v !== undefined) n.setAttribute(k, v);
    }
    for (const c of children || []) if (c) n.appendChild(c);
    return n;
  };

  /* ---- primitives; every fill and stroke comes from the stylesheet ---- */
  function tokens(g, x, y, n, kind, size) {
    const t = size || TOK;
    const gp = t === TOK ? TGAP : MG;
    for (let i = 0; i < n; i++) {
      g.appendChild(S("rect", { class: `arch-tok arch-tok-${kind}`, x: x + i * (t + gp), y, width: t, height: t, rx: t > 16 ? 5 : 3 }));
    }
  }
  function chip(g, x, y, w, h, kind, label) {
    g.appendChild(S("rect", { class: `arch-chip-box arch-chip-${kind}`, x, y, width: w, height: h, rx: 7 }));
    if (label) g.appendChild(S("text", { class: "arch-chip-label", x: x + w / 2, y: y + h / 2 + 5, "text-anchor": "middle" }, label));
  }
  function imageGlyph(g, x, y) {
    g.appendChild(S("rect", { class: "arch-img", x, y, width: 26, height: 22, rx: 4 }));
    g.appendChild(S("path", { class: "arch-img-ink", d: `M ${x + 4} ${y + 18} L ${x + 11} ${y + 9} L ${x + 16} ${y + 15} L ${x + 19} ${y + 12} L ${x + 22} ${y + 18} z` }));
    g.appendChild(S("circle", { class: "arch-img-ink", cx: x + 19.5, cy: y + 6.5, r: 2.6 }));
    g.appendChild(S("text", { class: "arch-small", x: x + 13, y: y + 36, "text-anchor": "middle" }, "image"));
  }
  const ENC_W = 150, ENC_H = 46;
  function encoderBox(g, cx, cy) {
    g.appendChild(S("rect", { class: "arch-enc-box", x: cx - ENC_W / 2, y: cy - ENC_H / 2, width: ENC_W, height: ENC_H, rx: 9 }));
    g.appendChild(S("text", { class: "arch-enc-label", x: cx, y: cy + 6, "text-anchor": "middle" }, "Vision encoder"));
  }
  // image -> vision encoder -> (connector), laid out to the right of x0
  function visionChain(g, x0, cy, mk) {
    const encCx = x0 + 22 + ENC_W / 2;
    arrow(g, encCx - ENC_W / 2 - 6, cy, x0, cy, mk);
    encoderBox(g, encCx, cy);
    const gx = encCx + ENC_W / 2 + 22;
    arrow(g, gx - 4, cy, encCx + ENC_W / 2 + 6, cy, mk);
    imageGlyph(g, gx, cy - 11);
  }

  function llmBox(g, x, y, w, h, sub) {
    g.appendChild(S("rect", { class: "arch-llm-box", x, y, width: w, height: h, rx: 7 }));
    const cx = x + w / 2;
    g.appendChild(S("text", { class: "arch-llm", x: cx, y: y + h / 2 - 1, "text-anchor": "middle" }, "LLM"));
    g.appendChild(S("text", { class: "arch-llm-sub", x: cx, y: y + h / 2 + 15, "text-anchor": "middle" }, sub));
  }
  function arrow(g, x1, y1, x2, y2, mk) {
    g.appendChild(S("path", { class: "arch-arrow", d: `M ${x1} ${y1} L ${x2} ${y2}`, "marker-end": `url(#${mk})` }));
  }
  const R = 13;                                   // elbow radius
  function rail(g, rx, yBottom, yTop, branches, colX, mk) {
    // stop the rail where the topmost elbow starts, so the corner closes
    // instead of leaving a stub above the branch
    g.appendChild(S("path", { class: "arch-rail", d: `M ${rx} ${yBottom} L ${rx} ${yTop + R}` }));
    branches.forEach((cy) => {
      g.appendChild(S("path", {
        class: "arch-arrow",
        d: `M ${rx} ${cy + R} A ${R} ${R} 0 0 1 ${rx + R} ${cy} L ${colX - 6} ${cy}`,
        "marker-end": `url(#${mk})`,
      }));
    });
  }
  function stripW(kind) { return (kind === "joint" ? 8 : 4) * (MT + MG) - MG; }
  function strip(g, kind, cx, y) {
    const x = cx - stripW(kind) / 2;
    if (kind === "joint") { tokens(g, x, y, 4, "v", MT); tokens(g, x + 4 * (MT + MG), y, 4, "t", MT); }
    else tokens(g, x, y, 4, kind === "vision" ? "v" : "t", MT);
  }

  /* ================= overview panels ================= */
  function panelINCT(g, x0, x1, mk) {
    const cx = (x0 + x1) / 2;
    const all = 8 * TOK + 7 * TGAP;
    const sx = cx - all / 2;
    const cV = sx + GRP / 2;
    const cT = sx + GRP + TGAP + GRP / 2;
    tokens(g, sx, 404, 4, "v");
    tokens(g, sx + GRP + TGAP, 404, 4, "t");
    chip(g, cV - 70, 352, 140, 32, "conn", "Connector");
    arrow(g, cV, 404, cV, 390, mk);
    llmBox(g, x0 + 6, 266, x1 - x0 - 12, 48, "layer 1");
    arrow(g, cV, 352, cV, 320, mk);
    arrow(g, cT, 404, cT, 320, mk);
    tokens(g, sx, 204, 4, "v");
    tokens(g, sx + GRP + TGAP, 204, 4, "t");
    arrow(g, cV, 266, cV, 234, mk);
    arrow(g, cT, 266, cT, 234, mk);
    llmBox(g, x0 + 6, 118, x1 - x0 - 12, 48, "layer N");
    arrow(g, cV, 204, cV, 172, mk);
    arrow(g, cT, 204, cT, 172, mk);
  }

  function panelLWGC(g, x0, x1, mk) {
    const rx = x0 + 4;
    const colX = x0 + 40, colW = 142;
    const gcaX = x0 + 202, gcaW = x1 - 10 - gcaX;
    const cT = gcaX + gcaW / 2;
    const sxT = cT - GRP / 2;
    tokens(g, x0 + 18, 404, 4, "v");
    tokens(g, sxT, 404, 4, "t");
    const rows = [360, 180];
    rows.forEach((cy) => {
      chip(g, colX, cy - 16, colW, 32, "conn", "Connector");
      chip(g, gcaX, cy - 16, gcaW, 32, "gca", "Gated cross-attention");
      arrow(g, colX + colW, cy, gcaX - 6, cy, mk);
    });
    rail(g, rx, 396, rows[1], rows, colX, mk);
    llmBox(g, gcaX, 284, gcaW, 48, "layer 1");
    llmBox(g, gcaX, 104, gcaW, 48, "layer N");
    arrow(g, cT, 404, cT, 382, mk);
    arrow(g, cT, 284, cT, 250, mk);
    tokens(g, sxT, 218, 4, "t");
    arrow(g, cT, 218, cT, 202, mk);
  }

  function panelLWAT(g, x0, x1, mk) {
    const rx = x0 + 4;
    const colX = x0 + 30, colW = 132;
    const llmX = x0 + 182, llmW = x1 - 10 - llmX;
    const cT = llmX + llmW / 2;
    const sxT = cT - GRP / 2;
    tokens(g, x0 + 16, 404, 4, "v");
    tokens(g, sxT, 404, 4, "t");
    const rows = [332, 156];
    rows.forEach((cy, i) => {
      chip(g, colX, cy - 16, colW, 32, "conn", "Connector");
      llmBox(g, llmX, cy - 24, llmW, 48, i === 0 ? "layer 1" : "layer N");
      arrow(g, colX + colW, cy, llmX - 6, cy, mk);
    });
    rail(g, rx, 396, rows[1], rows, colX, mk);
    arrow(g, cT, 404, cT, 362, mk);
    arrow(g, cT, 308, cT, 276, mk);
    tokens(g, sxT, 242, 4, "t");
    arrow(g, cT, 242, cT, 186, mk);
  }

  /* ================= one layer, per paradigm ================= */
  const V = (i) => ({ label: "V" + (i + 1), type: "v" });
  const T = (i) => ({ label: "T" + (i + 1), type: "t" });
  const v4 = [0, 1, 2, 3].map(V);
  const t4 = [0, 1, 2, 3].map(T);

  function spec(key) {
    if (key === "IN-CT") {
      return {
        stream: "joint",
        layer: "LLM layer i",
        // shown across two layers: neither box holds a connector, so the single
        // one below speaks for itself
        above: "LLM layer i+1",
        input: { via: "through layers 1 \u2026 i-1" },
        blocks: [
          { label: "Self-attention", qkv: { q: "joint", k: "joint", v: "joint", conn: null } },
          { label: "FFN over [vision ; text]" },
        ],
        grids: [{
          block: 0, title: "One causal mask over the joined sequence",
          rows: v4.concat(t4), cols: v4.concat(t4), lit: (r, c) => c <= r,
          caption: (row, r) => {
            const nv = Math.min(r + 1, 4), nt = Math.max(0, r - 3);
            return `${row.label} attends to ${nv} vision and ${nt} text token${nt === 1 ? "" : "s"}, and is rewritten by the layer.`;
          },
        }],
      };
    }
    if (key === "LW-GC") {
      return {
        stream: "text",
        layer: "LLM layer i",
        blocks: [
          { label: "Cross-attention   \u00d7 tanh(\u03b1)", kind: "gca", qkv: { q: "text", k: "vision", v: "vision", conn: "Connector for layer i" } },
          { label: "Gated FFN   \u00d7 tanh(\u03b2)", kind: "gca" },
          { label: "Self-attention over text" },
          { label: "FFN over text" },
        ],
        grids: [
          {
            block: 0, step: "1", title: "Gated cross-attention", sub: "text queries, vision keys",
            rows: t4, cols: v4, lit: () => true,
            caption: (row) => `First: ${row.label} reads all 4 vision tokens through the gate.`,
          },
          {
            block: 2, step: "2", title: "Self-attention over text", sub: "text queries, text keys",
            rows: t4, cols: t4, lit: (r, c) => c <= r,
            caption: (row, r) => `Then: ${row.label} attends to ${r + 1} text token${r === 0 ? "" : "s"}. Vision is not in this attention.`,
          },
        ],
      };
    }
    return {
      stream: "text",
      layer: "LLM layer i",
      blocks: [
        { label: "Self-attention, the LLM's own", qkv: { q: "text", k: "joint", v: "joint", conn: "Connector for layer i" } },
        { label: "FFN over text" },
      ],
      grids: [{
        block: 0, title: "One attention: Q from text, K and V from [vision ; text]",
        rows: t4, cols: v4.concat(t4), lit: (r, c) => (c < 4 ? true : c - 4 <= r),
        caption: (row, r) => `${row.label} attends to all 4 vision tokens and ${r + 1} text token${r === 0 ? "" : "s"}, in one softmax.`,
      }],
    };
  }

  // the sweep walks sublayers in execution order, and query rows inside each
  function steps(sp) {
    const out = [];
    sp.grids.forEach((g, gi) => g.rows.forEach((_, ri) => out.push([gi, ri])));
    return out;
  }

  function init(root) {
    if (root.dataset.archReady === "1") return;
    root.dataset.archReady = "1";
    const mk = "arch-mk-" + ++uid;

    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Nothing is shown until a name is clicked. Click it again to close.
    const state = { pin: null, i: 0, timer: null };
    const cur = () => state.pin;

    const mkDefs = (svg, id) => {
      const d = S("defs", {});
      const m = S("marker", { id, viewBox: "0 0 10 10", refX: "9.2", refY: "5", markerWidth: "5", markerHeight: "5", orient: "auto-start-reverse" });
      m.appendChild(S("path", { class: "arch-head", d: "M 0 0.6 L 10 5 L 0 9.4 z" }));
      d.appendChild(m);
      svg.appendChild(d);
    };

    /* ---- overview ---- */
    const ov = S("svg", { class: "arch-svg", viewBox: `0 0 ${OW} ${OH}`, role: "img", "aria-label": "The three integration paradigms: in-context injection, layer-wise gated cross-attention injection, and layer-wise attention injection" });
    mkDefs(ov, mk);

    const lg = S("g", {});
    tokens(lg, 40, 24, 1, "t");
    lg.appendChild(S("text", { class: "arch-legend", x: 72, y: 41 }, "Language token"));
    tokens(lg, 210, 24, 1, "v");
    lg.appendChild(S("text", { class: "arch-legend", x: 242, y: 41 }, "Vision token"));
    ov.appendChild(lg);

    const BOUNDS = [[24, 382], [406, 800], [824, 1176]];
    const gSel = S("g", {});
    ov.appendChild(gSel);
    const panels = P.map((p, i) => {
      const g = S("g", { class: "arch-panel", role: "button", tabindex: "0", "aria-label": p.key });
      const [x0, x1] = BOUNDS[i];
      (i === 0 ? panelINCT : i === 1 ? panelLWGC : panelLWAT)(g, x0, x1, mk);
      const cx = (x0 + x1) / 2;
      g.appendChild(S("text", { class: "arch-cap-key", x: cx, y: 462, "text-anchor": "middle", fill: p.color }, p.key));
      g.appendChild(S("text", { class: "arch-cap", x: cx, y: 486, "text-anchor": "middle" }, p.cap));
      g.addEventListener("click", () => pick(state.pin === i ? null : i));
      g.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pick(state.pin === i ? null : i); } });
      ov.appendChild(g);
      return g;
    });
    [394, 812].forEach((x) => ov.appendChild(S("line", { class: "arch-divider", x1: x, y1: 84, x2: x, y2: 436 })));

    /* ---- detail ---- */
    const dv = S("svg", { class: "arch-svg", viewBox: `0 0 ${DW} 420`, role: "img", "aria-label": "What the selected paradigm does inside one LLM layer" });
    mkDefs(dv, mk + "d");
    const gDet = S("g", {});
    dv.appendChild(gDet);

    const chips = el("div", { class: "arch-chips" });
    const chipEls = P.map((p, i) =>
      el("button", { type: "button", class: "lens-chip arch-chip", onclick: () => pick(state.pin === i ? null : i) }, [
        el("span", { class: "arch-swatch" }), el("span", { text: p.key }),
      ])
    );
    chipEls.forEach((c, i) => { c.querySelector(".arch-swatch").style.background = P[i].color; chips.appendChild(c); });
    const note = el("span", { class: "chart-note" });
    const detail = el("div", { class: "arch-detail" }, [dv]);

    root.textContent = "";
    root.appendChild(el("div", { class: "chart" }, [
      el("div", { class: "chart-bar" }, [chips, note]),
      ov,
      detail,
    ]));

    /* ---- the detail, two columns each centred against the taller ---- */
    function renderDetail() {
      gDet.textContent = "";
      const p = P[cur()];
      const sp = spec(p.key);
      const st = steps(sp);
      const [ag, ar] = st[Math.min(state.i, st.length - 1)];

      const BX = 76, BW = 520, BH = 38, BG = 18;
      const CELL = 30, GAP = 104, HEAD_H = 66;
      const TOP = 70, PAD = 24;
      const LCX = BX + BW / 2;
      const gridW = sp.grids.map((g) => g.cols.length * CELL);
      const gridTotal = gridW.reduce((x, y) => x + y, 0) + GAP * (sp.grids.length - 1);
      const RCX = Math.max(930, 862 + gridTotal / 2);

      const LBL_H = 26, LPAD = 14, GAPV = 24;

      const hs = sp.blocks.map((b) => BH + (b.qkv ? (b.qkv.conn ? 100 : 72) : 0));
      const stackH = hs.reduce((x, y) => x + y, 0) + (hs.length - 1) * BG;
      const layerH = LBL_H + stackH + LPAD;
      const aboveH = sp.above ? LBL_H + BH + LPAD : 0;
      const belowH = sp.input ? 272 : 82;
      const leftH = 44 + (sp.above ? aboveH + GAPV : 0) + layerH + belowH;
      const nRows = sp.grids[0].rows.length;
      const rightH = HEAD_H + nRows * CELL + 50;
      const contentH = Math.max(leftH, rightH);
      const H = TOP + contentH + PAD;
      dv.setAttribute("viewBox", `0 0 ${DW} ${H}`);
      const L0 = TOP + (contentH - leftH) / 2;
      const R0 = TOP + (contentH - rightH) / 2;

      gDet.appendChild(S("text", { class: "arch-title", x: 44, y: 36, fill: p.color }, `Inside LLM layer i: ${p.key}`));

      /* ---------- left column ---------- */
      const LX = BX - LPAD, LWD = BW + 2 * LPAD;
      let y = L0;
      gDet.appendChild(S("text", { class: "arch-small", x: LCX, y: y + 12, "text-anchor": "middle" }, "to the next layer"));
      arrow(gDet, LCX, y + 40, LCX, y + 20, mk + "d");
      y += 44;

      // IN-CT alone is shown over two layers, to make the missing connector visible
      if (sp.above) {
        gDet.appendChild(S("rect", { class: "arch-layer-box", x: LX, y, width: LWD, height: aboveH, rx: 9 }));
        gDet.appendChild(S("text", { class: "arch-layer-label", x: LX + 12, y: y + 18 }, sp.above));
        chip(gDet, BX, y + LBL_H, BW, BH, "llm", "Self-attention   /   FFN, over [vision ; text]");
        arrow(gDet, LCX, y + aboveH + GAPV - 2, LCX, y + aboveH + 5, mk + "d");
        y += aboveH + GAPV;
      }

      const layerTop = y;
      gDet.appendChild(S("rect", { class: "arch-layer-box", x: LX, y: layerTop, width: LWD, height: layerH, rx: 9 }));
      gDet.appendChild(S("text", { class: "arch-layer-label", x: LX + 12, y: layerTop + 18 }, sp.layer));
      const stackTop = layerTop + LBL_H;
      const stackBottom = stackTop + stackH;

      let cursor = stackBottom;
      let qkvInfo = null;
      const activeBlock = sp.grids[ag].block;
      sp.blocks.forEach((bl, i) => {
        const inY = cursor;
        const outY = cursor - hs[i];
        const on = i === activeBlock;
        const g = S("g", { class: on ? "arch-sub-on" : "arch-sub" });
        if (on) g.appendChild(S("rect", { class: "arch-sub-halo", x: BX - 7, y: outY - 6, width: BW + 14, height: BH + 12, rx: 10, stroke: p.color }));
        chip(g, BX, outY, BW, BH, bl.kind || "llm", bl.label);
        if (bl.qkv) {
          const qkvY = outY + BH + 26;
          const cols = [["Q", bl.qkv.q], ["K", bl.qkv.k], ["V", bl.qkv.v]].map(([lab, kind], ci) => {
            const cx = BX + (BW * (2 * ci + 1)) / 6;
            strip(g, kind, cx, qkvY);
            arrow(g, cx, qkvY - 5, cx, outY + BH + 5, mk + "d");
            g.appendChild(S("text", { class: "arch-qkv", x: cx - stripW(kind) / 2 - 8, y: qkvY + MT - 1, "text-anchor": "end" }, lab));
            return cx;
          });
          qkvInfo = { cols, y: qkvY, conn: !!bl.qkv.conn };
          if (bl.qkv.conn) {
            // this layer's own connector, feeding K and V but never Q
            const cy = qkvY + MT + 34;
            const cx0 = cols[1] - stripW(bl.qkv.k) / 2 - 10;
            const cx1 = cols[2] + stripW(bl.qkv.v) / 2 + 10;
            chip(g, cx0, cy - 15, cx1 - cx0, 30, "conn", bl.qkv.conn);
            arrow(g, cols[1], cy - 15, cols[1], qkvY + MT + 5, mk + "d");
            arrow(g, cols[2], cy - 15, cols[2], qkvY + MT + 5, mk + "d");
            // the encoder sits outside the layer box, on the right, so the chain
            // image -> vision encoder -> connector is explicit
            visionChain(gDet, cx1 + 6, cy, mk + "d");
          }
        }
        gDet.appendChild(g);
        if (i > 0) arrow(gDet, LCX, inY + BG - 2, LCX, inY + 5, mk + "d");
        cursor = outY - BG;
      });
      y = layerTop + layerH;

      /* what arrives at this layer */
      if (sp.input) {
        // IN-CT: the one connector, before layer 1, then the joined sequence
        gDet.appendChild(S("path", { class: "arch-arrow arch-dashed", d: `M ${LCX} ${y + 44} L ${LCX} ${y + 8}`, "marker-end": `url(#${mk}d)` }));
        gDet.appendChild(S("text", { class: "arch-small", x: LCX + 14, y: y + 30 }, sp.input.via));
        const Y = y + 56;
        const w8 = 8 * TOK + 7 * TGAP;
        const jx = LCX - w8 / 2;
        const cVis = jx + GRP / 2;
        const cTxt = jx + GRP + TGAP + GRP / 2;
        tokens(gDet, jx, Y, 4, "v");
        tokens(gDet, jx + 4 * (TOK + TGAP), Y, 4, "t");
        // labels go beside their rows, to keep the vertical channels clear
        gDet.appendChild(S("text", { class: "arch-small", x: jx + w8 + 12, y: Y + TOK / 2 + 5 }, "the input sequence  [vision ; text]"));
        chip(gDet, cVis - 55, Y + 44, 110, 30, "conn", "Connector");
        arrow(gDet, cVis, Y + 44, cVis, Y + 29, mk + "d");
        tokens(gDet, cTxt - GRP / 2, Y + 47, 4, "t");
        gDet.appendChild(S("text", { class: "arch-small", x: cTxt + GRP / 2 + 10, y: Y + 64 }, "text tokens"));
        arrow(gDet, cTxt, Y + 47, cTxt, Y + 29, mk + "d");
        encoderBox(gDet, cVis, Y + 119);
        arrow(gDet, cVis, Y + 119 - ENC_H / 2, cVis, Y + 79, mk + "d");
        imageGlyph(gDet, cVis - 13, Y + 170);
        arrow(gDet, cVis, Y + 170, cVis, Y + 119 + ENC_H / 2 + 5, mk + "d");
      } else {
        const tokY = y + 34;
        const scx = qkvInfo && qkvInfo.conn ? qkvInfo.cols[0] : LCX;
        tokens(gDet, scx - GRP / 2, tokY, 4, "t");
        gDet.appendChild(S("text", { class: "arch-small", x: scx, y: tokY + TOK + 20, "text-anchor": "middle" }, `text stream in at layer i`));
        if (qkvInfo && qkvInfo.conn) arrow(gDet, scx, tokY - 5, scx, qkvInfo.y + MT + 5, mk + "d");
        else arrow(gDet, LCX, tokY - 5, LCX, y + 5, mk + "d");
      }

      /* right: the attention grids, only the active sublayer lit */
      const widths = gridW;
      let gx = RCX - gridTotal / 2;
      const gy = R0 + HEAD_H;
      sp.grids.forEach((grid, gi) => {
        const gw = widths[gi];
        const live = gi === ag;
        const g = S("g", { class: live ? "arch-grid-on" : "arch-grid-off" });
        if (grid.step) {
          g.appendChild(S("rect", { class: "arch-step-badge", x: gx, y: R0 + 2, width: 20, height: 20, rx: 5, fill: live ? p.color : "#B8B8B8" }));
          g.appendChild(S("text", { class: "arch-step", x: gx + 10, y: R0 + 17 }, grid.step));
          g.appendChild(S("text", { class: "arch-grid-title", x: gx + 28, y: R0 + 18 }, grid.title));
          g.appendChild(S("text", { class: "arch-small", x: gx, y: R0 + 40 }, grid.sub));
        } else {
          g.appendChild(S("text", { class: "arch-grid-title", x: gx + gw / 2, y: R0 + 18, "text-anchor": "middle" }, grid.title));
        }
        grid.cols.forEach((c, ci) => {
          g.appendChild(S("text", { class: `arch-key arch-key-${c.type}`, x: gx + ci * CELL + CELL / 2 - 1.5, y: gy - 12, "text-anchor": "middle" }, c.label));
        });
        grid.rows.forEach((row, ri) => {
          const on = live && ri === ar;
          g.appendChild(S("text", { class: `arch-q arch-key-${row.type}${on ? " is-on" : ""}`, x: gx - 11, y: gy + ri * CELL + CELL / 2 + 5, "text-anchor": "end" }, row.label));
          grid.cols.forEach((c, ci) => {
            const cls = grid.lit(ri, ci) ? `arch-cell arch-cell-${c.type}${on ? " is-on" : ""}` : "arch-cell is-off";
            g.appendChild(S("rect", { class: cls, x: gx + ci * CELL, y: gy + ri * CELL, width: CELL - 3, height: CELL - 3, rx: 3.5 }));
          });
        });
        if (live) {
          g.appendChild(S("rect", { class: "arch-row-ring", x: gx - 5, y: gy + ar * CELL - 5, width: gw + 7, height: CELL + 5, rx: 5, stroke: p.color }));
        }
        if (gi < sp.grids.length - 1) {
          arrow(g, gx + gw + 26, gy + (grid.rows.length * CELL) / 2, gx + gw + GAP - 34, gy + (grid.rows.length * CELL) / 2, mk + "d");
        }
        gDet.appendChild(g);
        gx += gw + GAP;
      });
      gDet.appendChild(S("text", { class: "arch-small", x: RCX, y: gy + nRows * CELL + 28, "text-anchor": "middle" },
        "rows: queries   \u00b7   columns: keys and values"));
      gDet.appendChild(S("text", { class: "arch-small", x: RCX, y: gy + nRows * CELL + 46, "text-anchor": "middle" },
        "a filled cell is an attended pair"));

      note.textContent = sp.grids[ag].caption(sp.grids[ag].rows[ar], ar);
    }

    function render() {
      const k = cur();
      chipEls.forEach((c, i) => { c.setAttribute("aria-pressed", String(i === state.pin)); c.classList.toggle("is-on", i === k); });
      gSel.textContent = "";

      if (k === null) {                       // nothing chosen: no dimming, no detail
        panels.forEach((g) => g.classList.remove("is-off"));
        detail.hidden = true;
        note.textContent = "Click a name to see inside one LLM layer.";
        return;
      }

      const col = P[k].color;
      panels.forEach((g, i) => g.classList.toggle("is-off", i !== k));
      const [x0, x1] = BOUNDS[k];
      gSel.appendChild(S("rect", { class: "arch-sel", x: x0 - 10, y: 84, width: x1 - x0 + 20, height: 352, rx: 12, fill: col }));
      const cx = (x0 + x1) / 2;
      gSel.appendChild(S("path", { class: "arch-caret", d: `M ${cx - 11} ${OH - 15} L ${cx + 11} ${OH - 15} L ${cx} ${OH - 2} z`, fill: col }));
      dv.style.borderTopColor = col;
      detail.hidden = false;
      renderDetail();
    }

    // the query sweep runs only while a paradigm is on screen, and loops inside it
    function tick() {
      const k = cur();
      if (k === null || reduced) return;
      const n = steps(spec(P[k].key)).length;
      state.timer = setTimeout(() => {
        state.i = (state.i + 1) % n;
        render();
        tick();
      }, STEP_MS);
    }
    function show() {
      clearTimeout(state.timer);
      state.i = 0;
      render();
      tick();
    }
    function pick(i) {
      state.pin = i;
      show();
    }

    if ("IntersectionObserver" in window) {
      new IntersectionObserver((e) => {
        if (!e[0].isIntersecting) clearTimeout(state.timer);
        else if (cur() !== null) tick();
      }, { threshold: 0.05 }).observe(root);
    }

    render();
  }

  function boot() { document.querySelectorAll("[data-arch-root]").forEach(init); }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

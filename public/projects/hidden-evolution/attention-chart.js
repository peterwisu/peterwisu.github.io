/*
 * Attention mass figure, drawn from data/attention_mass_0p5b.json.
 *
 * Replaces attention_mass_0p5b.gif. Follows
 * project_page/scripts/make_attention_mass_gif.py:
 *   2 x 2, rows IN-CT and LW-AT, columns CV-Bench 3D and OCR-Bench
 *   System #9933FF (circle), Image #FF0000 (square), Text #3399FF (triangle)
 *   each panel keeps its own y range, the full curves plus 5%, fixed
 *   lines up to the current layer, current points marked, the three values at
 *   2 dp right of the current point, pushed apart when close
 *   550 ms per layer, 1.5 s on layer 0, 3 s on the last
 * Controls: a layer slider, and play / pause.
 */
(() => {
  "use strict";

  const W = 1000;
  const H = 574;
  const PW = 382;
  const PH = 174;           // panels are ~2.2 : 1
  const PX = [84, 536];
  const PY = [80, 320];
  const FRAME_MS = 550;
  const FIRST_MS = 1500;
  const LAST_MS = 3000;
  const RULE_C = "#9A9A9A";

  const SERIES = [
    { key: "sys", label: "System", color: "#9933FF", marker: "o" },
    { key: "img", label: "Image", color: "#FF0000", marker: "s" },
    { key: "txt", label: "Text", color: "#3399FF", marker: "^" },
  ];
  const COLS = [
    { key: "cv3", label: "CV-Bench 3D" },
    { key: "ocrbench", label: "OCR-Bench" },
  ];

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
  const S = (tag, props, text) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in props || {}) if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
    if (text !== undefined) n.textContent = text;
    return n;
  };
  function mark(kind, x, y, s) {
    if (kind === "s") return S("rect", { x: x - s, y: y - s, width: 2 * s, height: 2 * s });
    if (kind === "^") return S("polygon", { points: `${x},${y - s * 1.2} ${x - s * 1.1},${y + s * 0.85} ${x + s * 1.1},${y + s * 0.85}` });
    return S("circle", { cx: x, cy: y, r: s });
  }
  // matplotlib's MaxNLocator(nbins=3, min_n_ticks=3): at most 3 intervals, never fewer than 3 ticks
  function niceTicks(lo, hi, want) {
    const one = (w) => {
      const raw = (hi - lo) / w;
      const mag = Math.pow(10, Math.floor(Math.log10(raw)));
      const step = [1, 2, 2.5, 5, 10].map((v) => v * mag).find((v) => v >= raw) || mag * 10;
      const out = [];
      for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
      return out;
    };
    let t = one(want);
    for (let w = want + 1; t.length < 3 && w <= want + 4; w++) t = one(w);
    return t;
  }

  function init(root) {
    if (root.dataset.attnReady === "1") return;
    root.dataset.attnReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/attention_mass_0p5b.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the attention data (${e.message}).` }));
      });

    function build(D) {
      const n = D.layers.length;
      const LAST = n - 1;
      const models = D.models;

      // one panel per (model row, benchmark column), each with its own fixed y range
      const panels = [];
      models.forEach((m, r) => {
        COLS.forEach((c, ci) => {
          const b = m.bench[c.key];
          const all = SERIES.flatMap((s) => b[s.key]);
          const lo = Math.min(...all);
          const hi = Math.max(...all);
          const pad = 0.05 * (hi - lo);
          panels.push({ r, ci, title: m.name, col: c.label, b, lo: lo - pad, hi: hi + pad });
        });
      });

      const sx = (ci, i) => PX[ci] + ((i + 0.8) / (n - 1 + 1.6)) * PW;
      const sy = (p, v) => PY[p.r] + ((p.hi - v) / (p.hi - p.lo)) * PH;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { l: reduced ? LAST : 0, playing: !reduced, timer: null };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Attention mass on system, image and text tokens across layers" });
      const gStatic = S("g", {});
      const gDyn = S("g", {});
      svg.appendChild(gStatic);
      svg.appendChild(gDyn);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      const lLabel = el("span", { class: "chart-note" });
      const slider = el("input", {
        type: "range", class: "lens-range chart-range", min: "0", max: String(LAST), step: "1",
        value: String(state.l), "aria-label": "LLM layer",
        oninput: (e) => { setPlaying(false); state.l = Number(e.target.value); draw(); },
      });

      root.textContent = "";
      root.appendChild(
        el("div", { class: "chart" }, [
          el("div", { class: "chart-bar" }, [playBtn, lLabel]),
          el("div", { class: "chart-slider" }, [slider]),
          svg,
        ])
      );

      /* ---- static chrome ---- */
      (function drawStatic() {
        // the benchmark name appears once above each column
        COLS.forEach((c, ci) => {
          gStatic.appendChild(S("text", { class: "chart-col-head", x: PX[ci] + PW / 2, y: 32, "text-anchor": "middle" }, c.label));
        });
        const xticks = [0, 4, 8, 12, 16, 20, 23];
        panels.forEach((p) => {
          gStatic.appendChild(S("rect", { class: "chart-frame", x: PX[p.ci], y: PY[p.r], width: PW, height: PH }));
          niceTicks(p.lo, p.hi, 3).forEach((t) => {
            gStatic.appendChild(S("line", { class: "chart-grid", x1: PX[p.ci], y1: sy(p, t), x2: PX[p.ci] + PW, y2: sy(p, t) }));
            gStatic.appendChild(S("text", { class: "chart-tick", x: PX[p.ci] - 6, y: sy(p, t) + 4, "text-anchor": "end" }, t.toFixed(2)));
          });
          xticks.forEach((t) => {
            gStatic.appendChild(S("line", { class: "chart-grid", x1: sx(p.ci, t), y1: PY[p.r], x2: sx(p.ci, t), y2: PY[p.r] + PH }));
            gStatic.appendChild(S("text", { class: "chart-tick", x: sx(p.ci, t), y: PY[p.r] + PH + 16, "text-anchor": "middle" }, String(t)));
          });
          gStatic.appendChild(S("text", { class: "chart-axis", x: PX[p.ci] + PW / 2, y: PY[p.r] + PH + 34, "text-anchor": "middle" }, "Layer"));
          if (p.ci === 0) {
            const cy = PY[p.r] + PH / 2;
            gStatic.appendChild(S("text", { class: "chart-axis", x: PX[0] - 52, y: cy, "text-anchor": "middle", transform: `rotate(-90 ${PX[0] - 52} ${cy})` }, "Attention mass"));
          }
        });

        // one legend at the bottom
        let x = PX[0];
        SERIES.forEach((s) => {
          gStatic.appendChild(S("line", { x1: x, y1: H - 18, x2: x + 20, y2: H - 18, stroke: s.color, "stroke-width": 2.4 }));
          const mk = mark(s.marker, x + 10, H - 18, 4);
          mk.setAttribute("fill", s.color);
          gStatic.appendChild(mk);
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 26, y: H - 14 }, s.label));
          x += 26 + s.label.length * 7.2 + 26;
        });
      })();

      /* ---- per frame ---- */
      function draw() {
        gDyn.textContent = "";
        const l = state.l;
        panels.forEach((p) => {
          gDyn.appendChild(S("line", { class: "chart-rule", x1: sx(p.ci, l), y1: PY[p.r], x2: sx(p.ci, l), y2: PY[p.r] + PH, stroke: RULE_C }));
          gDyn.appendChild(S("text", { class: "chart-title", x: PX[p.ci] + PW / 2, y: PY[p.r] - 12, "text-anchor": "middle" }, `${p.title}  Layer ${l}`));

          SERIES.forEach((s) => {
            const y = p.b[s.key];
            const pts = [];
            for (let i = 0; i <= l; i++) pts.push(`${sx(p.ci, i)},${sy(p, y[i])}`);
            if (pts.length > 1) gDyn.appendChild(S("polyline", { class: "chart-line", points: pts.join(" "), stroke: s.color, "stroke-width": 2, fill: "none" }));
            for (let i = 0; i <= l; i++) {
              const mk = mark(s.marker, sx(p.ci, i), sy(p, y[i]), 2.2);
              mk.setAttribute("fill", s.color);
              gDyn.appendChild(mk);
            }
            const cur = mark(s.marker, sx(p.ci, l), sy(p, y[l]), 4.2);
            cur.setAttribute("fill", s.color);
            cur.setAttribute("stroke", "#ffffff");
            cur.setAttribute("stroke-width", "0.8");
            cur.setAttribute("class", "chart-dot");
            gDyn.appendChild(cur);
          });

          // the three values right of the current point, pushed apart
          const sep = 0.13 * (p.hi - p.lo);
          const vals = SERIES.map((s) => ({ v: p.b[s.key][l], c: s.color })).sort((a, b) => a.v - b.v);
          const pos = [];
          vals.forEach((d, i) => pos.push(i === 0 ? d.v : Math.max(d.v, pos[i - 1] + sep)));
          vals.forEach((d, i) => {
            const tx = sx(p.ci, l) + 6;
            const ty = sy(p, pos[i]);
            const t = d.v.toFixed(2);
            gDyn.appendChild(S("rect", { class: "chart-value-bg", x: tx - 2, y: ty - 8, width: t.length * 7 + 7, height: 15, rx: 3 }));
            gDyn.appendChild(S("text", { class: "chart-value", x: tx + 2, y: ty + 3.5, fill: d.c }, t));
          });
        });
        slider.value = String(l);
        lLabel.textContent = `layer ${l} of ${n}`;
      }

      function tick() {
        if (!state.playing) return;
        const dur = state.l === 0 ? FIRST_MS : state.l >= LAST ? LAST_MS : FRAME_MS;
        state.timer = setTimeout(() => {
          state.l = state.l >= LAST ? 0 : state.l + 1;
          draw();
          tick();
        }, dur);
      }
      function setPlaying(on) {
        state.playing = on;
        playBtn.textContent = on ? "Pause" : "Play";
        playBtn.setAttribute("aria-pressed", String(on));
        clearTimeout(state.timer);
        if (on) tick();
      }
      if ("IntersectionObserver" in window) {
        new IntersectionObserver((e) => {
          if (!e[0].isIntersecting) clearTimeout(state.timer);
          else if (state.playing) tick();
        }, { threshold: 0.1 }).observe(root);
      }

      draw();
      setPlaying(state.playing);
    }
  }

  function boot() {
    document.querySelectorAll("[data-attn-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

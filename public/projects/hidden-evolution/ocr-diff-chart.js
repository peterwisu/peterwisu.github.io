/*
 * "Training without OCR data" figure, drawn from data/ocr_diff.json.
 *
 * Replaces ocr_diff_delta.gif. Geometry, colours and timing follow
 * project_page/scripts/make_ocr_diff_gif.py:
 *   bar fill = series colour lightened 62% toward white, edge = the colour at 2px
 *   gain #3DA81E, drop #E01B1B, exact zero #666666 printed "0.0" without a sign
 *   earlier methods stay drawn at 0.35 opacity
 *   grow ~0.5s, hold 1.8s, final all-methods frame 4s
 * The only control is play / pause.
 */
(() => {
  "use strict";

  const W = 1140;
  const H = 630;
  const GAIN = "#3DA81E";
  const DROP = "#E01B1B";
  const ZERO = "#666666";
  const FADE = 0.35;
  const GROW_MS = 500;
  const HOLD_MS = 1800;
  const LAST_MS = 4000;

  // Panel boxes: the script's gridspec is width_ratios=[1.25, 1.0], so the mean
  // panel is 1/1.25 of the per-benchmark panel, never narrower.
  const PA = { x: 70, y: 58, w: 525, h: 340 };
  const PB = { x: 700, y: 58, w: 420, h: 340 };

  const BMARK = { MMB: "o", "SEED-I": "s", GQA: "h", SQA: "^", MMMU: "D", "RW-QA": "v", "CV-2D": "P", "CV-3D": "X" };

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

  /* Lighten toward white, the script's _light(col, k=0.62). */
  function light(col, k = 0.62) {
    const n = col.replace("#", "");
    const ch = [0, 2, 4].map((i) => parseInt(n.slice(i, i + 2), 16));
    return "#" + ch.map((c) => Math.round(c + (255 - c) * k).toString(16).padStart(2, "0")).join("");
  }
  /* The script's _vtxt: signed, but an exact zero prints as "0.0". */
  function vtxt(v, nd = 1) {
    const t = (v >= 0 ? "+" : "") + v.toFixed(nd);
    return parseFloat(t) === 0 ? t.replace(/^[+-]/, "") : t;
  }
  const vcol = (v, nd = 1) => (parseFloat(v.toFixed(nd)) === 0 ? ZERO : v > 0 ? GAIN : DROP);

  /* Deterministic jitter, standing in for the script's seeded rng. */
  function jitter(key, i, width) {
    let h = 2166136261;
    const s = key + ":" + i;
    for (let k = 0; k < s.length; k++) {
      h ^= s.charCodeAt(k);
      h = Math.imul(h, 16777619);
    }
    return (((h >>> 0) / 4294967295 - 0.5) * width * 0.52) + width * 0.1;
  }

  function dot(kind, x, y, s) {
    if (kind === "o") return S("circle", { cx: x, cy: y, r: s });
    if (kind === "s") return S("rect", { x: x - s, y: y - s, width: 2 * s, height: 2 * s });
    if (kind === "^") return S("polygon", { points: `${x},${y - s * 1.2} ${x - s * 1.1},${y + s * 0.85} ${x + s * 1.1},${y + s * 0.85}` });
    if (kind === "v") return S("polygon", { points: `${x},${y + s * 1.2} ${x - s * 1.1},${y - s * 0.85} ${x + s * 1.1},${y - s * 0.85}` });
    if (kind === "D") return S("polygon", { points: `${x},${y - s * 1.35} ${x + s * 1.1},${y} ${x},${y + s * 1.35} ${x - s * 1.1},${y}` });
    if (kind === "h") {
      const p = [];
      for (let k = 0; k < 6; k++) {
        const a = (Math.PI / 180) * (60 * k - 90);
        p.push(`${x + s * 1.15 * Math.cos(a)},${y + s * 1.15 * Math.sin(a)}`);
      }
      return S("polygon", { points: p.join(" ") });
    }
    if (kind === "P") {
      const t = s * 0.42;
      return S("polygon", {
        points: `${x - t},${y - s} ${x + t},${y - s} ${x + t},${y - t} ${x + s},${y - t} ${x + s},${y + t} ${x + t},${y + t} ${x + t},${y + s} ${x - t},${y + s} ${x - t},${y + t} ${x - s},${y + t} ${x - s},${y - t} ${x - t},${y - t}`,
      });
    }
    if (kind === "X") {
      const t = s * 0.42;
      const d = s * 0.72;
      return S("polygon", {
        points: `${x - d},${y - d - t} ${x},${y - t * 1.4} ${x + d},${y - d - t} ${x + d + t},${y - d} ${x + t * 1.4},${y} ${x + d + t},${y + d} ${x + d},${y + d + t} ${x},${y + t * 1.4} ${x - d},${y + d + t} ${x - d - t},${y + d} ${x - t * 1.4},${y} ${x - d - t},${y - d}`,
      });
    }
    return S("circle", { cx: x, cy: y, r: s });
  }

  function init(root) {
    if (root.dataset.ocrReady === "1") return;
    root.dataset.ocrReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/ocr_diff.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the data (${e.message}).` }));
      });

    function build(D) {
      const bench = D.benchmarks;
      const methods = D.methods;
      const bbs = D.backbones;
      const NB = bench.length;

      // Δ = noocr - full
      const delta = {};
      bbs.forEach((b) => {
        methods.forEach((m) => {
          const sc = b.scores[m.name];
          if (sc) delta[`${b.name}|${m.name}`] = sc.noocr.map((n, i) => n - sc.full[i]);
        });
      });
      const meanD = (b, m) => {
        const d = delta[`${b.name}|${m.name}`];
        return d ? d.reduce((a, v) => a + v, 0) / d.length : null;
      };

      const q05 = bbs[0];

      // y ranges, each panel its own, the right one including the dots
      const aVals = methods.flatMap((m) => delta[`${q05.name}|${m.name}`] || []);
      const bVals = [];
      bbs.forEach((b) =>
        methods.forEach((m) => {
          const d = delta[`${b.name}|${m.name}`];
          if (d) bVals.push(...d, meanD(b, m));
        })
      );
      const range = (vals, padFrac) => {
        const lo = Math.min(...vals, 0);
        const hi = Math.max(...vals, 0);
        const pad = (hi - lo) * padFrac;
        return { lo: lo - pad, hi: hi + pad };
      };
      const RA = range(aVals, 0.16);
      const RB = range(bVals, 0.12);
      const yA = (v) => PA.y + ((RA.hi - v) / (RA.hi - RA.lo)) * PA.h;
      const yB = (v) => PB.y + ((RB.hi - v) / (RB.hi - RB.lo)) * PB.h;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { step: reduced ? methods.length : 0, frac: 1, playing: !reduced, timer: null, raf: null };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Performance change when OCR training data is removed" });
      const gStatic = S("g", {});
      const gDyn = S("g", {});
      const gVals = S("g", {}); // drawn last: the script puts values at zorder 7, above the dots
      svg.appendChild(gStatic);
      svg.appendChild(gDyn);
      svg.appendChild(gVals);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      root.textContent = "";
      root.appendChild(
        el("div", { class: "chart" }, [
          el("div", { class: "chart-bar" }, [playBtn, el("span", { class: "chart-note" })]),
          svg,
        ])
      );
      const note = root.querySelector(".chart-note");

      /* ---------- static scaffold ---------- */
      function drawStatic() {
        gStatic.textContent = "";

        // panel B grey plate with white grid lines, as the paper
        gStatic.appendChild(S("rect", { class: "chart-plate", x: PB.x, y: PB.y, width: PB.w, height: PB.h }));

        [[PA, RA, yA, "\u0394 Performance", `Per-benchmark change on ${q05.name}`],
         [PB, RB, yB, "Mean \u0394 Performance", "Mean change across backbones"]].forEach(([P, Rg, yf, ylab, title], pi) => {
          const ticks = niceTicks(Rg.lo, Rg.hi, 5);
          ticks.forEach((t) => {
            gStatic.appendChild(
              S("line", { class: pi === 1 ? "chart-grid-white" : "chart-grid", x1: P.x, y1: yf(t), x2: P.x + P.w, y2: yf(t) })
            );
            gStatic.appendChild(S("text", { class: "chart-tick", x: P.x - 7, y: yf(t) + 4, "text-anchor": "end" }, String(t)));
          });
          gStatic.appendChild(S("line", { class: "chart-zero", x1: P.x, y1: yf(0), x2: P.x + P.w, y2: yf(0) }));
          gStatic.appendChild(S("text", { class: "chart-title", x: P.x + P.w / 2, y: P.y - 20, "text-anchor": "middle" }, title));
          gStatic.appendChild(
            S("text", { class: "chart-axis", x: P.x - 44, y: P.y + P.h / 2, "text-anchor": "middle", transform: `rotate(-90 ${P.x - 44} ${P.y + P.h / 2})` }, ylab)
          );
        });

        // x tick labels
        bench.forEach((b, i) => {
          const cx = PA.x + ((i + 0.5) / NB) * PA.w;
          gStatic.appendChild(S("text", { class: "chart-tick", x: cx, y: PA.y + PA.h + 20, "text-anchor": "middle" }, b));
        });
        bbs.forEach((b, i) => {
          const cx = PB.x + ((i + 0.5) / bbs.length) * PB.w;
          gStatic.appendChild(S("text", { class: "chart-tick", x: cx, y: PB.y + PB.h + 20, "text-anchor": "middle" }, b.name));
          if (i > 0) {
            const sx = PB.x + (i / bbs.length) * PB.w;
            gStatic.appendChild(S("line", { class: "chart-sep", x1: sx, y1: PB.y, x2: sx, y2: PB.y + PB.h }));
          }
        });

        /* Legends on a fixed column grid so nothing can run past the canvas:
         * integration under the left panel, benchmark dots under the right one
         * in two rows of four. */
        const LY = H - 78;
        gStatic.appendChild(S("text", { class: "chart-legend-title", x: PA.x, y: LY }, "Integration"));
        const colA = PA.w / 4;
        methods.forEach((m, i) => {
          const x = PA.x + i * colA;
          gStatic.appendChild(S("rect", { x, y: LY + 13, width: 17, height: 11, fill: light(m.color), stroke: m.color, "stroke-width": 2 }));
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 23, y: LY + 22 }, m.name));
        });

        gStatic.appendChild(S("text", { class: "chart-legend-title", x: PB.x, y: LY }, "Benchmark (dots)"));
        const colB = PB.w / 4;
        bench.forEach((b, i) => {
          const x = PB.x + (i % 4) * colB;
          const y = LY + 22 + Math.floor(i / 4) * 21;
          const g = dot(BMARK[b], x + 6, y - 4, 5);
          g.setAttribute("class", "chart-legend-dot");
          gStatic.appendChild(g);
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 16, y }, b));
        });
      }

      function niceTicks(lo, hi, want) {
        const span = hi - lo;
        const raw = span / want;
        const mag = Math.pow(10, Math.floor(Math.log10(raw)));
        const step = [1, 2, 2.5, 5, 10].map((s) => s * mag).find((s) => s >= raw) || mag * 10;
        const out = [];
        for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 100) / 100);
        return out;
      }

      /* ---------- animated layer ---------- */
      /* A value on a white pill, as the script's bbox(fc="white", alpha≈0.9). */
      function valueLabel(x, y, v, nd) {
        const t = vtxt(v, nd);
        const w = t.length * 7.1 + 7;
        gVals.appendChild(S("rect", { class: "chart-value-bg", x: x - w / 2, y: y - 9, width: w, height: 15, rx: 3 }));
        gVals.appendChild(S("text", { class: "chart-value", x, y: y + 2.5, "text-anchor": "middle", fill: vcol(v, nd) }, t));
      }

      function draw() {
        gDyn.textContent = "";
        gVals.textContent = "";
        const cur = state.step;
        const done = cur >= methods.length; // the final all-methods frame

        // panel A: 8 benchmark groups, one bar per method
        const wA = (PA.w / NB) * 0.84 / methods.length;
        methods.forEach((m, j) => {
          if (j > cur) return;
          const f = j === cur && !done ? state.frac : 1;
          const op = done || j === cur ? 1 : FADE;
          const d = delta[`${q05.name}|${m.name}`];
          if (!d) return;
          d.forEach((v, i) => {
            const cx = PA.x + ((i + 0.5) / NB) * PA.w + (j - (methods.length - 1) / 2) * wA;
            const vv = v * f;
            gDyn.appendChild(
              S("rect", {
                class: "chart-bar-rect",
                x: cx - (wA * 0.88) / 2,
                y: Math.min(yA(0), yA(vv)),
                width: wA * 0.88,
                height: Math.abs(yA(vv) - yA(0)),
                fill: light(m.color),
                stroke: m.color,
                opacity: op,
              })
            );
          });
          if (j === cur && f === 1 && !done) {
            d.forEach((v, i) => {
              const cx = PA.x + ((i + 0.5) / NB) * PA.w + (j - (methods.length - 1) / 2) * wA;
              valueLabel(cx, yA(v) + (v >= 0 ? -8 : 17), v, 1);
            });
          }
        });

        // panel B: one group per backbone, bars for the methods present, dots per benchmark
        bbs.forEach((b, bi) => {
          const pres = methods.filter((m) => b.scores[m.name]);
          const wB = (PB.w / bbs.length) * 0.84 / pres.length;
          pres.forEach((m) => {
            const j = methods.indexOf(m);
            if (j > cur) return;
            const f = j === cur && !done ? state.frac : 1;
            const op = done || j === cur ? 1 : FADE;
            const mv = meanD(b, m);
            const cx = PB.x + ((bi + 0.5) / bbs.length) * PB.w + (pres.indexOf(m) - (pres.length - 1) / 2) * wB;
            gDyn.appendChild(
              S("rect", {
                class: "chart-bar-rect",
                x: cx - (wB * 0.6) / 2,
                y: Math.min(yB(0), yB(mv * f)),
                width: wB * 0.6,
                height: Math.abs(yB(mv * f) - yB(0)),
                fill: light(m.color),
                stroke: m.color,
                opacity: op,
              })
            );
            delta[`${b.name}|${m.name}`].forEach((v, t) => {
              const g = dot(BMARK[bench[t]], cx + jitter(`${b.name}|${m.name}`, t, wB), yB(v * f), 4.4);
              g.setAttribute("fill", m.color);
              g.setAttribute("class", "chart-dot");
              g.setAttribute("opacity", 0.95 * op);
              gDyn.appendChild(g);
            });
            if (j === cur && f === 1 && !done) {
              valueLabel(cx, yB(mv) + (mv >= 0 ? -9 : 18), mv, 2);
            }
          });
        });

        note.textContent = done ? "all integration styles" : `${methods[cur].name}, ${vtxtSummary(cur)}`;
      }

      function vtxtSummary(cur) {
        const mv = meanD(q05, methods[cur]);
        return mv === null ? "" : `mean ${vtxt(mv, 2)} on ${q05.name}`;
      }

      /* ---------- timing ---------- */
      function grow(then) {
        const t0 = performance.now();
        cancelAnimationFrame(state.raf);
        const step = (now) => {
          state.frac = Math.min(1, (now - t0) / GROW_MS);
          draw();
          if (state.frac < 1) state.raf = requestAnimationFrame(step);
          else then();
        };
        state.raf = requestAnimationFrame(step);
      }

      function advance() {
        if (!state.playing) return;
        state.step = (state.step + 1) % (methods.length + 1);
        state.frac = state.step >= methods.length ? 1 : 0;
        if (state.step >= methods.length) {
          draw();
          state.timer = setTimeout(advance, LAST_MS);
        } else {
          grow(() => {
            state.timer = setTimeout(advance, HOLD_MS);
          });
        }
      }

      function setPlaying(on) {
        state.playing = on;
        playBtn.textContent = on ? "Pause" : "Play";
        playBtn.setAttribute("aria-pressed", String(on));
        clearTimeout(state.timer);
        cancelAnimationFrame(state.raf);
        if (on) advance();
      }

      if ("IntersectionObserver" in window) {
        new IntersectionObserver(
          (e) => {
            if (!e[0].isIntersecting) {
              clearTimeout(state.timer);
              cancelAnimationFrame(state.raf);
            } else if (state.playing) advance();
          },
          { threshold: 0.1 }
        ).observe(root);
      }

      drawStatic();
      state.frac = 1;
      draw();
      playBtn.textContent = state.playing ? "Pause" : "Play";
      playBtn.setAttribute("aria-pressed", String(state.playing));
      if (state.playing) state.timer = setTimeout(advance, HOLD_MS);
    }
  }

  function boot() {
    document.querySelectorAll("[data-ocr-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/*
 * Frequency-window filtering figure, drawn from data/freq_filter.json.
 *
 * Replaces freq_filter_by_paradigm.gif, so it follows the "paradigm" variant of
 * project_page/scripts/make_freq_filter_gif.py:
 *   models ordered IN-CT, LW-AT, LW-GC then by backbone, dashed separators between
 *   the paradigm blocks
 *   a layer strip on top, one row per backbone at normalised depth so the quarters
 *   line up, the current window coloured and the rest #E3E3E3, the layer range
 *   printed on the right in the window colour
 *   two panels below sharing one y range, every mean +/- std plus 20 % of the span
 *   four bars per model, faces lightened 62 %, +/- std error bars
 *   one window at a time, grow ~0.42 s then hold 1.6 s, earlier windows at 35 %
 *   the value of the window just added, +/- 2 dp, green for a gain and red for a
 *   drop, centred over the model past its error bar
 *   a final frame of 3.5 s with all four windows and no values
 * Controls: a window slider, and play / pause.
 */
(() => {
  "use strict";

  // the matplotlib figure is 19.5 x 8.4 in; the gridspec below is worked out from it
  const W = 1300;
  const H = 560;
  const STRIP_X = 260;
  const STRIP_W = 858;
  const STRIP_TOP = 56;
  const STRIP_H = 97;
  const PX = [78, 717];
  const PW = 570;
  const PY = 213;
  const PH = 252;

  const GROW_MS = 420;
  const HOLD_MS = 1600;
  const LAST_MS = 3500;
  const FADE = 0.35;
  const GAIN_C = "#3DA81E";
  const LOSS_C = "#E01B1B";
  const ZERO_C = "#666666";
  const IDLE = "#E3E3E3";
  const PARADIGM_ORDER = ["IN-CT", "LW-AT", "LW-GC"];
  const BACKBONE_ORDER = ["Qwen 0.5B", "Qwen 3B", "Qwen 7B"];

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
  function light(col, k = 0.62) {
    const h = col.replace("#", "");
    const p = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return "#" + p.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0")).join("");
  }
  function windowLayers(n, q) {
    const quarter = Math.floor(n / 4);
    const hi = q < 3 ? (q + 1) * quarter : n;
    return [q * quarter, hi - 1];
  }
  function niceTicks(lo, hi, want) {
    const raw = (hi - lo) / want;
    const mag = Math.pow(10, Math.floor(Math.log10(raw)));
    const step = [1, 2, 2.5, 5, 10].map((v) => v * mag).find((v) => v >= raw) || mag * 10;
    const out = [];
    for (let v = Math.ceil(lo / step) * step; v <= hi + 1e-9; v += step) out.push(Math.round(v * 1000) / 1000);
    return out;
  }

  function init(root) {
    if (root.dataset.freqReady === "1") return;
    root.dataset.freqReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/freq_filter.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the filtering data (${e.message}).` }));
      });

    function build(D) {
      const wins = D.windows;
      const NW = wins.length;
      const groups = D.groups;
      const models = D.models.slice().sort((a, b) =>
        PARADIGM_ORDER.indexOf(a.arch) - PARADIGM_ORDER.indexOf(b.arch) ||
        BACKBONE_ORDER.indexOf(a.backbone) - BACKBONE_ORDER.indexOf(b.backbone));
      const NM = models.length;

      // one y range for both panels: every mean +/- std, then 20 % of the span
      let pmin = Infinity, pmax = -Infinity;
      models.forEach((m) => groups.forEach((g) => wins.forEach((w) => {
        const mu = m.mean[g][w.key], sd = m.std[g][w.key];
        pmin = Math.min(pmin, mu - sd); pmax = Math.max(pmax, mu + sd);
      })));
      const span = Math.max(pmax - pmin, 1.0);
      const ylo = pmin - 0.2 * span;
      const yhi = pmax + 0.2 * span;

      const bwData = 0.84 / NW;
      const cellW = PW / NM;                                  // xlim is -0.5 .. NM-0.5
      const sxp = (pi, v) => PX[pi] + ((v + 0.5) / NM) * PW;
      const sy = (v) => PY + ((yhi - v) / (yhi - ylo)) * PH;
      const BW = bwData * 0.6 * cellW;

      // dashed separators between the paradigm blocks
      const seps = [];
      for (let i = 1; i < NM; i++) if (models[i].arch !== models[i - 1].arch) seps.push(i);

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { w: reduced ? NW : 0, playing: !reduced, timer: null, raf: 0, t0: 0 };
      // w in 0..NW-1 animates that window, w === NW is the final all-windows frame

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Change in performance when each quarter of the LLM layers has its image tokens low-pass filtered" });
      const gStatic = S("g", {});
      const gDyn = S("g", {});
      svg.appendChild(gStatic);
      svg.appendChild(gDyn);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      const wLabel = el("span", { class: "chart-note" });
      const slider = el("input", {
        type: "range", class: "lens-range chart-range", min: "0", max: String(NW), step: "1",
        value: String(state.w), "aria-label": "Filtered window",
        oninput: (e) => { setPlaying(false); state.w = Number(e.target.value); frame(1); },
      });

      root.textContent = "";
      root.appendChild(
        el("div", { class: "chart" }, [
          el("div", { class: "chart-bar" }, [playBtn, wLabel]),
          el("div", { class: "chart-slider" }, [slider]),
          svg,
        ])
      );

      /* ---- static chrome ---- */
      (function drawStatic() {
        groups.forEach((g, pi) => {
          gStatic.appendChild(S("rect", { class: "chart-frame", x: PX[pi], y: PY, width: PW, height: PH }));
          niceTicks(ylo, yhi, 5).forEach((t) => {
            gStatic.appendChild(S("line", { class: "chart-grid", x1: PX[pi], y1: sy(t), x2: PX[pi] + PW, y2: sy(t), opacity: 0.3 }));
            gStatic.appendChild(S("text", { class: "chart-tick", x: PX[pi] - 7, y: sy(t) + 5, "text-anchor": "end" }, t.toFixed(1)));
          });
          gStatic.appendChild(S("line", { x1: PX[pi], y1: sy(0), x2: PX[pi] + PW, y2: sy(0), stroke: "#555555", "stroke-width": 1 }));
          gStatic.appendChild(S("text", { class: "chart-title-lg", x: PX[pi] + PW / 2, y: PY - 12, "text-anchor": "middle" }, g));
          seps.forEach((i) => {
            gStatic.appendChild(S("line", { class: "chart-sep", x1: sxp(pi, i - 0.5), y1: PY, x2: sxp(pi, i - 0.5), y2: PY + PH }));
          });
          models.forEach((m, k) => {
            const x = sxp(pi, k);
            gStatic.appendChild(S("text", { class: "chart-tick", x, y: PY + PH + 18, "text-anchor": "middle" }, m.arch));
            gStatic.appendChild(S("text", { class: "chart-tick", x, y: PY + PH + 34, "text-anchor": "middle" }, m.backbone.replace("Qwen ", "")));
          });
          if (pi === 0) {
            const cy = PY + PH / 2;
            gStatic.appendChild(S("text", { class: "chart-axis", x: PX[0] - 52, y: cy, "text-anchor": "middle", transform: `rotate(-90 ${PX[0] - 52} ${cy})` }, "\u0394 Performance"));
          }
        });

        // the four windows as thick line swatches, bottom centre
        const labels = wins.map((w) => w.name);
        const widths = labels.map((l) => 30 + l.length * 8 + 30);
        let x = W / 2 - widths.reduce((a, b) => a + b, 0) / 2;
        wins.forEach((w, i) => {
          gStatic.appendChild(S("line", { x1: x, y1: H - 13, x2: x + 24, y2: H - 13, stroke: w.color, "stroke-width": 9 }));
          gStatic.appendChild(S("text", { class: "chart-legend-lg", x: x + 30, y: H - 8 }, w.name));
          x += widths[i];
        });
      })();

      /* ---- the layer strip, redrawn per frame ---- */
      const UNIT = STRIP_H / (BACKBONE_ORDER.length + 0.8);   // the script's ylim is 0 .. nrows + 0.8
      const stripY = (v) => STRIP_TOP + STRIP_H - v * UNIT;

      function drawStrip(parent, cur) {
        BACKBONE_ORDER.forEach((b, r) => {
          const n = D.n_layers[b];
          const y = BACKBONE_ORDER.length - 1 - r;
          const [a, z] = cur < NW ? windowLayers(n, cur) : [-1, -2];
          const cw = STRIP_W / n;
          for (let l = 0; l < n; l++) {
            const q = Math.min(3, Math.floor(l / Math.floor(n / 4)));
            const fc = l >= a && l <= z ? wins[cur].color : cur === NW ? light(wins[q].color, 0.35) : IDLE;
            parent.appendChild(S("rect", { x: STRIP_X + l * cw, y: stripY(y + 0.88), width: cw * 0.86, height: 0.76 * UNIT, fill: fc }));
          }
          parent.appendChild(S("text", { class: "chart-strip", x: STRIP_X - 8, y: stripY(y + 0.5) + 5, "text-anchor": "end" }, `${b}  (${n} layers)`));
          if (cur < NW) {
            parent.appendChild(S("text", { class: "chart-strip", x: STRIP_X + STRIP_W + 8, y: stripY(y + 0.5) + 5, fill: wins[cur].color, "font-weight": "700" }, `layers ${a} to ${z}`));
          }
        });
        for (let q = 1; q < 4; q++) {
          parent.appendChild(S("line", { class: "chart-sep", x1: STRIP_X + (q / 4) * STRIP_W, y1: STRIP_TOP, x2: STRIP_X + (q / 4) * STRIP_W, y2: STRIP_TOP + STRIP_H }));
        }
        wins.forEach((w, q) => {
          const on = cur === NW || q === cur;
          parent.appendChild(S("text", {
            class: "chart-strip-head", x: STRIP_X + ((q + 0.5) / 4) * STRIP_W, y: stripY(BACKBONE_ORDER.length + 0.12),
            "text-anchor": "middle", fill: on ? w.color : "#B5B5B5", "font-weight": q === cur ? "700" : "400",
          }, w.name));
        });
        const head = cur < NW ? `Filtered window: ${wins[cur].name}  (one quarter of the LLM layers)` : "All four filtered windows";
        parent.appendChild(S("text", { class: "chart-head", x: W / 2, y: 31, "text-anchor": "middle", fill: cur < NW ? wins[cur].color : "currentColor" }, head));
      }

      /* ---- per frame; p is the grow fraction of the current window ---- */
      function frame(p) {
        gDyn.textContent = "";
        const cur = state.w;
        const final = cur >= NW;
        drawStrip(gDyn, cur);

        groups.forEach((g, pi) => {
          models.forEach((m, k) => {
            wins.forEach((w, j) => {
              if (!final && j > cur) return;                 // later windows not drawn yet
              const f = !final && j === cur ? p : 1;
              const op = final || j === cur ? 1 : FADE;
              const mu = m.mean[g][w.key] * f;
              const sd = m.std[g][w.key] * f;
              const x = sxp(pi, k + (j - (NW - 1) / 2) * bwData);
              const y0 = sy(0), y1 = sy(mu);
              gDyn.appendChild(S("rect", {
                x: x - BW / 2, y: Math.min(y0, y1), width: BW, height: Math.max(0.5, Math.abs(y1 - y0)),
                fill: light(w.color), stroke: w.color, "stroke-width": 1.5, opacity: op,
              }));
              if (f > 0) {
                const o = 0.95 * op;
                gDyn.appendChild(S("line", { x1: x, y1: sy(mu - sd), x2: x, y2: sy(mu + sd), stroke: w.color, "stroke-width": 1.4, opacity: o }));
                [mu - sd, mu + sd].forEach((v) => {
                  gDyn.appendChild(S("line", { x1: x - 3, y1: sy(v), x2: x + 3, y2: sy(v), stroke: w.color, "stroke-width": 1.4, opacity: o }));
                });
              }
            });

            // only the window just added prints a value, centred over the model past its error bar
            if (!final && p >= 1) {
              const w = wins[cur];
              const mu = m.mean[g][w.key], sd = m.std[g][w.key];
              const up = mu >= 0;
              const tip = up ? mu + sd : mu - sd;
              const ty = sy(tip + (up ? 0.03 : -0.03) * span) + (up ? -1 : 11);
              const c = Math.abs(mu) < 0.005 ? ZERO_C : mu > 0 ? GAIN_C : LOSS_C;
              const t = (mu >= 0 ? "+" : "\u2212") + Math.abs(mu).toFixed(2);
              const cx = sxp(pi, k);
              gDyn.appendChild(S("rect", { class: "chart-value-bg", x: cx - t.length * 3.9 - 3, y: ty - 11, width: t.length * 7.8 + 6, height: 15, rx: 3 }));
              gDyn.appendChild(S("text", { class: "chart-value", x: cx, y: ty, "text-anchor": "middle", fill: c, "font-weight": "700" }, t));
            }
          });
        });

        slider.value = String(cur);
        wLabel.textContent = final ? "all four windows" : `${wins[cur].name} layers filtered`;
      }

      /* ---- timing ---- */
      function run() {
        if (!state.playing) return;
        if (state.w >= NW) {
          frame(1);
          state.timer = setTimeout(() => { state.w = 0; run(); }, LAST_MS);
          return;
        }
        state.t0 = performance.now();
        const step = (now) => {
          if (!state.playing) return;
          const p = Math.min(1, (now - state.t0) / GROW_MS);
          frame(p);
          if (p < 1) state.raf = requestAnimationFrame(step);
          else state.timer = setTimeout(() => { state.w += 1; run(); }, HOLD_MS);
        };
        state.raf = requestAnimationFrame(step);
      }
      function stop() { clearTimeout(state.timer); cancelAnimationFrame(state.raf); }
      function setPlaying(on) {
        state.playing = on;
        playBtn.textContent = on ? "Pause" : "Play";
        playBtn.setAttribute("aria-pressed", String(on));
        stop();
        if (on) run();
      }
      if ("IntersectionObserver" in window) {
        new IntersectionObserver((e) => {
          if (!e[0].isIntersecting) stop();
          else if (state.playing) run();
        }, { threshold: 0.1 }).observe(root);
      }

      frame(1);
      setPlaying(state.playing);
    }
  }

  function boot() {
    document.querySelectorAll("[data-freq-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

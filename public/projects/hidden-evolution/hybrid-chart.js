/*
 * Hybrid-integration figure, drawn from data/hybrid_scores.json.
 *
 * Replaces hybrid_bars.gif. Follows project_page/scripts/make_hybrid_bars_gif.py:
 *   20 benchmarks plus the average, a small gap and a dashed line before the average
 *   category bands behind the benchmarks (fill at 13 %), the category name above
 *   three models added in turn, IN-CT then LW-AT then the Hybrid, bars in the
 *   model's colour lightened 55 % with a full-strength edge
 *   the model just added prints its scores rotated, bold, in its own colour
 *   models not added yet are grey in the legend, the one being added is bold
 *   a final frame printing Hybrid - IN-CT above each benchmark, green for a gain,
 *   red for a drop, grey for no change
 *   grow ~0.5 s, hold 1.8 s, final frame 4 s
 * Control: play / pause.
 */
(() => {
  "use strict";

  // the matplotlib figure is 20 x 7.4 in with axes [0.055, 0.2, 0.935, 0.62]
  const W = 1400;
  const H = 518;
  const X0 = 77;
  const PW = 1309;
  const Y_BOT = 414;
  const PH = 321;
  const X_LO = -0.6;
  const X_SPAN = 21.8;      // -0.6 .. 21.2

  const GROW_MS = 480;
  const HOLD_MS = 1800;
  const LAST_MS = 4000;
  const GAIN_C = "#3DA81E";
  const LOSS_C = "#E01B1B";
  const ZERO_C = "#666666";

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
  function light(col, k = 0.55) {
    const h = col.replace("#", "");
    const p = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16));
    return "#" + p.map((v) => Math.round(v + (255 - v) * k).toString(16).padStart(2, "0")).join("");
  }

  function init(root) {
    if (root.dataset.hybridReady === "1") return;
    root.dataset.hybridReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/hybrid_scores.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the hybrid scores (${e.message}).` }));
      });

    function build(D) {
      const bench = D.benchmarks;
      const cats = D.categories;
      const models = D.models;
      const NM = models.length;
      const names = bench.concat(["Avg."]);
      const NB = names.length;

      // scores plus the mean over the 20 benchmarks
      const series = models.map((m) => {
        const mean = m.scores.reduce((a, b) => a + b, 0) / m.scores.length;
        return { name: m.name, color: m.color, v: m.scores.concat([mean]) };
      });
      const ymax = Math.max(...series.flatMap((s) => s.v));
      const yTop = ymax * 1.25;

      const xs = names.map((_, i) => (i === NB - 1 ? i + 0.6 : i));   // a gap before the average
      const bwData = 0.8 / NM;
      const sx = (v) => X0 + ((v - X_LO) / X_SPAN) * PW;
      const sy = (v) => Y_BOT - (v / yTop) * PH;
      const BW = (bwData * 0.88 * PW) / X_SPAN;

      const catOf = {};
      cats.forEach((c) => c.members.forEach((b) => (catOf[b] = c)));

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { cur: reduced ? NM : 0, playing: !reduced, timer: null, raf: 0, t0: 0 };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Scores for IN-CT, LW-AT and the hybrid of the two across 20 benchmarks" });
      const gStatic = S("g", {});
      const gDyn = S("g", {});
      svg.appendChild(gStatic);
      svg.appendChild(gDyn);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      const note = el("span", { class: "chart-note" });

      root.textContent = "";
      root.appendChild(el("div", { class: "chart" }, [el("div", { class: "chart-bar" }, [playBtn, note]), svg]));

      /* ---- static chrome ---- */
      (function drawStatic() {
        // the category bands sit behind everything, as the radar's sectors do
        cats.forEach((c) => {
          const idx = c.members.map((b) => bench.indexOf(b));
          const lo = Math.min(...idx) - 0.5;
          const hi = Math.max(...idx) + 0.5;
          gStatic.appendChild(S("rect", { x: sx(lo), y: sy(yTop), width: sx(hi) - sx(lo), height: Y_BOT - sy(yTop), fill: c.fill, opacity: 0.13 }));
          gStatic.appendChild(S("text", { class: "chart-cat", x: (sx(lo) + sx(hi)) / 2, y: sy(yTop) - 5, "text-anchor": "middle", fill: c.text }, c.name));
        });

        for (let t = 0; t <= yTop; t += 10) {
          gStatic.appendChild(S("line", { class: "chart-grid", x1: X0, y1: sy(t), x2: X0 + PW, y2: sy(t), opacity: 0.3 }));
          gStatic.appendChild(S("text", { class: "chart-tick", x: X0 - 8, y: sy(t) + 5, "text-anchor": "end" }, String(t)));
        }
        gStatic.appendChild(S("line", { x1: X0, y1: Y_BOT, x2: X0 + PW, y2: Y_BOT, stroke: "currentColor", "stroke-width": 1, opacity: 0.55 }));
        gStatic.appendChild(S("line", { x1: X0, y1: sy(yTop), x2: X0, y2: Y_BOT, stroke: "currentColor", "stroke-width": 1, opacity: 0.55 }));
        gStatic.appendChild(S("line", { class: "chart-sep", x1: sx((xs[NB - 2] + xs[NB - 1]) / 2), y1: sy(yTop), x2: sx((xs[NB - 2] + xs[NB - 1]) / 2), y2: Y_BOT }));

        names.forEach((n, i) => {
          const x = sx(xs[i]);
          const c = catOf[n] ? catOf[n].text : null;
          const t = S("text", {
            class: "chart-tick", x, y: Y_BOT + 10, "text-anchor": "end",
            transform: `rotate(-35 ${x} ${Y_BOT + 10})`,
            fill: c || "currentColor",
            "font-weight": n === "Avg." ? "600" : null,
          }, n);
          gStatic.appendChild(t);
        });
        const cy = (sy(yTop) + Y_BOT) / 2;
        gStatic.appendChild(S("text", { class: "chart-axis", x: X0 - 48, y: cy, "text-anchor": "middle", transform: `rotate(-90 ${X0 - 48} ${cy})` }, "Score"));
        gStatic.appendChild(S("text", { class: "chart-setup", x: X0, y: 22 }, D.setup));
      })();

      /* ---- per frame ---- */
      function frame(p) {
        gDyn.textContent = "";
        const cur = state.cur;
        const final = cur >= NM;

        series.forEach((s, j) => {
          if (!final && j > cur) return;
          const f = !final && j === cur ? p : 1;
          s.v.forEach((v, i) => {
            const x = sx(xs[i] + (j - (NM - 1) / 2) * bwData) - BW / 2;
            const h = (v * f) / yTop * PH;
            gDyn.appendChild(S("rect", { x, y: Y_BOT - h, width: BW, height: Math.max(0.5, h), fill: light(s.color), stroke: s.color, "stroke-width": 1.3 }));
          });
          // only the model just added prints its scores, rotated and bold
          if (!final && j === cur && f === 1) {
            s.v.forEach((v, i) => {
              const x = sx(xs[i] + (j - (NM - 1) / 2) * bwData);
              const y = sy(v) - 4;
              gDyn.appendChild(S("text", {
                class: "chart-value", x, y, "text-anchor": "start", "dominant-baseline": "central",
                transform: `rotate(-90 ${x} ${y})`, fill: s.color, "font-weight": "700",
              }, v.toFixed(1)));
            });
          }
        });

        if (final) {
          const base = series[0].v;
          const last = series[NM - 1].v;
          names.forEach((n, i) => {
            const d = last[i] - base[i];
            const top = Math.max(...series.map((s) => s.v[i]));
            const c = Math.abs(d) < 0.05 ? ZERO_C : d > 0 ? GAIN_C : LOSS_C;
            const t = (d >= 0 ? "+" : "\u2212") + Math.abs(d).toFixed(1);
            gDyn.appendChild(S("text", { class: "chart-delta", x: sx(xs[i]), y: sy(top) - 10, "text-anchor": "middle", fill: c }, t));
          });
          gDyn.appendChild(S("text", { class: "chart-delta-key", x: X0 + 4, y: sy(ymax * 1.2) }, "Hybrid \u2212 IN-CT"));
        }

        // legend on top: grey until the model is in, bold while it is being added
        const items = series.map((s, j) => ({ s, on: final || j <= cur, bold: !final && j === cur }));
        const widths = items.map((it) => 26 + it.s.name.length * 8.4 + 34);
        let x = W * 0.52 - widths.reduce((a, b) => a + b, 0) / 2;
        items.forEach((it) => {
          gDyn.appendChild(S("rect", {
            x, y: 26, width: 20, height: 14, rx: 2,
            fill: it.on ? light(it.s.color) : "#F0F0F0", stroke: it.on ? it.s.color : "#C8C8C8", "stroke-width": 1.3,
          }));
          gDyn.appendChild(S("text", {
            class: "chart-legend-lg", x: x + 26, y: 38,
            fill: it.on ? "currentColor" : "#B0B0B0", "font-weight": it.bold ? "700" : "400",
          }, it.s.name));
          x += 26 + it.s.name.length * 8.4 + 34;
        });

        note.textContent = final ? "all three, with Hybrid \u2212 IN-CT" : `adding ${series[cur].name}`;
      }

      /* ---- timing ---- */
      function run() {
        if (!state.playing) return;
        if (state.cur >= NM) {
          frame(1);
          state.timer = setTimeout(() => { state.cur = 0; run(); }, LAST_MS);
          return;
        }
        state.t0 = performance.now();
        const step = (now) => {
          if (!state.playing) return;
          const p = Math.min(1, (now - state.t0) / GROW_MS);
          frame(p);
          if (p < 1) state.raf = requestAnimationFrame(step);
          else state.timer = setTimeout(() => { state.cur += 1; run(); }, HOLD_MS);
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
    document.querySelectorAll("[data-hybrid-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

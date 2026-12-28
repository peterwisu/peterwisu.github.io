/*
 * Frequency analysis figure, drawn from data/fft_0p5b.json.
 *
 * Replaces fft_0p5b.gif. Follows project_page/scripts/make_fft_gif.py:
 *   one row of 4 panels: IN-CT, LW-AT, LW-GC (one line per task, markers every
 *   2nd layer) and "Mean across tasks" (one line per paradigm, markers every layer)
 *   each panel keeps its OWN y range, the full curves plus 5% padding, fixed
 *   lines drawn up to the current layer, current point marked with a white edge,
 *   dashed vertical rule at the current layer, values only on the mean panel
 *   (2 dp, pushed apart by 0.085 of the range when they collide)
 *   550 ms per layer, 1.5 s on layer 0, 3 s on the last
 * Controls: a layer slider, and play / pause.
 */
(() => {
  "use strict";

  const W = 1260;
  const H = 356;
  const PW = 250;
  const PH = 168;
  const PX = [70, 374, 678, 982];
  const PY = 52;
  const FRAME_MS = 550;
  const FIRST_MS = 1500;
  const LAST_MS = 3000;
  const RULE_C = "#9A9A9A";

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
    if (kind === "D") return S("polygon", { points: `${x},${y - s * 1.35} ${x + s * 1.1},${y} ${x},${y + s * 1.35} ${x - s * 1.1},${y}` });
    return S("circle", { cx: x, cy: y, r: s });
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
    if (root.dataset.fftReady === "1") return;
    root.dataset.fftReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/fft_0p5b.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the frequency data (${e.message}).` }));
      });

    function build(D) {
      const n = D.layers.length;
      const LAST = n - 1;

      // panel 0..2: one curve per task. panel 3: one curve per paradigm.
      const panels = D.models.map((m) => ({
        title: m.name,
        curves: D.tasks.map((t) => ({ y: m.curves[t.key], color: t.color, marker: t.marker, every: 2 })),
        lw: 1.9,
        ms: 5,
      }));
      panels.push({
        title: "Mean across tasks",
        curves: D.models.map((m) => ({ y: m.mean, color: m.color, marker: m.marker, every: 1 })),
        lw: 2.4,
        ms: 6,
        values: true,
      });

      // y range per panel: full curves plus 5%, fixed over the animation
      panels.forEach((p) => {
        const all = p.curves.flatMap((c) => c.y);
        const lo = Math.min(...all);
        const hi = Math.max(...all);
        const pad = 0.05 * (hi - lo);
        p.lo = lo - pad;
        p.hi = hi + pad;
      });

      const sx = (pi, i) => PX[pi] + ((i + 0.8) / (n - 1 + 1.6)) * PW;
      const sy = (p, v) => PY + ((p.hi - v) / (p.hi - p.lo)) * PH;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { l: reduced ? LAST : 0, playing: !reduced, timer: null };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Change in log amplitude across layers" });
      const gStatic = S("g", {});
      const gDyn = S("g", {});
      svg.appendChild(gStatic);
      svg.appendChild(gDyn);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      const lLabel = el("span", { class: "chart-note" });
      const slider = el("input", {
        type: "range",
        class: "lens-range chart-range",
        min: "0",
        max: String(LAST),
        step: "1",
        value: String(state.l),
        "aria-label": "LLM layer",
        oninput: (e) => {
          setPlaying(false);
          state.l = Number(e.target.value);
          draw();
        },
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
        const xticks = [0, 4, 8, 12, 16, 20, 23];
        panels.forEach((p, pi) => {
          gStatic.appendChild(S("rect", { class: "chart-frame", x: PX[pi], y: PY, width: PW, height: PH }));
          niceTicks(p.lo, p.hi, 4).forEach((t) => {
            gStatic.appendChild(S("line", { class: "chart-grid", x1: PX[pi], y1: sy(p, t), x2: PX[pi] + PW, y2: sy(p, t) }));
            gStatic.appendChild(S("text", { class: "chart-tick", x: PX[pi] - 6, y: sy(p, t) + 4, "text-anchor": "end" }, t.toFixed(1)));
          });
          xticks.forEach((t) => {
            gStatic.appendChild(S("text", { class: "chart-tick", x: sx(pi, t), y: PY + PH + 17, "text-anchor": "middle" }, String(t)));
          });
          gStatic.appendChild(S("text", { class: "chart-axis", x: PX[pi] + PW / 2, y: PY + PH + 36, "text-anchor": "middle" }, "Layer"));
        });
        gStatic.appendChild(
          S("text", { class: "chart-axis", x: PX[0] - 46, y: PY + PH / 2, "text-anchor": "middle", transform: `rotate(-90 ${PX[0] - 46} ${PY + PH / 2})` }, "\u0394 Log Amplitude")
        );

        // legends: tasks for the first three panels, integration for the mean panel
        const LY = H - 16;
        let x = PX[0];
        gStatic.appendChild(S("text", { class: "chart-legend-title", x, y: LY - 16 }, "Task"));
        D.tasks.forEach((t) => {
          gStatic.appendChild(S("line", { x1: x, y1: LY - 4, x2: x + 20, y2: LY - 4, stroke: t.color, "stroke-width": 2.4 }));
          const mk = mark(t.marker, x + 10, LY - 4, 4);
          mk.setAttribute("fill", t.color);
          gStatic.appendChild(mk);
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 26, y: LY }, t.label));
          x += 26 + t.label.length * 7.2 + 24;
        });
        x = PX[3];
        gStatic.appendChild(S("text", { class: "chart-legend-title", x, y: LY - 16 }, "Integration"));
        D.models.forEach((m) => {
          gStatic.appendChild(S("line", { x1: x, y1: LY - 4, x2: x + 20, y2: LY - 4, stroke: m.color, "stroke-width": 2.6 }));
          const mk = mark(m.marker, x + 10, LY - 4, 4);
          mk.setAttribute("fill", m.color);
          gStatic.appendChild(mk);
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 26, y: LY }, m.name));
          x += 26 + m.name.length * 7.2 + 20;
        });
      })();

      /* ---- animated layer ---- */
      function draw() {
        gDyn.textContent = "";
        const l = state.l;

        panels.forEach((p, pi) => {
          gDyn.appendChild(
            S("line", { class: "chart-rule", x1: sx(pi, l), y1: PY, x2: sx(pi, l), y2: PY + PH, stroke: RULE_C })
          );
          gDyn.appendChild(S("text", { class: "chart-title", x: PX[pi] + PW / 2, y: PY - 14, "text-anchor": "middle" }, `${p.title}  Layer ${l}`));

          p.curves.forEach((c) => {
            const pts = [];
            for (let i = 0; i <= l; i++) pts.push(`${sx(pi, i)},${sy(p, c.y[i])}`);
            if (pts.length > 1) {
              gDyn.appendChild(S("polyline", { class: "chart-line", points: pts.join(" "), stroke: c.color, "stroke-width": p.lw, fill: "none" }));
            }
            for (let i = 0; i <= l; i += c.every) {
              const mk = mark(c.marker, sx(pi, i), sy(p, c.y[i]), p.ms * 0.5);
              mk.setAttribute("fill", c.color);
              gDyn.appendChild(mk);
            }
            // the current point, with a white edge
            const cur = mark(c.marker, sx(pi, l), sy(p, c.y[l]), p.ms * 0.72);
            cur.setAttribute("fill", c.color);
            cur.setAttribute("class", "chart-dot");
            gDyn.appendChild(cur);
          });

          // only the mean panel prints values, pushed apart when they collide
          if (p.values) {
            const sep = 0.085 * (p.hi - p.lo);
            const sorted = p.curves.map((c) => ({ v: c.y[l], color: c.color })).sort((a, b) => a.v - b.v);
            const pos = [];
            sorted.forEach((d, i) => pos.push(i === 0 ? d.v : Math.max(d.v, pos[i - 1] + sep)));
            sorted.forEach((d, i) => {
              const tx = sx(pi, l) + 6;
              const ty = sy(p, pos[i]);
              const t = d.v.toFixed(2);
              const w = t.length * 7 + 7;
              gDyn.appendChild(S("rect", { class: "chart-value-bg", x: tx - 2, y: ty - 8, width: w, height: 15, rx: 3 }));
              gDyn.appendChild(S("text", { class: "chart-value", x: tx + 2, y: ty + 3.5, fill: d.color }, t));
            });
          }
        });

        slider.value = String(l);
        lLabel.textContent = `layer ${l} of ${n}`;
      }

      /* ---- timing ---- */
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
        new IntersectionObserver(
          (e) => {
            if (!e[0].isIntersecting) clearTimeout(state.timer);
            else if (state.playing) tick();
          },
          { threshold: 0.1 }
        ).observe(root);
      }

      draw();
      setPlaying(state.playing);
    }
  }

  function boot() {
    document.querySelectorAll("[data-fft-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

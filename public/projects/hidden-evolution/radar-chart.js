/*
 * Interactive benchmark radar, drawn from data/radar_scores.json.
 *
 * Replaces radar.gif. Same geometry and normalisation as the paper figure
 * (project_page/scripts/make_radar_gif.py), but the setup can be chosen instead
 * of waited for, series can be switched off, and hovering an axis reads out
 * every method's score on that benchmark.
 *
 * Normalisation is per setup, as the paper does it:
 *   r = r_inner + (v - lo) / (hi - lo) * (r_outer - r_inner)
 * with lo / hi the min and max over ALL scores of that setup. So compare shapes
 * within a frame, never radii across setups.
 */
(() => {
  "use strict";

  const VBW = 640;           // viewBox, wider than tall to fit the side labels
  const VBH = 600;
  const CX = 320;
  const CY = 296;
  const R = 182;             // pixel radius of r_norm = 1
  const LABEL_R = R + 20;
  const HOLD_MS = 2600;      // paper timing
  const MOVE_MS = 600;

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

  const svgEl = (tag, props) => {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in props || {}) if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
    return n;
  };

  const pt = (angleDeg, r) => {
    const a = (angleDeg * Math.PI) / 180;
    return [CX + r * Math.cos(a), CY + r * Math.sin(a)];
  };

  // Cosine easing, as in the GIF script.
  const ease = (t) => 0.5 - 0.5 * Math.cos(Math.PI * Math.min(1, Math.max(0, t)));

  /* Marker glyphs matching the paper's matplotlib markers. */
  function marker(kind, x, y, s) {
    if (kind === "o") return svgEl("circle", { cx: x, cy: y, r: s });
    if (kind === "s") return svgEl("rect", { x: x - s, y: y - s, width: s * 2, height: s * 2 });
    if (kind === "^") return svgEl("polygon", { points: `${x},${y - s * 1.2} ${x - s * 1.1},${y + s * 0.85} ${x + s * 1.1},${y + s * 0.85}` });
    if (kind === "D") return svgEl("polygon", { points: `${x},${y - s * 1.3} ${x + s * 1.1},${y} ${x},${y + s * 1.3} ${x - s * 1.1},${y}` });
    return svgEl("circle", { cx: x, cy: y, r: s });
  }

  function init(root) {
    if (root.dataset.radarReady === "1") return;
    root.dataset.radarReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/radar_scores.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading benchmark data..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the radar data (${e.message}).` }));
      });

    function build(D) {
      const N = D.benchmarks.length;
      const STEP = 360 / N;
      const ANG = D.benchmarks.map((_, i) => -90 + i * STEP);
      const { r_inner: RI, r_outer: RO } = D.normalisation;
      const catOf = {};
      D.categories.forEach((c) => c.members.forEach((m) => (catOf[m] = c)));
      const methodByName = {};
      D.methods.forEach((m) => (methodByName[m.name] = m));

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

      const state = {
        setup: 0,
        playing: !reduced,
        hidden: new Set(),
        hover: null, // benchmark index
        timer: null,
        raf: null,
        shown: {}, // method name -> array of current r_norm, for interpolation
      };

      /* ---- normalised radii for one setup ---- */
      function radii(setupIdx) {
        const s = D.setups[setupIdx];
        const all = [];
        for (const k in s.scores) all.push(...s.scores[k]);
        const lo = Math.min(...all);
        const hi = Math.max(...all);
        const span = hi - lo || 1;
        const out = {};
        D.methods.forEach((m) => {
          const sc = s.scores[m.name];
          out[m.name] = sc ? sc.map((v) => RI + ((v - lo) / span) * (RO - RI)) : null;
        });
        return out;
      }

      /* ---- static scaffold ---- */
      const svg = svgEl("svg", {
        class: "radar-svg",
        viewBox: `0 0 ${VBW} ${VBH}`,
        role: "img",
        "aria-label": "Benchmark radar comparing integration styles",
      });
      const gSectors = svgEl("g", {});
      const gGrid = svgEl("g", { class: "radar-grid" });
      const gHover = svgEl("g", {});
      const gLabels = svgEl("g", {});
      const gSeries = svgEl("g", {});
      const gValues = svgEl("g", {});
      const gHit = svgEl("g", {});
      [gSectors, gGrid, gHover, gLabels, gSeries, gValues, gHit].forEach((g) => svg.appendChild(g));

      // category wedges
      D.categories.forEach((c) => {
        const idx = c.members.map((m) => D.benchmarks.indexOf(m)).filter((i) => i >= 0).sort((a, b) => a - b);
        if (!idx.length) return;
        const a0 = ANG[idx[0]] - STEP / 2;
        const a1 = ANG[idx[idx.length - 1]] + STEP / 2;
        const [x0, y0] = pt(a0, R);
        const [x1, y1] = pt(a1, R);
        const large = a1 - a0 > 180 ? 1 : 0;
        gSectors.appendChild(
          svgEl("path", {
            d: `M ${CX} ${CY} L ${x0} ${y0} A ${R} ${R} 0 ${large} 1 ${x1} ${y1} Z`,
            fill: c.fill,
            "fill-opacity": 0.16,
          })
        );
      });

      // Rings at 0.25 / 0.5 / 0.75 plus the outer spine at 1.0, and one spoke
      // per axis out to the full radius: ax.set_yticks([.25,.5,.75]) in the script.
      [0.25, 0.5, 0.75, 1.0].forEach((rn) => {
        gGrid.appendChild(svgEl("circle", { cx: CX, cy: CY, r: rn * R, fill: "none" }));
      });
      ANG.forEach((a) => {
        const [x, y] = pt(a, R);
        gGrid.appendChild(svgEl("line", { x1: CX, y1: CY, x2: x, y2: y }));
      });

      // axis labels, coloured by category (darker tone on light, brighter on dark)
      D.benchmarks.forEach((b, i) => {
        const c = catOf[b];
        const [x, y] = pt(ANG[i], LABEL_R);
        const cos = Math.cos((ANG[i] * Math.PI) / 180);
        const sin = Math.sin((ANG[i] * Math.PI) / 180);
        const t = svgEl("text", {
          class: "radar-axis-label",
          x,
          y: y + sin * 4,
          "text-anchor": cos > 0.15 ? "start" : cos < -0.15 ? "end" : "middle",
          style: `--cat-l:${c ? c.text : "#555"};--cat-d:${c ? c.fill : "#aaa"}`,
        });
        t.textContent = b;
        gLabels.appendChild(t);

        // invisible hover wedge for the readout
        const a0 = ANG[i] - STEP / 2;
        const a1 = ANG[i] + STEP / 2;
        const [hx0, hy0] = pt(a0, R);
        const [hx1, hy1] = pt(a1, R);
        const hit = svgEl("path", {
          class: "radar-hit",
          d: `M ${CX} ${CY} L ${hx0} ${hy0} A ${R} ${R} 0 0 1 ${hx1} ${hy1} Z`,
        });
        hit.addEventListener("mouseenter", () => {
          state.hover = i;
          drawHover();
        });
        hit.addEventListener("mouseleave", () => {
          state.hover = null;
          drawHover();
        });
        gHit.appendChild(hit);
      });

      /* ---- controls ---- */
      const setupList = el("div", { class: "radar-setups", role: "group", "aria-label": "Model setup" }, []);
      D.setups.forEach((s, i) => {
        const b = el("button", { type: "button", class: "radar-setup", text: s.name, onclick: () => pick(i) });
        b.dataset.i = String(i);
        setupList.appendChild(b);
      });

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });

      const legend = el("div", { class: "radar-legend" }, []);
      D.methods.forEach((m) => {
        const b = el("button", { type: "button", class: "radar-key", onclick: () => toggle(m.name) }, [
          el("span", { class: "radar-swatch", style: `background:${m.color}` }),
          el("span", { text: m.name }),
        ]);
        b.dataset.m = m.name;
        legend.appendChild(b);
      });

      const catLegend = el("div", { class: "radar-cats" }, []);
      D.categories.forEach((c) => {
        catLegend.appendChild(
          el("span", { class: "radar-cat" }, [
            el("span", { class: "radar-swatch", style: `background:${c.fill}` }),
            el("span", { text: c.name }),
          ])
        );
      });

      const readout = el("div", { class: "radar-readout" });

      root.textContent = "";
      root.appendChild(
        el("div", { class: "radar" }, [
          el("div", { class: "radar-side" }, [
            el("div", { class: "lens-field-label", text: "Model setup" }),
            setupList,
            playBtn,
          ]),
          el("div", { class: "radar-stage" }, [svg, readout]),
          el("div", { class: "radar-side" }, [
            el("div", { class: "lens-field-label", text: "Integration" }),
            legend,
            el("div", { class: "lens-field-label", text: "Task category" }),
            catLegend,
          ]),
        ])
      );

      /* ---- drawing ---- */
      function drawSeries(rmap, showValues) {
        gSeries.textContent = "";
        gValues.textContent = "";

        // best method per benchmark, for the printed score
        const s = D.setups[state.setup];
        const best = D.benchmarks.map((_, i) => {
          let bn = null;
          let bv = -Infinity;
          for (const name in s.scores) {
            if (state.hidden.has(name)) continue;
            const v = s.scores[name][i];
            if (v > bv) {
              bv = v;
              bn = name;
            }
          }
          return bn ? { name: bn, v: bv } : null;
        });

        D.methods.forEach((m) => {
          const rs = rmap[m.name];
          if (!rs || state.hidden.has(m.name)) return;
          const pts = rs.map((rn, i) => pt(ANG[i], rn * R));
          gSeries.appendChild(
            svgEl("polygon", {
              class: "radar-area",
              points: pts.map((p) => p.join(",")).join(" "),
              stroke: m.color,
              fill: "none",
              "stroke-dasharray": m.ls === "--" ? "7 4" : null,
            })
          );
          pts.forEach(([x, y]) => {
            const mk = marker(m.marker, x, y, 4.2);
            mk.setAttribute("fill", m.color);
            mk.setAttribute("class", "radar-dot");
            gSeries.appendChild(mk);
          });
        });

        if (!showValues) return;
        best.forEach((b, i) => {
          if (!b) return;
          const m = methodByName[b.name];
          const rs = rmap[b.name];
          if (!rs) return;
          // the script puts it at min(r + 0.075, 0.95) in normalised radius
          const [x, y] = pt(ANG[i], Math.min(rs[i] + 0.075, 0.95) * R);
          const g = svgEl("g", { class: "radar-value" });
          const txt = svgEl("text", { x, y: y + 4.5, "text-anchor": "middle", fill: m.color });
          txt.textContent = b.v.toFixed(1);
          const w = String(b.v.toFixed(1)).length * 7.2 + 8;
          g.appendChild(svgEl("rect", { class: "radar-value-bg", x: x - w / 2, y: y - 8, width: w, height: 16, rx: 3 }));
          g.appendChild(txt);
          gValues.appendChild(g);
        });
      }

      function drawHover() {
        gHover.textContent = "";
        readout.textContent = "";
        if (state.hover === null) {
          readout.appendChild(el("span", { class: "radar-readout-hint", text: "Hover a benchmark to read every score." }));
          return;
        }
        const i = state.hover;
        // Reach out past the outer ring, stopping just short of the benchmark
        // label so the line points at the name it belongs to.
        const [x, y] = pt(ANG[i], LABEL_R - 7);
        gHover.appendChild(svgEl("line", { class: "radar-hover-line", x1: CX, y1: CY, x2: x, y2: y }));

        const s = D.setups[state.setup];
        readout.appendChild(el("strong", { text: D.benchmarks[i] }));
        D.methods.forEach((m) => {
          const sc = s.scores[m.name];
          if (!sc || state.hidden.has(m.name)) return;
          readout.appendChild(
            el("span", { class: "radar-readout-item" }, [
              el("span", { class: "radar-swatch", style: `background:${m.color}` }),
              el("span", { text: `${m.name} ${sc[i].toFixed(1)}` }),
            ])
          );
        });
      }

      function syncControls() {
        setupList.querySelectorAll(".radar-setup").forEach((b) => {
          b.setAttribute("aria-pressed", String(Number(b.dataset.i) === state.setup));
        });
        legend.querySelectorAll(".radar-key").forEach((b) => {
          const off = state.hidden.has(b.dataset.m);
          const avail = !!D.setups[state.setup].scores[b.dataset.m];
          b.setAttribute("aria-pressed", String(!off));
          b.classList.toggle("radar-key-absent", !avail);
          b.title = avail ? "" : `${b.dataset.m} was not run in this setup`;
        });
        playBtn.textContent = state.playing ? "Pause" : "Play";
        playBtn.setAttribute("aria-pressed", String(state.playing));
      }

      /* ---- transitions ---- */
      function renderTo(target, animate) {
        const from = state.shown;
        if (!animate) {
          state.shown = target;
          drawSeries(target, true);
          drawHover();
          return;
        }
        const t0 = performance.now();
        cancelAnimationFrame(state.raf);
        const step = (now) => {
          const t = ease((now - t0) / MOVE_MS);
          const mix = {};
          D.methods.forEach((m) => {
            const a = from[m.name];
            const b = target[m.name];
            if (!b) {
              mix[m.name] = null;
              return;
            }
            mix[m.name] = a ? b.map((v, i) => a[i] + (v - a[i]) * t) : b;
          });
          drawSeries(mix, false);
          if (t < 1) {
            state.raf = requestAnimationFrame(step);
          } else {
            state.shown = target;
            drawSeries(target, true);
            drawHover();
          }
        };
        state.raf = requestAnimationFrame(step);
      }

      function show(i, animate) {
        state.setup = i;
        syncControls();
        renderTo(radii(i), animate);
      }

      function schedule() {
        clearTimeout(state.timer);
        if (!state.playing) return;
        state.timer = setTimeout(() => {
          show((state.setup + 1) % D.setups.length, true);
          schedule();
        }, HOLD_MS);
      }

      function pick(i) {
        setPlaying(false);
        show(i, true);
      }

      function setPlaying(on) {
        state.playing = on;
        syncControls();
        if (on) schedule();
        else {
          clearTimeout(state.timer);
        }
      }

      function toggle(name) {
        if (state.hidden.has(name)) state.hidden.delete(name);
        else state.hidden.add(name);
        syncControls();
        drawSeries(state.shown, true);
        drawHover();
      }

      // Pause while the figure is off screen, so a background tab is not
      // animating a chart nobody is looking at.
      if ("IntersectionObserver" in window) {
        new IntersectionObserver(
          (entries) => {
            const vis = entries[0].isIntersecting;
            if (!vis) clearTimeout(state.timer);
            else if (state.playing) schedule();
          },
          { threshold: 0.1 }
        ).observe(root);
      }

      show(0, false);
      schedule();
    }
  }

  function boot() {
    document.querySelectorAll("[data-radar-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

/*
 * Modality gap figure, drawn from data/pca2d_0p5b.json.
 *
 * Replaces modality_gap_0p5b_1x4.gif. Follows
 * project_page/scripts/make_modality_gap_gif.py with its chosen settings,
 * LAYOUTS = ["row"] and Y_MODE = "panel":
 *   one row of 4 panels, the three PCA panels then the gap plot
 *   per pair a grey #C8C8C8 line from image to caption, then text points
 *   #3399FF, then image points #FF0000 on top with a thin white edge
 *   x shared by every panel and layer, [-lim, lim], lim = 1.05 * max |coord|
 *   y fitted to that panel at that layer, padded 15% of its extent
 *   a zoom inset in the lower left when the image cloud collapses
 *   gap panel: three lines up to the current layer, values at 2 dp pushed apart
 *   600 ms per layer, 1.5 s on layer 0, 2.5 s on the last
 * Controls: a layer slider, and play / pause.
 *
 * The data file is ~900 KB, so it is only fetched once the figure is near the
 * viewport.
 */
(() => {
  "use strict";

  const W = 1260;
  const H = 300;
  const PW = 250;
  const PH = 156;          // panels are ~1.6 : 1
  const PX = [70, 374, 678, 982];
  const PY = 54;
  const FRAME_MS = 600;
  const FIRST_MS = 1500;
  const LAST_MS = 2500;
  const PAIR_C = "#C8C8C8";
  const IMG_C = "#FF0000";
  const TXT_C = "#3399FF";
  const RULE_C = "#9A9A9A";
  const INSET_TRIGGER = 0.06;   // image cloud narrower than 6% of the x range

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
  const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;");

  function init(root) {
    if (root.dataset.gapReady === "1") return;
    root.dataset.gapReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/pca2d_0p5b.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading PCA data..." }));

    let started = false;
    const load = () => {
      if (started) return;
      started = true;
      fetch(src)
        .then((r) => r.json())
        .then(build)
        .catch((e) => {
          root.textContent = "";
          root.appendChild(el("p", { class: "lens-status", text: `Could not load the PCA data (${e.message}).` }));
        });
    };
    if ("IntersectionObserver" in window) {
      new IntersectionObserver((e, o) => {
        if (e[0].isIntersecting) {
          o.disconnect();
          load();
        }
      }, { rootMargin: "400px" }).observe(root);
    } else {
      load();
    }

    function build(D) {
      const models = D.models;
      const n = models[0].layers.length;
      const LAST = n - 1;
      const NP = models[0].n_pairs;

      // x range shared by every panel and layer, over both coordinates
      let lim = 0;
      models.forEach((m) => {
        for (let l = 0; l < n; l++) {
          for (let i = 0; i < NP; i++) {
            lim = Math.max(lim, Math.abs(m.img[l][i][0]), Math.abs(m.img[l][i][1]), Math.abs(m.txt[l][i][0]), Math.abs(m.txt[l][i][1]));
          }
        }
      });
      lim *= 1.05;

      // gap panel y range, shared
      const gaps = models.flatMap((m) => m.gap);
      const gLo = Math.min(...gaps);
      const gHi = Math.max(...gaps);
      const gPad = 0.08 * (gHi - gLo);

      const GAP_COL = { "IN-CT": "#9933FF", "LW-AT": "#FF0000", "LW-GC": "#00A040" };

      const sx = (pi, v) => PX[pi] + ((v + lim) / (2 * lim)) * PW;
      const gx = (i) => PX[3] + ((i + 0.6) / (n - 1 + 4.8)) * PW;  // room at the right for the values
      const gy = (v) => PY + ((gHi + gPad - v) / (gHi - gLo + 2 * gPad)) * PH;

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { l: reduced ? LAST : 0, playing: !reduced, timer: null };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Image and caption embeddings in a shared PCA subspace, and the modality gap across layers" });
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
        models.forEach((m, pi) => {
          gStatic.appendChild(S("rect", { class: "chart-frame", x: PX[pi], y: PY, width: PW, height: PH }));
          [-0.5, 0, 0.5].forEach((t) => {
            gStatic.appendChild(S("text", { class: "chart-tick", x: sx(pi, t), y: PY + PH + 16, "text-anchor": "middle" }, String(t)));
          });
          gStatic.appendChild(S("text", { class: "chart-axis", x: PX[pi] + PW / 2, y: PY + PH + 34, "text-anchor": "middle" }, "PC1"));
        });
        gStatic.appendChild(S("text", { class: "chart-axis", x: PX[0] - 30, y: PY + PH / 2, "text-anchor": "middle", transform: `rotate(-90 ${PX[0] - 30} ${PY + PH / 2})` }, "PC2"));

        // gap panel
        gStatic.appendChild(S("rect", { class: "chart-frame", x: PX[3], y: PY, width: PW, height: PH }));
        [0, 4, 8, 12, 16, 20, 23].forEach((t) => {
          gStatic.appendChild(S("text", { class: "chart-tick", x: gx(t), y: PY + PH + 16, "text-anchor": "middle" }, String(t)));
        });
        gStatic.appendChild(S("text", { class: "chart-axis", x: PX[3] + PW / 2, y: PY + PH + 34, "text-anchor": "middle" }, "Layer"));
        const gt = [gLo, (gLo + gHi) / 2, gHi].map((v) => Math.round(v * 10) / 10);
        [...new Set(gt)].forEach((t) => {
          gStatic.appendChild(S("line", { class: "chart-grid", x1: PX[3], y1: gy(t), x2: PX[3] + PW, y2: gy(t) }));
          gStatic.appendChild(S("text", { class: "chart-tick", x: PX[3] - 6, y: gy(t) + 4, "text-anchor": "end" }, t.toFixed(1)));
        });

        // legends
        const LY = H - 12;
        let x = PX[0];
        [[IMG_C, "Image", "dot"], [TXT_C, "Text", "dot"], [PAIR_C, "Image-Caption Pair", "line"]].forEach(([c, label, kind]) => {
          if (kind === "dot") gStatic.appendChild(S("circle", { cx: x + 5, cy: LY - 4, r: 3.4, fill: c, class: "gap-dot" }));
          else gStatic.appendChild(S("line", { x1: x, y1: LY - 4, x2: x + 16, y2: LY - 4, stroke: c, "stroke-width": 1.6 }));
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 22, y: LY }, label));
          x += 22 + label.length * 7 + 22;
        });
        x = PX[3];
        models.forEach((m) => {
          const c = GAP_COL[m.name] || "#888";
          gStatic.appendChild(S("line", { x1: x, y1: LY - 4, x2: x + 18, y2: LY - 4, stroke: c, "stroke-width": 2.4 }));
          gStatic.appendChild(S("text", { class: "chart-legend", x: x + 24, y: LY }, m.name));
          x += 24 + m.name.length * 7.2 + 18;
        });
      })();

      /* ---- per frame ---- */
      function draw() {
        const l = state.l;
        let out = "";

        models.forEach((m, pi) => {
          const img = m.img[l];
          const txt = m.txt[l];

          // y fitted to this panel at this layer, padded 15% of its extent
          let yLo = Infinity;
          let yHi = -Infinity;
          for (let i = 0; i < NP; i++) {
            yLo = Math.min(yLo, img[i][1], txt[i][1]);
            yHi = Math.max(yHi, img[i][1], txt[i][1]);
          }
          const yPad = 0.15 * (yHi - yLo || 1);
          yLo -= yPad;
          yHi += yPad;
          const sy = (v) => PY + ((yHi - v) / (yHi - yLo)) * PH;

          // pair lines as one path, then the two point clouds
          let d = "";
          for (let i = 0; i < NP; i++) {
            d += `M${sx(pi, img[i][0]).toFixed(1)},${sy(img[i][1]).toFixed(1)}L${sx(pi, txt[i][0]).toFixed(1)},${sy(txt[i][1]).toFixed(1)}`;
          }
          out += `<path d="${d}" stroke="${PAIR_C}" stroke-width="0.3" stroke-opacity="0.7" fill="none"/>`;
          for (let i = 0; i < NP; i++) {
            out += `<circle class="gap-dot" cx="${sx(pi, txt[i][0]).toFixed(1)}" cy="${sy(txt[i][1]).toFixed(1)}" r="2" fill="${TXT_C}"/>`;
          }
          for (let i = 0; i < NP; i++) {
            out += `<circle class="gap-dot" cx="${sx(pi, img[i][0]).toFixed(1)}" cy="${sy(img[i][1]).toFixed(1)}" r="2" fill="${IMG_C}"/>`;
          }

          out += `<text class="chart-title" x="${PX[pi] + PW / 2}" y="${PY - 14}" text-anchor="middle">${esc(m.name)}  Layer ${l}  (gap ${m.gap[l].toFixed(2)})</text>`;

          /* Zoom inset: when the image cloud collapses it is a single dot at
           * this scale, so the paper re-plots it magnified in the corner. */
          let ix0 = Infinity;
          let ix1 = -Infinity;
          let iy0 = Infinity;
          let iy1 = -Infinity;
          for (let i = 0; i < NP; i++) {
            ix0 = Math.min(ix0, img[i][0]); ix1 = Math.max(ix1, img[i][0]);
            iy0 = Math.min(iy0, img[i][1]); iy1 = Math.max(iy1, img[i][1]);
          }
          const spanX = ix1 - ix0;
          if (spanX < INSET_TRIGGER * 2 * lim && spanX > 0) {
            const IW = 60;
            const IH = 42;
            const bx = PX[pi] + 6;
            const by = PY + PH - IH - 6;
            const spanY = iy1 - iy0 || spanX;
            const zoom = Math.round((2 * lim) / spanX);
            out += `<rect class="gap-inset" x="${bx}" y="${by}" width="${IW}" height="${IH}"/>`;
            for (let i = 0; i < NP; i++) {
              const px = bx + 4 + ((img[i][0] - ix0) / spanX) * (IW - 8);
              const py = by + IH - 4 - ((img[i][1] - iy0) / spanY) * (IH - 8);
              out += `<circle cx="${px.toFixed(1)}" cy="${py.toFixed(1)}" r="1.4" fill="${IMG_C}"/>`;
            }
            out += `<text class="gap-inset-label" x="${bx + IW - 3}" y="${by + 10}" text-anchor="end">\u00d7${zoom}</text>`;
          }
        });

        /* gap panel */
        out += `<line class="chart-rule" x1="${gx(l)}" y1="${PY}" x2="${gx(l)}" y2="${PY + PH}" stroke="${RULE_C}"/>`;
        out += `<text class="chart-title" x="${PX[3] + PW / 2}" y="${PY - 14}" text-anchor="middle">Modality gap  Layer ${l}</text>`;

        const labels = models
          .map((m) => ({ v: m.gap[l], c: GAP_COL[m.name] || "#888" }))
          .sort((a, b) => a.v - b.v);
        const sep = 0.1 * (gHi - gLo);
        const pos = [];
        labels.forEach((d, i) => pos.push(i === 0 ? d.v : Math.max(d.v, pos[i - 1] + sep)));

        models.forEach((m) => {
          const c = GAP_COL[m.name] || "#888";
          let pts = "";
          for (let i = 0; i <= l; i++) pts += `${gx(i).toFixed(1)},${gy(m.gap[i]).toFixed(1)} `;
          if (l > 0) out += `<polyline class="chart-line" points="${pts.trim()}" stroke="${c}" stroke-width="2.2" fill="none"/>`;
          out += `<circle cx="${gx(l).toFixed(1)}" cy="${gy(m.gap[l]).toFixed(1)}" r="3.4" fill="${c}" class="chart-dot"/>`;
        });
        labels.forEach((d, i) => {
          const tx = gx(l) + 7;
          const ty = gy(pos[i]);
          const t = d.v.toFixed(2);
          out += `<rect class="chart-value-bg" x="${tx - 2}" y="${ty - 8}" width="${t.length * 7 + 7}" height="15" rx="3"/>`;
          out += `<text class="chart-value" x="${tx + 2}" y="${ty + 3.5}" fill="${d.c}">${t}</text>`;
        });

        gDyn.innerHTML = out;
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
    document.querySelectorAll("[data-gap-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

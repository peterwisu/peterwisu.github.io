/*
 * CKA layer-to-layer similarity figure, drawn from data/cka_0p5b.json.
 *
 * Replaces cka_0p5b.gif. Follows project_page/scripts/make_cka_gif.py:
 *   2 rows (vision tokens, text tokens) x 3 columns (IN-CT, LW-AT, LW-GC)
 *   triangle heatmap, cell (l, n) = cka[l][l + n] where l + n <= 23
 *   viridis, colour range per COLUMN: vmin = that column's min, vmax = 1.0
 *   white lines between cells, cells not yet revealed in #ECECEC,
 *   cells added by the current frame outlined #FF3B30 (not on the last frame)
 *   450 ms per anti-diagonal, 1.2 s on the first frame, 3 s on the last
 * Controls: a slider over k, and play / pause.
 */
(() => {
  "use strict";

  const TODO_C = "#ECECEC";
  const FRONT_C = "#FF3B30";
  const FRAME_MS = 450;
  const FIRST_MS = 1200;
  const LAST_MS = 3000;

  const W = 1020;
  const H = 700;
  const PW = 248;           // panel size
  const PH = 248;
  const COL_X = [86, 404, 722];
  const ROW_Y = [60, 372];
  const ROWS = [["img", "Vision Tokens"], ["txt", "Text Tokens"]];

  /* viridis, sampled at 9 stops and interpolated. */
  const VIRIDIS = [
    [68, 1, 84], [72, 40, 120], [62, 74, 137], [49, 104, 142], [38, 130, 142],
    [31, 158, 137], [53, 183, 121], [109, 205, 89], [253, 231, 37],
  ];
  function viridis(t) {
    t = Math.min(1, Math.max(0, t));
    const x = t * (VIRIDIS.length - 1);
    const i = Math.min(VIRIDIS.length - 2, Math.floor(x));
    const f = x - i;
    const a = VIRIDIS[i];
    const b = VIRIDIS[i + 1];
    return `rgb(${Math.round(a[0] + (b[0] - a[0]) * f)},${Math.round(a[1] + (b[1] - a[1]) * f)},${Math.round(a[2] + (b[2] - a[2]) * f)})`;
  }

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

  function init(root) {
    if (root.dataset.ckaReady === "1") return;
    root.dataset.ckaReady = "1";
    const src = root.dataset.src || "/projects/hidden-evolution/data/cka_0p5b.json";

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading..." }));

    fetch(src)
      .then((r) => r.json())
      .then(build)
      .catch((e) => {
        root.textContent = "";
        root.appendChild(el("p", { class: "lens-status", text: `Could not load the CKA data (${e.message}).` }));
      });

    function build(D) {
      const models = D.models;
      const L = models[0].img.length;      // 24 layers
      const NG = L - 1;                    // 23 cells per side
      const CELL = PW / NG;
      const KMAX = NG;                     // k runs 1..23

      // colour range per column: min over that column's two panels, up to 1.0
      const vmin = models.map((m) => {
        let lo = Infinity;
        ROWS.forEach(([key]) => {
          const g = m[key];
          for (let l = 0; l < L - 1; l++) {
            for (let n = 1; l + n <= L - 1; n++) {
              const v = g[l][l + n];
              if (v < lo) lo = v;
            }
          }
        });
        return lo;
      });

      const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      const state = { k: reduced ? KMAX : 1, playing: !reduced, timer: null };

      const svg = S("svg", { class: "chart-svg", viewBox: `0 0 ${W} ${H}`, role: "img", "aria-label": "Layer to layer CKA similarity for vision and text tokens" });
      const gStatic = S("g", {});
      const gCells = S("g", {});
      svg.appendChild(gStatic);
      svg.appendChild(gCells);

      const playBtn = el("button", { type: "button", class: "lens-chip", onclick: () => setPlaying(!state.playing) });
      const slider = el("input", {
        type: "range",
        class: "lens-range chart-range",
        min: "1",
        max: String(KMAX),
        step: "1",
        value: String(state.k),
        "aria-label": "Reveal up to layer distance",
        oninput: (e) => {
          setPlaying(false);
          state.k = Number(e.target.value);
          draw();
        },
      });
      const kLabel = el("span", { class: "chart-note" });

      root.textContent = "";
      root.appendChild(
        el("div", { class: "chart" }, [
          el("div", { class: "chart-bar" }, [playBtn, kLabel]),
          el("div", { class: "chart-slider" }, [slider]),
          svg,
        ])
      );

      /* ---------- static chrome ---------- */
      (function drawStatic() {
        const xt = [0, 4, 8, 12, 16, 20, 22];
        const yt = [1, 5, 9, 13, 17, 21, 23];

        models.forEach((m, c) => {
          gStatic.appendChild(S("text", { class: "chart-title", x: COL_X[c] + PW / 2, y: ROW_Y[0] - 20, "text-anchor": "middle" }, m.name));

          ROWS.forEach(([, label], r) => {
            const X = COL_X[c];
            const Y = ROW_Y[r];
            // only the left and bottom axis lines, as the script
            gStatic.appendChild(S("line", { class: "cka-axis", x1: X, y1: Y, x2: X, y2: Y + PH }));
            gStatic.appendChild(S("line", { class: "cka-axis", x1: X, y1: Y + PH, x2: X + PW, y2: Y + PH }));

            xt.forEach((t) => {
              gStatic.appendChild(S("text", { class: "chart-tick cka-tick", x: X + (t + 0.5) * CELL, y: Y + PH + 15, "text-anchor": "middle" }, String(t)));
            });
            yt.forEach((t) => {
              gStatic.appendChild(S("text", { class: "chart-tick cka-tick", x: X - 7, y: Y + PH - (t - 0.5) * CELL + 4, "text-anchor": "end" }, String(t)));
            });
            gStatic.appendChild(S("text", { class: "chart-axis", x: X + PW / 2, y: Y + PH + 34, "text-anchor": "middle" }, "Layer Index \u2113"));
            if (c === 0) {
              const cy = Y + PH / 2;
              gStatic.appendChild(
                S("text", { class: "chart-axis", x: X - 42, y: cy, "text-anchor": "middle", transform: `rotate(-90 ${X - 42} ${cy})` }, "Subsequent n-th Layer")
              );
              gStatic.appendChild(
                S("text", { class: "cka-row-label", x: 18, y: cy, "text-anchor": "middle", transform: `rotate(-90 18 ${cy})` }, label)
              );
            }
          });

          // one horizontal colour bar per column, under the bottom panel
          const cbY = ROW_Y[1] + PH + 56;
          const gradId = `cka-grad-${c}`;
          const grad = S("linearGradient", { id: gradId, x1: "0", y1: "0", x2: "1", y2: "0" });
          for (let i = 0; i <= 10; i++) {
            grad.appendChild(S("stop", { offset: `${i * 10}%`, "stop-color": viridis(i / 10) }));
          }
          gStatic.appendChild(grad);
          gStatic.appendChild(S("rect", { x: COL_X[c], y: cbY, width: PW, height: 13, fill: `url(#${gradId})`, class: "cka-cbar" }));
          gStatic.appendChild(S("text", { class: "chart-tick", x: COL_X[c], y: cbY + 27, "text-anchor": "start" }, vmin[c].toFixed(2)));
          gStatic.appendChild(S("text", { class: "chart-tick", x: COL_X[c] + PW, y: cbY + 27, "text-anchor": "end" }, "1.00"));
          gStatic.appendChild(S("text", { class: "chart-tick", x: COL_X[c] + PW / 2, y: cbY + 27, "text-anchor": "middle" }, "CKA"));
        });
      })();

      /* ---------- the revealed triangle ---------- */
      function draw() {
        gCells.textContent = "";
        const k = state.k;
        const last = k >= KMAX;
        models.forEach((m, c) => {
          ROWS.forEach(([key], r) => {
            const g = m[key];
            const X = COL_X[c];
            const Y = ROW_Y[r];
            for (let l = 0; l < NG; l++) {
              for (let n = 1; l + n <= L - 1; n++) {
                const shown = l + n <= k;
                const isFront = l + n === k && !last;
                const v = g[l][l + n];
                gCells.appendChild(
                  S("rect", {
                    x: X + l * CELL,
                    y: Y + PH - n * CELL,
                    width: CELL,
                    height: CELL,
                    fill: shown ? viridis((v - vmin[c]) / (1 - vmin[c])) : TODO_C,
                    stroke: isFront ? FRONT_C : "#ffffff",
                    "stroke-width": isFront ? 1.4 : 0.8,
                    class: shown ? "cka-cell" : "cka-cell cka-cell-todo",
                  })
                );
              }
            }
          });
        });
        slider.value = String(k);
        kLabel.textContent = `up to layer distance ${k} of ${KMAX}`;
      }

      /* ---------- timing ---------- */
      function tick() {
        if (!state.playing) return;
        const dur = state.k === 1 ? FIRST_MS : state.k >= KMAX ? LAST_MS : FRAME_MS;
        state.timer = setTimeout(() => {
          state.k = state.k >= KMAX ? 1 : state.k + 1;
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
    document.querySelectorAll("[data-cka-root]").forEach(init);
  }
  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})();

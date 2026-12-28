/*
 * Logit Lens / LatentLens viewer for the ICLR 2027 vision-integration paper.
 *
 * Reads the static data in ./lens/ (manifest.json + one JSON per example and
 * paradigm) and renders an interactive 24x24 patch inspector. No framework, no
 * build step: the markdown page only carries a <div data-lens-root> and a
 * <script src> pointing here.
 *
 * Data contract (see project_page/lens/README.md):
 *   patch index i = row * 24 + col, row 0 = top, col 0 = left
 *   layer keys are STRINGS: d.logit["8"], never d.logit[8]
 *   top-5 lists are pre-sorted, best first
 *   tokens keep their leading space (" engine"), so they are always quoted
 */
(() => {
  "use strict";

  const GRID = 24;
  const IMAGE_PX = 384;
  const CELL = IMAGE_PX / GRID; // 16
  const PARADIGM_DOT = { inct: "#9933FF", lwat: "#FF0000", lwgc: "#00A040" };

  /* ---------- tiny helpers ---------- */

  const cache = new Map();
  function getJSON(url) {
    if (!cache.has(url)) {
      cache.set(
        url,
        fetch(url).then((r) => {
          if (!r.ok) throw new Error(`${r.status} ${r.statusText}`);
          return r.json();
        })
      );
    }
    return cache.get(url);
  }

  function el(tag, props, children) {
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
  }

  function svgEl(tag, props) {
    const n = document.createElementNS("http://www.w3.org/2000/svg", tag);
    for (const k in props || {}) {
      if (props[k] !== null && props[k] !== undefined) n.setAttribute(k, props[k]);
    }
    return n;
  }

  const fmt = (v, d) => (v === null || v === undefined ? "--" : Number(v).toFixed(d));

  /* ---------- caption highlighting ----------
   * Find token.trim() in the caption (case-sensitive first, then not) and wrap
   * that run in a <mark>. Built from text nodes so caption text is never
   * interpreted as HTML. "pos" from the data is a tokenizer position, not a
   * character offset, so it deliberately goes unused here. */
  function captionWithMatch(caption, token) {
    const needle = (token || "").trim();
    const frag = document.createDocumentFragment();
    if (!needle) {
      frag.appendChild(document.createTextNode(caption));
      return frag;
    }
    let at = caption.indexOf(needle);
    if (at < 0) at = caption.toLowerCase().indexOf(needle.toLowerCase());
    if (at < 0) {
      frag.appendChild(document.createTextNode(caption));
      return frag;
    }
    frag.appendChild(document.createTextNode(caption.slice(0, at)));
    frag.appendChild(el("mark", { text: caption.slice(at, at + needle.length) }));
    frag.appendChild(document.createTextNode(caption.slice(at + needle.length)));
    return frag;
  }

  /* ---------- the viewer ---------- */

  function init(root) {
    if (root.dataset.lensReady === "1") return;
    root.dataset.lensReady = "1";

    const base = (root.dataset.base || "/projects/hidden-evolution/lens").replace(/\/$/, "");

    const state = {
      manifest: null,
      example: null, // manifest example object
      paradigm: "inct",
      layer: null, // string
      mode: "logit", // "logit" | "latent"
      patch: null, // integer index
      data: null, // lens file for (example, paradigm)
    };

    root.textContent = "";
    root.appendChild(el("p", { class: "lens-status", text: "Loading lens data..." }));

    getJSON(`${base}/manifest.json`)
      .then((m) => {
        state.manifest = m;
        state.example = m.examples[0];
        state.layer = String(m.layers[Math.min(4, m.layers.length - 1)]); // default layer 8
        state.patch = 12 * GRID + 12; // centre of the grid
        build(m);
      })
      .catch((e) => {
        root.textContent = "";
        root.appendChild(
          el("p", {
            class: "lens-status",
            text: `Could not load the lens data (${e.message}).`,
          })
        );
      });

    /* ----- DOM scaffold, built once ----- */
    let ui = {};

    function build(m) {
      root.textContent = "";

      // Example picker: thumbnails
      const exRow = el("div", { class: "lens-thumbs" }, []);
      m.examples.forEach((ex) => {
        const b = el("button", {
          type: "button",
          class: "lens-thumb",
          title: ex.reference_captions[0] || ex.id,
          "aria-label": ex.reference_captions[0] || ex.id,
          onclick: () => selectExample(ex),
        });
        b.appendChild(
          el("img", { src: `${base}/${ex.image}`, alt: "", loading: "lazy", width: 56, height: 56 })
        );
        b.dataset.ex = ex.id;
        exRow.appendChild(b);
      });

      // Paradigm picker
      const parRow = el("div", { class: "lens-seg", role: "group", "aria-label": "Integration paradigm" }, []);
      m.paradigms.forEach((p) => {
        const b = el("button", { type: "button", class: "lens-chip", onclick: () => selectParadigm(p.key) }, [
          el("span", { class: "lens-dot", style: `background:${PARADIGM_DOT[p.key] || "#888"}` }),
          el("span", { text: p.name }),
        ]);
        b.dataset.par = p.key;
        parRow.appendChild(b);
      });

      // Lens mode picker
      const modeRow = el("div", { class: "lens-seg", role: "group", "aria-label": "Lens" }, []);
      [
        ["logit", "Logit Lens"],
        ["latent", "LatentLens"],
      ].forEach(([k, label]) => {
        const b = el("button", { type: "button", class: "lens-chip", text: label, onclick: () => selectMode(k) });
        b.dataset.mode = k;
        modeRow.appendChild(b);
      });


      // Image stage
      const img = el("img", {
        class: "lens-image",
        src: `${base}/${state.example.image}`,
        alt: state.example.reference_captions[0] || "",
        width: IMAGE_PX,
        height: IMAGE_PX,
      });
      const svg = svgEl("svg", {
        class: "lens-grid",
        viewBox: `0 0 ${IMAGE_PX} ${IMAGE_PX}`,
        tabindex: "0",
        role: "application",
        "aria-label": "Image patch grid. Use the arrow keys to move the selected patch.",
      });
      const cells = svgEl("g", { class: "lens-cells" });
      const sel = svgEl("rect", { class: "lens-sel", width: CELL, height: CELL, x: -99, y: -99 });
      svg.appendChild(cells);
      svg.appendChild(sel);

      for (let i = 0; i < GRID * GRID; i++) {
        const r = svgEl("rect", {
          class: "lens-cell",
          x: (i % GRID) * CELL,
          y: Math.floor(i / GRID) * CELL,
          width: CELL,
          height: CELL,
        });
        r.addEventListener("click", () => setPatch(i));
        cells.appendChild(r);
      }
      svg.addEventListener("keydown", (e) => {
        const d = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -GRID, ArrowDown: GRID }[e.key];
        if (!d) return;
        e.preventDefault();
        const next = state.patch + d;
        if (next < 0 || next >= GRID * GRID) return;
        if (d === -1 && state.patch % GRID === 0) return;
        if (d === 1 && state.patch % GRID === GRID - 1) return;
        setPatch(next);
      });

      const stage = el("div", { class: "lens-stage" }, [img, svg]);

      // Readout
      const patchLabel = el("div", { class: "lens-patch-label" });
      const rows = el("div", { class: "lens-rows" });
      const readout = el("div", { class: "lens-readout" }, [patchLabel, rows]);

      /* Layer slider. The analysed layers are not evenly spaced
       * (0, 1, 2, 4, 8, 16, 22, 23), so the range input steps over the INDEX
       * and the ticks underneath print the real layer number. */
      const layerInput = el("input", {
        type: "range",
        class: "lens-range",
        min: "0",
        max: String(m.layers.length - 1),
        step: "1",
        value: String(m.layers.indexOf(Number(state.layer))),
        "aria-label": "LLM layer",
        oninput: (e) => selectLayer(String(m.layers[Number(e.target.value)])),
      });
      /* A range thumb travels from half its own width to (track - half), not
       * 0% to 100%, so the ticks are positioned on that same inset line
       * instead of being spread evenly across the full width. --lens-thumb
       * must match the thumb size in the stylesheet. */
      const layerTicks = el("div", { class: "lens-ticks" }, []);
      const last = m.layers.length - 1;
      m.layers.forEach((L, idx) => {
        const frac = last === 0 ? 0 : idx / last;
        const t = el("button", {
          type: "button",
          class: "lens-tick",
          text: String(L),
          style: `left: calc(var(--lens-thumb) / 2 + (100% - var(--lens-thumb)) * ${frac.toFixed(6)})`,
          onclick: () => selectLayer(String(L)),
        });
        t.dataset.layer = String(L);
        layerTicks.appendChild(t);
      });
      const layerValue = el("span", { class: "lens-range-value" });
      const layerRow = el("div", { class: "lens-layers" }, [layerInput, layerTicks]);

      // Paradigm comparison for the selected patch
      const cmp = el("div", { class: "lens-compare" });

      const caption = el("p", { class: "lens-caption" });

      root.appendChild(
        el("div", { class: "lens" }, [
          el("div", { class: "lens-controls" }, [
            el("div", { class: "lens-field" }, [el("span", { class: "lens-field-label", text: "Example" }), exRow]),
            el("div", { class: "lens-field" }, [el("span", { class: "lens-field-label", text: "Integration" }), parRow]),
            el("div", { class: "lens-field" }, [el("span", { class: "lens-field-label", text: "Lens" }), modeRow]),
          ]),
          el("div", { class: "lens-main" }, [stage, readout]),
          el("div", { class: "lens-field lens-field-wide" }, [
            el("div", { class: "lens-range-head" }, [
              el("span", { class: "lens-field-label", text: "LLM layer" }),
              layerValue,
            ]),
            layerRow,
          ]),
          cmp,
          caption,
        ])
      );

      ui = { exRow, parRow, modeRow, img, cells, sel, patchLabel, rows, layerInput, layerTicks, layerValue, cmp, caption };

      loadData().then(render);
    }

    /* ----- state transitions ----- */

    function loadData() {
      const file = state.example.lens[state.paradigm];
      return getJSON(`${base}/${file}`)
        .then((d) => {
          state.data = d;
        })
        .catch(() => {
          state.data = null;
        });
    }

    function selectExample(ex) {
      if (ex.id === state.example.id) return;
      state.example = ex;
      ui.img.src = `${base}/${ex.image}`;
      ui.img.alt = ex.reference_captions[0] || "";
      state.patch = 12 * GRID + 12;
      state.data = null;
      render();
      loadData().then(render);
    }

    function selectParadigm(key) {
      if (key === state.paradigm) return;
      state.paradigm = key;
      state.data = null;
      render();
      loadData().then(render);
    }

    function selectMode(k) {
      if (k === state.mode) return;
      state.mode = k;
      render();
    }

    function selectLayer(L) {
      state.layer = L;
      render();
    }

    function setPatch(i) {
      state.patch = i;
      ui.cmp.dataset.open = "1";
      render();
    }

    /* ----- rendering ----- */

    function render() {
      // control states
      ui.exRow.querySelectorAll(".lens-thumb").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.ex === state.example.id));
      });
      ui.parRow.querySelectorAll(".lens-chip").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.par === state.paradigm));
      });
      ui.modeRow.querySelectorAll(".lens-chip").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.mode === state.mode));
      });
      const layerIdx = state.manifest.layers.indexOf(Number(state.layer));
      if (ui.layerInput.value !== String(layerIdx)) ui.layerInput.value = String(layerIdx);
      // The LLM is 24 layers numbered 0..23, so the count is the last one + 1.
      const nLayers = state.manifest.layers[state.manifest.layers.length - 1] + 1;
      ui.layerValue.textContent = `layer ${state.layer} of ${nLayers}`;
      ui.layerTicks.querySelectorAll(".lens-tick").forEach((b) => {
        b.setAttribute("aria-pressed", String(b.dataset.layer === state.layer));
      });

      // selection box
      const row = Math.floor(state.patch / GRID);
      const col = state.patch % GRID;
      ui.sel.setAttribute("x", col * CELL);
      ui.sel.setAttribute("y", row * CELL);

      const d = state.data;
      if (!d) {
        ui.patchLabel.textContent = `row ${row}, col ${col}`;
        ui.rows.textContent = "";
        ui.rows.appendChild(el("p", { class: "lens-status", text: "Loading..." }));
        return;
      }

      const L = state.layer;
      const i = state.patch;

      ui.patchLabel.textContent = "";
      ui.patchLabel.appendChild(el("strong", { text: `row ${row}, col ${col}` }));
      ui.patchLabel.appendChild(
        document.createTextNode(`  ${d.paradigm}, layer ${L}, ${state.mode === "logit" ? "Logit Lens" : "LatentLens"}`)
      );

      ui.rows.textContent = "";

      if (state.mode === "logit") {
        const slice = d.logit[L];
        if (!slice) return;
        ui.rows.appendChild(
          el("div", { class: "lens-head" }, [
            el("span", { text: "token" }),
            el("span", { class: "lens-head-span", text: "probability" }),
          ])
        );
        slice.tok[i].forEach((t, k) => {
          const prob = slice.prob[i][k];
          ui.rows.appendChild(
            el("div", { class: "lens-row" }, [
              el("code", { class: "lens-token", text: JSON.stringify(d.tokens[t]) }),
              el("span", { class: "lens-bar" }, [
                el("span", { class: "lens-bar-fill", style: `width:${Math.max(1, prob * 100).toFixed(1)}%` }),
              ]),
              el("span", { class: "lens-val", text: fmt(prob, 3) }),
            ])
          );
        });
      } else {
        const slice = d.latent[L];
        if (!slice) return;
        ui.rows.appendChild(
          el("div", { class: "lens-head lens-head-latent" }, [
            el("span", { text: "nearest caption token" }),
            el("span", { class: "lens-head-r", text: "cosine sim" }),
            el("span", { class: "lens-head-r", text: "from layer" }),
          ])
        );
        slice.tok[i].forEach((t, k) => {
          const token = d.tokens[t];
          const capText = d.captions[slice.cap[i][k]] || "";
          const line = el("div", { class: "lens-row lens-row-latent" }, [
            el("code", { class: "lens-token", text: JSON.stringify(token) }),
            el("span", { class: "lens-val", text: fmt(slice.sim[i][k], 3) }),
            el("span", { class: "lens-ctx", text: `layer ${slice.ctx[i][k]}` }),
          ]);
          const cap = el("div", { class: "lens-cap" });
          cap.appendChild(captionWithMatch(capText, token));
          ui.rows.appendChild(el("div", { class: "lens-latent-item" }, [line, cap]));
        });
      }

      // Keep the three-paradigm panel in step with the lens mode, layer and
      // paradigm. Without this it kept whatever it was built with on the last
      // patch click, so switching lens mode left the old content in place.
      if (ui.cmp.dataset.open === "1") renderCompare();

      ui.caption.textContent =
        state.mode === "logit"
          ? "Logit Lens: the patch's hidden state at this layer decoded through the LLM's own output head, top 5 vocabulary tokens with probability."
          : "LatentLens: the patch's hidden state matched by cosine similarity against a bank of text-token states taken from real captions, top 5 neighbours with the caption each came from.";
    }

    /* ----- the same patch under all three paradigms ----- */
    function renderCompare() {
      const m = state.manifest;
      const row = Math.floor(state.patch / GRID);
      const col = state.patch % GRID;
      ui.cmp.textContent = "";
      ui.cmp.appendChild(
        el("div", { class: "lens-field-label", text: `The same patch (row ${row}, col ${col}) at layer ${state.layer}` })
      );
      const grid = el("div", { class: "lens-cmp-grid" });
      ui.cmp.appendChild(grid);

      m.paradigms.forEach((p) => {
        const box = el("div", { class: "lens-cmp-box" }, [
          el("div", { class: "lens-cmp-name" }, [
            el("span", { class: "lens-dot", style: `background:${PARADIGM_DOT[p.key] || "#888"}` }),
            el("span", { text: p.name }),
          ]),
        ]);
        const body = el("div", { class: "lens-cmp-body", text: "loading..." });
        box.appendChild(body);
        grid.appendChild(box);

        getJSON(`${base}/${state.example.lens[p.key]}`)
          .then((d) => {
            const i = state.patch;
            const L = state.layer;
            body.textContent = "";
            const s = state.mode === "logit" ? d.logit[L] : d.latent[L];
            if (!s) return;
            body.appendChild(el("code", { class: "lens-token", text: JSON.stringify(d.tokens[s.tok[i][0]]) }));
          })
          .catch(() => {
            body.textContent = "unavailable";
          });
      });
    }
  }

  function boot() {
    document.querySelectorAll("[data-lens-root]").forEach(init);
  }

  document.addEventListener("astro:page-load", boot);
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot);
  } else {
    boot();
  }
})();

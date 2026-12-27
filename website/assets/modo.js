/* Copyright 2026 Priyanshu Yadav. SPDX-License-Identifier: Apache-2.0
 *
 * Interactive parts of the Modo website: share bar, copy buttons, sortable leaderboard,
 * JSON auto-fill for the submit form, the result charts and the 3D hero.
 * Plain JavaScript, no build step. Runs on every page load, including Material's
 * instant navigation (document$).
 */
(function () {
  "use strict";

  var REDUCED = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var GH = "https://github.com/CLICKPCLICK/modo-sim/blob/main/";

  function siteRoot() {
    var logo = document.querySelector("a.md-logo");
    return logo ? logo.href.replace(/[^/]*$/, "") : location.origin + "/";
  }
  function el(tag, attrs, children) {
    var e = document.createElement(tag);
    if (attrs) Object.keys(attrs).forEach(function (k) {
      if (k === "text") e.textContent = attrs[k];
      else if (k === "html") e.innerHTML = attrs[k];
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), attrs[k]);
      else e.setAttribute(k, attrs[k]);
    });
    (children || []).forEach(function (c) { if (c) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  var SVGNS = "http://www.w3.org/2000/svg";
  function svg(tag, attrs) {
    var e = document.createElementNS(SVGNS, tag);
    Object.keys(attrs || {}).forEach(function (k) { e.setAttribute(k, attrs[k]); });
    return e;
  }
  function store(key, value) {
    try {
      if (value === undefined) return JSON.parse(localStorage.getItem(key) || "null");
      if (value === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(value));
    } catch (e) { return null; }
  }
  function toast(msg) {
    var t = document.querySelector(".modo-toast") || document.body.appendChild(el("div", { class: "modo-toast", role: "status", "aria-live": "polite" }));
    t.textContent = msg;
    t.classList.add("is-on");
    clearTimeout(t._h);
    t._h = setTimeout(function () { t.classList.remove("is-on"); }, 1800);
  }
  function copyText(text, label) {
    function done() { toast((label || "Copied") + " ✓"); }
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(done, fallback);
    } else fallback();
    function fallback() {
      var ta = el("textarea", { style: "position:fixed;opacity:0" });
      ta.value = text; document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { toast("Press Ctrl+C to copy"); }
      ta.remove();
    }
  }
  function onVisible(node, fn, opts) {
    if (!("IntersectionObserver" in window)) { fn(true); return null; }
    var io = new IntersectionObserver(function (entries) { entries.forEach(function (e) { fn(e.isIntersecting); }); }, opts || { threshold: 0.15 });
    io.observe(node);
    return io;
  }
  function fetchJSON(path) {
    return fetch(siteRoot() + path).then(function (r) { if (!r.ok) throw new Error(r.status); return r.json(); });
  }

  /* ---------- Share bar ---------- */
  var ICONS = {
    link: '<svg viewBox="0 0 24 24"><path d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0zM8.5 19.5a4.2 4.2 0 0 1-3-7.2l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1a2.2 2.2 0 0 0 3.1 3.1l2.1-2.1a1 1 0 1 1 1.4 1.4l-2.1 2.1a4.2 4.2 0 0 1-2.9 1.3zm7.3-5.5a1 1 0 0 1-.7-1.7l2.1-2.1a2.2 2.2 0 0 0-3.1-3.1L12 9.2a1 1 0 1 1-1.4-1.4l2.1-2.1a4.2 4.2 0 0 1 5.9 5.9l-2.1 2.1a1 1 0 0 1-.7.3z"/></svg>',
    x: '<svg viewBox="0 0 24 24"><path d="M17.8 3h3.1l-6.8 7.7L22 21h-6.2l-4.9-6.4L5.3 21H2.2l7.2-8.3L1.8 3h6.4l4.4 5.8zm-1.1 16.2h1.7L7.4 4.7H5.6z"/></svg>',
    linkedin: '<svg viewBox="0 0 24 24"><path d="M4.98 3.5a2.5 2.5 0 1 1 0 5 2.5 2.5 0 0 1 0-5zM3 9.75h4V21H3zM9.5 9.75h3.8v1.6h.05c.53-1 1.83-2.05 3.77-2.05 4.03 0 4.78 2.65 4.78 6.1V21h-4v-4.98c0-1.19-.02-2.72-1.66-2.72-1.66 0-1.91 1.3-1.91 2.63V21h-4z"/></svg>',
    whatsapp: '<svg viewBox="0 0 24 24"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8s-.4-.1-.6.1-.7.8-.8 1-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.3-.4.3-.4.7-1.4a.5.5 0 0 0 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 2.9 2.9 0 0 0-.9 2.2 5 5 0 0 0 1 2.7 11.5 11.5 0 0 0 4.4 3.9c1.6.7 2.3.8 3.1.6a2.7 2.7 0 0 0 1.8-1.2 2.2 2.2 0 0 0 .2-1.2c-.1-.1-.3-.2-.6-.3z"/></svg>',
    mail: '<svg viewBox="0 0 24 24"><path d="M4 4h16a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zm0 2v.5l8 5 8-5V6zm0 2.9V18h16V8.9l-8 5z"/></svg>',
    share: '<svg viewBox="0 0 24 24"><path d="M18 16a3 3 0 0 0-2.4 1.2l-6.7-3.4a3 3 0 0 0 0-1.6l6.7-3.4A3 3 0 1 0 15 7l-6.7 3.4a3 3 0 1 0 0 3.2L15 17a3 3 0 1 0 3-1z"/></svg>'
  };
  function shareBar() {
    var h1 = document.querySelector(".md-content__inner > h1, .md-content__inner .modo-hero h1");
    if (!h1 || document.querySelector(".modo-share")) return;
    var url = (document.querySelector('link[rel="canonical"]') || {}).href || location.href;
    var title = document.title;
    var u = encodeURIComponent(url), t = encodeURIComponent(title);
    function btn(icon, label, href, click) {
      var a = el(href ? "a" : "button", { class: "modo-share__btn", title: label, "aria-label": label, html: ICONS[icon] });
      if (href) { a.href = href; a.target = "_blank"; a.rel = "noopener"; }
      if (click) a.addEventListener("click", click);
      return a;
    }
    var bar = el("div", { class: "modo-share", role: "group", "aria-label": "Share this page" }, [
      el("span", { class: "modo-share__label", text: "Share" }),
      btn("link", "Copy link to this page", null, function () { copyText(url, "Link copied"); }),
      btn("x", "Share on X", "https://twitter.com/intent/tweet?url=" + u + "&text=" + t),
      btn("linkedin", "Share on LinkedIn", "https://www.linkedin.com/sharing/share-offsite/?url=" + u),
      btn("whatsapp", "Share on WhatsApp", "https://wa.me/?text=" + t + "%20" + u),
      btn("mail", "Share by email", "mailto:?subject=" + t + "&body=" + u),
      navigator.share ? btn("share", "More ways to share", null, function () { navigator.share({ title: title, url: url }).catch(function () {}); }) : null
    ]);
    var pip = h1.closest(".modo-hero") && document.querySelector(".modo-hero .modo-pip");
    if (pip) { bar.classList.add("modo-share--hero"); pip.insertAdjacentElement("afterend", bar); }
    else h1.insertAdjacentElement("afterend", bar);
  }

  /* ---------- Copy buttons and heading links ---------- */
  function copyButtons() {
    document.querySelectorAll("[data-copy]:not([data-bound])").forEach(function (b) {
      b.setAttribute("data-bound", "");
      b.addEventListener("click", function () { copyText(b.getAttribute("data-copy"), b.getAttribute("data-copy-label")); });
    });
    document.querySelectorAll("[data-copy-from]:not([data-bound])").forEach(function (b) {
      b.setAttribute("data-bound", "");
      b.addEventListener("click", function () {
        var src = document.getElementById(b.getAttribute("data-copy-from"));
        if (src) copyText(src.innerText.trim(), b.getAttribute("data-copy-label"));
      });
    });
    document.querySelectorAll(".md-typeset .headerlink:not([data-bound])").forEach(function (a) {
      a.setAttribute("data-bound", "");
      a.title = "Copy link to this section";
      a.addEventListener("click", function () { copyText(a.href, "Section link copied"); });
    });
  }

  /* ---------- Sortable, filterable tables ---------- */
  function cellValue(td) {
    var s = td.textContent.replace(/\u2212/g, "-").trim();
    var m = s.match(/^-?\d+(\.\d+)?/) || s.match(/-?\d+(\.\d+)?/);
    return m && /^[\s\-\d.±\/%a-z,()]*$/i.test(s.slice(0, 12)) ? parseFloat(m[0]) : s.toLowerCase();
  }
  function sortableTables() {
    var tools = document.querySelector(".modo-board-tools");
    var tables = document.querySelectorAll(tools ? ".md-typeset table" : ".md-typeset table.modo-sortable, .modo-sortable table");
    tables.forEach(function (table) {
      if (table.dataset.sortable) return;
      table.dataset.sortable = "1";
      Array.prototype.forEach.call(table.tBodies[0] ? table.tBodies[0].rows : [], function (r) {
        var first = (r.cells[0] && r.cells[0].textContent || "").toLowerCase();
        if (/physics oracle|\boracle\b/.test(first)) r.classList.add("modo-row-oracle");
        else if (/frozen/.test(first)) r.classList.add("modo-row-frozen");
      });
      var ths = table.querySelectorAll("thead th");
      ths.forEach(function (th, col) {
        th.classList.add("modo-sort");
        th.tabIndex = 0;
        th.setAttribute("role", "button");
        th.title = "Sort by this column";
        function go() {
          var dir = th.dataset.dir === "asc" ? "desc" : "asc";
          ths.forEach(function (o) { delete o.dataset.dir; o.removeAttribute("aria-sort"); });
          th.dataset.dir = dir;
          th.setAttribute("aria-sort", dir === "asc" ? "ascending" : "descending");
          var body = table.tBodies[0];
          var rows = Array.prototype.slice.call(body.rows);
          rows.sort(function (a, b) {
            var x = cellValue(a.cells[col]), y = cellValue(b.cells[col]);
            if (typeof x !== typeof y) return typeof x === "number" ? -1 : 1;
            return (x < y ? -1 : x > y ? 1 : 0) * (dir === "asc" ? 1 : -1);
          });
          rows.forEach(function (r) { body.appendChild(r); });
        }
        th.addEventListener("click", go);
        th.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); go(); } });
      });
    });
    if (tools && !tools.querySelector("input")) {
      var input = el("input", { type: "search", class: "modo-filter", placeholder: "Filter: e.g. GPU, expert, oracle", "aria-label": "Filter the leaderboard tables" });
      var count = el("span", { class: "modo-filter__count" });
      input.addEventListener("input", function () {
        var q = input.value.trim().toLowerCase(), shown = 0;
        document.querySelectorAll(".md-typeset table tbody tr").forEach(function (r) {
          var hit = !q || r.textContent.toLowerCase().indexOf(q) >= 0;
          r.hidden = !hit; if (hit) shown++;
        });
        count.textContent = q ? shown + " rows match" : "";
      });
      tools.appendChild(el("div", { class: "modo-filter__row" }, [input, count]));
    }
  }

  /* ---------- Submit form: fill from the fidelity JSON ---------- */
  var TRACKS = [
    { env: "ModoPushT-v0", seeds: 50, text: "GPU track" },
    { env: "ModoPushT-v0", seeds: 20, text: "CPU track" },
    { env: "ModoPushT-v0", seeds: 30, text: "ModoPushT-v0, mixed-family" },
    { env: "ModoPushL-v0", seeds: 20, text: "Push-L track" },
    { env: "ModoPushL-v0", seeds: 30, text: "Push-L mixed-family" },
    { env: "ModoPushTPosts-v0", seeds: null, text: "ModoPushTPosts-v0" }
  ];
  function submitForm() {
    var form = document.querySelector("form.modo-form[data-autofill]");
    if (!form || form.dataset.ready) return;
    form.dataset.ready = "1";
    var key = "modo-submit-draft";
    var fields = form.querySelectorAll("input:not([type=hidden]):not([type=file]), select, textarea");

    // Restore a draft kept in this browser only.
    var draft = store(key) || {};
    fields.forEach(function (f) { if (draft[f.name]) f.value = draft[f.name]; });
    form.addEventListener("input", function () {
      var d = {}; fields.forEach(function (f) { if (f.value) d[f.name] = f.value; }); store(key, d);
    });
    form.addEventListener("submit", function () { store(key, null); });

    var status = el("div", { class: "modo-drop__status", role: "status", "aria-live": "polite" });
    var file = el("input", { type: "file", accept: ".json,application/json", class: "modo-drop__file", id: "modo-json-file" });
    var zone = el("label", { class: "modo-drop", for: "modo-json-file" }, [
      el("strong", { text: "Drop your fidelity JSON here" }),
      el("span", { text: " or click to choose it. The numbers are read in your browser and filled in below; nothing is uploaded until you press Submit." }),
      file
    ]);
    form.parentNode.insertBefore(zone, form);
    form.parentNode.insertBefore(status, form);

    function set(name, v) { var f = form.querySelector('[name="' + name + '"]'); if (f && v !== undefined && v !== null && v !== "") { f.value = v; f.classList.add("modo-filled"); } }
    function read(text) {
      var d;
      try { d = JSON.parse(text); } catch (e) { status.className = "modo-drop__status is-bad"; status.textContent = "That file is not valid JSON."; return; }
      var s = d.summary || d;
      if (typeof s.spearman !== "number") { status.className = "modo-drop__status is-bad"; status.textContent = "No \"summary.spearman\" found. Use the JSON written by benchmarks/fidelity.py --out."; return; }
      set("spearman", s.spearman.toFixed(3));
      if (typeof s.mmrv === "number") set("mmrv", s.mmrv.toFixed(3));
      if (s.world_model) set("model_name", String(s.world_model).split("/").pop());
      var track = TRACKS.filter(function (t) { return t.env === s.env_id && (t.seeds === null || t.seeds === s.seeds); })[0];
      var sel = form.querySelector('select[name="task"]');
      if (track && sel) Array.prototype.forEach.call(sel.options, function (o) { if (o.text.indexOf(track.text) >= 0) { sel.value = o.value || o.text; sel.classList.add("modo-filled"); } });
      var notes = [];
      if (s.protocol && s.protocol !== "matched") notes.push("protocol is \"" + s.protocol + "\" (official tracks use matched)");
      if (s.horizon && s.horizon !== 150) notes.push("horizon is " + s.horizon + " (official tracks use 150)");
      if (!track) notes.push("seed count " + s.seeds + " does not match an official track for " + s.env_id);
      status.className = "modo-drop__status " + (notes.length ? "is-warn" : "is-ok");
      status.innerHTML = "";
      status.appendChild(el("strong", { text: notes.length ? "Filled in, with a check to do: " : "Filled in. " }));
      status.appendChild(document.createTextNode(
        s.env_id + ", " + (s.n_policies || "?") + " policies, " + (s.seeds || "?") + " seeds · Spearman " + s.spearman.toFixed(3) +
        (typeof s.mmrv === "number" ? " · MMRV " + s.mmrv.toFixed(3) : "") + (notes.length ? " · " + notes.join("; ") : "") +
        ". Add the links and your email, then submit."));
      form.dispatchEvent(new Event("input"));
    }
    function take(f) { if (!f) return; var r = new FileReader(); r.onload = function () { read(r.result); }; r.readAsText(f); }
    file.addEventListener("change", function () { take(file.files[0]); });
    ["dragenter", "dragover"].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.add("is-over"); }); });
    ["dragleave", "drop"].forEach(function (ev) { zone.addEventListener(ev, function (e) { e.preventDefault(); zone.classList.remove("is-over"); }); });
    zone.addEventListener("drop", function (e) { take(e.dataTransfer.files[0]); });

    // Prefill from the URL, so a result can be shared as a ready-to-send link.
    var q = new URLSearchParams(location.search);
    ["model_name", "spearman", "mmrv", "code_url", "results_url"].forEach(function (k) { if (q.get(k)) set(k, q.get(k)); });
  }

  /* ---------- Charts ---------- */
  var FAMILY = { "Diffusion Policy": "modo-c1", "Scripted planner": "modo-c2", "Behaviour cloning": "modo-c3", "Reference": "modo-c0" };
  function tooltip(host) {
    var tip = host.querySelector(".modo-tip") || host.appendChild(el("div", { class: "modo-tip", role: "tooltip" }));
    return {
      show: function (x, y, html) { tip.innerHTML = html; tip.style.left = x + "px"; tip.style.top = y + "px"; tip.classList.add("is-on"); },
      hide: function () { tip.classList.remove("is-on"); }
    };
  }
  function axes(g, W, H, m, xl, yl, xt, yt, sx, sy) {
    xt.forEach(function (v) {
      g.appendChild(svg("line", { x1: sx(v), x2: sx(v), y1: m.t, y2: H - m.b, class: "modo-grid" }));
      var t = svg("text", { x: sx(v), y: H - m.b + 16, class: "modo-tick", "text-anchor": "middle" }); t.textContent = v; g.appendChild(t);
    });
    yt.forEach(function (v) {
      g.appendChild(svg("line", { x1: m.l, x2: W - m.r, y1: sy(v), y2: sy(v), class: "modo-grid" }));
      var t = svg("text", { x: m.l - 6, y: sy(v) + 4, class: "modo-tick", "text-anchor": "end" }); t.textContent = v; g.appendChild(t);
    });
    var a = svg("text", { x: (m.l + W - m.r) / 2, y: H - 4, class: "modo-axis", "text-anchor": "middle" }); a.textContent = xl; g.appendChild(a);
    var b = svg("text", { x: 12, y: (m.t + H - m.b) / 2, class: "modo-axis", "text-anchor": "middle", transform: "rotate(-90 12 " + (m.t + H - m.b) / 2 + ")" }); b.textContent = yl; g.appendChild(b);
  }

  function scatterChart(host) {
    fetchJSON("assets/data/scatter.json").then(function (data) {
      host.innerHTML = "";
      var state = { set: "pusht", model: 1 };
      var controls = el("div", { class: "modo-chart__controls" });
      var taskSel = el("select", { "aria-label": "Task" });
      Object.keys(data.sets).forEach(function (k) { taskSel.appendChild(el("option", { value: k, text: data.sets[k].title })); });
      var chips = el("div", { class: "modo-chips", role: "radiogroup", "aria-label": "World model" });
      controls.appendChild(el("label", { class: "modo-chart__label" }, ["Task ", taskSel]));
      controls.appendChild(chips);
      var stats = el("div", { class: "modo-stats" });
      var W = 560, H = 440, m = { l: 52, r: 16, t: 12, b: 44 };
      var s = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "modo-chart__svg", role: "img", "aria-label": "Scatter of imagined versus true coverage per policy" });
      var wrap = el("div", { class: "modo-chart__plot" }, [s]);
      var legend = el("div", { class: "modo-legend" });
      Object.keys(FAMILY).forEach(function (f) { legend.appendChild(el("span", {}, [el("i", { class: FAMILY[f] }), f])); });
      var src = el("p", { class: "modo-chart__src" });
      host.appendChild(controls); host.appendChild(stats); host.appendChild(wrap); host.appendChild(legend); host.appendChild(src);
      var tip = tooltip(wrap);
      var sx = function (v) { return m.l + v * (W - m.l - m.r); }, sy = function (v) { return H - m.b - v * (H - m.t - m.b); };
      var g = svg("g"); s.appendChild(g);
      var ticks = [0, 0.2, 0.4, 0.6, 0.8, 1];
      axes(g, W, H, m, "Coverage in MuJoCo physics (true)", "Coverage inside the world model", ticks, ticks, sx, sy);
      g.appendChild(svg("line", { x1: sx(0), y1: sy(0), x2: sx(1), y2: sy(1), class: "modo-diag" }));
      var lab = svg("text", { x: sx(0.97), y: sy(0.99) - 6, class: "modo-tick", "text-anchor": "end" }); lab.textContent = "perfect agreement"; g.appendChild(lab);
      var dots = svg("g"); s.appendChild(dots);

      function draw() {
        var set = data.sets[state.set];
        if (state.model >= set.models.length) state.model = 0;
        var mod = set.models[state.model];
        chips.innerHTML = "";
        set.models.forEach(function (mm, i) {
          var c = el("button", { type: "button", role: "radio", "aria-checked": String(i === state.model), class: "modo-chip" + (i === state.model ? " is-on" : ""), text: mm.label });
          c.addEventListener("click", function () { state.model = i; draw(); });
          chips.appendChild(c);
        });
        stats.innerHTML = "";
        [["Spearman", mod.spearman, "rank agreement, 1 is perfect"], ["MMRV", mod.mmrv, "ranking mistakes weighted by size, 0 is perfect"], ["Mean gap", mod.gap, "average |imagined − true| coverage"]].forEach(function (k) {
          stats.appendChild(el("div", { class: "modo-stat" }, [el("b", { text: k[1].toFixed(2) }), el("span", { text: k[0] }), el("small", { text: k[2] })]));
        });
        var nodes = dots.querySelectorAll("g.modo-dot");
        mod.points.forEach(function (p, i) {
          var n = nodes[i];
          if (!n) {
            n = svg("g", { class: "modo-dot", tabindex: "0" });
            n.appendChild(svg("circle", { r: 7 }));
            dots.appendChild(n);
            n.addEventListener("mouseenter", function () { n._show(); });
            n.addEventListener("focus", function () { n._show(); });
            n.addEventListener("click", function () { n._show(); });
            n.addEventListener("mouseleave", tip.hide);
            n.addEventListener("blur", tip.hide);
          }
          n.setAttribute("class", "modo-dot " + (FAMILY[p.family] || "modo-c0"));
          n.style.transform = "translate(" + sx(p.true) + "px," + sy(p.imagined) + "px)";
          n.setAttribute("aria-label", p.policy + ": true " + p.true.toFixed(2) + ", imagined " + p.imagined.toFixed(2));
          n._show = function () {
            var r = wrap.getBoundingClientRect(), k = r.width / W;
            var d = p.imagined - p.true;
            tip.show(sx(p.true) * k, sy(p.imagined) * k,
              "<b>" + p.policy + "</b><br>True " + p.true.toFixed(2) + " · Imagined " + p.imagined.toFixed(2) +
              "<br><span class='" + (Math.abs(d) < 0.03 ? "ok" : d > 0 ? "hi" : "lo") + "'>" + (Math.abs(d) < 0.03 ? "about right" : d > 0 ? "over-rated by " + d.toFixed(2) : "under-rated by " + (-d).toFixed(2)) + "</span>");
          };
        });
        for (var j = mod.points.length; j < nodes.length; j++) nodes[j].remove();
        src.innerHTML = "Source: <a href='" + GH + "results/" + mod.file + "'>results/" + mod.file + "</a> (" + mod.seeds + " start states per policy).";
      }
      taskSel.addEventListener("change", function () { state.set = taskSel.value; state.model = 1; draw(); });
      draw();
    }).catch(function () { host.textContent = "Could not load the chart data."; });
  }

  function doseChart(host) {
    fetchJSON("assets/data/dose.json").then(function (data) {
      host.innerHTML = "";
      var rows = data.rows, metric = "spearman";
      var W = 560, H = 320, m = { l: 52, r: 16, t: 14, b: 44 };
      var s = svg("svg", { viewBox: "0 0 " + W + " " + H, class: "modo-chart__svg", role: "img", "aria-label": "Ranking agreement versus share of expert data" });
      var wrap = el("div", { class: "modo-chart__plot" }, [s]);
      var slider = el("input", { type: "range", min: 0, max: rows.length - 1, step: 1, value: 2, "aria-label": "Share of expert data", class: "modo-range" });
      var metricSel = el("select", { "aria-label": "Metric" }, [
        el("option", { value: "spearman", text: "Spearman (higher is better)" }),
        el("option", { value: "mmrv", text: "MMRV (lower is better)" }),
        el("option", { value: "mean_abs_gap", text: "Mean coverage gap (lower is better)" })
      ]);
      var out = el("div", { class: "modo-stats" });
      var src = el("p", { class: "modo-chart__src" });
      host.appendChild(el("div", { class: "modo-chart__controls" }, [
        el("label", { class: "modo-chart__label modo-chart__label--grow" }, [el("span", { text: "Expert data in training: " }), el("b", { class: "modo-dose-val" }), slider]),
        el("label", { class: "modo-chart__label" }, ["Show ", metricSel])
      ]));
      host.appendChild(out); host.appendChild(wrap); host.appendChild(src);
      var shares = rows.map(function (r) { return r.share; });
      var sx = function (v) { return m.l + (v / 80) * (W - m.l - m.r); };
      function draw() {
        while (s.firstChild) s.removeChild(s.firstChild);
        var lo = Infinity, hi = -Infinity;
        rows.forEach(function (r) { var v = r[metric]; lo = Math.min(lo, v.mean - v.std); hi = Math.max(hi, v.mean + v.std); });
        if (metric === "spearman") hi = 1; else lo = 0;
        var step = [0.005, 0.01, 0.02, 0.025, 0.05, 0.1, 0.2].filter(function (st) { return (hi - lo) / st <= 6; })[0] || 0.2;
        lo = Math.floor(lo / step + 1e-9) * step; hi = Math.ceil(hi / step - 1e-9) * step;
        var sy = function (v) { return H - m.b - (v - lo) / (hi - lo) * (H - m.t - m.b); };
        var g = svg("g"); s.appendChild(g);
        var yt = []; for (var k = lo; k <= hi + 1e-9; k += step) yt.push(+k.toFixed(3));
        axes(g, W, H, m, "Share of scripted-expert episodes in the world model's training data (%)", metric === "spearman" ? "Spearman" : metric === "mmrv" ? "MMRV" : "Mean gap", shares, yt, sx, sy);
        var band = rows.map(function (r) { return sx(r.share) + "," + sy(r[metric].mean + r[metric].std); }).concat(rows.slice().reverse().map(function (r) { return sx(r.share) + "," + sy(r[metric].mean - r[metric].std); }));
        g.appendChild(svg("polygon", { points: band.join(" "), class: "modo-band" }));
        g.appendChild(svg("polyline", { points: rows.map(function (r) { return sx(r.share) + "," + sy(r[metric].mean); }).join(" "), class: "modo-line" }));
        var orc = data.oracle[metric];
        if (orc !== undefined && orc >= lo && orc <= hi) {
          g.appendChild(svg("line", { x1: m.l, x2: W - m.r, y1: sy(orc), y2: sy(orc), class: "modo-ref" }));
          var t = svg("text", { x: W - m.r - 4, y: sy(orc) + (metric === "spearman" ? 14 : -6), class: "modo-tick", "text-anchor": "end" }); t.textContent = "physics oracle"; g.appendChild(t);
        }
        rows.forEach(function (r, i) {
          r[metric].values.forEach(function (v) { g.appendChild(svg("circle", { cx: sx(r.share), cy: sy(v), r: 2.6, class: "modo-seed" })); });
          var c = svg("circle", { cx: sx(r.share), cy: sy(r[metric].mean), r: i == slider.value ? 8 : 5, class: "modo-mean" + (i == slider.value ? " is-on" : ""), tabindex: "0", "aria-label": r.share + "% expert data" });
          c.addEventListener("click", function () { slider.value = i; update(); });
          g.appendChild(c);
        });
      }
      function update() {
        var r = rows[+slider.value];
        host.querySelector(".modo-dose-val").textContent = r.share + "%";
        out.innerHTML = "";
        [["Spearman", r.spearman.mean.toFixed(2) + " ± " + r.spearman.std.toFixed(2)], ["MMRV", r.mmrv.mean.toFixed(3)], ["Mean gap", r.mean_abs_gap.mean.toFixed(3)],
          ["Best planner inside the model", r.planner.toFixed(2), r.planner_true ? "true score in physics: " + r.planner_true.toFixed(2) : ""]].forEach(function (k) {
          out.appendChild(el("div", { class: "modo-stat" }, [el("b", { text: k[1] }), el("span", { text: k[0] }), k[2] ? el("small", { text: k[2] }) : null]));
        });
        src.innerHTML = r.n + " training seeds. Source: " + r.files.map(function (f) { return "<a href='" + GH + "results/" + f + "'>" + f + "</a>"; }).join(", ");
        draw();
      }
      slider.addEventListener("input", update);
      metricSel.addEventListener("change", function () { metric = metricSel.value; draw(); });
      update();
    }).catch(function () { host.textContent = "Could not load the chart data."; });
  }

  /* ---------- Count-up numbers and gentle reveal ---------- */
  function countUp() {
    document.querySelectorAll("[data-count]:not([data-bound])").forEach(function (n) {
      n.setAttribute("data-bound", "");
      var target = parseFloat(n.getAttribute("data-count")), dec = (n.getAttribute("data-count").split(".")[1] || "").length;
      var suffix = n.getAttribute("data-suffix") || "";
      if (REDUCED) { n.textContent = target.toFixed(dec) + suffix; return; }
      n.textContent = (0).toFixed(dec) + suffix;
      var io = onVisible(n, function (vis) {
        if (!vis || n._done) return; n._done = true; if (io) io.disconnect();
        var t0 = performance.now();
        (function step(t) {
          var k = Math.min(1, (t - t0) / 900), e = 1 - Math.pow(1 - k, 3);
          n.textContent = (target * e).toFixed(dec) + suffix;
          if (k < 1) requestAnimationFrame(step);
        })(t0);
      });
    });
    if (REDUCED) return;
    document.querySelectorAll(".md-typeset .grid.cards > ul > li, .modo-reveal").forEach(function (n) {
      if (n.dataset.reveal) return;
      n.dataset.reveal = "1"; n.classList.add("modo-pre");
      var io = onVisible(n, function (vis) { if (vis) { n.classList.add("modo-in"); if (io) io.disconnect(); } }, { threshold: 0.1 });
    });
  }

  /* ---------- 3D hero: a recorded MuJoCo rollout replayed with three.js ---------- */
  function hero(host) {
    if (host.dataset.ready) return;
    host.dataset.ready = "1";
    var gl;
    try { gl = !!document.createElement("canvas").getContext("webgl2"); } catch (e) { gl = false; }
    if (!gl) return; // keep the GIF fallback
    // "three" and "three/addons/" resolve through the import map in overrides/main.html.
    Promise.all([
      import("three"),
      import("three/addons/controls/OrbitControls.js"),
      fetchJSON(host.getAttribute("data-src"))
    ]).then(function (r) { build(r[0], r[1].OrbitControls, r[2]); }).catch(function () { /* keep fallback */ });

    function build(THREE, OrbitControls, D) {
      var dark = document.body.getAttribute("data-md-color-scheme") === "slate";
      var stage = el("div", { class: "modo-hero3d__stage" });
      var canvas = el("canvas", { class: "modo-hero3d__canvas", "aria-label": "3D replay of the scripted expert pushing the T-block onto its goal in MuJoCo" });
      stage.appendChild(canvas);
      var play = el("button", { type: "button", class: "modo-hero3d__btn", "aria-label": "Pause" });
      var scrub = el("input", { type: "range", min: 0, max: D.frames.length - 1, value: 0, step: 1, "aria-label": "Time step", class: "modo-range" });
      var cov = el("span", { class: "modo-hero3d__cov" });
      var view = el("button", { type: "button", class: "modo-hero3d__btn modo-hero3d__btn--text", text: "Top view" });
      var hud = el("div", { class: "modo-hero3d__hud" }, [play, scrub, cov, view]);
      var cap = el("p", { class: "modo-hero3d__cap", text: "Real MuJoCo rollout of the scripted planner (" + D.source.split(",").slice(2, 3).join("").trim() + "). Drag to orbit, scroll or pinch to zoom." });
      host.innerHTML = ""; host.appendChild(stage); host.appendChild(hud); host.appendChild(cap);
      host.classList.add("is-3d");

      var renderer = new THREE.WebGLRenderer({ canvas: canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      var scene = new THREE.Scene();
      var camera = new THREE.PerspectiveCamera(38, 1, 0.01, 10);
      camera.position.set(0.05, 0.74, 0.74);
      var controls = new OrbitControls(camera, canvas);
      controls.enableDamping = true; controls.minDistance = 0.35; controls.maxDistance = 1.6;
      controls.maxPolarAngle = Math.PI * 0.47; controls.target.set(0, 0, 0.02);
      controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.6;

      scene.add(new THREE.HemisphereLight(0xffffff, dark ? 0x202538 : 0xc9cfe6, dark ? 1.4 : 1.8));
      var sun = new THREE.DirectionalLight(0xffffff, 2.2);
      sun.position.set(0.4, 1.0, 0.3); sun.castShadow = true;
      sun.shadow.mapSize.set(1024, 1024);
      var sc = sun.shadow.camera; sc.left = sc.bottom = -0.5; sc.right = sc.top = 0.5; sc.near = 0.1; sc.far = 3;
      scene.add(sun);

      function mat(c, o) { return new THREE.MeshStandardMaterial(Object.assign({ color: c, roughness: 0.65, metalness: 0.05 }, o || {})); }
      var table = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.05, 0.9), mat(dark ? 0x2b3150 : 0xe8ebf5));
      table.position.y = -0.025; table.receiveShadow = true; scene.add(table);
      var rail = mat(dark ? 0x4a5385 : 0x9aa3c7);
      [[0, 0.355, 0.74, 0.03], [0, -0.355, 0.74, 0.03], [0.355, 0, 0.03, 0.68], [-0.355, 0, 0.03, 0.68]].forEach(function (r) {
        var m = new THREE.Mesh(new THREE.BoxGeometry(r[2], 0.044, r[3]), rail);
        m.position.set(r[0], 0.022, -r[1]); m.castShadow = m.receiveShadow = true; scene.add(m);
      });
      function tShape(h, material, cast) {
        var g = new THREE.Group();
        D.t_boxes.forEach(function (b) {
          var m = new THREE.Mesh(new THREE.BoxGeometry(2 * b[1][0], h, 2 * b[1][1]), material);
          m.position.set(b[0][0], h / 2, -b[0][1]); m.castShadow = cast; m.receiveShadow = true; g.add(m);
        });
        return g;
      }
      var goal = tShape(0.002, mat(0x2bbbad, { transparent: true, opacity: 0.55 }), false);
      goal.position.set(D.goal[0], 0.0005, -D.goal[1]); goal.rotation.y = D.goal[2]; scene.add(goal);
      var block = tShape(0.04, mat(0xf7a440, { roughness: 0.45 }), true); scene.add(block);
      var pusher = new THREE.Group();
      var pc = new THREE.Mesh(new THREE.CylinderGeometry(D.pusher_radius, D.pusher_radius, 0.044, 32), mat(0x4fa3ff, { roughness: 0.35 }));
      pc.position.y = 0.022; pc.castShadow = true; pusher.add(pc);
      var cap2 = new THREE.Mesh(new THREE.CylinderGeometry(0.011, 0.011, 0.012, 24), mat(0xffffff));
      cap2.position.y = 0.05; pusher.add(cap2); scene.add(pusher);
      var trailGeo = new THREE.BufferGeometry();
      var trailPos = new Float32Array(D.frames.length * 3);
      D.frames.forEach(function (f, i) { trailPos[3 * i] = f[0]; trailPos[3 * i + 1] = 0.002; trailPos[3 * i + 2] = -f[1]; });
      trailGeo.setAttribute("position", new THREE.BufferAttribute(trailPos, 3));
      var trail = new THREE.Line(trailGeo, new THREE.LineBasicMaterial({ color: 0x4fa3ff, transparent: true, opacity: 0.7 }));
      scene.add(trail);

      var t = 0, playing = !REDUCED, visible = true, last = performance.now(), hold = 0;
      function setFrame(i) {
        var f = D.frames[i];
        pusher.position.set(f[0], 0, -f[1]);
        block.position.set(f[2], 0, -f[3]); block.rotation.y = f[4];
        trailGeo.setDrawRange(0, i + 1);
        scrub.value = i;
        var c = D.coverage[Math.max(0, i - 1)] || 0;
        cov.textContent = "Goal coverage " + Math.round(c * 100) + "%";
      }
      function setPlay(p) { playing = p; play.innerHTML = p ? "&#10073;&#10073;" : "&#9654;"; play.setAttribute("aria-label", p ? "Pause" : "Play"); }
      play.addEventListener("click", function () { setPlay(!playing); });
      scrub.addEventListener("input", function () { setPlay(false); t = +scrub.value; setFrame(t); });
      var top = false;
      view.addEventListener("click", function () {
        top = !top; view.textContent = top ? "3D view" : "Top view";
        controls.autoRotate = !top && !REDUCED;
        if (top) camera.position.set(0, 0.95, 0.0001); else camera.position.set(0.05, 0.74, 0.74);
      });
      canvas.addEventListener("pointerdown", function () { controls.autoRotate = false; });
      setPlay(playing); setFrame(0);

      function resize() {
        var w = stage.clientWidth, h = stage.clientHeight;
        renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
      }
      if ("ResizeObserver" in window) new ResizeObserver(resize).observe(stage);
      resize();
      onVisible(stage, function (v) { visible = v; if (v) { last = performance.now(); loop(); } }, { threshold: 0.01 });
      var raf = 0;
      function loop() {
        cancelAnimationFrame(raf);
        if (!visible || !document.body.contains(canvas)) return;
        var now = performance.now(), dt = Math.min(0.1, (now - last) / 1000); last = now;
        if (playing) {
          if (t >= D.frames.length - 1) { hold += dt; if (hold > 1.6) { hold = 0; t = 0; } }
          else t = Math.min(D.frames.length - 1, t + dt / D.dt * 0.6);
          setFrame(Math.floor(t));
        }
        controls.update();
        renderer.render(scene, camera);
        raf = requestAnimationFrame(loop);
      }
      loop();
    }
  }

  function init() {
    shareBar();
    copyButtons();
    sortableTables();
    submitForm();
    document.querySelectorAll("[data-modo-chart=scatter]:not([data-ready])").forEach(function (h) { h.dataset.ready = "1"; scatterChart(h); });
    document.querySelectorAll("[data-modo-chart=dose]:not([data-ready])").forEach(function (h) { h.dataset.ready = "1"; doseChart(h); });
    document.querySelectorAll("#modo-hero").forEach(hero);
    countUp();
  }
  // The home, tasks, how-it-works and findings pages are hand-built (build_site.py), not MkDocs pages. Material's
  // instant navigation would fetch one and swap it into the docs layout, without its own styles and scripts
  // (the home page then shows only a huge logo). Links to them load the page normally instead.
  var HAND_BUILT = ["", "gallery/", "how-it-works/", "findings/"];
  function handBuilt(a) {
    if (!a || !a.href || a.target || a.hasAttribute("download")) return false;
    var root = siteRoot();
    if (a.href.indexOf(root) !== 0) return false;
    var rest = a.href.slice(root.length).replace(/[?#].*$/, "").replace(/index\.html$/, "");
    return HAND_BUILT.indexOf(rest) !== -1;
  }
  if (!window.__modoFullLoadLinks) {
    window.__modoFullLoadLinks = true;
    document.addEventListener("click", function (e) {
      if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      var a = e.target.closest && e.target.closest("a[href]");
      if (!handBuilt(a)) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      location.assign(a.href);
    }, true);   // capture phase: runs before Material's own click handler
  }

  if (window.document$ && window.document$.subscribe) window.document$.subscribe(init);
  else if (document.readyState !== "loading") init();
  else document.addEventListener("DOMContentLoaded", init);
})();

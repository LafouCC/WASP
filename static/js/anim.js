/* WASP project page: stepped, scroll-triggered SVG animations.
 * Each figure is drawn from a pure function of time t, so any frame can be shown exactly
 * (step buttons, reduced motion, and ?freeze=<id>:<t> for screenshots / GIF export). */
(function () {
  "use strict";
  var NS = "http://www.w3.org/2000/svg";

  /* ---------- tiny SVG + math helpers ---------- */
  function set(e, a) { for (var k in a) e.setAttribute(k, a[k]); return e; }
  function mk(p, tag, a) { var e = document.createElementNS(NS, tag); p.appendChild(e); return set(e, a || {}); }
  function txt(p, s, a) { var e = mk(p, "text", a); e.textContent = s; return e; }
  // Rich text: parts = ["plain", ["t−1", "sub"], ["Z", "it"], ["(0)", "sup"]]
  function rich(p, parts, a, fs) {
    var e = mk(p, "text", a), shift = 0;
    fs = fs || 12;
    parts.forEach(function (part) {
      var s = typeof part === "string" ? part : part[0];
      var kind = typeof part === "string" ? "" : part[1];
      var target = kind === "sub" ? 0.3 : kind === "sup" ? -0.42 : 0;
      var at = {};
      if (target !== shift) { at.dy = ((target - shift) * fs).toFixed(2); shift = target; }
      if (kind === "sub" || kind === "sup") at["font-size"] = (fs * 0.72).toFixed(1);
      if (kind === "it") { at["font-style"] = "italic"; at["class"] = "a-math"; }
      mk(e, "tspan", at).textContent = s;
    });
    return e;
  }
  function clamp(u) { return u < 0 ? 0 : u > 1 ? 1 : u; }
  function ease(u) { u = clamp(u); return u < 0.5 ? 4 * u * u * u : 1 - Math.pow(-2 * u + 2, 3) / 2; }
  function E(t, a, b) { return ease((t - a) / (b - a)); }
  function lerp(a, b, u) { return a + (b - a) * u; }
  function mix(a, b, u) { return [lerp(a[0], b[0], u), lerp(a[1], b[1], u), lerp(a[2], b[2], u)]; }
  function rgb(c) { return "rgb(" + Math.round(c[0]) + "," + Math.round(c[1]) + "," + Math.round(c[2]) + ")"; }
  function rnd(i) { var x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); }
  function pulse(t, a, b) { return E(t, a, (a + b) / 2) * (1 - E(t, (a + b) / 2, b)); }
  function arrow(p, x1, y1, x2, y2, id, a) {
    var at = {x1: x1, y1: y1, x2: x2, y2: y2, stroke: "#8a93a3", "stroke-width": 1.4, "marker-end": "url(#" + id + ")"};
    for (var k in a || {}) at[k] = a[k];
    return mk(p, "line", at);
  }
  function defs(svg, id) {
    var d = mk(svg, "defs");
    var m = mk(d, "marker", {id: id, viewBox: "0 0 10 10", refX: 8, refY: 5, markerUnits: "userSpaceOnUse", markerWidth: 7, markerHeight: 7, orient: "auto"});
    mk(m, "path", {d: "M0,0 L10,5 L0,10 z", fill: "#8a93a3"});
  }

  /* ---------- palette (matches the paper figures) ---------- */
  var C = {
    ink: [29, 36, 51], muted: [107, 114, 128], line: [214, 219, 226], idle: [238, 240, 244], white: [255, 255, 255],
    q: [240, 156, 82], qSoft: [253, 231, 211], qDeep: [214, 108, 38],
    v: [86, 136, 236], vSoft: [221, 231, 252], vDeep: [44, 96, 204],
    h: [140, 104, 216], hSoft: [240, 234, 252], hMid: [200, 182, 242],
    acc: [232, 116, 59], accSoft: [255, 243, 234], good: [34, 146, 96], grey: [150, 157, 168]
  };
  // LoRA-token columns come in 4 groups of 2 ranks: q·A, q·B, v·A, v·B
  function strong(c) { var g = Math.floor(c / 2); return [C.q, C.qDeep, C.v, C.vDeep][g]; }
  function soft(c) { return Math.floor(c / 2) < 2 ? C.qSoft : C.vSoft; }
  function groupStroke(g) { return g < 2 ? C.qDeep : C.vDeep; }

  // A LoRA "bow tie": factor A narrows d_in → r, factor B widens r → d_out (q in orange, v in blue)
  function bowtie(p) {
    var g = mk(p, "g");
    [[C.v, 6], [C.q, -6]].forEach(function (s) {
      var c = rgb(s[0]), dx = s[1];
      mk(g, "path", {d: "M" + (dx - 22) + ",-32L" + (dx + 22) + ",-32L" + (dx + 4) + ",0L" + (dx - 4) + ",0Z",
                     fill: c, "fill-opacity": 0.5, stroke: c, "stroke-width": 1.3, "stroke-linejoin": "round"});
      mk(g, "path", {d: "M" + (dx - 4) + ",0L" + (dx + 4) + ",0L" + (dx + 22) + ",32L" + (dx - 22) + ",32Z",
                     fill: c, "fill-opacity": 0.5, stroke: c, "stroke-width": 1.3, "stroke-linejoin": "round"});
    });
    txt(g, "A", {x: 34, y: -12, "class": "a-math", "font-size": 15, fill: "#4b5563"});
    txt(g, "B", {x: 34, y: 22, "class": "a-math", "font-size": 15, fill: "#4b5563"});
    return g;
  }

  /* ---------- the player ---------- */
  var ICON = {
    pause: '<svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><rect width="3.5" height="12" rx="1" fill="currentColor"/><rect x="6.5" width="3.5" height="12" rx="1" fill="currentColor"/></svg>',
    play: '<svg width="10" height="12" viewBox="0 0 10 12" aria-hidden="true"><path d="M1 .8L9.6 6 1 11.2z" fill="currentColor"/></svg>'
  };
  var registry = {};
  window.WASP_ANIM = registry;

  function mount(o) {
    var fig = document.getElementById(o.id);
    if (!fig) return;
    var svg = fig.querySelector("svg"), btn = fig.querySelector(".anim-play");
    var steps = fig.querySelectorAll(".anim-step");
    var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    var t = o.REST, want = !reduce, vis = false, started = false, raf = null, last = null, wide = null, S = null;

    function build() {
      var w = fig.clientWidth >= 760;
      if (w === wide) return;
      wide = w;
      while (svg.firstChild) svg.removeChild(svg.firstChild);
      defs(svg, o.id + "-arr");
      var root = mk(svg, "g");
      S = o.build(root, w, o.id + "-arr");
      S.root = root;
      set(svg, {viewBox: "0 0 " + S.W + " " + S.H});
    }
    function stepAt(x) { var k = 0; while (k + 1 < o.START.length && x >= o.START[k + 1]) k++; return k; }
    function render() {
      set(S.root, {opacity: Math.max(0, Math.min(1, t / 0.3, (o.T - t) / 0.5))});
      o.draw(S, t);
      var k = stepAt(t);
      Array.prototype.forEach.call(steps, function (b, j) {
        b.classList.toggle("on", j === k);
        b.setAttribute("aria-pressed", j === k ? "true" : "false");
      });
    }
    function frame(now) {
      if (last !== null) t += Math.min(0.1, (now - last) / 1000);
      last = now;
      if (t >= o.T) t -= o.T;
      render();
      raf = requestAnimationFrame(frame);
    }
    function sync() {
      btn.innerHTML = want ? ICON.pause : ICON.play;
      btn.setAttribute("aria-label", want ? "Pause animation" : "Play animation");
      if (want && vis && !raf) { last = null; raf = requestAnimationFrame(frame); }
      if (!(want && vis) && raf) { cancelAnimationFrame(raf); raf = null; }
    }
    btn.addEventListener("click", function () { want = !want; sync(); });
    Array.prototype.forEach.call(steps, function (b, k) {
      b.addEventListener("click", function () {
        // playing: replay from that step; paused: show how that step ends
        t = want ? o.START[k] : o.PREVIEW ? o.PREVIEW[k] :
          (k + 1 < o.START.length ? o.START[k + 1] - 0.05 : o.REST);
        render();
      });
    });
    if ("IntersectionObserver" in window) {
      new IntersectionObserver(function (es) {
        vis = es[es.length - 1].isIntersecting;
        if (vis && want && !started) { started = true; t = 0; }
        sync();
      }, {threshold: 0.3}).observe(fig);
    } else { vis = true; if (want) t = 0; }
    var rt = null;
    window.addEventListener("resize", function () {
      clearTimeout(rt);
      rt = setTimeout(function () { build(); render(); }, 150);
    });
    build();
    render();
    sync();
    registry[o.id] = {seek: function (s) { want = false; sync(); t = s; render(); }, T: o.T, REST: o.REST, START: o.START};
  }

  /* =====================================================================
   * Figure A: one pass, history → compact state → LoRA → personalized LLM
   * ===================================================================== */
  var CARDS = [["BREAKFAST BLEND", "“Love the bright citrus finish.”"], ["ESPRESSO", "“Too smoky for my taste.”"],
               ["LIGHT ROAST", "“Love those lemon notes.”"], ["FRENCH ROAST", "“One sip was roasty enough.”"]];
  var CW = 18, CH = 14, ROWS = 7, COLS = 8;
  function colX(c) { return Math.floor(c / 2) * 48 + (c % 2) * 21; }  // inside the 183-px-wide grid
  function cellW(r, c) { return 0.28 + 0.72 * rnd(r * 13 + c * 7 + 1); }

  function geoGen(wide) {
    var G, i, k;
    if (wide) {
      G = {W: 1000, H: 326, wide: true};
      G.heads = [[114, 28, "USER HISTORY"], [391, 28, "WASP HYPERNETWORK"], [637, 28, "LoRA ADAPTER"], [868, 28, "PERSONALIZED LLM"]];
      G.cards = []; for (i = 0; i < 4; i++) G.cards.push({x: 12, y: 46 + i * 50, w: 220, h: 45});
      G.tokX = 240;
      G.box = {x: 275, y: 44, w: 223, h: 236};
      G.tag = {x: 391, y: 66};
      G.grid = {x: 300, y: 100};
      G.layers = {x: 291, y: 158, rot: true};
      G.zLab = {x: 391, y: 244};
      G.hd = []; for (k = 0; k < 4; k++) G.hd.push({x: 530, y: 80 + k * 32, w: 50, h: 24});
      G.hdTop = false;
      G.tie = {x: 680, y: 136};
      G.tieLab = {x: 680, y: 194};
      G.decArrows = [[606, 136, 646, 136]];
      G.query = {x: 776, y: 46, w: 184, h: 28};
      G.llm = {x: 776, y: 122, w: 184, h: 66};
      G.arrows = [[868, 79, 868, 116]];
      G.install = [728, 136, 770, 136];
      G.ansBase = {x: 764, y: 225, w: 196, h: 32, lx: 766, ly: 219};
      G.ansPers = {x: 764, y: 280, w: 196, h: 32, lx: 766, ly: 274};
    } else {
      G = {W: 380, H: 772, wide: false};
      G.heads = [[134, 20, "USER HISTORY"], [190, 483, "LoRA ADAPTER"], [106, 620, "PERSONALIZED LLM"]];
      G.cards = []; for (i = 0; i < 4; i++) G.cards.push({x: 16, y: 30 + i * 46, w: 236, h: 43});
      G.tokX = 264;
      G.box = {x: 16, y: 232, w: 348, h: 234};
      G.boxHead = {x: 190, y: 254};
      G.tag = {x: 190, y: 270};
      G.grid = {x: 98, y: 300};
      G.layers = {x: 86, y: 358, rot: true};
      G.zLab = {x: 190, y: 435};
      G.hd = []; for (k = 0; k < 4; k++) G.hd.push({x: 20 + k * 58, y: 508, w: 50, h: 24});
      G.hdTop = true;
      G.tie = {x: 318, y: 551};
      G.tieLab = {x: 208, y: 596};
      G.decArrows = [[219, 551, 284, 551]];
      G.query = {x: 16, y: 634, w: 180, h: 28};
      G.llm = {x: 220, y: 634, w: 148, h: 84};
      G.arrows = [[200, 648, 215, 648]];
      G.install = [318, 590, 318, 628];
      G.ansBase = {x: 16, y: 684, w: 190, h: 32, lx: 18, ly: 678};
      G.ansPers = {x: 16, y: 736, w: 190, h: 32, lx: 18, ly: 730};
    }
    G.tok = [];
    G.cards.forEach(function (c, i) {
      for (var j = 0; j < 3; j++) G.tok.push({x: G.tokX, y: c.y + (c.h - 32) / 2 + j * 11, s: 10, card: i});
    });
    return G;
  }

  function buildGen(root, wide, arr) {
    var G = geoGen(wide), S = {G: G, W: G.W, H: G.H};
    G.heads.forEach(function (h) { txt(root, h[2], {x: h[0], y: h[1], "text-anchor": "middle", "class": "a-hdr"}); });

    // history cards
    S.cards = G.cards.map(function (c, i) {
      var g = mk(root, "g");
      mk(g, "rect", {x: c.x, y: c.y, width: c.w, height: c.h, rx: 9, fill: rgb(C.hSoft), stroke: rgb(C.hMid)});
      txt(g, CARDS[i][0], {x: c.x + 11, y: c.y + 16, "class": "a-prod"});
      txt(g, CARDS[i][1], {x: c.x + 11, y: c.y + 35, "class": "a-quote"});
      return g;
    });

    // hypernetwork box
    var B = G.box;
    S.box = mk(root, "rect", {x: B.x, y: B.y, width: B.w, height: B.h, rx: 14, fill: rgb(C.accSoft), stroke: rgb(C.q), "stroke-width": 1.4});
    if (G.boxHead) txt(root, "WASP HYPERNETWORK", {x: G.boxHead.x, y: G.boxHead.y, "text-anchor": "middle", "class": "a-hdr a-hdr-acc"});
    txt(root, "Attention over past interactions", {x: G.tag.x, y: G.tag.y, "text-anchor": "middle", "class": "a-small"});

    // column glows (inter-layer self-attention runs down each column)
    S.glow = [];
    for (var c = 0; c < COLS; c++) {
      S.glow.push(mk(root, "rect", {x: G.grid.x + colX(c) - 2.5, y: G.grid.y - 3, width: CW + 5, height: ROWS * 17 - 3 + 6, rx: 5,
                                    fill: rgb(strong(c)), opacity: 0}));
    }
    // Read the encoded history through one connector outside the token grid.
    S.read = mk(root, "g", {stroke: rgb(C.h), "stroke-width": 1.5, fill: "none"});
    if (wide) {
      var rowCenters = G.cards.map(function (card) { return card.y + card.h / 2; });
      rowCenters.forEach(function (y) {
        mk(S.read, "path", {d: "M252 " + y + " H265"});
      });
      mk(S.read, "path", {d: "M265 " + rowCenters[0] + " V" + rowCenters[3]});
      arrow(S.read, 265, 138, B.x - 3, 138, arr);
    } else {
      arrow(S.read, G.tokX + 5, 214, G.tokX + 5, B.y - 4, arr);
    }
    // token squares
    S.tok = G.tok.map(function (tk) {
      return mk(root, "rect", {x: tk.x, y: tk.y, width: tk.s, height: tk.s, rx: 2.5, fill: rgb(C.idle)});
    });
    // latent LoRA tokens
    S.cells = [];
    for (var rr = 0; rr < ROWS; rr++) {
      S.cells.push([]);
      for (c = 0; c < COLS; c++) {
        S.cells[rr].push(mk(root, "rect", {x: G.grid.x + colX(c), y: G.grid.y + rr * 17, width: CW, height: CH, rx: 3}));
      }
    }
    txt(root, "Latent tokens", {x: G.grid.x + 91, y: G.grid.y - 8, "text-anchor": "middle", "class": "a-col"});
    txt(root, "layers", {x: G.layers.x, y: G.layers.y, "text-anchor": "middle", "class": "a-small",
                         transform: "rotate(-90 " + G.layers.x + " " + G.layers.y + ")"});
    var stateLabel = mk(root, "g", {"text-anchor": "middle"});
    txt(stateLabel, "Fixed-size user state", {x: G.zLab.x, y: G.zLab.y, "class": "a-strong"});
    txt(stateLabel, "8.7 MB per user", {x: G.zLab.x, y: G.zLab.y + 17, "class": "a-state-size"});

    // decode heads + LoRA factors
    txt(root, "Decoding heads", {x: wide ? 555 : 132, y: wide ? 68 : 501, "text-anchor": "middle", "class": "a-lab"});
    S.hd = G.hd.map(function (h, g) {
      var gr = mk(root, "g");
      var r0 = mk(gr, "rect", {x: h.x, y: h.y, width: h.w, height: h.h, rx: 6, fill: "#fff", stroke: rgb(C.line)});
      mk(gr, "path", {d: "M" + (h.x + 12) + " " + (h.y + 12) + " h26", stroke: rgb(groupStroke(g)), "stroke-width": 3, "stroke-linecap": "round"});
      return r0;
    });
    S.decode = mk(root, "g");
    if (wide) {
      G.hd.forEach(function (head) {
        mk(S.decode, "path", {d: "M582 " + (head.y + head.h / 2) + " H606", stroke: "#8a93a3"});
      });
      mk(S.decode, "path", {d: "M606 92 V188", stroke: "#8a93a3"});
    } else {
      G.hd.forEach(function (head) {
        var x = head.x + head.w / 2;
        mk(S.decode, "path", {d: "M" + x + " 536 V551", stroke: "#8a93a3"});
      });
      mk(S.decode, "path", {d: "M45 551 H219", stroke: "#8a93a3"});
    }
    G.decArrows.forEach(function (a) { arrow(S.decode, a[0], a[1], a[2], a[3], arr); });
    S.tie = bowtie(root);
    S.tieLab = mk(root, "g");
    rich(S.tieLab, ["Adapter weights"], {x: G.tieLab.x, y: G.tieLab.y, "text-anchor": "middle", "class": "a-strong"}, 12.5);

    // personalized LLM
    var Q = G.query, L = G.llm;
    S.query = mk(root, "g");
    mk(S.query, "rect", {x: Q.x, y: Q.y, width: Q.w, height: Q.h, rx: 14, fill: rgb(C.hSoft), stroke: rgb(C.hMid)});
    mk(S.query, "circle", {cx: Q.x + 14, cy: Q.y + Q.h / 2, r: 6, fill: rgb(C.h)});
    txt(S.query, "Review a smoky roast", {x: Q.x + 26, y: Q.y + Q.h / 2 + 4, "class": "a-body"});
    mk(root, "rect", {x: L.x, y: L.y, width: L.w, height: L.h, rx: 10, fill: "#f4f7fc", stroke: "#a9bbdc", "stroke-width": 1.3});
    S.slotEmpty = mk(root, "g");
    mk(S.slotEmpty, "rect", {x: L.x + 8, y: L.y + 6, width: L.w - 16, height: 24, rx: 4, fill: "none", stroke: "#a9b2c0", "stroke-dasharray": "3 3"});
    txt(S.slotEmpty, "adapter slot", {x: L.x + L.w / 2, y: L.y + 6 + 17, "text-anchor": "middle", "class": "a-small"});
    S.slotFull = mk(root, "g", {opacity: 0});
    mk(S.slotFull, "rect", {x: L.x + 8, y: L.y + 6, width: (L.w - 16) / 2, height: 24, rx: 4, fill: rgb(C.q)});
    mk(S.slotFull, "rect", {x: L.x + L.w / 2, y: L.y + 6, width: (L.w - 16) / 2, height: 24, rx: 4, fill: rgb(C.v)});
    mk(S.slotFull, "rect", {x: L.x + L.w / 2 - 6, y: L.y + 6, width: 12, height: 24, fill: rgb(mix(C.q, C.v, 0.5))});
    rich(S.slotFull, ["Personal adapter"], {x: L.x + L.w / 2, y: L.y + 6 + 17, "text-anchor": "middle", "class": "a-on"}, 11);
    txt(root, "Frozen base LLM", {x: L.x + L.w / 2, y: L.y + 50, "text-anchor": "middle", "class": "a-strong"});
    S.arrows = G.arrows.map(function (a) { return arrow(root, a[0], a[1], a[2], a[3], arr, {opacity: 0}); });

    var AB = G.ansBase, AP = G.ansPers;
    S.base = mk(root, "g", {opacity: 0});
    txt(S.base, "Before personalization", {x: AB.lx, y: AB.ly, "class": "a-lab"});
    mk(S.base, "rect", {x: AB.x, y: AB.y, width: AB.w, height: AB.h, rx: 14, fill: "#f1f2f5", stroke: "#d6dae1"});
    txt(S.base, "“Love the smoky finish.”", {x: AB.x + AB.w / 2, y: AB.y + 21, "text-anchor": "middle", "class": "a-quote a-dim"});
    S.strike = mk(S.base, "line", {x1: AB.x + 15, x2: AB.x + AB.w - 15,
      y1: AB.y + 16, y2: AB.y + 16, stroke: "#757575", "stroke-width": 2,
      "stroke-linecap": "round", pathLength: 1, "stroke-dasharray": "1 1"});
    S.pers = mk(root, "g", {opacity: 0});
    rich(S.pers, ["After personalization"], {x: AP.lx, y: AP.ly, "class": "a-lab a-acc"}, 10);
    mk(S.pers, "rect", {x: AP.x, y: AP.y, width: AP.w, height: AP.h, rx: 14, fill: "#fff", stroke: rgb(C.acc), "stroke-width": 1.6});
    txt(S.pers, "“Too smoky. I miss citrus.”", {x: AP.x + AP.w / 2, y: AP.y + 21, "text-anchor": "middle", "class": "a-quote"});

    // Keep the adapter handoff in the empty lane between components.
    S.install = mk(root, "g");
    var link = G.install;
    arrow(S.install, link[0], link[1], link[2], link[3], arr);
    S.installDot = mk(S.install, "circle", {r: 3.2, fill: rgb(C.acc)});
    // Both responses use a common output port and enter the cards from the right.
    var outlet = wide ? 981 : 216;
    var edge = wide ? 965 : 210;
    var beforeY = AB.y + AB.h / 2, afterY = AP.y + AP.h / 2;
    S.beforeLink = mk(root, "g");
    mk(S.beforeLink, "path", {d: (wide ? "M964 169" : "M217 687") + " H" + outlet + " V" + beforeY,
      stroke: "#8a93a3", fill: "none"});
    arrow(S.beforeLink, outlet, beforeY, edge, beforeY, arr);
    S.afterLink = mk(root, "g");
    mk(S.afterLink, "line", {x1: outlet, y1: beforeY, x2: outlet, y2: afterY, stroke: "#8a93a3"});
    arrow(S.afterLink, outlet, afterY, edge, afterY, arr);
    // moving dots (on top)
    S.dots1 = G.tok.map(function () { return mk(root, "circle", {r: 3.2, fill: rgb(C.h), opacity: 0}); });
    S.dots3 = [0, 1, 2, 3].map(function (g) { return mk(root, "circle", {r: 3.6, fill: rgb(groupStroke(g)), opacity: 0}); });
    return S;
  }

  function drawGen(S, t) {
    var G = S.G, i, r, c, u;
    // 1 · encode
    S.cards.forEach(function (g, i) {
      u = E(t, 0.2 + i * 0.25, 0.6 + i * 0.25);
      set(g, {opacity: u, transform: "translate(" + (-8 * (1 - u)) + ",0)"});
    });
    G.tok.forEach(function (tk, k) {
      var a = 1.3 + tk.card * 0.38 + (k % 3) * 0.06, b = a + 0.55;
      var cd = G.cards[tk.card], x0 = cd.x + cd.w, y0 = cd.y + cd.h / 2, x1 = tk.x + tk.s / 2, y1 = tk.y + tk.s / 2;
      var m = E(t, a, b);
      set(S.dots1[k], {cx: lerp(x0, x1, m), cy: lerp(y0, y1, m), opacity: t > a && t < b + 0.05 ? 1 : 0});
      var lit = E(t, b - 0.05, b + 0.2);
      var read = pulse(t, 3.7 + rnd(k + 40) * 2.2, 4.5 + rnd(k + 40) * 2.2);  // tokens flash while being read
      set(S.tok[k], {fill: rgb(mix(mix(C.idle, C.hMid, lit), C.h, read * 0.8))});
    });
    // 2 · read: latent LoRA tokens cross-attend to the history, layer-wise self-attention runs down columns
    var on = E(t, 3.6, 4.0) * (1 - E(t, 6.5, 6.9));
    set(S.read, {opacity: on});
    S.glow.forEach(function (g, c) {
      set(g, {opacity: 0.22 * (pulse(t, 4.0 + c * 0.16, 4.9 + c * 0.16) + pulse(t, 5.4 + c * 0.16, 6.3 + c * 0.16))});
    });
    for (r = 0; r < ROWS; r++) {
      for (c = 0; c < COLS; c++) {
        var a = 3.9 + 2.3 * rnd(r * 31 + c * 17 + 5);
        var init = mix(soft(c), C.white, 0.35), fin = mix(soft(c), strong(c), cellW(r, c));
        set(S.cells[r][c], {fill: rgb(mix(init, fin, E(t, a, a + 0.5)))});
      }
    }
    // 3 · decode
    S.dots3.forEach(function (d, g) {
      var a = 7.4 + g * 0.18, b = a + 0.7, h = G.hd[g];
      var x0 = G.hdTop ? G.hd[g].x + G.hd[g].w / 2 : G.box.x + G.box.w + 2;
      var y0 = G.hdTop ? h.y - 4 : h.y + h.h / 2;
      var x1 = G.hdTop ? h.x + h.w / 2 : h.x, y1 = G.hdTop ? h.y : h.y + h.h / 2;
      var m = E(t, a, b);
      set(d, {cx: lerp(x0, x1, m), cy: lerp(y0, y1, m), opacity: t > a && t < b + 0.05 ? 1 : 0});
      u = E(t, b - 0.05, b + 0.2);
      set(S.hd[g], {fill: rgb(mix(C.white, g < 2 ? C.qSoft : C.vSoft, u)), stroke: rgb(mix(C.line, groupStroke(g), u))});
    });
    set(S.decode, {opacity: E(t, 8.3, 8.6)});
    var grow = E(t, 8.5, 9.3);
    // 4 · plug in: ΔW docks into the frozen LLM
    var mv = E(t, 11.4, 12.4);
    set(S.tie, {transform: "translate(" + G.tie.x + "," + G.tie.y + ") scale(" + Math.max(0.001, grow) + ")"});
    set(S.install, {opacity: E(t, 11.1, 11.4)});
    set(S.installDot, {cx: lerp(G.install[0], G.install[2], mv), cy: lerp(G.install[1], G.install[3], mv),
      opacity: mv > 0 && mv < 1 ? 1 : 0});
    set(S.tieLab, {opacity: E(t, 9.0, 9.4)});
    var full = E(t, 12.2, 12.6);
    set(S.slotFull, {opacity: full});
    set(S.slotEmpty, {opacity: full > 0 ? 0 : 1});
    set(S.query, {opacity: E(t, 10.3, 10.7)});
    S.arrows.forEach(function (a, k) { set(a, {opacity: E(t, 10.5 + k * 0.3, 10.8 + k * 0.3)}); });
    set(S.beforeLink, {opacity: E(t, 10.8, 11.2)});
    set(S.base, {opacity: E(t, 10.8, 11.2)});
    var crossed = E(t, 12.45, 13.2);
    set(S.strike, {"stroke-dashoffset": 1 - crossed, opacity: crossed > 0 ? 1 : 0});
    var reveal = E(t, 13.55, 14.05);
    set(S.afterLink, {opacity: reveal});
    set(S.pers, {opacity: reveal});
  }

  /* =====================================================================
   * Figure B: continual updates. The state queries only the new chunks.
   * ===================================================================== */
  var MR = 5, MC = 8, MW = 10, MH = 7;  // mini state grid
  function mColX(c) { return Math.floor(c / 2) * 27 + (c % 2) * 12; }  // 4 groups, width 103
  var CHANGED = [[0, 1], [1, 5], [2, 2], [2, 6], [3, 0], [3, 7], [4, 3], [1, 4], [4, 5]];
  function isChanged(r, c) { for (var i = 0; i < CHANGED.length; i++) if (CHANGED[i][0] === r && CHANGED[i][1] === c) return i; return -1; }

  function buildCont(root, wide, arr) {
    // The state travels along one row. Adapter generation branches below the update.
    var width = wide ? 820 : 360;
    var stateY = wide ? 178 : 188;
    var previousX = wide ? 116 : 53;
    var updateX = wide ? 401 : 174;
    var nextX = wide ? 681 : 294;
    var scale = wide ? 1 : .70;
    var firstX = wide ? 296 : 92;
    var secondX = wide ? 506 : 268;
    var cardWidth = wide ? 194 : 164;
    var tieY = stateY + (wide ? 102 : 87);
    var modelY = tieY + 82;
    var S = {W: width, H: modelY + 47, previousX: previousX, updateX: updateX,
      nextX: nextX, stateY: stateY, scale: scale};
    var muted = "#8a93a3";

    function label(parent, value, x, y, style) {
      return txt(parent, value, {x: x, y: y, "text-anchor": "middle", "class": style});
    }
    function stateGrid(parent, cx, cy) {
      var cells = [];
      for (var r = 0; r < MR; r++) {
        for (var c = 0; c < MC; c++) {
          cells.push(mk(parent, "rect", {x: cx - 51.5 + mColX(c), y: cy - 21 + r * 9,
            width: MW, height: MH, rx: 2}));
        }
      }
      return cells;
    }

    var stemY = wide ? 102 : 96;
    S.input = mk(root, "g", {fill: "none", stroke: muted, "stroke-width": 1.4});
    S.queryPaths = [firstX, secondX].map(function (cx) {
      return mk(S.input, "path", {d: "M" + updateX + " " + (stateY - 38 * scale) + " V" + stemY + " H" + cx + " V86",
        "marker-end": "url(#" + arr + ")"});
    });
    S.queryTraces = S.queryPaths.map(function (path) {
      return mk(S.input, "path", {d: path.getAttribute("d"), pathLength: 1, "stroke-width": 2.4});
    });
    S.queryLabel = txt(root, wide ? "Attend to pending chunks" : "Attend", {x: updateX + 7, y: stateY - 40 * scale - 8, "class": "a-lab"});
    S.cards = [firstX, secondX].map(function (cx, k) {
      var g = mk(root, "g");
      var box = mk(g, "rect", {x: cx - cardWidth / 2, y: 16, width: cardWidth, height: 65,
        rx: 9, fill: rgb(C.hSoft), stroke: rgb(C.hMid)});
      label(g, k ? "NEXT CHUNK · t" : "EARLIER CHUNK · t − 1", cx, 36, "a-prod");
      label(g, k ? "“I’m craving" : "“Still love those", cx, 55, "a-quote");
      label(g, k ? "a smoky roast.”" : "citrus notes.”", cx, 72, "a-quote");
      return {group: g, box: box};
    });
    S.queryDots = S.queryPaths.map(function () {
      return mk(root, "circle", {r: 4.2, stroke: "white", "stroke-width": 1});
    });

    var gx = wide ? 611 : 16, gy = wide ? 47 : 122, gw = wide ? 174 : 153;
    label(root, "Accumulated surprise", gx + gw / 2, gy - 9, "a-lab");
    mk(root, "rect", {x: gx, y: gy, width: gw, height: 7, rx: 3.5, fill: rgb(C.idle)});
    S.gauge = mk(root, "rect", {x: gx, y: gy, height: 7, rx: 3.5});
    mk(root, "path", {d: "M" + (gx + gw * 0.6) + " " + (gy - 3) + " v13", stroke: rgb(C.ink)});
    S.status = label(root, "", gx + gw / 2, gy + 24, "a-lab");
    S.gaugeWidth = gw;

    // Use matching frames and token coordinates at every time step.
    function stateFrame(x, title, active) {
      var frame = mk(root, "g", {transform: "translate(" + x + "," + stateY + ") scale(" + scale + ")"});
      mk(frame, "rect", {x: -65, y: -36, width: 130, height: 75, rx: 9,
        fill: active ? rgb(C.accSoft) : "white", stroke: active ? rgb(C.q) : rgb(C.line)});
      label(frame, title, 0, -17, "a-body");
      return frame;
    }
    var previous = stateFrame(previousX, "Previous state", false);
    label(root, "8.7 MB per user", previousX, stateY + 39 * scale + 16, "a-lab");
    S.previous = stateGrid(previous, 0, 9);
    S.block = stateFrame(updateX, "WASP update", true);
    var destination = stateFrame(nextX, "Next update", false);
    var edge = 69 * scale;
    S.stateArrow = arrow(root, previousX + edge, stateY, updateX - edge, stateY, arr);
    S.carryArrow = arrow(root, updateX + edge, stateY, nextX - edge, stateY, arr);
    S.timelineEnd = mk(root, "g");
    label(S.timelineEnd, "…", wide ? 786 : 351, stateY + 4, "a-strong");
    label(S.timelineEnd, "Time", wide ? 786 : 346, stateY + (wide ? 19 : 42), "a-lab");
    S.tokens = mk(root, "g");
    S.updated = stateGrid(S.tokens, 0, 9);
    S.carry = mk(root, "g");
    S.savedCells = stateGrid(S.carry, 0, 9);
    S.destination = destination;

    S.output = mk(root, "g");
    S.decodePath = arrow(S.output, updateX, stateY + 43 * scale, updateX, tieY - 30, arr);
    S.installPath = arrow(S.output, updateX, tieY + 30, updateX, modelY - 36, arr);
    S.decoded = mk(S.output, "g");
    var tie = bowtie(S.decoded);
    set(tie, {transform: "translate(" + updateX + "," + tieY + ") scale(.78)"});
    txt(S.decoded, "Decode adapter", {x: updateX + 38, y: tieY + 4, "class": "a-body"});
    S.signal = mk(S.output, "circle", {r: 3.5, fill: rgb(C.acc)});

    S.model = mk(root, "g");
    mk(S.model, "rect", {x: updateX - 74, y: modelY - 32, width: 148, height: 64, rx: 10,
      fill: "#f4f7fc", stroke: "#a9bbdc"});
    label(S.model, "Base LLM", updateX, modelY - 8, "a-strong");
    S.slot = mk(S.model, "rect", {x: updateX - 63, y: modelY + 2, width: 126, height: 22, rx: 4});
    S.adapter = label(S.model, "", updateX, modelY + 17, "a-body");
    return S;
  }

  function drawCont(S, t) {
    var watch = E(t, 0.2, 0.9), trigger = E(t, 4.7, 5.4);
    var transfer = E(t, 8.4, 9.5), query = E(t, 9.5, 10.2);
    var installed = E(t, 16.0, 16.9);
    set(S.cards[0].group, {opacity: watch});
    set(S.cards[1].group, {opacity: trigger});
    set(S.cards[0].box, {"stroke-dasharray": t > 2.7 && t < 8.7 ? "4 3" : "none"});
    var surprise = (0.32 * E(t, 1.0, 2.5) + 0.55 * E(t, 5.5, 7.0)) * (1 - installed);
    set(S.gauge, {width: surprise * S.gaugeWidth, fill: rgb(surprise >= 0.6 ? C.acc : C.hMid)});
    S.status.textContent = installed > 0 ? "Reset after update" :
      surprise >= 0.6 ? "Threshold crossed · update" : t >= 2.5 ? "Below threshold · wait" : "";
    set(S.input, {opacity: query});
    set(S.queryLabel, {opacity: query});
    // The carried state queries each chunk, then the attended evidence returns.
    S.queryPaths.forEach(function (path, i) {
      var elapsed = t - 9.65 - i * .18;
      var outward = E(elapsed, 0, 1.15);
      var returning = E(elapsed, 1.3, 2.55);
      var attention = E(elapsed, .7, 1.15) * (1 - E(elapsed, 1.55, 2.55));
      var distance = outward - returning;
      var color = rgb(returning > 0 ? C.h : C.acc);
      var visibility = E(elapsed, 0, .13) * (1 - E(elapsed, 2.42, 2.55));
      var point = path.getPointAtLength(path.getTotalLength() * distance);
      set(S.queryTraces[i], {stroke: color, "stroke-dasharray": distance + " 2", opacity: .75 * visibility});
      set(S.queryDots[i], {cx: point.x, cy: point.y, fill: color, opacity: visibility});
      set(S.cards[i].box, {stroke: rgb(mix(C.hMid, C.h, attention)), "stroke-width": 1 + 1.8 * attention});
    });
    var carry = E(t, 16.9, 18.5);
    var currentX = lerp(S.previousX, S.updateX, transfer);
    var carriedX = lerp(S.updateX, S.nextX, carry);
    set(S.tokens, {transform: "translate(" + currentX + "," + S.stateY + ") scale(" + S.scale + ")"});
    set(S.carry, {transform: "translate(" + carriedX + "," + S.stateY + ") scale(" + S.scale + ")",
      opacity: E(t, 16.9, 17.15)});
    set(S.carryArrow, {opacity: carry});
    set(S.timelineEnd, {opacity: carry});
    set(S.destination, {opacity: carry});
    set(S.stateArrow, {opacity: transfer});
    set(S.block, {opacity: transfer});
    S.previous.forEach(function (cell, i) {
      var r = Math.floor(i / MC), c = i % MC;
      var initial = 0.25 + 0.75 * rnd(r * 11 + c * 5 + 2);
      var index = isChanged(r, c);
      var start = 12.65 + index * 0.13;
      var amount = index >= 0 ? E(t, start, start + 1.2) : 0;
      var flash = index >= 0 ? pulse(t, start, start + 1.5) : 0;
      var revised = lerp(initial, initial > 0.55 ? 0 : 1, amount);
      var color = mix(soft(c), strong(c), revised);
      set(cell, {fill: rgb(mix(soft(c), strong(c), initial))});
      set(S.updated[i], {fill: rgb(mix(color, [255, 199, 51], flash)), opacity: transfer,
        stroke: "#55376e", "stroke-width": 0.9 + flash, "stroke-opacity": amount * .85});
      set(S.savedCells[i], {fill: rgb(color), stroke: "#55376e", "stroke-opacity": amount * .85});
    });
    var decoding = E(t, 14.9, 15.7), applying = E(t, 15.8, 16.6);
    set(S.output, {opacity: E(t, 14.7, 15.0)});
    set(S.decoded, {opacity: E(t, 15.4, 15.8)});
    set(S.installPath, {opacity: E(t, 15.7, 15.9)});
    set(S.model, {opacity: applying});
    var path = t < 15.8 ? S.decodePath : S.installPath;
    var progress = t < 15.8 ? decoding : applying;
    var signal = path.getPointAtLength(path.getTotalLength() * progress);
    set(S.signal, {cx: signal.x, cy: signal.y, opacity: progress > 0 && progress < 1 ? 1 : 0});
    set(S.slot, {fill: rgb(mix(C.idle, C.qSoft, installed))});
    S.adapter.textContent = installed < 0.5 ? "Current adapter" : "Updated adapter";
  }

  /* ---------- capture mode for GIF / screenshot export: ?only=<id>&freeze=<t> ---------- */
  var qs = new URLSearchParams(window.location.search);
  var only = qs.get("only");
  if (only) {
    var f = document.getElementById(only);
    if (f) {
      document.body.innerHTML = "";
      document.body.className = "capture";
      document.body.appendChild(f);
    }
  }

  mount({id: "anim-gen", T: 16.4, REST: 14.6, START: [0, 3.4, 7.2, 10.2], build: buildGen, draw: drawGen});
  mount({id: "anim-cont", T: 20.2, REST: 19.2, START: [0, 4.6, 8.4, 12.6],
    PREVIEW: [3.2, 7.4, 11.2, 19.2], build: buildCont, draw: drawCont});

  var fz = qs.get("freeze");
  if (fz !== null) {
    Object.keys(registry).forEach(function (id) {
      var v = fz.indexOf(":") >= 0 ? (fz.split(":")[0] === id ? parseFloat(fz.split(":")[1]) : null) : parseFloat(fz);
      if (v !== null && !isNaN(v)) registry[id].seek(v);
    });
  }
})();

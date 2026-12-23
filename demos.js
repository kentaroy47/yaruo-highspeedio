/* ============================================================================
 * やる夫で学ぶ高速メモリ I/O — Interactive Toggleable Demos (Zero-Dependency)
 * Offline & file:// compatible Vanilla JS IIFE (Light/Dark + Retina + Mobile)
 * ============================================================================ */
(function () {
  "use strict";

  var REGISTRY = Object.create(null);
  var MOUNTED = [];

  function isDark() {
    return document.documentElement.getAttribute("data-theme") === "dark";
  }

  function getPalette() {
    var d = isDark();
    return {
      dark: d,
      bg: d ? "#0b1220" : "#ffffff",
      panel: d ? "#111b2e" : "#f8fafc",
      surface: d ? "#1e293b" : "#f1f5f9",
      border: d ? "#334155" : "#cbd5e1",
      grid: d ? "#1f2e45" : "#e2e8f0",
      axis: d ? "#94a3b8" : "#64748b",
      text: d ? "#e5e7eb" : "#0f172a",
      muted: d ? "#94a3b8" : "#475569",
      blue: d ? "#60a5fa" : "#2563eb",
      blueSoft: d ? "rgba(96,165,250,0.20)" : "rgba(37,99,235,0.14)",
      green: d ? "#4ade80" : "#15803d",
      greenSoft: d ? "rgba(74,222,128,0.18)" : "rgba(21,128,61,0.13)",
      red: d ? "#f87171" : "#dc2626",
      redSoft: d ? "rgba(248,113,113,0.22)" : "rgba(220,38,38,0.14)",
      orange: d ? "#fb923c" : "#ea580c",
      orangeSoft: d ? "rgba(251,146,60,0.20)" : "rgba(234,88,12,0.14)",
      purple: d ? "#a78bfa" : "#7c3aed",
      purpleSoft: d ? "rgba(167,139,250,0.20)" : "rgba(124,58,237,0.14)",
      teal: d ? "#2dd4bf" : "#0d9488",
      yellow: d ? "#facc15" : "#ca8a04",
      maskFill: d ? "rgba(248,113,113,0.22)" : "rgba(220,38,38,0.16)"
    };
  }

  // Numerical Recipes erfcc(x): relative error < 1.2e-7 for ALL x (valid down to 1e-300!)
  function erfc(x) {
    var z = Math.abs(x);
    var t = 1.0 / (1.0 + 0.5 * z);
    var ans = t * Math.exp(
      -z * z - 1.26551223 +
      t * (1.00002368 +
      t * (0.37409196 +
      t * (0.09678418 +
      t * (-0.18628806 +
      t * (0.27886807 +
      t * (-1.13520398 +
      t * (1.48851587 +
      t * (-0.82215223 +
      t * 0.17087277))))))))
    );
    return x >= 0 ? ans : 2.0 - ans;
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : (v > hi ? hi : v);
  }

  function el(tag, attrs) {
    var node = document.createElement(tag);
    if (attrs) {
      var keys = Object.keys(attrs);
      for (var i = 0; i < keys.length; i++) {
        var k = keys[i];
        var v = attrs[k];
        if (v == null || v === false) continue;
        if (k === "class") node.className = v;
        else if (k === "text") node.textContent = v;
        else if (k === "html") node.innerHTML = v;
        else if (k === "style" && typeof v === "object") {
          var sk = Object.keys(v);
          for (var j = 0; j < sk.length; j++) node.style[sk[j]] = v[sk[j]];
        } else if (k.slice(0, 2) === "on" && typeof v === "function") {
          node.addEventListener(k.slice(2).toLowerCase(), v);
        } else if (k === "value") {
          node.value = v;
        } else {
          node.setAttribute(k, v === true ? "" : String(v));
        }
      }
    }
    for (var a = 2; a < arguments.length; a++) {
      var child = arguments[a];
      if (child == null || child === false) continue;
      if (Array.isArray(child)) {
        for (var c = 0; c < child.length; c++) {
          if (child[c] != null) node.appendChild(typeof child[c] === "string" ? document.createTextNode(child[c]) : child[c]);
        }
      } else {
        node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
      }
    }
    return node;
  }

  function bindCanvas(canvas, heightSpec, onDraw) {
    var ctx = canvas.getContext("2d");
    var lastW = 0, lastH = 0;

    function redraw() {
      var parent = canvas.parentElement;
      var cssW = Math.max(260, Math.floor((parent ? parent.clientWidth : 640) || canvas.clientWidth || 640));
      var cssH = typeof heightSpec === "function" ? Math.round(heightSpec(cssW)) : heightSpec;
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      if (cssW !== lastW || cssH !== lastH || canvas.width !== Math.round(cssW * dpr)) {
        canvas.style.width = cssW + "px";
        canvas.style.height = cssH + "px";
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
        lastW = cssW;
        lastH = cssH;
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, cssW, cssH);
      onDraw(ctx, cssW, cssH, getPalette());
    }

    var ro = null;
    if (typeof ResizeObserver !== "undefined" && canvas.parentElement) {
      ro = new ResizeObserver(function () {
        if (canvas.offsetParent !== null) redraw();
      });
      ro.observe(canvas.parentElement);
    } else {
      window.addEventListener("resize", redraw);
    }

    var onTheme = function () {
      if (canvas.offsetParent !== null) redraw();
    };
    window.addEventListener("ddr-theme-change", onTheme);

    return {
      redraw: redraw,
      destroy: function () {
        if (ro) ro.disconnect();
        window.removeEventListener("ddr-theme-change", onTheme);
      }
    };
  }

  function createLoop(cardEl, onTick) {
    var rafId = 0;
    var playing = false;
    var visible = true;
    var lastTs = 0;

    var io = null;
    if (typeof IntersectionObserver !== "undefined") {
      io = new IntersectionObserver(function (entries) {
        visible = entries[0] ? entries[0].isIntersecting : true;
        if (visible && playing && cardEl.open && !rafId) {
          lastTs = 0;
          rafId = requestAnimationFrame(step);
        }
      }, { threshold: 0.05 });
      io.observe(cardEl);
    }

    cardEl.addEventListener("toggle", function () {
      if (!cardEl.open && rafId) {
        cancelAnimationFrame(rafId);
        rafId = 0;
      } else if (cardEl.open && playing && visible && !rafId) {
        lastTs = 0;
        rafId = requestAnimationFrame(step);
      }
    });

    function step(ts) {
      rafId = 0;
      if (!playing || !visible || !cardEl.open) return;
      var dt = lastTs ? Math.min((ts - lastTs) / 1000, 0.06) : 0.016;
      lastTs = ts;
      onTick(dt, ts);
      if (playing && visible && cardEl.open) {
        rafId = requestAnimationFrame(step);
      }
    }

    return {
      start: function () {
        if (playing) return;
        playing = true;
        lastTs = 0;
        if (visible && cardEl.open && !rafId) rafId = requestAnimationFrame(step);
      },
      stop: function () {
        playing = false;
        if (rafId) {
          cancelAnimationFrame(rafId);
          rafId = 0;
        }
      },
      isRunning: function () { return playing; }
    };
  }

  function roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  function drawArrow(ctx, x1, y1, x2, y2, color, lw, head) {
    var hl = head || 7;
    var ang = Math.atan2(y2 - y1, x2 - x1);
    ctx.save();
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = lw || 2;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(x2, y2);
    ctx.lineTo(x2 - hl * Math.cos(ang - 0.42), y2 - hl * Math.sin(ang - 0.42));
    ctx.lineTo(x2 - hl * Math.cos(ang + 0.42), y2 - hl * Math.sin(ang + 0.42));
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  var HELPERS = {
    isDark: isDark,
    getPalette: getPalette,
    erfc: erfc,
    clamp: clamp,
    el: el,
    bindCanvas: bindCanvas,
    createLoop: createLoop,
    roundRect: roundRect,
    drawArrow: drawArrow
  };

  function mountCard(card) {
    if (card.dataset.demoMounted === "1") {
      if (card._demoOnOpen) card._demoOnOpen();
      return;
    }
    var id = card.dataset.demo;
    var fn = REGISTRY[id];
    var mountEl = card.querySelector(".demo-mount");
    if (!fn || !mountEl) return;
    card.dataset.demoMounted = "1";
    var handle = fn(mountEl, card, HELPERS) || {};
    card._demoOnOpen = handle.redraw || null;
    MOUNTED.push(handle);
    if (handle.redraw) {
      requestAnimationFrame(function () { handle.redraw(); });
    }
  }

  function boot() {
    var cards = document.querySelectorAll("details.demo-card[data-demo]");
    for (var i = 0; i < cards.length; i++) {
      (function (card) {
        var cta = card.querySelector(".demo-cta");
        function syncCta() {
          if (cta) cta.textContent = card.open ? "閉じる ▲" : "開いて触る ▼";
        }
        syncCta();
        card.addEventListener("toggle", function () {
          syncCta();
          if (card.open) mountCard(card);
        });
        if (card.open) mountCard(card);
      })(cards[i]);
    }
  }

  window.__DDR_DEMO_RUNTIME__ = {
    register: function (id, mountFn) { REGISTRY[id] = mountFn; },
    helpers: HELPERS,
    boot: boot,
    ids: function () { return Object.keys(REGISTRY); }
  };
})();

/* ============================================================================
 * やる夫で学ぶ高速メモリ I/O — Interactive Demos Part 1 (Tier-1)
 * 1. pod12_dbi      (Ch.5 §5.1: SSTL-15 vs POD12 + DBI 直流電流シミュレータ)
 * 2. pi_mixer       (Ch.7 §7.2: 64-Step CML Phase Interpolator 回転＆無ヒゲ体験)
 * 3. dqs_gate       (Ch.7 §7.3: DQS Gate 普通のAND vs 負レベル透過ラッチ)
 * 4. bathtub_dj_rj  (Ch.8 §8.2: アイパターン ⇔ バスタブカーブ DJ vs RJ)
 * ============================================================================ */
(function () {
  "use strict";

  var RT = window.__DDR_DEMO_RUNTIME__;
  if (!RT) return;

  var FONT = "'Noto Sans JP','Hiragino Kaku Gothic ProN','Yu Gothic',sans-serif";
  var MONO = "'JetBrains Mono',ui-monospace,SFMono-Regular,Menlo,monospace";
  var TWO_PI = Math.PI * 2;

  var SUP_MAP = {
    "0": "⁰", "1": "¹", "2": "²", "3": "³", "4": "⁴",
    "5": "⁵", "6": "⁶", "7": "⁷", "8": "⁸", "9": "⁹", "-": "⁻", "+": ""
  };

  function toSup(str) {
    var s = String(str);
    var out = "";
    for (var i = 0; i < s.length; i++) {
      out += SUP_MAP[s[i]] != null ? SUP_MAP[s[i]] : s[i];
    }
    return out;
  }

  function fmtSci(val) {
    if (!isFinite(val) || val <= 0 || val < 1e-30) return "< 10" + toSup("-30");
    if (val >= 0.01) return val.toFixed(3);
    var exp = Math.floor(Math.log(val) / Math.LN10);
    var mant = val / Math.pow(10, exp);
    if (mant >= 9.95) {
      mant = 1.0;
      exp += 1;
    }
    return mant.toFixed(1) + "×10" + toSup(exp);
  }

  function makeMetric(H, label, initVal) {
    var valEl = H.el("div", { class: "demo-metric-val", text: initVal || "" });
    var box = H.el("div", { class: "demo-metric" },
      H.el("div", { class: "demo-metric-label", text: label }),
      valEl
    );
    return {
      box: box,
      valEl: valEl,
      set: function (text, stateCls) {
        valEl.textContent = text;
        box.className = "demo-metric" + (stateCls ? " " + stateCls : "");
      }
    };
  }

  function drawPill(ctx, H, cx, cy, text, bg, border, fg, font) {
    ctx.save();
    ctx.font = font || ("700 11.5px " + FONT);
    var tw = ctx.measureText(text).width;
    var pw = tw + 14;
    var ph = 20;
    H.roundRect(ctx, cx - pw / 2, cy - ph / 2, pw, ph, 6);
    ctx.fillStyle = bg;
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, cy + 0.5);
    ctx.restore();
  }

  /* ==========================================================================
   * 1. pod12_dbi — SSTL-15 vs POD12 + DBI 直流電流シミュレータ
   * ========================================================================== */
  RT.register("pod12_dbi", function (mountEl, cardEl, H) {
    var SSTL_HIZ = 7.8;                 // mA/pin (1.5V / 192Ω)
    var SSTL_ACT = 12.4;                // mA/pin (signal 9.1 + RX divider 3.3)
    var POD_ZERO = 1200.0 / (34.3 + 48.0); // 14.5808 mA/pin (~14.6 mA)

    var state = {
      bits: [1, 0, 1, 0, 1, 0, 1, 0],   // DQ7..DQ0 (0xAA)
      hiZ: false,
      dbiOn: false
    };

    var hexValEl = H.el("span", { class: "demo-val", text: "0xAA" });
    var bitBtns = [];
    var bitRow = H.el("div", { class: "demo-bit-row" });

    for (var i = 0; i < 8; i++) {
      (function (idx) {
        var bitNum = 7 - idx;
        var smallEl = H.el("small", { text: "DQ" + bitNum });
        var numEl = H.el("span", { text: String(state.bits[idx]) });
        var btn = H.el("button", {
          type: "button",
          class: "demo-bit-btn",
          title: "DQ" + bitNum + " を 0/1 反転",
          onclick: function () {
            if (state.hiZ) {
              state.hiZ = false;
            } else {
              state.bits[idx] = state.bits[idx] ? 0 : 1;
            }
            update();
          }
        }, smallEl, numEl);
        bitBtns.push({ btn: btn, numEl: numEl });
        bitRow.appendChild(btn);
      })(i);
    }
    bitRow.appendChild(hexValEl);

    var dbiBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      onclick: function () {
        state.dbiOn = !state.dbiOn;
        update();
      }
    });

    function makePresetBtn(label, onClick) {
      return H.el("button", { type: "button", class: "demo-btn", text: label, onclick: onClick });
    }

    var presetBtns = {
      all0: makePresetBtn("全0 (0x00)", function () {
        state.hiZ = false;
        state.bits = [0, 0, 0, 0, 0, 0, 0, 0];
        update();
      }),
      all1: makePresetBtn("全1 (0xFF)", function () {
        state.hiZ = false;
        state.bits = [1, 1, 1, 1, 1, 1, 1, 1];
        update();
      }),
      alt: makePresetBtn("交互 (0xAA)", function () {
        state.hiZ = false;
        state.bits = [1, 0, 1, 0, 1, 0, 1, 0];
        update();
      }),
      hiz: makePresetBtn("待機 (Hi-Z)", function () {
        state.hiZ = true;
        update();
      }),
      rand: makePresetBtn("ランダム", function () {
        state.hiZ = false;
        for (var k = 0; k < 8; k++) state.bits[k] = Math.random() < 0.5 ? 0 : 1;
        update();
      })
    };

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "送信データ" }),
        bitRow
      )
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "プリセット" }),
        presetBtns.all0, presetBtns.all1, presetBtns.alt, presetBtns.hiz, presetBtns.rand
      ),
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "反転機能" }),
        dbiBtn
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mSstl = makeMetric(H, "SSTL-15 (8ピン)");
    var mPod = makeMetric(H, "POD12 現在 (9ピン)");
    var mPower = makeMetric(H, "64-bit バス換算電力");
    var mSave = makeMetric(H, "SSTL-15 比 電流削減");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mSstl.box, mPod.box, mPower.box, mSave.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function compute() {
      var zerosRaw = 0;
      var byteVal = 0;
      for (var k = 0; k < 8; k++) {
        if (state.bits[k] === 0) zerosRaw++;
        byteVal = (byteVal << 1) | state.bits[k];
      }
      var inverted = (!state.hiZ) && state.dbiOn && (zerosRaw >= 5);
      var wireBits = [];
      for (var k2 = 0; k2 < 8; k2++) {
        wireBits.push(inverted ? (1 - state.bits[k2]) : state.bits[k2]);
      }
      var dbiPin = state.hiZ ? null : (inverted ? 0 : 1);
      var sstlPerPin = state.hiZ ? SSTL_HIZ : SSTL_ACT;
      var sstlTotal = 8 * sstlPerPin;
      var podRawTotal = state.hiZ ? 0 : zerosRaw * POD_ZERO;
      var dbiWireZeros = state.hiZ ? 0 : (zerosRaw >= 5 ? (8 - zerosRaw) + 1 : zerosRaw);
      var podDbiTotal = dbiWireZeros * POD_ZERO;
      var podCurrTotal = state.dbiOn ? podDbiTotal : podRawTotal;
      var podActivePins = state.hiZ ? 0 : (state.dbiOn ? dbiWireZeros : zerosRaw);
      var pSstl_mW = sstlTotal * 8 * 1.5;
      var pPod_mW = podCurrTotal * 8 * 1.2;
      var savePct = (1 - podCurrTotal / sstlTotal) * 100;
      var powerSavePct = (1 - pPod_mW / pSstl_mW) * 100;
      return {
        zerosRaw: zerosRaw,
        byteVal: byteVal,
        hex: "0x" + ("0" + byteVal.toString(16).toUpperCase()).slice(-2),
        inverted: inverted,
        wireBits: wireBits,
        dbiPin: dbiPin,
        sstlPerPin: sstlPerPin,
        sstlTotal: sstlTotal,
        podRawTotal: podRawTotal,
        podDbiTotal: podDbiTotal,
        podCurrTotal: podCurrTotal,
        podActivePins: podActivePins,
        pSstl_mW: pSstl_mW,
        pPod_mW: pPod_mW,
        savePct: savePct,
        powerSavePct: powerSavePct
      };
    }

    function drawPinCard(ctx, x, y, w, h, P, opts) {
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = opts.borderColor || P.border;
      ctx.lineWidth = 1.3;
      ctx.stroke();

      // Header
      ctx.fillStyle = opts.titleColor || P.text;
      ctx.font = "800 " + (w < 300 ? "11.5px " : "12.5px ") + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(opts.title, x + 10, y + 8);

      if (opts.badge) {
        drawPill(ctx, H, x + w - opts.badgeOffset, y + 15, opts.badge.text, opts.badge.bg, opts.badge.border, opts.badge.fg, "700 11px " + FONT);
      }

      // Top supply / termination rail
      var railY = y + 36;
      ctx.strokeStyle = opts.railColor;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(x + 10, railY);
      ctx.lineTo(x + w - 10, railY);
      ctx.stroke();

      ctx.fillStyle = opts.railColor;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(opts.railLabel, x + 10, railY - 2);

      // Pin columns
      var pins = opts.pins;
      var n = pins.length;
      var padX = 10;
      var availW = w - padX * 2;
      var colW = availW / n;
      var boxTop = railY + 12;
      var boxH = 26;
      var arrowTop = boxTop + boxH + 6;
      var arrowBot = y + h - 36;

      for (var p = 0; p < n; p++) {
        var pin = pins[p];
        var cx = x + padX + colW * (p + 0.5);
        var bw = Math.min(30, colW - 4);

        if (pin.dividerBefore) {
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = P.border;
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(x + padX + colW * p, railY + 4);
          ctx.lineTo(x + padX + colW * p, y + h - 24);
          ctx.stroke();
          ctx.restore();
        }

        // Stem from rail
        ctx.strokeStyle = pin.active ? P.red : (pin.dim ? P.grid : P.border);
        ctx.lineWidth = pin.active ? 1.8 : 1.1;
        ctx.beginPath();
        ctx.moveTo(cx, railY);
        ctx.lineTo(cx, boxTop);
        ctx.stroke();

        // Pin bit box
        H.roundRect(ctx, cx - bw / 2, boxTop, bw, boxH, 5);
        if (pin.dim) {
          ctx.fillStyle = P.surface;
          ctx.strokeStyle = P.grid;
        } else if (pin.active) {
          ctx.fillStyle = P.redSoft;
          ctx.strokeStyle = P.red;
        } else {
          ctx.fillStyle = P.blueSoft;
          ctx.strokeStyle = P.blue;
        }
        ctx.lineWidth = 1.4;
        ctx.fill();
        ctx.stroke();

        // Wire bit value inside box
        ctx.fillStyle = pin.dim ? P.muted : (pin.active ? P.red : P.blue);
        ctx.font = "800 12px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(pin.bitText, cx, boxTop + boxH / 2 + 0.5);

        // Current arrow or 0 mA indicator
        if (pin.active && !pin.dim) {
          var arrCol = pin.isHiz ? P.orange : P.red;
          H.drawArrow(ctx, cx, arrowTop, cx, arrowBot - 2, arrCol, 2.3, 6);
        } else if (!pin.dim) {
          ctx.fillStyle = P.blue;
          ctx.font = "700 11px " + MONO;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("0mA", cx, (arrowTop + arrowBot) / 2);
        } else {
          ctx.fillStyle = P.muted;
          ctx.font = "700 11px " + FONT;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText("OFF", cx, (arrowTop + arrowBot) / 2);
        }

        // Pin label at bottom
        ctx.fillStyle = pin.highlightLabel ? P.purple : P.muted;
        ctx.font = "700 11px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(pin.label, cx, arrowBot + 4);
      }

      // Footer summary line inside card
      ctx.fillStyle = opts.footerColor || P.text;
      ctx.font = "700 11.5px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText(opts.footerText, x + w / 2, y + h - 5);
    }

    var binder = H.bindCanvas(canvas, function (w) {
      return w < 540 ? 410 : 272;
    }, function (ctx, w, h, P) {
      var res = compute();
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      // Build pin specs for SSTL-15 (8 pins)
      var sstlPins = [];
      for (var k = 0; k < 8; k++) {
        sstlPins.push({
          label: "D" + (7 - k),
          bitText: state.hiZ ? "Z" : String(state.bits[k]),
          active: true,
          isHiz: state.hiZ
        });
      }

      // Build pin specs for POD12 (8 pins + DBI_n)
      var podPins = [];
      for (var k2 = 0; k2 < 8; k2++) {
        var wb = res.wireBits[k2];
        podPins.push({
          label: "D" + (7 - k2),
          bitText: state.hiZ ? "Z" : String(wb),
          active: !state.hiZ && wb === 0
        });
      }
      podPins.push({
        label: "DBI",
        bitText: !state.dbiOn ? "-" : (state.hiZ ? "Z" : String(res.dbiPin)),
        active: state.dbiOn && !state.hiZ && res.dbiPin === 0,
        dim: !state.dbiOn,
        dividerBefore: true,
        highlightLabel: state.dbiOn && res.inverted
      });

      var stacked = w < 540;
      var cardH = stacked ? 148 : 168;
      var barTop;

      if (!stacked) {
        var gap = 10;
        var leftW = Math.round((w - 20 - gap) * 0.465);
        var rightW = w - 20 - gap - leftW;
        drawPinCard(ctx, 10, 8, leftW, cardH, P, {
          title: "DDR3 SSTL-15",
          titleColor: P.orange,
          railColor: P.orange,
          railLabel: "VTT=0.75V 終端",
          pins: sstlPins,
          footerColor: P.red,
          footerText: state.hiZ
            ? "待機でも常時 " + res.sstlPerPin.toFixed(1) + " mA/pin → 計 " + res.sstlTotal.toFixed(1) + " mA"
            : "0/1 どちらでも " + res.sstlPerPin.toFixed(1) + " mA/pin → 計 " + res.sstlTotal.toFixed(1) + " mA"
        });
        drawPinCard(ctx, 10 + leftW + gap, 8, rightW, cardH, P, {
          title: "DDR4 POD12 + DBI_n",
          titleColor: res.podCurrTotal > res.sstlTotal ? P.red : P.green,
          borderColor: res.inverted ? P.purple : P.border,
          railColor: P.blue,
          railLabel: "VDDQ=1.2V プルアップ",
          badge: res.inverted ? {
            text: "DBI 全反転中!",
            bg: P.purpleSoft,
            border: P.purple,
            fg: P.purple
          } : null,
          badgeOffset: 54,
          pins: podPins,
          footerColor: res.podCurrTotal > res.sstlTotal ? P.red : P.green,
          footerText: state.hiZ
            ? "待機時 電位差ゼロ → 完全 0.0 mA!"
            : ("'0' の " + res.podActivePins + " 本のみ " + POD_ZERO.toFixed(1) + " mA → 計 " + res.podCurrTotal.toFixed(1) + " mA")
        });
        barTop = 8 + cardH + 10;
      } else {
        drawPinCard(ctx, 8, 8, w - 16, cardH, P, {
          title: "DDR3 SSTL-15 (VTT=0.75V)",
          titleColor: P.orange,
          railColor: P.orange,
          railLabel: "常時通電",
          pins: sstlPins,
          footerColor: P.red,
          footerText: (state.hiZ ? "待機 " : "動作 ") + res.sstlPerPin.toFixed(1) + " mA×8 = " + res.sstlTotal.toFixed(1) + " mA"
        });
        drawPinCard(ctx, 8, 8 + cardH + 8, w - 16, cardH, P, {
          title: "DDR4 POD12 + DBI_n",
          titleColor: res.podCurrTotal > res.sstlTotal ? P.red : P.green,
          borderColor: res.inverted ? P.purple : P.border,
          railColor: P.blue,
          railLabel: "VDDQ=1.2V",
          badge: res.inverted ? {
            text: "DBI 反転中",
            bg: P.purpleSoft,
            border: P.purple,
            fg: P.purple
          } : null,
          badgeOffset: 44,
          pins: podPins,
          footerColor: res.podCurrTotal > res.sstlTotal ? P.red : P.green,
          footerText: state.hiZ
            ? "待機時 電位差ゼロ → 0.0 mA!"
            : ("'0' の " + res.podActivePins + " 本のみ → 計 " + res.podCurrTotal.toFixed(1) + " mA")
        });
        barTop = 8 + cardH * 2 + 16;
      }

      // Bottom horizontal bar chart comparing SSTL-15 vs POD12(OFF) vs POD12+DBI
      var barH = h - barTop - 8;
      H.roundRect(ctx, stacked ? 8 : 10, barTop, w - (stacked ? 16 : 20), barH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      var bx0 = stacked ? 16 : 20;
      var bwTotal = w - bx0 * 2;
      var labelW = stacked ? 94 : 122;
      var valW = stacked ? 74 : 96;
      var trackX = bx0 + labelW;
      var trackW = Math.max(60, bwTotal - labelW - valW);
      var maxCurr = 130.0;

      var rows = [
        {
          name: "SSTL-15 (8ピン)",
          val: res.sstlTotal,
          col: P.orange,
          active: false
        },
        {
          name: "POD12 単体",
          val: res.podRawTotal,
          col: res.podRawTotal > res.sstlTotal ? P.red : P.blue,
          active: !state.dbiOn
        },
        {
          name: "POD12 + DBI",
          val: res.podDbiTotal,
          col: P.green,
          active: state.dbiOn
        }
      ];

      var rowStep = (barH - 12) / 3;
      for (var r = 0; r < rows.length; r++) {
        var row = rows[r];
        var ry = barTop + 6 + rowStep * (r + 0.5);
        var rh = Math.min(16, rowStep - 6);

        ctx.fillStyle = row.active ? P.text : P.muted;
        ctx.font = (row.active ? "800 " : "700 ") + "11.5px " + FONT;
        ctx.textAlign = "left";
        ctx.textBaseline = "middle";
        ctx.fillText((row.active ? "▶ " : "  ") + row.name, bx0, ry);

        // Track background
        H.roundRect(ctx, trackX, ry - rh / 2, trackW, rh, 4);
        ctx.fillStyle = P.surface;
        ctx.fill();

        // Filled bar
        var fillW = Math.max(row.val > 0 ? 4 : 0, (row.val / maxCurr) * trackW);
        if (fillW > 0) {
          H.roundRect(ctx, trackX, ry - rh / 2, Math.min(trackW, fillW), rh, 4);
          ctx.fillStyle = row.col;
          ctx.fill();
        }
        if (row.active) {
          H.roundRect(ctx, trackX, ry - rh / 2, trackW, rh, 4);
          ctx.strokeStyle = row.col;
          ctx.lineWidth = 1.4;
          ctx.stroke();
        }

        // Numeric value
        ctx.fillStyle = row.active ? row.col : P.text;
        ctx.font = "800 11.5px " + MONO;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(row.val.toFixed(1) + " mA", bx0 + bwTotal, ry);
      }
    });

    function update() {
      var res = compute();

      // Update bit buttons
      for (var i = 0; i < 8; i++) {
        var item = bitBtns[i];
        if (state.hiZ) {
          item.btn.className = "demo-bit-btn";
          item.btn.style.opacity = "0.72";
          item.numEl.textContent = "Z";
        } else {
          item.btn.style.opacity = "1";
          item.btn.className = "demo-bit-btn " + (state.bits[i] ? "bit-1" : "bit-0");
          item.numEl.textContent = String(state.bits[i]);
        }
      }
      hexValEl.textContent = state.hiZ ? "Hi-Z" : res.hex;

      // Update DBI button
      dbiBtn.textContent = state.dbiOn ? "DBI: ON (有効)" : "DBI: OFF (単体)";
      dbiBtn.className = "demo-btn" + (state.dbiOn ? " is-success" : "");

      // Highlight matching preset
      presetBtns.hiz.className = "demo-btn" + (state.hiZ ? " is-active" : "");
      presetBtns.all0.className = "demo-btn" + (!state.hiZ && res.byteVal === 0x00 ? " is-active" : "");
      presetBtns.all1.className = "demo-btn" + (!state.hiZ && res.byteVal === 0xFF ? " is-active" : "");
      presetBtns.alt.className = "demo-btn" + (!state.hiZ && res.byteVal === 0xAA ? " is-active" : "");

      // Metrics
      mSstl.set(res.sstlTotal.toFixed(1) + " mA", state.hiZ ? "is-warn" : "");
      var podCls = res.podCurrTotal > res.sstlTotal ? "is-fail" : (res.podCurrTotal <= res.sstlTotal * 0.65 ? "is-pass" : "is-warn");
      mPod.set(res.podCurrTotal.toFixed(1) + " mA", podCls);
      mPower.set(
        Math.round(res.pPod_mW) + " mW (SSTL: " + Math.round(res.pSstl_mW) + ")",
        res.pPod_mW < res.pSstl_mW * 0.7 ? "is-pass" : (res.pPod_mW >= res.pSstl_mW ? "is-fail" : "is-warn")
      );
      if (res.savePct < -0.05) {
        mSave.set("+" + Math.abs(res.savePct).toFixed(1) + "% 悪化!", "is-fail");
      } else {
        mSave.set("-" + res.savePct.toFixed(1) + "% 削減", res.savePct >= 35 ? "is-pass" : "is-warn");
      }

      // Dynamic note
      if (state.hiZ) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【待機 (Hi-Z) で圧倒的勝利】SSTL-15 は分圧終端のせいで待機中でも 62.4 mA（64 本で約 0.75 W）が漏れ続けますが、" +
          "POD12 は VDDQ プルアップ片側終端なので電位差ゼロ → 直流電流は完全 0.0 mA です！";
      } else if (res.zerosRaw >= 5 && !state.dbiOn) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【POD12 単体の弱点が露呈！】'0' が " + res.zerosRaw + " 本あるため、POD12 単体では " +
          res.podRawTotal.toFixed(1) + " mA 流れ" +
          (res.podRawTotal > res.sstlTotal
            ? "（SSTL-15 の 99.2 mA より逆に大電流！）てしまいます。"
            : "てしまいます。") +
          "上の「DBI: OFF」を ON に切り替えると全ビット反転＋DBI_n=0 で " +
          res.podDbiTotal.toFixed(1) + " mA まで激減します！";
      } else if (res.inverted) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【DBI 全反転が発動！】元データに '0' が " + res.zerosRaw + " 本（5 本以上）あったため、" +
          "線路上の全 8 ビットを反転し DBI_n = 0 を出力しました。通電ピンは " + res.zerosRaw + " 本 → わずか " +
          res.podActivePins + " 本（" + res.podCurrTotal.toFixed(1) + " mA）に激減し、SSTL-15 比で電流 -" +
          res.savePct.toFixed(1) + "%（電力 -" + res.powerSavePct.toFixed(1) + "%）を削減しています！";
      } else if (res.zerosRaw === 0) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【全1 (0xFF) で完全ゼロ電流！】POD12 では '1' を出すときパッド電圧も終端も VDDQ = 1.20 V で電位差がゼロになり、" +
          "8 ビット通信中でも直流電流は 0.0 mA です（SSTL-15 は常時 99.2 mA）。";
      } else {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "元データの '0' は " + res.zerosRaw + " 本（4 本以下）なので、" +
          (state.dbiOn
            ? "DBI は反転せずそのまま送信（DBI_n = 1 で DBI ピンも 0 mA）します。"
            : "POD12 は '0' の " + res.zerosRaw + " 本だけ 14.6 mA/pin が流れます。") +
          " 合計 " + res.podCurrTotal.toFixed(1) + " mA で SSTL-15（99.2 mA）より電流 -" +
          res.savePct.toFixed(1) + "%（64-bit 電力 -" + res.powerSavePct.toFixed(1) + "%）の省電力です。";
      }

      binder.redraw();
    }

    update();
    return { redraw: binder.redraw };
  });

  /* ==========================================================================
   * 2. pi_mixer — 64-Step CML Phase Interpolator 回転＆ゼロ・グリッチ体験
   * ========================================================================== */
  RT.register("pi_mixer", function (mountEl, cardEl, H) {
    var TCK_PS = 625.0; // DDR4-3200: fCK = 1600 MHz -> 1 tCK = 625 ps (625/64 = 9.7656 ps)

    var state = {
      code: 8,         // 0..63 (default 45°)
      rcOn: true,
      mode: "idle",    // "idle" | "spin" | "quad"
      acc: 0,
      quadSeq: [14, 15, 16],
      quadIdx: 0
    };

    function pairConfig(code) {
      var c = ((code % 64) + 64) % 64;
      var q = Math.floor(c / 16); // 0..3
      var w = c % 16;             // 0..15
      var angA, angB, wA, wB, qName, lblA, lblB, idlePair, switchNote;
      if (q === 0) {
        angA = 0; angB = Math.PI * 0.5;
        wA = (16 - w) / 16; wB = w / 16;
        qName = "第1象限 (0°〜90°)"; lblA = "I+(0°)"; lblB = "Q+(90°)";
        idlePair = "B"; switchNote = "I_B=0mA → B側(270°→90°) 無ヒゲ切替!";
      } else if (q === 1) {
        angA = Math.PI; angB = Math.PI * 0.5;
        wA = w / 16; wB = (16 - w) / 16;
        qName = "第2象限 (90°〜180°)"; lblA = "I−(180°)"; lblB = "Q+(90°)";
        idlePair = "A"; switchNote = "I_A=0mA → A側(0°→180°) 無ヒゲ切替!";
      } else if (q === 2) {
        angA = Math.PI; angB = Math.PI * 1.5;
        wA = (16 - w) / 16; wB = w / 16;
        qName = "第3象限 (180°〜270°)"; lblA = "I−(180°)"; lblB = "Q−(270°)";
        idlePair = "B"; switchNote = "I_B=0mA → B側(90°→270°) 無ヒゲ切替!";
      } else {
        angA = 0; angB = Math.PI * 1.5;
        wA = w / 16; wB = (16 - w) / 16;
        qName = "第4象限 (270°〜360°)"; lblA = "I+(0°)"; lblB = "Q−(270°)";
        idlePair = "A"; switchNote = "I_A=0mA → A側(180°→0°) 無ヒゲ切替!";
      }
      return {
        code: c, q: q, w: w,
        angA: angA, angB: angB,
        wA: wA, wB: wB,
        wAInt: Math.round(wA * 16), wBInt: Math.round(wB * 16),
        qName: qName, lblA: lblA, lblB: lblB,
        idlePair: idlePair,
        atBoundary: w === 0,
        switchNote: switchNote
      };
    }

    function waveShape(x, rcOn) {
      return rcOn ? Math.sin(x) : (Math.sin(x) + 0.33 * Math.sin(3 * x));
    }

    function evalVsum(theta, cfg, rcOn) {
      return cfg.wA * waveShape(theta - cfg.angA, rcOn) +
             cfg.wB * waveShape(theta - cfg.angB, rcOn);
    }

    function solvePhaseRad(code, rcOn) {
      var cfg = pairConfig(code);
      if (rcOn) {
        var rx = cfg.wA * Math.cos(cfg.angA) + cfg.wB * Math.cos(cfg.angB);
        var ry = cfg.wA * Math.sin(cfg.angA) + cfg.wB * Math.sin(cfg.angB);
        var ph = Math.atan2(ry, rx);
        if (ph < 0) ph += TWO_PI;
        if (code === 0) ph = 0;
        return ph;
      }
      // Exact rising zero crossing of V_sum(theta) near idealAngle via bisection
      var ideal = (cfg.code / 64) * TWO_PI;
      var lo = ideal - 0.55;
      var hi = ideal + 0.55;
      var fLo = evalVsum(lo, cfg, false);
      for (var it = 0; it < 28; it++) {
        var mid = 0.5 * (lo + hi);
        var fMid = evalVsum(mid, cfg, false);
        if ((fLo <= 0 && fMid <= 0) || (fLo > 0 && fMid > 0)) {
          lo = mid;
          fLo = fMid;
        } else {
          hi = mid;
        }
      }
      var res = 0.5 * (lo + hi);
      while (res < 0) res += TWO_PI;
      while (res >= TWO_PI) res -= TWO_PI;
      if (cfg.code === 0) res = 0;
      return res;
    }

    // Precompute exact 64-step INL tables (in LSB) for both RC ON and RC OFF
    var inlOn = [];
    var inlOff = [];
    var phaseOn = [];
    var phaseOff = [];
    for (var cc = 0; cc < 64; cc++) {
      var ideal = (cc / 64) * TWO_PI;
      var p1 = solvePhaseRad(cc, true);
      var p0 = solvePhaseRad(cc, false);
      var d1 = p1 - ideal;
      if (d1 > Math.PI) d1 -= TWO_PI;
      if (d1 < -Math.PI) d1 += TWO_PI;
      var d0 = p0 - ideal;
      if (d0 > Math.PI) d0 -= TWO_PI;
      if (d0 < -Math.PI) d0 += TWO_PI;
      phaseOn.push(p1);
      phaseOff.push(p0);
      inlOn.push(d1 / (TWO_PI / 64));
      inlOff.push(d0 / (TWO_PI / 64));
    }

    // Controls
    var slider = H.el("input", {
      type: "range", min: "0", max: "63", step: "1", value: String(state.code),
      oninput: function () {
        stopAnim();
        state.code = parseInt(slider.value, 10) || 0;
        update();
      }
    });
    var codeValEl = H.el("span", { class: "demo-val", style: { minWidth: "118px" } });

    var playBtn = H.el("button", {
      type: "button", class: "demo-btn", text: "▶ 360° 連続回転",
      onclick: function () {
        if (state.mode === "spin") {
          stopAnim();
        } else {
          state.mode = "spin";
          state.acc = 0;
          loop.start();
        }
        update();
      }
    });

    var btn0 = H.el("button", {
      type: "button", class: "demo-btn", text: "0° (0)",
      onclick: function () { stopAnim(); state.code = 0; update(); }
    });
    var btn45 = H.el("button", {
      type: "button", class: "demo-btn", text: "45° (8)",
      onclick: function () { stopAnim(); state.code = 8; update(); }
    });
    var btnQuad = H.el("button", {
      type: "button", class: "demo-btn", text: "15→16 象限切替",
      onclick: function () {
        state.mode = "quad";
        state.quadSeq = [14, 15, 16, 17, 16];
        state.quadIdx = 0;
        state.acc = 0;
        state.code = state.quadSeq[0];
        loop.start();
        update();
      }
    });
    var rcBtn = H.el("button", {
      type: "button", class: "demo-btn",
      onclick: function () {
        state.rcOn = !state.rcOn;
        update();
      }
    });

    var loop = H.createLoop(cardEl, function (dt) {
      state.acc += dt;
      if (state.mode === "spin") {
        var stepDur = 1 / 8.0; // 8 steps/sec
        if (state.acc >= stepDur) {
          var steps = Math.floor(state.acc / stepDur);
          state.acc -= steps * stepDur;
          state.code = (state.code + steps) % 64;
          update();
        }
      } else if (state.mode === "quad") {
        var qDur = 0.65;
        if (state.acc >= qDur) {
          state.acc -= qDur;
          state.quadIdx++;
          if (state.quadIdx >= state.quadSeq.length) {
            state.mode = "idle";
            loop.stop();
          } else {
            state.code = state.quadSeq[state.quadIdx];
          }
          update();
        }
      }
    });

    function stopAnim() {
      state.mode = "idle";
      loop.stop();
    }

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "PI[5:0]", slider, codeValEl),
      playBtn,
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "プリセット" }),
        btn0, btn45, btnQuad
      ),
      rcBtn
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mQuad = makeMetric(H, "象限 & アクティブ対");
    var mTail = makeMetric(H, "テール電流比 I_A : I_B");
    var mPhase = makeMetric(H, "出力位相 (DDR4-3200)");
    var mInl = makeMetric(H, "INL 誤差 (LSB)");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mQuad.box, mTail.box, mPhase.box, mInl.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function drawVectorPanel(ctx, x, y, w, h, P, cfg) {
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = cfg.atBoundary ? P.green : P.border;
      ctx.lineWidth = cfg.atBoundary ? 1.8 : 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 12px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText("4 象限 I/Q ベクトル合成", x + 10, y + 8);

      var cx = x + w * 0.5;
      var cy = y + (cfg.atBoundary ? h * 0.49 : h * 0.53);
      var R = Math.min(w * 0.34, h * 0.32, 82);

      // Subtle quadrant shading for active quadrant
      var qStart = -cfg.q * Math.PI * 0.5;
      var qEnd = -(cfg.q + 1) * Math.PI * 0.5;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.arc(cx, cy, R, qStart, qEnd, true);
      ctx.closePath();
      ctx.fillStyle = P.purpleSoft;
      ctx.fill();
      ctx.restore();

      // Unit circle (dashed)
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(cx, cy, R, 0, TWO_PI);
      ctx.stroke();
      ctx.restore();

      // Diamond trajectory (|I| + |Q| = 1 -> 1/sqrt(2) amplitude dip at 45°)
      ctx.save();
      ctx.setLineDash([2, 3]);
      ctx.strokeStyle = P.purple;
      ctx.globalAlpha = 0.6;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(cx + R, cy);
      ctx.lineTo(cx, cy - R);
      ctx.lineTo(cx - R, cy);
      ctx.lineTo(cx, cy + R);
      ctx.closePath();
      ctx.stroke();
      ctx.restore();

      // Axes
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1.1;
      ctx.beginPath();
      ctx.moveTo(cx - R - 10, cy); ctx.lineTo(cx + R + 10, cy);
      ctx.moveTo(cx, cy - R - 10); ctx.lineTo(cx, cy + R + 10);
      ctx.stroke();

      // Axis labels
      ctx.font = "700 11px " + MONO;
      ctx.fillStyle = P.blue;
      ctx.textAlign = "left"; ctx.textBaseline = "middle";
      ctx.fillText("0°", cx + R + 6, cy);
      ctx.textAlign = "right";
      ctx.fillText("180°", cx - R - 6, cy);
      ctx.fillStyle = P.green;
      ctx.textAlign = "center"; ctx.textBaseline = "bottom";
      ctx.fillText("90°", cx, cy - R - 4);
      ctx.textBaseline = "top";
      ctx.fillText("270°", cx, cy + R + 4);

      // Pair A vector (blue) and Pair B vector (green)
      // Note canvas y is inverted (+y down), so mathematical angle phi maps to (cos(phi), -sin(phi))
      var ax = cfg.wA * Math.cos(cfg.angA) * R;
      var ay = -cfg.wA * Math.sin(cfg.angA) * R;
      var bx = cfg.wB * Math.cos(cfg.angB) * R;
      var by = -cfg.wB * Math.sin(cfg.angB) * R;
      var rx = ax + bx;
      var ry = ay + by;

      // Parallelogram guides
      if (cfg.wA > 0 && cfg.wB > 0) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.lineWidth = 1.1;
        ctx.strokeStyle = P.blue;
        ctx.beginPath(); ctx.moveTo(cx + bx, cy + by); ctx.lineTo(cx + rx, cy + ry); ctx.stroke();
        ctx.strokeStyle = P.green;
        ctx.beginPath(); ctx.moveTo(cx + ax, cy + ay); ctx.lineTo(cx + rx, cy + ry); ctx.stroke();
        ctx.restore();
      }

      if (cfg.wA > 0.01) H.drawArrow(ctx, cx, cy, cx + ax, cy + ay, P.blue, 2.5, 7);
      if (cfg.wB > 0.01) H.drawArrow(ctx, cx, cy, cx + bx, cy + by, P.green, 2.5, 7);
      H.drawArrow(ctx, cx, cy, cx + rx, cy + ry, P.purple, 3.0, 8);

      // Tip dot
      ctx.beginPath();
      ctx.arc(cx + rx, cy + ry, 4.2, 0, TWO_PI);
      ctx.fillStyle = P.purple;
      ctx.fill();
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      // Amplitude readout
      var amp = Math.sqrt(cfg.wA * cfg.wA + cfg.wB * cfg.wB);
      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      ctx.fillText("振幅:" + amp.toFixed(2), x + w - 8, y + 9);

      // Zero-glitch boundary badge!
      if (cfg.atBoundary) {
        drawPill(ctx, H, cx, y + h - 16, cfg.switchNote, P.greenSoft, P.green, P.green, "800 11px " + FONT);
      } else if (cfg.w === 8) {
        drawPill(ctx, H, cx, y + h - 16, "45° 中点: ひし形振幅 1/√2 ≈ 0.71", P.purpleSoft, P.purple, P.purple, "700 11px " + FONT);
      }
    }

    function drawWavePanel(ctx, x, y, w, h, P, cfg, actualPhase) {
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 12px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(w < 430 ? "時間波形" : "時間波形 (1.5 周期)", x + 10, y + 7);

      // Compact inline legend
      var legX = x + w - 10;
      var legItems = [
        { txt: "CLK_out", col: P.orange },
        { txt: "V_sum", col: P.purple },
        { txt: "対B", col: P.green },
        { txt: "対A", col: P.blue }
      ];
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "right";
      ctx.textBaseline = "top";
      for (var li = 0; li < legItems.length; li++) {
        ctx.fillStyle = legItems[li].col;
        ctx.fillText("■" + legItems[li].txt, legX, y + 8);
        legX -= ctx.measureText("■" + legItems[li].txt).width + 8;
      }

      var px = x + 32;
      var pw = w - 42;
      var anaTop = y + 28;
      var anaH = (h - 48) * 0.68;
      var anaMid = anaTop + anaH * 0.5;
      var anaAmp = anaH * 0.43;

      var digTop = anaTop + anaH + 10;
      var digH = Math.max(22, (h - 48) * 0.25);

      var maxTheta = Math.PI * 3; // 1.5 cycles = 540°

      // Vertical grid (every 90°)
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var g = 0; g <= 6; g++) {
        var gx = px + (g / 6) * pw;
        ctx.strokeStyle = (g % 2 === 0) ? P.border : P.grid;
        ctx.lineWidth = (g % 2 === 0) ? 1.0 : 0.8;
        ctx.beginPath();
        ctx.moveTo(gx, anaTop);
        ctx.lineTo(gx, digTop + digH);
        ctx.stroke();
        if (g % 2 === 0 || w > 420) {
          ctx.fillStyle = P.muted;
          ctx.fillText((g * 90) + "°", gx, digTop + digH + 3);
        }
      }

      // Analog zero line
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.0;
      ctx.beginPath();
      ctx.moveTo(px, anaMid);
      ctx.lineTo(px + pw, anaMid);
      ctx.stroke();

      // Label left axes
      ctx.fillStyle = P.purple;
      ctx.font = "700 11px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("Vsum", px - 4, anaMid);
      ctx.fillStyle = P.orange;
      ctx.fillText("CLK", px - 4, digTop + digH * 0.5);

      var N = 220;
      function plotAnalog(fn, color, lw, dash) {
        ctx.save();
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        if (dash) ctx.setLineDash(dash);
        ctx.beginPath();
        for (var i = 0; i <= N; i++) {
          var th = (i / N) * maxTheta;
          var val = fn(th);
          var sx = px + (i / N) * pw;
          var sy = anaMid - val * anaAmp;
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Pair A & B weighted waves
      if (cfg.wA > 0.001) {
        plotAnalog(function (th) { return cfg.wA * waveShape(th - cfg.angA, state.rcOn); }, P.blue, 1.5, [4, 3]);
      }
      if (cfg.wB > 0.001) {
        plotAnalog(function (th) { return cfg.wB * waveShape(th - cfg.angB, state.rcOn); }, P.green, 1.5, [4, 3]);
      }
      // Summed V_sum
      plotAnalog(function (th) { return evalVsum(th, cfg, state.rcOn); }, P.purple, 2.5, null);

      // Squared CMOS CLK_out
      ctx.save();
      ctx.strokeStyle = P.orange;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      var prevHi = null;
      for (var j = 0; j <= N; j++) {
        var th2 = (j / N) * maxTheta;
        var hi = evalVsum(th2, cfg, state.rcOn) >= 0;
        var sx2 = px + (j / N) * pw;
        var sy2 = hi ? (digTop + 2) : (digTop + digH - 2);
        if (j === 0) {
          ctx.moveTo(sx2, sy2);
        } else {
          if (hi !== prevHi) ctx.lineTo(sx2, prevHi ? (digTop + 2) : (digTop + digH - 2));
          ctx.lineTo(sx2, sy2);
        }
        prevHi = hi;
      }
      ctx.stroke();
      ctx.restore();

      // Phase shift marker arrow from 0° to actualPhase
      var phX = px + (actualPhase / maxTheta) * pw;
      ctx.save();
      ctx.setLineDash([3, 3]);
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(phX, anaTop);
      ctx.lineTo(phX, digTop + digH);
      ctx.stroke();
      ctx.restore();

      if (actualPhase > 0.14) {
        H.drawArrow(ctx, px + 1, anaTop + 7, phX - 2, anaTop + 7, P.red, 2.0, 6);
        ctx.fillStyle = P.red;
        ctx.font = "800 11px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "bottom";
        var deg = (actualPhase * 180 / Math.PI).toFixed(0) + "°";
        ctx.fillText("+" + deg, Math.max(px + 20, (px + phX) * 0.5), anaTop + 5);
      }
    }

    function drawInlPanel(ctx, x, y, w, h, P, cfg) {
      H.roundRect(ctx, x, y, w, h, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.1;
      ctx.stroke();

      var curArr = state.rcOn ? inlOn : inlOff;
      var curInl = curArr[cfg.code];

      ctx.fillStyle = P.text;
      ctx.font = "800 12px " + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "top";
      ctx.fillText(w < 460 ? "INL 誤差 (LSB)" : "64 ステップ INL 誤差 (LSB)", x + 10, y + 6);

      ctx.fillStyle = state.rcOn ? P.green : P.red;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "right";
      ctx.fillText(
        w < 460
          ? (state.rcOn ? "RC ON (±0.72)" : "RC OFF (±3.7!)")
          : (state.rcOn ? "RC ON: 幾何 S字 (±0.72 LSB)" : "RC OFF: 第3高調波歪み (±3.7 LSB!)"),
        x + w - 10, y + 7
      );

      var px = x + 36;
      var pw = w - 48;
      var py = y + 25;
      var ph = h - 44;
      var yMax = 4.0;
      function mapX(c) { return px + (c / 63) * pw; }
      function mapY(v) { return py + ph * 0.5 - (H.clamp(v, -yMax, yMax) / yMax) * (ph * 0.48); }

      // Horizontal reference lines
      var yTicks = [-3, 0, 3];
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var t = 0; t < yTicks.length; t++) {
        var ty = mapY(yTicks[t]);
        ctx.strokeStyle = yTicks[t] === 0 ? P.axis : P.grid;
        ctx.lineWidth = yTicks[t] === 0 ? 1.1 : 0.9;
        ctx.beginPath();
        ctx.moveTo(px, ty); ctx.lineTo(px + pw, ty);
        ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.fillText((yTicks[t] > 0 ? "+" : "") + yTicks[t], px - 5, ty);
      }

      // Quadrant boundaries (0, 16, 32, 48, 63)
      var qTicks = [0, 16, 32, 48, 63];
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var qt = 0; qt < qTicks.length; qt++) {
        var qx = mapX(qTicks[qt]);
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 0.9;
        ctx.beginPath();
        ctx.moveTo(qx, py); ctx.lineTo(qx, py + ph);
        ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.fillText(String(qTicks[qt]), qx, py + ph + 3);
      }

      // When RC OFF, draw faint reference RC ON curve so user sees the jump!
      if (!state.rcOn) {
        ctx.save();
        ctx.setLineDash([3, 3]);
        ctx.strokeStyle = P.muted;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        for (var r0 = 0; r0 < 64; r0++) {
          var rx0 = mapX(r0), ry0 = mapY(inlOn[r0]);
          if (r0 === 0) ctx.moveTo(rx0, ry0); else ctx.lineTo(rx0, ry0);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Active INL curve
      ctx.strokeStyle = state.rcOn ? P.blue : P.orange;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      for (var c2 = 0; c2 < 64; c2++) {
        var sx = mapX(c2), sy = mapY(curArr[c2]);
        if (c2 === 0) ctx.moveTo(sx, sy); else ctx.lineTo(sx, sy);
      }
      ctx.stroke();

      // Current code cursor + red dot
      var cx = mapX(cfg.code);
      var cy = mapY(curInl);
      ctx.save();
      ctx.setLineDash([2, 2]);
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(cx, py); ctx.lineTo(cx, py + ph);
      ctx.stroke();
      ctx.restore();

      ctx.beginPath();
      ctx.arc(cx, cy, 4.8, 0, TWO_PI);
      ctx.fillStyle = P.red;
      ctx.fill();
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Label near dot
      var lbl = (curInl >= 0 ? "+" : "") + curInl.toFixed(2) + " LSB";
      ctx.fillStyle = P.red;
      ctx.font = "800 11px " + MONO;
      ctx.textAlign = cfg.code > 46 ? "right" : "left";
      ctx.textBaseline = curInl > 1.2 ? "top" : "bottom";
      ctx.fillText(lbl, cx + (cfg.code > 46 ? -7 : 7), cy + (curInl > 1.2 ? 6 : -6));
    }

    var binder = H.bindCanvas(canvas, function (w) {
      return w < 580 ? 520 : 336;
    }, function (ctx, w, h, P) {
      var cfg = pairConfig(state.code);
      var actualPhase = state.rcOn ? phaseOn[cfg.code] : phaseOff[cfg.code];
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      if (w >= 580) {
        var leftW = Math.round((w - 26) * 0.37);
        var rightX = 10 + leftW + 8;
        var rightW = w - rightX - 8;
        drawVectorPanel(ctx, 8, 8, leftW, h - 16, P, cfg);
        drawWavePanel(ctx, rightX, 8, rightW, 190, P, cfg, actualPhase);
        drawInlPanel(ctx, rightX, 206, rightW, h - 214, P, cfg);
      } else {
        drawVectorPanel(ctx, 8, 8, w - 16, 194, P, cfg);
        drawWavePanel(ctx, 8, 210, w - 16, 174, P, cfg, actualPhase);
        drawInlPanel(ctx, 8, 392, w - 16, h - 400, P, cfg);
      }
    });

    function update() {
      var cfg = pairConfig(state.code);
      var actualPhase = state.rcOn ? phaseOn[cfg.code] : phaseOff[cfg.code];
      var degActual = actualPhase * 180 / Math.PI;
      var idealDelayPs = cfg.code * (TCK_PS / 64);
      var actualDelayPs = (actualPhase / TWO_PI) * TCK_PS;
      var inl = state.rcOn ? inlOn[cfg.code] : inlOff[cfg.code];

      slider.value = String(cfg.code);
      codeValEl.textContent = ("0" + cfg.code).slice(-2) + " (" + (cfg.code * 5.625).toFixed(1) + "° / " + idealDelayPs.toFixed(1) + "ps)";

      playBtn.textContent = state.mode === "spin" ? "⏸ 一時停止" : "▶ 360° 連続回転";
      playBtn.className = "demo-btn" + (state.mode === "spin" ? " is-active" : "");
      btn0.className = "demo-btn" + (state.mode === "idle" && cfg.code === 0 ? " is-active" : "");
      btn45.className = "demo-btn" + (state.mode === "idle" && cfg.code === 8 ? " is-active" : "");
      btnQuad.className = "demo-btn" + (state.mode === "quad" || cfg.code === 16 ? " is-active" : "");

      rcBtn.textContent = state.rcOn ? "RC 整形: ON (正弦波)" : "RC 整形: OFF (第3高調波)";
      rcBtn.className = "demo-btn " + (state.rcOn ? "is-success" : "is-danger");

      mQuad.set(cfg.qName.split(" ")[0] + " (" + cfg.lblA + "+" + cfg.lblB + ")", cfg.atBoundary ? "is-pass" : "");
      var pctA = Math.round(cfg.wA * 100);
      var pctB = Math.round(cfg.wB * 100);
      mTail.set(cfg.wAInt + " : " + cfg.wBInt + " (" + pctA + "%:" + pctB + "%)", cfg.atBoundary ? "is-pass" : "");
      mPhase.set(degActual.toFixed(1) + "° (" + actualDelayPs.toFixed(1) + " ps)", "");
      var absInl = Math.abs(inl);
      mInl.set((inl >= 0 ? "+" : "") + inl.toFixed(2) + " LSB", absInl >= 1.5 ? "is-fail" : (absInl >= 0.8 ? "is-warn" : "is-pass"));

      if (cfg.atBoundary) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【ゼロ・グリッチ象限切替の瞬間！(Code " + cfg.code + ")】" +
          (cfg.idlePair === "A"
            ? "差動対 A のテール電流 I_A がちょうど 0 mA になり、出力は 100% 差動対 B だけで駆動されています。休止中の A 側の入力極性を裏で反転させるため、出力クロックにヒゲ（グリッチ）は一切出ません！"
            : "差動対 B のテール電流 I_B がちょうど 0 mA になり、出力は 100% 差動対 A だけで駆動されています。休止中の B 側の入力極性を裏で反転させるため、出力クロックにヒゲ（グリッチ）は一切出ません！");
      } else if (!state.rcOn && absInl >= 1.0) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【RC 整形 OFF の歪み！】矩形波由来の第 3 高調波 (+0.33 sin 3θ) が混ざると合成波 V_sum が歪み、位相誤差 INL が " +
          (inl >= 0 ? "+" : "") + inl.toFixed(2) + " LSB（最大 ±3.7 LSB 級）まで暴れます。RC プリフィルタを ON に戻して滑らかな正弦波合成と比べてみよう！";
      } else if (cfg.w === 8) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【象限ど真ん中 (w=8, 50% : 50%)】対 A と対 B を半々で合成するため、合成ベクトルはひし形軌道の最小振幅 1/√2 ≈ 0.71 を通りますが、対称性により幾何学的 INL はちょうど 0.00 LSB に戻ります。";
      } else {
        noteEl.className = "demo-note";
        noteEl.textContent =
          "対 A (" + cfg.lblA + ") と対 B (" + cfg.lblB + ") を電流比 " + cfg.wAInt + " : " + cfg.wBInt +
          " で共通負荷抵抗 R_L へ流し込み、出力位相 " + degActual.toFixed(1) + "°（DDR4-3200 で " + actualDelayPs.toFixed(1) +
          " ps）を生成中。" + (state.rcOn
            ? "RC 整形 ON なので INL はひし形幾何 S 字（最大 ±0.72 LSB）に収まっています。"
            : "RC 整形 OFF なので第 3 高調波による大きな INL 歪みが発生しています。");
      }

      binder.redraw();
    }

    update();
    return { redraw: binder.redraw };
  });

  /* ==========================================================================
   * 3. dqs_gate — DQS Gate「普通の AND」vs「負レベル透過ラッチ」グリッチ体験
   * ========================================================================== */
  RT.register("dqs_gate", function (mountEl, cardEl, H) {
    var T_MIN = -1.5;
    var T_MAX = 5.5;
    var N_PTS = 700;
    var GATE_LEN = 4.35;

    // Default: AND mode + Hi-Z ringing glitch (1 click on LATCH cures BOTH glitches & recovers 8/8 bits!)
    var state = {
      mode: "and",    // "and" | "latch"
      shift: -0.70,   // -0.80 .. +0.80 tCK (0.00 = exact center of Preamble LOW)
      ringOn: true
    };

    var btnAnd = H.el("button", {
      type: "button", class: "demo-btn", text: "❌ 普通の AND ゲート",
      onclick: function () { state.mode = "and"; update(); }
    });
    var btnLatch = H.el("button", {
      type: "button", class: "demo-btn", text: "✅ 負レベル透過ラッチ + AND",
      onclick: function () { state.mode = "latch"; update(); }
    });

    var shiftSlider = H.el("input", {
      type: "range", min: "-0.80", max: "0.80", step: "0.02", value: String(state.shift),
      oninput: function () {
        state.shift = parseFloat(shiftSlider.value);
        update();
      }
    });
    var shiftValEl = H.el("span", { class: "demo-val", style: { minWidth: "74px" } });

    var ringBtn = H.el("button", {
      type: "button", class: "demo-btn",
      onclick: function () { state.ringOn = !state.ringOn; update(); }
    });

    var pPre = H.el("button", {
      type: "button", class: "demo-btn", text: "① Preamble 中央 (最適)",
      onclick: function () { state.shift = 0.00; update(); }
    });
    var pHigh = H.el("button", {
      type: "button", class: "demo-btn", text: "② DQS HIGH 中に開放 (事故!)",
      onclick: function () { state.shift = 0.70; update(); }
    });
    var pRing = H.el("button", {
      type: "button", class: "demo-btn", text: "③ Hi-Z リンギング中 (事故!)",
      onclick: function () { state.ringOn = true; state.shift = -0.70; update(); }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "ゲート方式" }),
        btnAnd, btnLatch
      ),
      ringBtn
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "gate_win 位置", shiftSlider, shiftValEl),
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "シナリオ" }),
        pPre, pHigh, pRing
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mMode = makeMetric(H, "ゲート方式");
    var mPulse = makeMetric(H, "検出パルス / ヒゲ");
    var mFifo = makeMetric(H, "BL8 受信データ判定");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mMode.box, mPulse.box, mFifo.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function evalDqsRaw(t, ringOn) {
      if (t < -1.0) {
        if (!ringOn) return 0.30;
        // Realistic damped Hi-Z ringing peaking above 0.50 on [-1.25, -1.15]
        var u = t + 1.20;
        var env = Math.exp(-(u * u) / (0.095 * 0.095));
        var osc = Math.cos(Math.PI * u / 0.14);
        return H.clamp(0.30 + 0.65 * env * osc, 0.02, 0.98);
      }
      if (t < 0.0) return 0.0; // 1 tCK Read Preamble LOW
      if (t < 4.0) {
        var frac = t - Math.floor(t);
        return frac < 0.5 ? 1.0 : 0.0; // 4 BL8 pulses
      }
      if (t < 4.5) return 0.0; // 0.5 tCK Postamble LOW
      if (!ringOn) return 0.30;
      var u2 = t - 4.5;
      return H.clamp(0.30 + 0.12 * Math.exp(-u2 / 0.22) * Math.sin(2 * Math.PI * u2 / 0.26), 0.05, 0.48);
    }

    function simulate() {
      var dt = (T_MAX - T_MIN) / N_PTS;
      var tOpen = -0.50 + state.shift;
      var tClose = tOpen + GATE_LEN;

      var ts = new Array(N_PTS + 1);
      var raw = new Array(N_PTS + 1);
      var win = new Array(N_PTS + 1);
      var sync = new Array(N_PTS + 1);
      var gated = new Array(N_PTS + 1);

      var latchQ = 0;
      var holdRanges = [];
      var inHold = false;
      var holdStart = 0;

      for (var i = 0; i <= N_PTS; i++) {
        var t = T_MIN + i * dt;
        var r = evalDqsRaw(t, state.ringOn);
        var dqsHi = r > 0.5 ? 1 : 0;
        var gw = (t >= tOpen && t <= tClose) ? 1 : 0;
        var gs;
        if (state.mode === "and") {
          gs = gw;
        } else {
          // Negative-level transparent latch (dlatch_c): transparent when dqs_raw <= 0.5, holds when > 0.5
          if (!dqsHi) latchQ = gw;
          gs = latchQ;
        }
        var gd = (dqsHi && gs) ? 1 : 0;

        ts[i] = t;
        raw[i] = r;
        win[i] = gw;
        sync[i] = gs;
        gated[i] = gd;

        var holding = state.mode === "latch" && (gs !== gw);
        if (holding && !inHold) { inHold = true; holdStart = t; }
        else if (!holding && inHold) { inHold = false; holdRanges.push([holdStart, t]); }
      }
      if (inHold) holdRanges.push([holdStart, T_MAX]);

      // Extract HIGH pulses from dqs_gated (use null sentinel so negative t < 0 is handled!)
      var pulses = [];
      var pStart = null;
      for (var j = 0; j <= N_PTS; j++) {
        if (gated[j] === 1 && pStart === null) pStart = ts[j];
        else if (gated[j] === 0 && pStart !== null) {
          pulses.push({ start: pStart, end: ts[j], width: ts[j] - pStart });
          pStart = null;
        }
      }
      if (pStart !== null) pulses.push({ start: pStart, end: T_MAX, width: T_MAX - pStart });

      var glitchCount = 0;
      var fifo = [];
      for (var p = 0; p < pulses.length; p++) {
        var pl = pulses[p];
        pl.isEarly = pl.start < -0.05;
        pl.isRunt = pl.width < 0.38;
        pl.isGlitch = pl.isEarly || pl.isRunt;
        if (pl.isGlitch) glitchCount++;

        if (pl.isEarly) {
          fifo.push({ label: "偽", bad: true });
          fifo.push({ label: "偽", bad: true });
        } else {
          var k = Math.max(0, Math.min(3, Math.floor(pl.start + 0.05)));
          var leftChop = (pl.start - k) > 0.08;
          var rightChop = pl.end < (k + 0.45);
          if (pl.isRunt) {
            fifo.push({ label: leftChop ? "ヒゲ" : ("D" + (2 * k)), bad: true });
            fifo.push({ label: rightChop ? "ヒゲ" : ("D" + (2 * k + 1)), bad: true });
          } else {
            fifo.push({ label: "D" + (2 * k), bad: false });
            fifo.push({ label: "D" + (2 * k + 1), bad: false });
          }
        }
      }

      var captured = [];
      var exactMatches = 0;
      for (var b = 0; b < 8; b++) {
        var expected = "D" + b;
        var slot = b < fifo.length ? fifo[b] : { label: "--", bad: true };
        var ok = (!slot.bad) && (slot.label === expected);
        if (ok) exactMatches++;
        captured.push({ expected: expected, label: slot.label, ok: ok });
      }

      return {
        tOpen: tOpen, tClose: tClose,
        ts: ts, raw: raw, win: win, sync: sync, gated: gated,
        pulses: pulses, glitchCount: glitchCount,
        holdRanges: holdRanges,
        captured: captured, exactMatches: exactMatches,
        totalEdges: pulses.length * 2
      };
    }

    var binder = H.bindCanvas(canvas, function (w) {
      return w < 520 ? 368 : 344;
    }, function (ctx, w, h, P) {
      var sim = simulate();
      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      var compact = w < 480;
      var padL = compact ? 60 : 80;
      var padR = 14;
      var plotW = w - padL - padR;
      var topY = 24;
      var fifoH = 66;
      var waveAreaH = h - topY - fifoH - 22;
      var laneH = waveAreaH / 4;

      function mapX(t) { return padL + ((t - T_MIN) / (T_MAX - T_MIN)) * plotW; }

      // Background region bands (Hi-Z & Preamble)
      var xHizEnd = mapX(-1.0);
      var xPreEnd = mapX(0.0);
      var xBurstEnd = mapX(4.0);
      var xPostEnd = mapX(4.5);

      ctx.fillStyle = P.orangeSoft;
      ctx.fillRect(padL, topY, xHizEnd - padL, waveAreaH);
      ctx.fillRect(xPostEnd, topY, padL + plotW - xPostEnd, waveAreaH);

      ctx.fillStyle = P.blueSoft;
      ctx.fillRect(xHizEnd, topY, xPreEnd - xHizEnd, waveAreaH);

      // Top region labels
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillStyle = P.orange;
      ctx.fillText("Hi-Z", (padL + xHizEnd) * 0.5, 6);
      ctx.fillStyle = P.blue;
      ctx.fillText(compact ? "Preamble" : "Preamble (LOW)", (xHizEnd + xPreEnd) * 0.5, 6);
      ctx.fillStyle = P.green;
      ctx.fillText(compact ? "BL8 (4パルス)" : "BL8 データバースト (4 パルス = 8 エッジ)", (xPreEnd + xBurstEnd) * 0.5, 6);

      // Vertical tCK grid lines
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var tk = -1; tk <= 5; tk++) {
        var gx = mapX(tk);
        ctx.strokeStyle = tk === 0 ? P.axis : P.grid;
        ctx.lineWidth = tk === 0 ? 1.3 : 0.9;
        ctx.beginPath();
        ctx.moveTo(gx, topY);
        ctx.lineTo(gx, topY + waveAreaH);
        ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.fillText((tk >= 0 ? "+" : "") + tk + (compact ? "" : " tCK"), gx, topY + waveAreaH + 3);
      }

      // 4 oscilloscope lanes
      var lanes = [
        { name: "dqs_raw", sub: "入力", arr: sim.raw, col: P.blue, isAnalog: true },
        { name: "gate_win", sub: "制御窓", arr: sim.win, col: P.purple, isAnalog: false },
        { name: "gate_sync", sub: state.mode === "latch" ? "ラッチ後" : "=win", arr: sim.sync, col: P.teal, isAnalog: false },
        { name: "dqs_gated", sub: "FIFO行", arr: sim.gated, col: sim.glitchCount > 0 ? P.red : P.green, isAnalog: false }
      ];

      for (var l = 0; l < 4; l++) {
        var ln = lanes[l];
        var ly0 = topY + l * laneH;
        var yHi = ly0 + 9;
        var yLo = ly0 + laneH - 9;

        // Subtle lane separator
        if (l > 0) {
          ctx.strokeStyle = P.grid;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(padL, ly0); ctx.lineTo(padL + plotW, ly0);
          ctx.stroke();
        }

        // Lane label
        ctx.fillStyle = ln.col;
        ctx.font = "800 " + (compact ? "11px " : "11.5px ") + MONO;
        ctx.textAlign = "right";
        ctx.textBaseline = "bottom";
        ctx.fillText(ln.name, padL - 6, ly0 + laneH * 0.52);
        ctx.fillStyle = P.muted;
        ctx.font = "600 10.5px " + FONT;
        ctx.textBaseline = "top";
        ctx.fillText(ln.sub, padL - 6, ly0 + laneH * 0.54);

        // Threshold dashed line on dqs_raw
        if (ln.isAnalog) {
          var yTh = yLo - 0.5 * (yLo - yHi);
          ctx.save();
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = P.axis;
          ctx.lineWidth = 1.0;
          ctx.beginPath();
          ctx.moveTo(padL, yTh); ctx.lineTo(padL + plotW, yTh);
          ctx.stroke();
          ctx.restore();
        }

        // Highlight latch hold intervals on gate_sync lane
        if (l === 2 && sim.holdRanges.length > 0) {
          for (var hr = 0; hr < sim.holdRanges.length; hr++) {
            var hx0 = mapX(sim.holdRanges[hr][0]);
            var hx1 = mapX(sim.holdRanges[hr][1]);
            ctx.fillStyle = P.greenSoft;
            ctx.fillRect(hx0, ly0 + 3, Math.max(4, hx1 - hx0), laneH - 6);
            if (hr === 0) {
              drawPill(ctx, H, Math.min(padL + plotW - 44, Math.max(padL + 44, (hx0 + hx1) * 0.5)),
                ly0 + laneH * 0.5, "ラッチ保持!", P.greenSoft, P.green, P.green, "800 10.5px " + FONT);
            }
          }
        }

        // Plot trace
        ctx.strokeStyle = ln.col;
        ctx.lineWidth = l === 3 ? 2.4 : 2.0;
        ctx.beginPath();
        for (var i = 0; i <= N_PTS; i++) {
          var sx = mapX(sim.ts[i]);
          var sy = yLo - ln.arr[i] * (yLo - yHi);
          if (i === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();

        // Highlight glitch pulses on dqs_gated lane
        if (l === 3) {
          for (var p = 0; p < sim.pulses.length; p++) {
            var pl = sim.pulses[p];
            if (!pl.isGlitch) continue;
            var px0 = mapX(pl.start);
            var px1 = mapX(pl.end);
            var pmx = (px0 + px1) * 0.5;
            ctx.fillStyle = P.redSoft;
            ctx.fillRect(px0 - 2, yHi - 2, Math.max(8, px1 - px0 + 4), yLo - yHi + 4);
            ctx.strokeStyle = P.red;
            ctx.lineWidth = 2.0;
            ctx.beginPath();
            ctx.arc(pmx, (yHi + yLo) * 0.5, 13, 0, TWO_PI);
            ctx.stroke();

            var tag = pl.isEarly ? "偽ヒゲ!" : "極細ヒゲ!";
            var tagX = H.clamp(pmx + (pmx < padL + plotW * 0.5 ? 40 : -40), padL + 36, padL + plotW - 36);
            drawPill(ctx, H, tagX, (yHi + yLo) * 0.5, tag, P.redSoft, P.red, P.red, "800 11px " + FONT);
          }
        }
      }

      // Vertical gate_win open marker
      var openX = mapX(sim.tOpen);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = P.purple;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(openX, topY);
      ctx.lineTo(openX, topY + waveAreaH);
      ctx.stroke();
      ctx.restore();

      // Bottom BL8 Read FIFO 8-bit comparison strip
      var stripY = h - fifoH - 4;
      H.roundRect(ctx, 8, stripY, w - 16, fifoH, 8);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = sim.exactMatches === 8 ? P.green : P.red;
      ctx.lineWidth = 1.4;
      ctx.stroke();

      var lblColW = compact ? 64 : 88;
      var cellAreaX = 12 + lblColW;
      var cellAreaW = w - 24 - lblColW;
      var cellGap = 4;
      var cellW = (cellAreaW - cellGap * 7) / 8;
      var row1Y = stripY + 7;
      var row2Y = stripY + 35;
      var cellH = 23;

      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillStyle = P.muted;
      ctx.fillText(compact ? "送信BL8" : "送信データ", cellAreaX - 6, row1Y + cellH * 0.5);
      ctx.fillStyle = sim.exactMatches === 8 ? P.green : P.red;
      ctx.fillText(compact ? "FIFO取込" : "FIFO 取込", cellAreaX - 6, row2Y + cellH * 0.5);

      for (var c = 0; c < 8; c++) {
        var cx = cellAreaX + c * (cellW + cellGap);
        var cap = sim.captured[c];

        // Row 1: expected D0..D7
        H.roundRect(ctx, cx, row1Y, cellW, cellH, 4);
        ctx.fillStyle = P.surface;
        ctx.fill();
        ctx.strokeStyle = P.border;
        ctx.lineWidth = 1.0;
        ctx.stroke();
        ctx.fillStyle = P.text;
        ctx.font = "700 11px " + MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(cap.expected, cx + cellW * 0.5, row1Y + cellH * 0.5 + 0.5);

        // Row 2: captured FIFO value
        H.roundRect(ctx, cx, row2Y, cellW, cellH, 4);
        ctx.fillStyle = cap.ok ? P.greenSoft : P.redSoft;
        ctx.fill();
        ctx.strokeStyle = cap.ok ? P.green : P.red;
        ctx.lineWidth = 1.3;
        ctx.stroke();
        ctx.fillStyle = cap.ok ? P.green : P.red;
        ctx.font = "800 " + (compact && cap.label.length > 2 ? "10px " : "11px ") + (cap.label.charAt(0) === "D" ? MONO : FONT);
        ctx.fillText(cap.label, cx + cellW * 0.5, row2Y + cellH * 0.5 + 0.5);
      }
    });

    function update() {
      var sim = simulate();
      shiftSlider.value = String(state.shift);
      shiftValEl.textContent = (state.shift >= 0 ? "+" : "") + state.shift.toFixed(2) + " tCK";

      btnAnd.className = "demo-btn" + (state.mode === "and" ? " is-danger" : "");
      btnLatch.className = "demo-btn" + (state.mode === "latch" ? " is-success" : "");
      ringBtn.textContent = state.ringOn ? "Hi-Z リンギング雑音: ON" : "Hi-Z リンギング雑音: OFF";
      ringBtn.className = "demo-btn" + (state.ringOn ? " is-active" : "");

      pPre.className = "demo-btn" + (Math.abs(state.shift) < 0.015 ? " is-active" : "");
      pHigh.className = "demo-btn" + (Math.abs(state.shift - 0.70) < 0.015 ? " is-active" : "");
      pRing.className = "demo-btn" + (state.ringOn && Math.abs(state.shift + 0.70) < 0.015 ? " is-active" : "");

      mMode.set(
        state.mode === "and" ? "普通の AND (危険)" : "負レベル透過ラッチ + AND",
        state.mode === "and" ? (sim.glitchCount > 0 ? "is-fail" : "is-warn") : (sim.exactMatches === 8 ? "is-pass" : "is-warn")
      );
      mPulse.set(
        sim.pulses.length + " パルス / ヒゲ " + sim.glitchCount + " 発",
        sim.glitchCount > 0 ? "is-fail" : (sim.pulses.length === 4 ? "is-pass" : "is-warn")
      );
      mFifo.set(
        sim.exactMatches === 8
          ? "8/8 bit 完全一致 (PASS)"
          : (sim.exactMatches + "/8 bit 破損 (NG!)"),
        sim.exactMatches === 8 ? "is-pass" : "is-fail"
      );

      if (sim.glitchCount > 0 && state.mode === "and") {
        noteEl.className = "demo-note is-fail";
        var hasEarly = false;
        for (var i = 0; i < sim.pulses.length; i++) if (sim.pulses[i].isEarly) hasEarly = true;
        noteEl.textContent = hasEarly
          ? "【ヒゲ 1 発で BL8 が全滅！】普通の AND ゲートが Hi-Z リンギング（および終端切替）の瞬間に開いたため、偽パルスがそのまま通過し Read FIFO のポインタがズレて全 8 ビットが崩壊しました。上の「✅ 負レベル透過ラッチ + AND」を押して瞬時に治る様子を見よう！"
          : "【極細ヒゲ (Runt Glitch) 発生！】DQS が HIGH の途中で普通の AND を開閉したためパルスが途中でぶつ切りになり、データ取込が壊れました。「✅ 負レベル透過ラッチ」に切り替えると HIGH 中は状態を保持してヒゲを完全に防ぎます！";
      } else if (state.mode === "latch" && sim.exactMatches === 8 && sim.holdRanges.length > 0) {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【負レベル透過ラッチが完璧に救済！】gate_win が DQS HIGH（リンギング山や第 4 パルス）に重なりましたが、" +
          "dqs_raw > 0.5 の間はラッチが前の値をホールドし、LOW になってから滑らかに切り替えたためヒゲ 0 発・全 8 ビット (D0〜D7) 完全一致を達成しました！";
      } else if (state.mode === "latch" && sim.glitchCount === 0 && sim.exactMatches < 8) {
        noteEl.className = "demo-note is-warn";
        noteEl.textContent =
          "【ヒゲは 0 発！ただし開始遅れで取り逃し】負レベル透過ラッチにより極細ヒゲ（メタスタビリティ事故）は完全に防げましたが、" +
          "gate_win の開放が遅すぎて第 1 パルスを待ったため D0/D1 を取り逃しました。だからこそ「ラッチ＋Read Preamble 中央への Gate Training」の二段構えが必須なのです！";
      } else if (state.mode === "latch" && sim.glitchCount > 0) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【Hi-Z で早開きしすぎるとラッチでも拾う！】リンギングが立ち上がる前の LOW 期間で gate_win を開けてしまったため、" +
          "透過状態のラッチをすり抜けて偽パルスが入りました。Gate Training で必ず Preamble LOW (0.00 tCK) 付近へロックしましょう！";
      } else {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【Preamble LOW 中央ロック成功】1 tCK の Read Preamble LOW の中央で安全に開放・Postamble LOW で閉鎖できており、" +
          "4 パルス＝8 エッジで BL8 (D0〜D7) が全ビット一致しています。スライダを左右にズラして普通の AND とラッチの差を体感してみよう！";
      }

      binder.redraw();
    }

    update();
    return { redraw: binder.redraw };
  });

  /* ==========================================================================
   * 4. bathtub_dj_rj — アイパターン ⇔ バスタブカーブ「DJ vs RJ と 10⁻¹⁶ の罠」
   * ========================================================================== */
  RT.register("bathtub_dj_rj", function (mountEl, cardEl, H) {
    var SQRT2 = Math.SQRT2;
    var DATA_RATE_BPS = 2.0e11; // 64-bit DDR4-3200 ≈ 204.8 Gbps ≈ 2e11 bit/s

    var state = {
      dj: 0.12,   // 0.00 .. 0.50 UI
      rj: 0.014   // 0.005 .. 0.055 UI
    };

    // Precompute 72 deterministic oscilloscope traces (1,000-bit equivalent: |z| <= 3.09)
    var TRACES = [];
    (function buildTraces() {
      var seed = 0x1A2B3C4D;
      function rnd() {
        seed = (1664525 * seed + 1013904223) >>> 0;
        return seed / 4294967296;
      }
      function gaussTrunc() {
        var u1 = Math.max(1e-7, rnd());
        var u2 = rnd();
        var z = Math.sqrt(-2.0 * Math.log(u1)) * Math.cos(2.0 * Math.PI * u2);
        return H.clamp(z, -3.09, 3.09);
      }
      var pats = [
        [0, 1, 0], [1, 0, 1], [0, 1, 1], [1, 0, 0],
        [0, 0, 1], [1, 1, 0], [0, 0, 0], [1, 1, 1]
      ];
      for (var i = 0; i < 72; i++) {
        var p = pats[i % pats.length];
        TRACES.push({
          b0: p[0], b1: p[1], b2: p[2],
          djS1: (i % 2 === 0) ? 1 : -1,
          djS2: ((i >> 1) % 2 === 0) ? 1 : -1,
          z1: gaussTrunc(),
          z2: gaussTrunc(),
          vn: (rnd() - 0.5) * 0.032
        });
      }
    })();

    function berRaw(phi, dj, rj) {
      var zL = (phi - dj * 0.5) / (SQRT2 * rj);
      var zR = (1.0 - phi - dj * 0.5) / (SQRT2 * rj);
      return 0.25 * H.erfc(zL) + 0.25 * H.erfc(zR);
    }

    function berPlot(phi, dj, rj) {
      return H.clamp(berRaw(phi, dj, rj), 1e-18, 0.5);
    }

    function fmtMtbe(sec) {
      if (!isFinite(sec) || sec >= 86400 * 365 * 300) return "数百年以上（無停止）";
      if (sec < 0.001) return "数ミリ秒で即死!";
      if (sec < 0.02) return (sec * 1000).toFixed(1) + " ms で即死!";
      if (sec < 1.0) return "約 " + Math.round(sec * 1000) + " ms に 1 回";
      if (sec < 60) return "約 " + sec.toFixed(1) + " 秒に 1 回";
      if (sec < 3600) return "約 " + (sec / 60).toFixed(1) + " 分に 1 回";
      if (sec < 86400) return "約 " + (sec / 3600).toFixed(1) + " 時間に 1 回";
      if (sec < 86400 * 365) return "約 " + (sec / 86400).toFixed(1) + " 日に 1 回";
      return "約 " + (sec / (86400 * 365)).toFixed(1) + " 年に 1 回";
    }

    // Controls
    var djSlider = H.el("input", {
      type: "range", min: "0.00", max: "0.50", step: "0.01", value: String(state.dj),
      oninput: function () { state.dj = parseFloat(djSlider.value); update(); }
    });
    var djValEl = H.el("span", { class: "demo-val", style: { minWidth: "56px" } });

    var rjSlider = H.el("input", {
      type: "range", min: "0.005", max: "0.055", step: "0.001", value: String(state.rj),
      oninput: function () { state.rj = parseFloat(rjSlider.value); update(); }
    });
    var rjValEl = H.el("span", { class: "demo-val", style: { minWidth: "108px" } });

    var pGood = H.el("button", {
      type: "button", class: "demo-btn", text: "① 合格設計",
      onclick: function () { state.dj = 0.12; state.rj = 0.014; update(); }
    });
    var pDj = H.el("button", {
      type: "button", class: "demo-btn", text: "② DJ 過多 (平行移動)",
      onclick: function () { state.dj = 0.38; state.rj = 0.014; update(); }
    });
    var pRj = H.el("button", {
      type: "button", class: "demo-btn", text: "③ RJ の罠 (10⁻³ OK → 10⁻¹⁶ NG!)",
      onclick: function () { state.dj = 0.08; state.rj = 0.050; update(); }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "決定性ジッタ DJ", djSlider, djValEl),
      H.el("label", { class: "demo-slider-wrap" }, "ランダム σ_RJ", rjSlider, rjValEl)
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "プリセット" }),
        pGood, pDj, pRj
      )
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mEye3 = makeMetric(H, "10⁻³ 見た目アイ幅");
    var mEye16 = makeMetric(H, "10⁻¹⁶ 実力アイ幅 (基準≥0.20)");
    var mBer = makeMetric(H, "中央最小 BER");
    var mMtbe = makeMetric(H, "64-bit DDR4-3200 エラー間隔");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mEye3.box, mEye16.box, mBer.box, mMtbe.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function sigmoid(x) {
      if (x > 12) return 1;
      if (x < -12) return 0;
      return 1 / (1 + Math.exp(-x));
    }

    var binder = H.bindCanvas(canvas, function (w) {
      return w < 500 ? 392 : 386;
    }, function (ctx, w, h, P) {
      var dj = state.dj;
      var rj = state.rj;
      var eye3 = Math.max(0, 1 - dj - 2 * 3.090 * rj);
      var eye16 = Math.max(0, 1 - dj - 2 * 8.222 * rj);
      var pass16 = eye16 >= 0.20;

      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      var compact = w < 460;
      var padL = compact ? 48 : 58;
      var padR = 16;
      var plotW = w - padL - padR;

      var eyeTop = 24;
      var eyeH = Math.round((h - 62) * 0.39);
      var eyeBot = eyeTop + eyeH;

      var btTop = eyeBot + 28;
      var btBot = h - 24;
      var btH = btBot - btTop;

      function mapX(phi) { return padL + phi * plotW; }
      function mapLogY(ber) {
        var lg = Math.log(Math.max(1e-18, ber)) / Math.LN10; // 0 .. -18
        return btTop + (-lg / 18.0) * btH;
      }

      // Panel backgrounds
      H.roundRect(ctx, padL, eyeTop, plotW, eyeH, 6);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.0;
      ctx.stroke();

      H.roundRect(ctx, padL, btTop, plotW, btH, 6);
      ctx.fillStyle = P.panel;
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1.0;
      ctx.stroke();

      // Titles
      ctx.fillStyle = P.blue;
      ctx.font = "800 " + (compact ? "11px " : "12px ") + FONT;
      ctx.textAlign = "left";
      ctx.textBaseline = "bottom";
      ctx.fillText(compact ? "(a) 1,000 bit アイ（見た目 ≒ 10⁻³）" : "(a) 1,000 ビット アイパターン（見た目 ≒ 10⁻³）", padL, eyeTop - 4);

      ctx.fillStyle = pass16 ? P.green : P.red;
      ctx.fillText(compact ? "(b) バスタブカーブ（BER 10⁰→10⁻¹⁸）" : "(b) Dual-Dirac バスタブカーブ（BER 対数 10⁰ → 10⁻¹⁸）", padL, btTop - 5);

      // Shared vertical X grid (0.0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0)
      var xTicks = [0.0, 0.2, 0.4, 0.5, 0.6, 0.8, 1.0];
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var xi = 0; xi < xTicks.length; xi++) {
        var xv = mapX(xTicks[xi]);
        ctx.strokeStyle = xTicks[xi] === 0.5 ? P.axis : P.grid;
        ctx.lineWidth = xTicks[xi] === 0.5 ? 1.1 : 0.8;
        ctx.beginPath();
        ctx.moveTo(xv, eyeTop); ctx.lineTo(xv, eyeBot);
        ctx.moveTo(xv, btTop); ctx.lineTo(xv, btBot);
        ctx.stroke();
        if (!compact || xi % 2 === 0 || xTicks[xi] === 0.5) {
          ctx.fillStyle = P.muted;
          ctx.fillText(xTicks[xi].toFixed(1), xv, btBot + 5);
        }
      }
      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "right";
      ctx.fillText("UI", padL + plotW, btBot + 5);

      // ---- (a) Eye Diagram ----
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL + 1, eyeTop + 1, plotW - 2, eyeH - 2);
      ctx.clip();

      var y1 = eyeTop + eyeH * 0.16;
      var y0 = eyeTop + eyeH * 0.84;
      var edgeL3 = 0.5 - eye3 * 0.5;
      var edgeR3 = 0.5 + eye3 * 0.5;

      // Subtle shaded jitter edges
      ctx.fillStyle = P.redSoft;
      ctx.fillRect(padL, eyeTop, Math.max(0, mapX(edgeL3) - padL), eyeH);
      ctx.fillRect(mapX(edgeR3), eyeTop, Math.max(0, padL + plotW - mapX(edgeR3)), eyeH);

      // Synthetic 1,000-bit traces
      var kSlope = 26.0; // smooth realistic rise/fall (~0.12 UI)
      ctx.strokeStyle = P.dark ? "rgba(96,165,250,0.28)" : "rgba(2,132,199,0.23)";
      ctx.lineWidth = 1.15;
      var steps = 64;
      for (var ti = 0; ti < TRACES.length; ti++) {
        var tr = TRACES[ti];
        var tL = tr.djS1 * (dj * 0.5) + tr.z1 * rj;
        var tR = 1.0 + tr.djS2 * (dj * 0.5) + tr.z2 * rj;
        ctx.beginPath();
        for (var s = 0; s <= steps; s++) {
          var phi = s / steps;
          var sL = sigmoid(kSlope * (phi - tL));
          var sR = sigmoid(kSlope * (phi - tR));
          var v = tr.b0 + (tr.b1 - tr.b0) * sL + (tr.b2 - tr.b1) * sR + tr.vn;
          var sx = mapX(phi);
          var sy = y0 - v * (y0 - y1);
          if (s === 0) ctx.moveTo(sx, sy);
          else ctx.lineTo(sx, sy);
        }
        ctx.stroke();
      }
      ctx.restore();

      // Eye Y labels
      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("1.2V", padL - 5, eyeTop + eyeH * 0.16);
      ctx.fillText("Vref", padL - 5, eyeTop + eyeH * 0.50);
      ctx.fillText("0.5V", padL - 5, eyeTop + eyeH * 0.84);

      // Eye 10^-3 opening arrow
      if (eye3 > 0.06) {
        var ex0 = mapX(edgeL3);
        var ex1 = mapX(edgeR3);
        var emy = eyeTop + eyeH * 0.50;
        H.drawArrow(ctx, mapX(0.5), emy, ex0 + 2, emy, P.blue, 2.0, 6);
        H.drawArrow(ctx, mapX(0.5), emy, ex1 - 2, emy, P.blue, 2.0, 6);
        drawPill(ctx, H, mapX(0.5), emy, "10⁻³ 見た目: " + eye3.toFixed(2) + " UI",
          P.dark ? "rgba(15,23,42,0.88)" : "rgba(255,255,255,0.92)", P.blue, P.blue, "800 11.5px " + FONT);
      } else {
        drawPill(ctx, H, mapX(0.5), eyeTop + eyeH * 0.50, "10⁻³ でもアイ閉鎖!", P.redSoft, P.red, P.red, "800 11.5px " + FONT);
      }

      // ---- Alignment guides linking Eye (a) to Bathtub (b) ----
      var y1e3 = mapLogY(1e-3);
      var y1e16 = mapLogY(1e-16);
      if (eye3 > 0.02) {
        ctx.save();
        ctx.setLineDash([4, 3]);
        ctx.strokeStyle = P.axis;
        ctx.lineWidth = 1.1;
        ctx.beginPath();
        ctx.moveTo(mapX(edgeL3), eyeTop); ctx.lineTo(mapX(edgeL3), y1e3);
        ctx.moveTo(mapX(edgeR3), eyeTop); ctx.lineTo(mapX(edgeR3), y1e3);
        ctx.stroke();
        ctx.restore();
      }
      if (eye16 > 0.01) {
        var edgeL16 = 0.5 - eye16 * 0.5;
        var edgeR16 = 0.5 + eye16 * 0.5;
        ctx.save();
        ctx.setLineDash([2, 3]);
        ctx.strokeStyle = pass16 ? P.green : P.red;
        ctx.lineWidth = 1.3;
        ctx.beginPath();
        ctx.moveTo(mapX(edgeL16), eyeTop); ctx.lineTo(mapX(edgeL16), y1e16);
        ctx.moveTo(mapX(edgeR16), eyeTop); ctx.lineTo(mapX(edgeR16), y1e16);
        ctx.stroke();
        ctx.restore();
      }

      // ---- (b) Bathtub Curve ----
      var decTicks = [0, -3, -6, -9, -12, -15, -18];
      ctx.font = "600 11px " + MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var d = 0; d < decTicks.length; d++) {
        var dec = decTicks[d];
        var dy = btTop + (-dec / 18.0) * btH;
        ctx.strokeStyle = P.grid;
        ctx.lineWidth = 0.8;
        ctx.beginPath();
        ctx.moveTo(padL, dy); ctx.lineTo(padL + plotW, dy);
        ctx.stroke();
        ctx.fillStyle = P.muted;
        ctx.fillText("10" + toSup(dec), padL - 5, dy);
      }

      // 10^-3 horizontal dashed line
      ctx.save();
      ctx.setLineDash([5, 4]);
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(padL, y1e3); ctx.lineTo(padL + plotW, y1e3);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = P.muted;
      ctx.font = "700 11px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("1,000 ビット通常観測の限界 (10⁻³)", mapX(0.5), y1e3 - 3);

      // 10^-16 horizontal dashed red line
      ctx.save();
      ctx.setLineDash([5, 3]);
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(padL, y1e16); ctx.lineTo(padL + plotW, y1e16);
      ctx.stroke();
      ctx.restore();

      // Ghost baseline reference curve (Preset 1: DJ=0.12, RJ=0.014) when parameters differ
      if (Math.abs(dj - 0.12) > 0.005 || Math.abs(rj - 0.014) > 0.0008) {
        ctx.save();
        ctx.setLineDash([4, 4]);
        ctx.strokeStyle = P.muted;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        for (var g = 0; g <= 200; g++) {
          var gp = g / 200;
          var gx = mapX(gp);
          var gy = mapLogY(berPlot(gp, 0.12, 0.014));
          if (g === 0) ctx.moveTo(gx, gy); else ctx.lineTo(gx, gy);
        }
        ctx.stroke();
        ctx.restore();
      }

      // Main Bathtub Curve
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL + 1, btTop + 1, plotW - 2, btH - 2);
      ctx.clip();

      ctx.strokeStyle = pass16 ? P.green : P.red;
      ctx.lineWidth = 3.0;
      ctx.beginPath();
      for (var k = 0; k <= 240; k++) {
        var ph = k / 240;
        var bx = mapX(ph);
        var by = mapLogY(berPlot(ph, dj, rj));
        if (k === 0) ctx.moveTo(bx, by);
        else ctx.lineTo(bx, by);
      }
      ctx.stroke();
      ctx.restore();

      // Solid thick red JEDEC 0.20 UI mask bar at [0.40, 0.60], BER = 10^-16
      var mx0 = mapX(0.40);
      var mx1 = mapX(0.60);
      ctx.save();
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 7.0;
      ctx.lineCap = "butt";
      ctx.beginPath();
      ctx.moveTo(mx0, y1e16);
      ctx.lineTo(mx1, y1e16);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = P.red;
      ctx.font = "800 11px " + FONT;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("JEDEC 0.20 UI マスク @ 10⁻¹⁶", mapX(0.5), y1e16 + 5);

      // Opening arrow & badge at 10^-16 (placed cleanly just above the mask bar)
      var arrowY = y1e16 - 16;
      if (eye16 > 0.03) {
        var e16L = mapX(0.5 - eye16 * 0.5);
        var e16R = mapX(0.5 + eye16 * 0.5);
        var aCol = pass16 ? P.green : P.red;
        H.drawArrow(ctx, mapX(0.5), arrowY, e16L + 2, arrowY, aCol, 2.3, 6);
        H.drawArrow(ctx, mapX(0.5), arrowY, e16R - 2, arrowY, aCol, 2.3, 6);
        drawPill(ctx, H, mapX(0.5), arrowY - 19,
          pass16
            ? ("10⁻¹⁶ 実力: " + eye16.toFixed(2) + " UI (合格!)")
            : ("10⁻¹⁶ 実力: " + eye16.toFixed(2) + " UI < 0.20 (マスク違反!)"),
          pass16 ? P.greenSoft : P.redSoft, aCol, aCol, "800 11.5px " + FONT);
      } else {
        drawPill(ctx, H, mapX(0.5), arrowY - 14,
          "10⁻¹⁶ 到達前に底が完全閉鎖! (0.00 UI)",
          P.redSoft, P.red, P.red, "800 11.5px " + FONT);
      }
    });

    function update() {
      var dj = state.dj;
      var rj = state.rj;
      var rjPs = rj * 312.5; // DDR4-3200: 1 UI = 312.5 ps
      var eye3 = Math.max(0, 1 - dj - 2 * 3.090 * rj);
      var eye16 = Math.max(0, 1 - dj - 2 * 8.222 * rj);
      var berMin = berRaw(0.5, dj, rj);
      var berEdge = berRaw(0.40, dj, rj);
      var mtbeSec = berMin > 0 ? (1.0 / (DATA_RATE_BPS * berMin)) : Infinity;
      var mtbeEdgeSec = berEdge > 0 ? (1.0 / (DATA_RATE_BPS * berEdge)) : Infinity;

      djSlider.value = dj.toFixed(2);
      djValEl.textContent = dj.toFixed(2) + " UI";
      rjSlider.value = rj.toFixed(3);
      rjValEl.textContent = rj.toFixed(3) + " UI (" + rjPs.toFixed(1) + "ps)";

      pGood.className = "demo-btn" + (Math.abs(dj - 0.12) < 0.005 && Math.abs(rj - 0.014) < 0.0005 ? " is-active" : "");
      pDj.className = "demo-btn" + (Math.abs(dj - 0.38) < 0.005 && Math.abs(rj - 0.014) < 0.0005 ? " is-active" : "");
      pRj.className = "demo-btn" + (Math.abs(dj - 0.08) < 0.005 && Math.abs(rj - 0.050) < 0.0005 ? " is-active" : "");

      mEye3.set(eye3.toFixed(2) + " UI", eye3 >= 0.40 ? "is-pass" : (eye3 >= 0.20 ? "is-warn" : "is-fail"));
      mEye16.set(
        eye16.toFixed(2) + " UI" + (eye16 >= 0.20 ? " (合格)" : " (NG!)"),
        eye16 >= 0.20 ? "is-pass" : "is-fail"
      );
      mBer.set(fmtSci(berMin), berMin <= 1e-16 ? "is-pass" : "is-fail");
      mMtbe.set(
        fmtMtbe(mtbeSec),
        eye16 >= 0.20 ? "is-pass" : (berMin <= 1e-16 ? "is-warn" : "is-fail")
      );

      if (eye16 < 0.005) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【10⁻¹⁶ 完全閉鎖！】TJ(10⁻¹⁶) = DJ (" + dj.toFixed(2) + ") + 2×8.22×σ_RJ (" + (2 * 8.222 * rj).toFixed(2) +
          ") ≥ 1.00 UI となり、BER = 10⁻¹⁶ に到達する前に左右の壁がぶつかりました。中央の最小 BER は " +
          fmtSci(berMin) + "（DDR4-3200 64-bit で " + fmtMtbe(mtbeSec) + "）で実用になりません！";
      } else if (eye3 >= 0.35 && eye16 < 0.20) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【これが RJ の罠！】上の 1,000 ビットアイ (10⁻³) では " + eye3.toFixed(2) +
          " UI も広く開いて見えるのに、ランダムジッタ σ_RJ = " + rj.toFixed(3) + " UI (" + rjPs.toFixed(1) +
          " ps_rms) のせいで壁の傾きが寝てしまい、10⁻¹⁶ では " + eye16.toFixed(2) +
          " UI と JEDEC マスク (0.20 UI) を大きく割り込みます！マスク端 (±0.10 UI) では BER = " +
          fmtSci(berEdge) + "（" + fmtMtbe(mtbeEdgeSec) + "）まで急悪化します。";
      } else if (eye16 < 0.20) {
        noteEl.className = "demo-note is-fail";
        noteEl.textContent =
          "【JEDEC マスク違反】10⁻¹⁶ 実力アイ幅が " + eye16.toFixed(2) + " UI < 0.20 UI です。" +
          "DJ（ISI/反射）と σ_RJ（PLL 雑音）の合計 TJ(10⁻¹⁶) = " + (dj + 2 * 8.222 * rj).toFixed(2) +
          " UI が大きすぎます。イコライザや低ジッタ PLL で削減が必要です。";
      } else if (dj >= 0.30) {
        noteEl.className = "demo-note is-warn";
        noteEl.textContent =
          "【DJ は壁を平行移動させるだけ！】点線（基準設計）と比べると、DJ = " + dj.toFixed(2) +
          " UI は壁の傾きを変えずにそのまま内側へシフトしていることが分かります。σ_RJ が " + rj.toFixed(3) +
          " UI と小さいため壁は急峻なままで、10⁻¹⁶ でも " + eye16.toFixed(2) + " UI の余裕を確保しています。";
      } else {
        noteEl.className = "demo-note is-pass";
        noteEl.textContent =
          "【合格設計！】TJ(10⁻¹⁶) = DJ (" + dj.toFixed(2) + ") + 2×8.22×σ_RJ (" + (2 * 8.222 * rj).toFixed(2) +
          ") = " + (dj + 2 * 8.222 * rj).toFixed(2) + " UI。実力アイ幅は " + eye16.toFixed(2) +
          " UI と JEDEC 基準 (0.20 UI) を余裕でクリアし、64-bit DDR4-3200 でも無停止稼働できます。";
      }

      binder.redraw();
    }

    update();
    return { redraw: binder.redraw };
  });
})();

/* ============================================================================
 * やる夫で学ぶ高速メモリ I/O — Tier-2 Interactive Textbook Demos (Part 2)
 *   1. refl_odt_eye      : Ch.1 §1.1-1.2 伝送線路の反射・ODT 整合 ＆ 1 UI アイパターン
 *   2. write_leveling    : Ch.4 §4.1     Fly-by 配線 ＆ Write Leveling (+1 tCK / メタスタビリティ)
 *   3. tx_rx_eq          : Ch.6 §6.1-6.2 TX 1-Tap FFE ＋ RX CTLE イコライザ連動
 *   4. strongarm_stepper : Ch.6 §6.3     StrongARM 動的ラッチ 4 段階コマ送り ＆ キックバック
 * Pure Vanilla JS IIFE (Zero-Dependency, Offline & file:// safe, Light/Dark + Mobile)
 * ============================================================================ */
(function () {
  "use strict";

  var RT = window.__DDR_DEMO_RUNTIME__;
  if (!RT) return;

  var FONT_SANS = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", system-ui, sans-serif';
  var FONT_MONO = '"JetBrains Mono", "SFMono-Regular", Consolas, monospace';

  function setMetricState(card, cls) {
    card.classList.remove("is-pass", "is-fail", "is-warn");
    if (cls) card.classList.add(cls);
  }

  function makeMetric(H, label, initVal) {
    var valEl = H.el("div", { class: "demo-metric-val", text: initVal || "—" });
    var box = H.el("div", { class: "demo-metric" },
      H.el("div", { class: "demo-metric-label", text: label }),
      valEl
    );
    return { box: box, val: valEl };
  }

  function drawPill(ctx, x, y, text, bg, fg, border, font, align) {
    ctx.save();
    ctx.font = font || ("700 11.5px " + FONT_SANS);
    var tw = ctx.measureText(text).width;
    var pw = tw + 14;
    var ph = 20;
    var cx = align === "right" ? (x - pw / 2) : (align === "left" ? (x + pw / 2) : x);
    ctx.fillStyle = bg;
    H_roundRect(ctx, cx - pw / 2, y - ph / 2, pw, ph, 10);
    ctx.fill();
    if (border) {
      ctx.strokeStyle = border;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    }
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text, cx, y + 0.5);
    ctx.restore();
  }

  function H_roundRect(ctx, x, y, w, h, r) {
    var rr = Math.min(r, w / 2, h / 2);
    ctx.beginPath();
    ctx.moveTo(x + rr, y);
    ctx.arcTo(x + w, y, x + w, y + h, rr);
    ctx.arcTo(x + w, y + h, x, y + h, rr);
    ctx.arcTo(x, y + h, x, y, rr);
    ctx.arcTo(x, y, x + w, y, rr);
    ctx.closePath();
  }

  /* ==========================================================================
   * DEMO 1: refl_odt_eye
   * Ch.1 §1.1-1.2 伝送線路の反射・ODT 整合 ＆ 1 UI アイパターン生成
   * ========================================================================== */
  RT.register("refl_odt_eye", function (mountEl, cardEl, H) {
    var RTT_OPTS = [
      { id: "off", label: "OFF (∞Ω, Γ=+1)", rtt: Infinity, gamma: 1.0, shortLbl: "∞Ω (開放)" },
      { id: "120", label: "120 Ω (Γ=+0.41)", rtt: 120, gamma: 70 / 170, shortLbl: "120 Ω" },
      { id: "50",  label: "50 Ω 整合 (Γ=0)", rtt: 50, gamma: 0.0, shortLbl: "50 Ω 整合" },
      { id: "25",  label: "25 Ω 分岐 (Γ=-1/3)", rtt: 25, gamma: -1 / 3, shortLbl: "25 Ω 分岐" }
    ];

    var state = {
      rttIdx: 0,      // default OFF (∞Ω, Γ=+1) so wrecked eye is immediately visible
      isi: 25,        // 0..100 %
      jitter: 15,     // 0..100 %
      animT: 1.48,    // 0..2.25 traveling wave progress (1.0 = arrives at RX)
      animPlaying: false,
      hasLaunchedOnce: false
    };

    // Deterministic 64-bit PRBS-6 sequence (+1 trailing bit for balanced runs)
    var PRBS = (function () {
      var seq = [];
      var reg = 0x2d; // 6-bit nonzero seed
      for (var i = 0; i < 63; i++) {
        seq.push(reg & 1);
        var fb = ((reg >> 5) ^ (reg >> 4)) & 1;
        reg = ((reg << 1) | fb) & 0x3f;
      }
      seq.push(0);
      return seq;
    })();

    // Deterministic pseudo-Gaussian jitter samples per bit slice
    var JITTER_SEQ = (function () {
      var arr = [];
      var s = 1337;
      function rnd() {
        s = (s * 1664525 + 1013904223) >>> 0;
        return s / 4294967296;
      }
      for (var i = 0; i < 64; i++) {
        // Box-Muller bounded approx (sum of 4 uniforms - 2, range ~[-1.6, +1.6])
        var g = (rnd() + rnd() + rnd() + rnd() - 2.0) * 0.72;
        var dj = Math.sin(i * 1.13) * 0.36;
        arr.push(g + dj);
      }
      return arr;
    })();

    var SPP = 32;
    var V_LOW = 0.50;
    var V_HIGH = 1.20;
    var V_REF = 0.85;
    var V_HALF = 0.35; // 0.70 V swing
    var MASK_H = 0.136; // 136 mV
    var MASK_W = 0.20;  // 0.20 UI

    function inJedecMask(u, v) {
      var du = Math.abs(u - 0.50);
      var dv = Math.abs(v - V_REF);
      if (du > MASK_W * 0.5 || dv > MASK_H * 0.5) return false;
      // DDR4 JEDEC hexagon (flat top/bottom 0.08 UI wide, angled shoulders to +-0.10 UI)
      var flatHalf = MASK_W * 0.22;
      if (du <= flatHalf) return true;
      var slopeFrac = (du - flatHalf) / (MASK_W * 0.5 - flatHalf);
      return (slopeFrac + dv / (MASK_H * 0.5)) <= 1.0;
    }

    function simulateEye() {
      var opt = RTT_OPTS[state.rttIdx];
      var G = opt.gamma;
      var isiFrac = state.isi / 100;
      var jitFrac = state.jitter / 100;

      var nBits = PRBS.length; // 64
      var N = nBits * SPP;
      var raw = new Float64Array(N);
      for (var i = 0; i < nBits; i++) {
        var val = PRBS[i] ? 1.0 : -1.0;
        for (var s = 0; s < SPP; s++) raw[i * SPP + s] = val;
      }

      // 1st-order RC ISI filter (periodic steady state)
      var tauUI = 0.075 + 0.54 * isiFrac;
      var alpha = 1.0 - Math.exp(-(1.0 / SPP) / tauUI);
      var filtered = new Float64Array(N);
      var y = 0;
      for (var rep = 0; rep < 3; rep++) {
        for (var n = 0; n < N; n++) {
          y += alpha * (raw[n] - y);
          if (rep === 2) filtered[n] = y;
        }
      }

      // Add round-trip delayed reflected echo (+Gamma * v(t - 2*Td), 2*Td = 2.30 UI)
      // plus realistic 2nd bounce off TX source impedance (Gamma_s ~ -0.32)
      var d1 = Math.round(2.30 * SPP);
      var d2 = Math.round(4.60 * SPP);
      var atten1 = 0.78 * (1.0 - 0.20 * isiFrac);
      var atten2 = 0.24 * (1.0 - 0.30 * isiFrac);
      var wave = new Float64Array(N);
      for (var k = 0; k < N; k++) {
        var echo1 = G * atten1 * filtered[(k - d1 + N) % N];
        var echo2 = -G * Math.abs(G) * atten2 * filtered[(k - d2 + N) % N];
        wave[k] = V_REF + V_HALF * (filtered[k] + echo1 + echo2);
      }

      // CDR-aligned crossing shift so 0.50 UI is always the eye center
      var crossUI = Math.min(0.45, tauUI * 0.693);
      var crossOff = crossUI * SPP;

      // Fold 56 UI traces (bits 6..61) with per-UI jitter
      var traces = [];
      var minHigh = 99;
      var maxLow = -99;
      var violations = 0;
      var gridPts = SPP + 1; // 0..32 -> u = 0..1 UI
      var openMask = new Uint8Array(gridPts);
      for (var g = 0; g < gridPts; g++) openMask[g] = 1;

      for (var b = 6; b < 62; b++) {
        var bit = PRBS[b];
        var jitUI = JITTER_SEQ[b] * (0.20 * jitFrac);
        var pts = new Float32Array(gridPts);
        var traceViolated = false;

        for (var p = 0; p < gridPts; p++) {
          var u = p / SPP;
          var pos = (b + u + jitUI) * SPP + crossOff;
          var idx0 = ((Math.floor(pos) % N) + N) % N;
          var idx1 = (idx0 + 1) % N;
          var frac = pos - Math.floor(pos);
          var v = wave[idx0] * (1 - frac) + wave[idx1] * frac;
          pts[p] = v;

          if (bit === 1 && v <= V_REF) openMask[p] = 0;
          if (bit === 0 && v >= V_REF) openMask[p] = 0;

          if (inJedecMask(u, v)) traceViolated = true;
          // Also check midpoint along segment for fast transitions
          if (p > 0) {
            var uMid = (p - 0.5) / SPP;
            var vMid = 0.5 * (pts[p - 1] + v);
            if (inJedecMask(uMid, vMid)) traceViolated = true;
          }
        }
        if (traceViolated) violations++;

        // Center sample at u = 0.50 UI (p = SPP/2)
        var vCtr = pts[SPP / 2];
        if (bit === 1 && vCtr < minHigh) minHigh = vCtr;
        if (bit === 0 && vCtr > maxLow) maxLow = vCtr;

        traces.push({ bit: bit, pts: pts, violated: traceViolated });
      }

      var eyeHeightMv = Math.max(0, Math.round((minHigh - maxLow) * 1000));

      // Scan eye width outward from center (SPP/2)
      var midP = SPP / 2;
      var eyeWidthUI = 0;
      if (openMask[midP]) {
        var leftP = midP;
        while (leftP > 0 && openMask[leftP - 1]) leftP--;
        var rightP = midP;
        while (rightP < gridPts - 1 && openMask[rightP + 1]) rightP++;
        eyeWidthUI = (rightP - leftP) / SPP;
      }

      var pass = (violations === 0 && eyeHeightMv >= 136 && eyeWidthUI >= 0.20);
      return {
        gamma: G,
        traces: traces,
        eyeHeightMv: eyeHeightMv,
        eyeWidthUI: eyeWidthUI,
        violations: violations,
        pass: pass
      };
    }

    var simCache = simulateEye();

    // Build DOM
    var rttBtns = [];
    var rttGroup = H.el("div", { class: "demo-group" },
      H.el("span", { class: "demo-group-label", text: "終端抵抗 R_TT (Z0=50Ω):" })
    );
    for (var i = 0; i < RTT_OPTS.length; i++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn" + (idx === state.rttIdx ? " is-active" : ""),
          text: RTT_OPTS[idx].label,
          onclick: function () {
            state.rttIdx = idx;
            syncButtons();
            simCache = simulateEye();
            launchPulse();
            updateMetrics();
            canvasHandle.redraw();
          }
        });
        rttBtns.push(b);
        rttGroup.appendChild(b);
      })(i);
    }

    var isiVal = H.el("span", { class: "demo-val", text: state.isi + "%" });
    var isiSlider = H.el("input", {
      type: "range", min: "0", max: "100", step: "5", value: String(state.isi),
      oninput: function () {
        state.isi = Number(isiSlider.value);
        isiVal.textContent = state.isi + "%";
        simCache = simulateEye();
        updateMetrics();
        canvasHandle.redraw();
      }
    });

    var jitVal = H.el("span", { class: "demo-val", text: state.jitter + "%" });
    var jitSlider = H.el("input", {
      type: "range", min: "0", max: "100", step: "5", value: String(state.jitter),
      oninput: function () {
        state.jitter = Number(jitSlider.value);
        jitVal.textContent = state.jitter + "%";
        simCache = simulateEye();
        updateMetrics();
        canvasHandle.redraw();
      }
    });

    var pulseBtn = H.el("button", {
      type: "button",
      class: "demo-btn is-success",
      text: "▶ パルス発射 (反射アニメ)",
      onclick: function () { launchPulse(); }
    });

    var toolbar1 = H.el("div", { class: "demo-toolbar" }, rttGroup);
    var toolbar2 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "損失 ISI", isiSlider, isiVal),
      H.el("label", { class: "demo-slider-wrap" }, "ジッタ", jitSlider, jitVal),
      pulseBtn
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mGamma = makeMetric(H, "反射係数 Γ");
    var mHeight = makeMetric(H, "アイ高さ (規格 ≥136 mV)");
    var mWidth = makeMetric(H, "アイ幅 (規格 ≥0.20 UI)");
    var mJudge = makeMetric(H, "マスク判定 (JEDEC)");
    var metricsEl = H.el("div", { class: "demo-metrics" },
      mGamma.box, mHeight.box, mWidth.box, mJudge.box
    );

    var noteEl = H.el("div", { class: "demo-note" });
    mountEl.appendChild(toolbar1);
    mountEl.appendChild(toolbar2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function syncButtons() {
      for (var k = 0; k < rttBtns.length; k++) {
        rttBtns[k].classList.toggle("is-active", k === state.rttIdx);
      }
    }

    function updateMetrics() {
      var opt = RTT_OPTS[state.rttIdx];
      var G = simCache.gamma;
      var gSign = G > 0.001 ? "+" : "";
      var gStr = Math.abs(G) < 0.001 ? "0.00 (完全整合)" :
        (opt.id === "25" ? "-0.33 (-1/3)" : gSign + G.toFixed(2));
      mGamma.val.textContent = gStr;
      setMetricState(mGamma.box, Math.abs(G) < 0.01 ? "is-pass" : (Math.abs(G) > 0.6 ? "is-fail" : "is-warn"));

      mHeight.val.textContent = simCache.eyeHeightMv + " mV";
      setMetricState(mHeight.box, simCache.eyeHeightMv >= 220 ? "is-pass" : (simCache.eyeHeightMv >= 136 ? "is-warn" : "is-fail"));

      mWidth.val.textContent = simCache.eyeWidthUI.toFixed(2) + " UI";
      setMetricState(mWidth.box, simCache.eyeWidthUI >= 0.40 ? "is-pass" : (simCache.eyeWidthUI >= 0.20 ? "is-warn" : "is-fail"));

      if (simCache.pass) {
        mJudge.val.textContent = "PASS (合格)";
        setMetricState(mJudge.box, "is-pass");
      } else {
        mJudge.val.textContent = "FAIL (侵入 " + simCache.violations + "本)";
        setMetricState(mJudge.box, "is-fail");
      }

      noteEl.classList.remove("is-pass", "is-fail", "is-warn");
      if (opt.id === "off") {
        noteEl.classList.add("is-fail");
        noteEl.textContent = "終端なし（開放 ∞Ω）では Γ = +1.0 となり、届いた波が 100% 同じ向きで跳ね返ります。往復遅延（約 2.3 UI）後に後続ビットと正面衝突し、1 UI アイが完全に潰れて JEDEC マスクへ侵入します。";
      } else if (opt.id === "50") {
        if (simCache.pass) {
          noteEl.classList.add("is-pass");
          noteEl.textContent = "R_TT = 50 Ω = Z0 で完全整合（Γ = 0）！ 受信端で波がすべて吸収され反射波ゼロ。アイが大きく開き JEDEC マスク（136 mV × 0.20 UI）を余裕で通過します。損失 ISI やジッタを上げて限界も試せます。";
        } else {
          noteEl.classList.add("is-warn");
          noteEl.textContent = "反射はゼロ（Γ = 0）ですが、損失 ISI またはジッタが大きすぎるためアイが閉じました。第 6 章のイコライザ（FFE/CTLE）や第 8 章のジッタ管理が不可欠な理由です。";
        }
      } else if (opt.id === "25") {
        noteEl.classList.add(simCache.pass ? "is-warn" : "is-fail");
        noteEl.textContent = "25 Ω（50 Ω ∥ 50 Ω の T 字分岐相当）では Γ = -1/3（-33%）の逆相反射が発生します（紫の逆向き波）。DDR2 までの T-Branch 配線が 800 MHz 超で限界を迎えた物理原因です。";
      } else {
        noteEl.classList.add(simCache.pass ? "is-warn" : "is-fail");
        noteEl.textContent = "R_TT = 120 Ω では Γ = +0.41 の同相反射が残り、開放より大幅に改善するものの 50 Ω 整合よりアイが狭まります。実機では消費電力と反射のトレードオフで ODT 値（40〜120 Ω）を選びます。";
      }
    }

    var loop = H.createLoop(cardEl, function (dt) {
      state.animT += dt * 0.92;
      if (state.animT >= 2.25) {
        state.animT = 1.48; // settle cleanly on illustrative reflection frame
        state.animPlaying = false;
        loop.stop();
        pulseBtn.textContent = "▶ パルス発射 (反射アニメ)";
      }
      canvasHandle.redraw();
    });

    function launchPulse() {
      state.animT = 0.0;
      state.animPlaying = true;
      pulseBtn.textContent = "📡 波が伝搬中...";
      loop.start();
      canvasHandle.redraw();
    }

    // Traveling Gaussian-smoothed pulse helper on x in [0, 1]
    function pulseShape(dist) {
      var w = 0.11;
      if (Math.abs(dist) > w * 2.8) return 0;
      return Math.exp(-Math.pow(dist / w, 2) * 1.4);
    }

    function draw(ctx, w, h, P) {
      var narrow = w < 460;
      var topH = Math.round(h * 0.36);
      var botY = topH + 6;
      var botH = h - botY;

      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      /* ---------- TOP 36%: 10 cm Transmission Line (Z0 = 50 Ω) ---------- */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, 6, 6, w - 12, topH - 8, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      var opt = RTT_OPTS[state.rttIdx];
      var G = opt.gamma;

      // Header inside top panel
      ctx.font = "700 " + (narrow ? "11.5" : "12.5") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(narrow ? "伝送線路 10cm (Z0=50Ω)" : "10 cm 伝送線路（Z0 = 50 Ω, 1 UI ≈ 4.7 cm）", 16, 22);

      // Gamma badge on top right
      var gBadgeTxt = Math.abs(G) < 0.01 ? "Γ = 0（無反射・吸収）" :
        (G > 0 ? "Γ = +" + G.toFixed(2) + "（同相反射）" : "Γ = -1/3（逆相反射）");
      var gCol = Math.abs(G) < 0.01 ? P.green : (G > 0 ? P.red : P.purple);
      var gSoft = Math.abs(G) < 0.01 ? P.greenSoft : (G > 0 ? P.redSoft : P.purpleSoft);
      drawPill(ctx, w - 12, 22, gBadgeTxt, gSoft, gCol, gCol,
        "700 " + (narrow ? "10.5" : "11.5") + "px " + FONT_SANS, "right");

      // TX and RX blocks
      var boxW = narrow ? 56 : 78;
      var boxH = 44;
      var lineY = Math.round(topH * 0.62);
      var txX = 14;
      var rxX = w - 14 - boxW;
      var lineX0 = txX + boxW;
      var lineX1 = rxX;
      var lineW = Math.max(80, lineX1 - lineX0);

      // TX Box
      ctx.fillStyle = P.blueSoft;
      H_roundRect(ctx, txX, lineY - boxH / 2, boxW, boxH, 6);
      ctx.fill();
      ctx.strokeStyle = P.blue;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.textAlign = "center";
      ctx.font = "800 " + (narrow ? "11" : "12") + "px " + FONT_SANS;
      ctx.fillText("TX", txX + boxW / 2, lineY - 7);
      ctx.font = "600 10.5px " + FONT_MONO;
      ctx.fillStyle = P.muted;
      ctx.fillText("SoC", txX + boxW / 2, lineY + 10);

      // RX Box
      ctx.fillStyle = gSoft;
      H_roundRect(ctx, rxX, lineY - boxH / 2, boxW, boxH, 6);
      ctx.fill();
      ctx.strokeStyle = gCol;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "800 " + (narrow ? "11" : "12") + "px " + FONT_SANS;
      ctx.fillText("RX", rxX + boxW / 2, lineY - 8);
      ctx.font = "700 10.5px " + FONT_MONO;
      ctx.fillStyle = gCol;
      ctx.fillText(narrow ? opt.shortLbl.split(" ")[0] : opt.shortLbl, rxX + boxW / 2, lineY + 10);

      // Transmission line coax/trace baseline
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(lineX0, lineY);
      ctx.lineTo(lineX1, lineY);
      ctx.stroke();

      // Distance ticks along 10 cm line
      ctx.fillStyle = P.muted;
      ctx.font = "600 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.fillText("0 cm", lineX0 + 16, lineY + 23);
      ctx.fillText("5 cm", lineX0 + lineW * 0.5, lineY + 23);
      ctx.fillText("10 cm", lineX1 - 18, lineY + 23);

      // Compute forward and reflected waves on the line
      var tAnim = state.animT;
      var fwdPos = tAnim;           // 0 -> 1 (arrives at RX at t=1.0)
      var refPos = 2.0 - tAnim;     // 1 -> 0 (travels back for t > 1.0)
      var ampPx = Math.min(28, topH * 0.25);

      // If idle (settled at t=1.48), also display a faint ghost forward wave at x=0.30 so both directions are super clear
      var showGhostFwd = !state.animPlaying;
      var nSamples = 110;

      // Forward wave (Blue)
      ctx.beginPath();
      var hasFwd = false;
      for (var s = 0; s <= nSamples; s++) {
        var xf = s / nSamples;
        var aFwd = pulseShape(xf - fwdPos);
        if (showGhostFwd) aFwd = Math.max(aFwd, 0.72 * pulseShape(xf - 0.26));
        if (aFwd > 0.01) hasFwd = true;
        var px = lineX0 + xf * lineW;
        var py = lineY - aFwd * ampPx;
        if (s === 0) ctx.moveTo(px, py); else ctx.lineTo(px, py);
      }
      if (hasFwd) {
        ctx.strokeStyle = P.blue;
        ctx.lineWidth = showGhostFwd ? 2.0 : 2.6;
        ctx.stroke();
      }

      // Reflected wave (Red if Γ > 0, Purple if Γ < 0)
      if (tAnim > 0.72) {
        ctx.beginPath();
        for (var s2 = 0; s2 <= nSamples; s2++) {
          var xr = s2 / nSamples;
          var aRef = G * pulseShape(xr - refPos);
          var rxp = lineX0 + xr * lineW;
          var ryp = lineY - aRef * ampPx;
          if (s2 === 0) ctx.moveTo(rxp, ryp); else ctx.lineTo(rxp, ryp);
        }
        ctx.strokeStyle = Math.abs(G) < 0.01 ? P.green : (G > 0 ? P.red : P.purple);
        ctx.lineWidth = Math.abs(G) < 0.01 ? 2.0 : 2.8;
        if (Math.abs(G) < 0.01) ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Directional labels & arrows on waves
      var fwdArrowX = showGhostFwd ? 0.26 : H.clamp(fwdPos, 0.12, 0.88);
      if (showGhostFwd || tAnim <= 1.05) {
        var ax1 = lineX0 + fwdArrowX * lineW;
        H.drawArrow(ctx, ax1 - 14, lineY - ampPx - 5, ax1 + 16, lineY - ampPx - 5, P.blue, 2, 6);
        ctx.fillStyle = P.blue;
        ctx.font = "700 11px " + FONT_SANS;
        ctx.textAlign = "center";
        ctx.fillText("進行波 →", ax1, lineY - ampPx - 14);
      }
      if (tAnim >= 0.96 && refPos >= 0.08 && refPos <= 0.94) {
        var ax2 = lineX0 + refPos * lineW;
        if (Math.abs(G) < 0.01) {
          ctx.fillStyle = P.green;
          ctx.font = "800 11.5px " + FONT_SANS;
          ctx.textAlign = "center";
          ctx.fillText("✓ 反射ゼロ（完全吸収！）", lineX0 + lineW * 0.65, lineY - 14);
        } else {
          var dirY = G > 0 ? (lineY - Math.abs(G) * ampPx - 6) : (lineY + Math.abs(G) * ampPx + 8);
          var refCol = G > 0 ? P.red : P.purple;
          H.drawArrow(ctx, ax2 + 16, dirY, ax2 - 16, dirY, refCol, 2, 6);
          ctx.fillStyle = refCol;
          ctx.font = "700 11px " + FONT_SANS;
          ctx.textAlign = "center";
          ctx.fillText(G > 0 ? "← 反射波 (+)" : "← 逆相反射 (-)", ax2, G > 0 ? dirY - 10 : dirY + 13);
        }
      }

      /* ---------- BOTTOM 64%: Folded 1-UI Eye Diagram ---------- */
      var padL = narrow ? 46 : 56;
      var padR = 16;
      var padT = botY + 28;
      var padB = 30;
      var plotW = w - padL - padR;
      var plotH = Math.max(100, h - padT - padB);

      ctx.fillStyle = P.panel;
      H_roundRect(ctx, 6, botY, w - 12, botH - 6, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Title + PASS/FAIL badge
      ctx.font = "700 " + (narrow ? "11.5" : "12.5") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(narrow ? "1 UI アイパターン (56本)" : "1 UI アイパターン（64-bit PRBS 重ね描き）", 16, botY + 15);

      var badgeTxt = simCache.pass ? "✓ PASS" : "✕ FAIL (マスク侵入)";
      drawPill(ctx, w - 12, botY + 15, badgeTxt,
        simCache.pass ? P.greenSoft : P.redSoft,
        simCache.pass ? P.green : P.red,
        simCache.pass ? P.green : P.red,
        "800 11.5px " + FONT_SANS, "right");

      var vMin = 0.28, vMax = 1.42;
      function xOf(u) { return padL + u * plotW; }
      function yOf(v) { return padT + (1 - (v - vMin) / (vMax - vMin)) * plotH; }

      // Plot inner background
      ctx.fillStyle = P.bg;
      ctx.fillRect(padL, padT, plotW, plotH);

      // Grid lines
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      var vTicks = [0.50, 0.85, 1.20];
      for (var vt = 0; vt < vTicks.length; vt++) {
        var yy = yOf(vTicks[vt]);
        ctx.beginPath();
        ctx.moveTo(padL, yy);
        ctx.lineTo(padL + plotW, yy);
        ctx.stroke();
      }
      var uTicks = [0, 0.25, 0.50, 0.75, 1.0];
      for (var ut = 0; ut < uTicks.length; ut++) {
        var xx = xOf(uTicks[ut]);
        ctx.beginPath();
        ctx.moveTo(xx, padT);
        ctx.lineTo(xx, padT + plotH);
        ctx.stroke();
      }

      // Vref dashed line
      ctx.save();
      ctx.strokeStyle = P.axis;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, yOf(V_REF));
      ctx.lineTo(padL + plotW, yOf(V_REF));
      ctx.stroke();
      ctx.restore();

      // Clip traces inside plot area
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, plotW, plotH);
      ctx.clip();

      // Draw folded eye traces
      var traces = simCache.traces;
      var normalColor = P.dark ? "rgba(96,165,250,0.34)" : "rgba(37,99,235,0.28)";
      var badColor = P.dark ? "rgba(248,113,113,0.48)" : "rgba(220,38,38,0.40)";
      ctx.lineWidth = 1.4;
      for (var ti = 0; ti < traces.length; ti++) {
        var tr = traces[ti];
        ctx.beginPath();
        for (var p = 0; p < tr.pts.length; p++) {
          var xp = xOf(p / SPP);
          var yp = yOf(tr.pts[p]);
          if (p === 0) ctx.moveTo(xp, yp); else ctx.lineTo(xp, yp);
        }
        ctx.strokeStyle = tr.violated ? badColor : normalColor;
        ctx.stroke();
      }

      // Draw JEDEC Eye Mask Hexagon (136 mV x 0.20 UI)
      var mHalfW = MASK_W * 0.5;
      var mFlatW = MASK_W * 0.22;
      var mHalfH = MASK_H * 0.5;
      ctx.beginPath();
      ctx.moveTo(xOf(0.50 - mHalfW), yOf(V_REF));
      ctx.lineTo(xOf(0.50 - mFlatW), yOf(V_REF + mHalfH));
      ctx.lineTo(xOf(0.50 + mFlatW), yOf(V_REF + mHalfH));
      ctx.lineTo(xOf(0.50 + mHalfW), yOf(V_REF));
      ctx.lineTo(xOf(0.50 + mFlatW), yOf(V_REF - mHalfH));
      ctx.lineTo(xOf(0.50 - mFlatW), yOf(V_REF - mHalfH));
      ctx.closePath();
      ctx.fillStyle = P.maskFill;
      ctx.fill();
      ctx.strokeStyle = P.red;
      ctx.lineWidth = 2.0;
      ctx.stroke();

      // Mask text label
      ctx.fillStyle = P.red;
      ctx.font = "800 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("MASK", xOf(0.50), yOf(V_REF));

      ctx.restore(); // end clip

      // Plot border
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, padT, plotW, plotH);

      // Y-axis labels
      ctx.fillStyle = P.muted;
      ctx.font = "600 11px " + FONT_MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("1.20V", padL - 6, yOf(1.20));
      ctx.fillText("0.85V", padL - 6, yOf(0.85));
      ctx.fillText("0.50V", padL - 6, yOf(0.50));

      // X-axis labels
      ctx.textBaseline = "top";
      ctx.textAlign = "left";
      ctx.fillText("0.0 UI", xOf(0.0), padT + plotH + 6);
      ctx.textAlign = "center";
      ctx.fillText("0.25", xOf(0.25), padT + plotH + 6);
      ctx.fillText(narrow ? "0.50 UI" : "0.50 UI (判定点)", xOf(0.50), padT + plotH + 6);
      ctx.fillText("0.75", xOf(0.75), padT + plotH + 6);
      ctx.textAlign = "right";
      ctx.fillText("1.0 UI", xOf(1.0), padT + plotH + 6);
    }

    var canvasHandle = H.bindCanvas(canvas, function (w) {
      return w < 460 ? 372 : 352;
    }, draw);

    updateMetrics();
    // Auto-play one traveling pulse on first open
    if (!state.hasLaunchedOnce) {
      state.hasLaunchedOnce = true;
      launchPulse();
    }

    return {
      redraw: function () {
        canvasHandle.redraw();
      }
    };
  });

  /* ==========================================================================
   * DEMO 2: write_leveling
   * Ch.4 §4.1 Fly-by 配線 ＆ Write Leveling（メタスタビリティと +1 tCK の罠）
   * ========================================================================== */
  RT.register("write_leveling", function (mountEl, cardEl, H) {
    var T_CK = 833.333; // DDR4-2400: 1200 MHz -> 1 tCK = 833.3 ps
    var BASE_DQS = 200; // base flight time of DQS (ps)
    var META_HALF = 35; // +-35 ps metastability zone around CK rising edge

    var CHIPS = [
      { idx: 0, label: "DRAM 0 (手前 0.40 ns)", shortLbl: "D0", ckArr: 400 },
      { idx: 3, label: "DRAM 3 (中央 1.00 ns)", shortLbl: "D3", ckArr: 1000 },
      { idx: 7, label: "DRAM 7 (奥 1.80 ns)",   shortLbl: "D7", ckArr: 1800 }
    ];
    // All 8 DRAM arrival delays along the Fly-by DIMM (0.40 -> 1.80 ns)
    var ALL_CK = [400, 600, 800, 1000, 1200, 1400, 1600, 1800];

    var state = {
      chipSel: 2,      // default DRAM 7 (1.80 ns) so big Fly-by skew is obvious
      piDelay: 0,      // 0..2500 ps (step 10 ps)
      jitterOn: true,  // default ON
      sweeping: false,
      sweepAccum: 0,
      flickerTick: 0
    };

    // Deterministic-plus-tick 8-sample majority voter
    function evaluateWL() {
      var chip = CHIPS[state.chipSel];
      var tCk = chip.ckArr;
      var tDqs = state.piDelay + BASE_DQS;
      var diff = tDqs - tCk;
      var phi = ((diff % T_CK) + T_CK) % T_CK; // [0, T_CK)
      var distRise = phi <= T_CK * 0.5 ? phi : phi - T_CK; // [-T_CK/2, +T_CK/2]
      var cycleOffset = Math.round(diff / T_CK);

      var inMeta = state.jitterOn && Math.abs(distRise) <= META_HALF;
      var samples = [];
      var ones = 0;

      if (inMeta) {
        // Gaussian jitter sigma ~ 18 ps across 8 samples
        var p1 = 0.5 * H.erfc(-distRise / (18 * Math.SQRT2));
        // Deterministic pseudo-random offsets modulated by flickerTick so 0/1 visibly bounces!
        var seed = (state.piDelay * 17 + state.flickerTick * 97 + chip.idx * 31) >>> 0;
        for (var i = 0; i < 8; i++) {
          seed = (seed * 1103515245 + 12345) >>> 0;
          var r = ((seed >> 16) & 0x7fff) / 32768;
          var bit = r < p1 ? 1 : 0;
          samples.push(bit);
          ones += bit;
        }
        // Guarantee visible flickering right near 0 ps so user always sees mixed 0/1
        if (Math.abs(distRise) <= 16 && (ones === 0 || ones === 8)) {
          samples[state.flickerTick % 8] = ones === 0 ? 1 : 0;
          samples[(state.flickerTick + 3) % 8] = ones === 0 ? 1 : 0;
          ones = 0;
          for (var j = 0; j < 8; j++) ones += samples[j];
        }
      } else {
        var val = (phi >= 0 && phi < T_CK * 0.5) ? 1 : 0;
        for (var k = 0; k < 8; k++) {
          samples.push(val);
          ones += val;
        }
      }

      var maj = ones >= 5 ? 1 : (ones <= 3 ? 0 : -1); // -1 = tie/oscillating
      var nearRise = (distRise >= -12 && distRise <= 58);

      var lockKind = "unlocked"; // "ok", "wrong_cycle", "meta", "high", "low"
      if (inMeta) {
        lockKind = "meta";
      } else if (nearRise && maj === 1) {
        lockKind = cycleOffset === 0 ? "ok" : "wrong_cycle";
      } else if (maj === 1) {
        lockKind = "high";
      } else {
        lockKind = "low";
      }

      return {
        chip: chip,
        tCk: tCk,
        tDqs: tDqs,
        phi: phi,
        distRise: distRise,
        cycleOffset: cycleOffset,
        inMeta: inMeta,
        samples: samples,
        ones: ones,
        maj: maj,
        lockKind: lockKind
      };
    }

    // Build DOM
    var chipBtns = [];
    var chipGroup = H.el("div", { class: "demo-group" },
      H.el("span", { class: "demo-group-label", text: "対象 DRAM:" })
    );
    for (var ci = 0; ci < CHIPS.length; ci++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn" + (idx === state.chipSel ? " is-active" : ""),
          text: CHIPS[idx].label,
          onclick: function () {
            stopSweep();
            state.chipSel = idx;
            syncControls();
            updateUI();
          }
        });
        chipBtns.push(b);
        chipGroup.appendChild(b);
      })(ci);
    }

    var piVal = H.el("span", { class: "demo-val", text: state.piDelay + " ps" });
    var piSlider = H.el("input", {
      type: "range", min: "0", max: "2500", step: "10", value: String(state.piDelay),
      oninput: function () {
        stopSweep();
        state.piDelay = Number(piSlider.value);
        state.flickerTick++;
        updateUI();
      }
    });

    var sweepBtn = H.el("button", {
      type: "button",
      class: "demo-btn is-success",
      text: "▶ 自動スイープ",
      onclick: function () {
        if (state.sweeping) {
          stopSweep();
        } else {
          startSweep();
        }
      }
    });

    var jitBtn = H.el("button", {
      type: "button",
      class: "demo-btn is-active",
      text: "ジッタ (メタスタビリティ): ON",
      onclick: function () {
        state.jitterOn = !state.jitterOn;
        syncControls();
        updateUI();
      }
    });

    var shiftTckBtn = H.el("button", {
      type: "button",
      class: "demo-btn is-danger",
      text: "わざと +1 tCK (+833 ps) ズラす",
      onclick: function () {
        stopSweep();
        var stepTck = 830; // nearest 10 ps step to 833.3 ps
        if (state.piDelay + stepTck <= 2500) {
          state.piDelay += stepTck;
        } else {
          state.piDelay = Math.max(0, state.piDelay - stepTck);
        }
        state.flickerTick++;
        updateUI();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" }, chipGroup);
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("label", { class: "demo-slider-wrap" }, "DQS PI 遅延", piSlider, piVal),
      sweepBtn,
      jitBtn,
      shiftTckBtn
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mCk = makeMetric(H, "選択 DRAM の CK 到着");
    var mDqs = makeMetric(H, "DQS 到達時刻 (PI 補正後)");
    var mDq0 = makeMetric(H, "DQ[0] フィードバック");
    var mLock = makeMetric(H, "ロック状態 (サイクル差)");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mCk.box, mDqs.box, mDq0.box, mLock.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function syncControls() {
      for (var k = 0; k < chipBtns.length; k++) {
        chipBtns[k].classList.toggle("is-active", k === state.chipSel);
      }
      jitBtn.textContent = "ジッタ (メタスタビリティ): " + (state.jitterOn ? "ON" : "OFF");
      jitBtn.classList.toggle("is-active", state.jitterOn);
    }

    var metaLoopAccum = 0;
    var loop = H.createLoop(cardEl, function (dt) {
      if (state.sweeping) {
        var chip = CHIPS[state.chipSel];
        var targetPi = chip.ckArr - BASE_DQS; // exact 0 tCK edge
        var distToTarget = targetPi - state.piDelay;
        // Slow down smoothly inside the metastability zone so user sees 0/1 flickering!
        var speed = (Math.abs(distToTarget) < 90) ? 110 : 760; // ps / sec
        state.sweepAccum += dt * speed;
        while (state.sweepAccum >= 10) {
          state.sweepAccum -= 10;
          state.piDelay = Math.min(2500, state.piDelay + 10);
          state.flickerTick++;
          var ev = evaluateWL();
          // Lock once majority vote cleanly flips 0 -> 1 on the 0 tCK edge
          var lockMargin = state.jitterOn ? 40 : 10;
          if (ev.cycleOffset === 0 && ev.distRise >= lockMargin && ev.ones >= 7) {
            state.sweeping = false;
            sweepBtn.textContent = "▶ 自動スイープ";
            loop.stop();
            break;
          }
          if (state.piDelay >= 2500) {
            state.sweeping = false;
            sweepBtn.textContent = "▶ 自動スイープ";
            loop.stop();
            break;
          }
        }
        updateUI();
      } else {
        // Gentle live flicker only while parked inside metastability zone
        var evNow = evaluateWL();
        if (!evNow.inMeta) {
          loop.stop();
          return;
        }
        metaLoopAccum += dt;
        if (metaLoopAccum >= 0.22) {
          metaLoopAccum = 0;
          state.flickerTick++;
          updateUI();
        }
      }
    });

    function startSweep() {
      state.piDelay = 0;
      state.sweeping = true;
      state.sweepAccum = 0;
      sweepBtn.textContent = "⏸ スイープ停止";
      loop.start();
      updateUI();
    }

    function stopSweep() {
      state.sweeping = false;
      sweepBtn.textContent = "▶ 自動スイープ";
      var ev = evaluateWL();
      if (!ev.inMeta) loop.stop();
    }

    function updateUI() {
      piSlider.value = String(state.piDelay);
      piVal.textContent = state.piDelay + " ps";
      var ev = evaluateWL();

      // Start gentle flicker loop if user parked inside metastability band
      if (ev.inMeta && !loop.isRunning()) {
        loop.start();
      } else if (!ev.inMeta && !state.sweeping && loop.isRunning()) {
        loop.stop();
      }

      mCk.val.textContent = (ev.tCk / 1000).toFixed(2) + " ns (" + ev.tCk + " ps)";
      mDqs.val.textContent = (ev.tDqs / 1000).toFixed(2) + " ns (" + ev.tDqs + " ps)";

      if (ev.inMeta) {
        mDq0.val.textContent = ev.ones + "/8 揺らぎ中!";
        setMetricState(mDq0.box, "is-warn");
      } else {
        mDq0.val.textContent = "DQ[0] = " + ev.maj + " (" + ev.ones + "/8)";
        setMetricState(mDq0.box, ev.lockKind === "ok" ? "is-pass" : (ev.lockKind === "wrong_cycle" ? "is-fail" : ""));
      }

      noteEl.classList.remove("is-pass", "is-fail", "is-warn");
      if (ev.lockKind === "ok") {
        mLock.val.textContent = "✅ 正常ロック (0 tCK)";
        setMetricState(mLock.box, "is-pass");
        noteEl.classList.add("is-pass");
        noteEl.textContent = ev.chip.label + " に合わせて DQS を +" + state.piDelay + " ps 遅延させ、0→1 遷移点へ正常ロックしました！ 次に赤い「わざと +1 tCK ズラす」を押して Modulo 1 tCK の罠を確かめてください。";
      } else if (ev.lockKind === "wrong_cycle") {
        var cycSign = ev.cycleOffset > 0 ? "+" : "";
        mLock.val.textContent = "⚠️ " + cycSign + ev.cycleOffset + " tCK 誤ロック!";
        setMetricState(mLock.box, "is-fail");
        noteEl.classList.add("is-fail");
        noteEl.textContent = "【落とし穴②：Modulo 1 tCK の曖昧性】DQ[0] の挙動は正常ロックと完全に同じ「0→1」ですが、実は丸ごと " + cycSign + ev.cycleOffset + " 周期（" + Math.round(ev.cycleOffset * T_CK) + " ps）ズレています！ Write Leveling 単独では見抜けず、後段の Write Training（実データ書込・読戻し）が必須です。";
      } else if (ev.lockKind === "meta") {
        mLock.val.textContent = "⚡ メタスタビリティ帯";
        setMetricState(mLock.box, "is-warn");
        noteEl.classList.add("is-warn");
        noteEl.textContent = "【落とし穴①：メタスタビリティ帯】DQS 立ち上がりが CK エッジの ±35 ps 以内に重なり、ジッタで DQ[0] が " + ev.ones + "/8 とバタついています！ 実機 PHY では 8 回以上の多数決フィルタを通して誤ロックを防ぎます。";
      } else if (ev.lockKind === "low") {
        mLock.val.textContent = "探索中 (CK=0 領域)";
        setMetricState(mLock.box, "");
        noteEl.textContent = "いま DQS は CK_t = 0 の区間をサンプルしています。「▶ 自動スイープ」またはスライダで DQS PI 遅延を増やし、DQ[0] が 0→1 へ反転する立ち上がりエッジを探しましょう。";
      } else {
        mLock.val.textContent = "High 領域 (エッジ外)";
        setMetricState(mLock.box, "is-warn");
        noteEl.classList.add("is-warn");
        noteEl.textContent = "DQS は CK_t = 1 の領域にあります（立ち上がりエッジから " + Math.round(ev.distRise) + " ps 離れています）。0→1 の切り替わり直後へ合わせるのが Write Leveling の目標です。";
      }

      canvasHandle.redraw();
    }

    function draw(ctx, w, h, P) {
      var narrow = w < 460;
      var ev = evaluateWL();
      var topH = Math.round(h * 0.28);
      var botY = topH + 6;
      var botH = h - botY;

      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      /* ---------- TOP 28%: Fly-by DIMM Bar (DRAM 0 .. DRAM 7) ---------- */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, 6, 6, w - 12, topH - 8, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "700 " + (narrow ? "11" : "12") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(narrow ? "Fly-by 配線 (CK 一筆書き)" : "Fly-by トポロジ（CK 一筆書き配線 → 奥の DRAM ほど到着が遅れる）", 14, 20);

      var barY = Math.round(topH * 0.58);
      var socW = narrow ? 36 : 48;
      var vttW = narrow ? 34 : 46;
      var barX0 = 14 + socW + 8;
      var barX1 = w - 14 - vttW - 8;
      var barW = Math.max(120, barX1 - barX0);

      // SoC block
      ctx.fillStyle = P.blueSoft;
      H_roundRect(ctx, 14, barY - 14, socW, 28, 5);
      ctx.fill();
      ctx.strokeStyle = P.blue;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "800 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.fillText("SoC", 14 + socW / 2, barY + 1);

      // VTT block
      ctx.fillStyle = P.surface;
      H_roundRect(ctx, w - 14 - vttW, barY - 14, vttW, 28, 5);
      ctx.fill();
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.2;
      ctx.stroke();
      ctx.fillStyle = P.muted;
      ctx.fillText("VTT", w - 14 - vttW / 2, barY + 1);

      // Gradient Fly-by CK trace
      var grad = ctx.createLinearGradient(barX0, barY, barX1, barY);
      grad.addColorStop(0, P.blue);
      grad.addColorStop(0.5, P.teal);
      grad.addColorStop(1, P.orange);
      ctx.strokeStyle = grad;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(14 + socW, barY);
      ctx.lineTo(w - 14 - vttW, barY);
      ctx.stroke();

      // 8 DRAM chips
      var chipGap = barW / 8;
      var chipW = Math.max(18, Math.min(44, chipGap - 5));
      var chipH = 26;
      var selChipCx = barX0;

      for (var d = 0; d < 8; d++) {
        var cx = barX0 + (d + 0.5) * chipGap;
        var isSel = (d === ev.chip.idx);
        var isSelectable = (d === 0 || d === 3 || d === 7);
        if (isSel) selChipCx = cx;

        var frac = d / 7;
        var chipFill = isSel ? P.blue : (isSelectable ? P.surface : P.bg);
        var chipBorder = isSel ? P.blue : (frac < 0.4 ? P.blue : (frac < 0.75 ? P.teal : P.orange));

        ctx.fillStyle = chipFill;
        H_roundRect(ctx, cx - chipW / 2, barY - chipH / 2, chipW, chipH, 4);
        ctx.fill();
        ctx.strokeStyle = chipBorder;
        ctx.lineWidth = isSel ? 2.4 : 1.2;
        ctx.stroke();

        ctx.fillStyle = isSel ? "#ffffff" : P.text;
        ctx.font = (isSel ? "800 " : "700 ") + (narrow ? "10" : "11") + "px " + FONT_MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillText(narrow ? String(d) : ("D" + d), cx, barY);

        if (d === 0 || d === 3 || d === 7) {
          ctx.fillStyle = isSel ? P.blue : P.muted;
          ctx.font = (isSel ? "800 " : "600 ") + "10px " + FONT_MONO;
          ctx.fillText((ALL_CK[d] / 1000).toFixed(1) + "ns", cx, barY + chipH / 2 + 10);
        }
      }

      // Pointer triangle under selected DRAM
      ctx.fillStyle = P.blue;
      ctx.beginPath();
      ctx.moveTo(selChipCx, topH - 2);
      ctx.lineTo(selChipCx - 6, topH - 8);
      ctx.lineTo(selChipCx + 6, topH - 8);
      ctx.closePath();
      ctx.fill();

      /* ---------- BOTTOM 72%: Oscilloscope at Selected DRAM's Pins ---------- */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, 6, botY, w - 12, botH - 6, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      // Oscilloscope header row (Left: title, Right: DQ[0] LED box)
      var hdrY = botY + 18;
      ctx.font = "700 " + (narrow ? "11" : "12") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText(narrow ? (ev.chip.shortLbl + " ピン波形") : (ev.chip.label + " のピン波形（1 tCK = 833 ps）"), 14, hdrY);

      // DQ[0] Feedback LED status pill on top right
      var ledTxt, ledBg, ledFg;
      if (ev.lockKind === "meta") {
        ledTxt = "DQ[0]: 揺らぎ " + ev.ones + "/8";
        ledBg = P.orangeSoft; ledFg = P.orange;
      } else if (ev.lockKind === "ok") {
        ledTxt = "DQ[0]=1 ✅ 0 tCK";
        ledBg = P.greenSoft; ledFg = P.green;
      } else if (ev.lockKind === "wrong_cycle") {
        ledTxt = "DQ[0]=1 ⚠ " + (ev.cycleOffset > 0 ? "+" : "") + ev.cycleOffset + "tCK";
        ledBg = P.redSoft; ledFg = P.red;
      } else {
        ledTxt = "DQ[0] = " + ev.maj;
        ledBg = P.surface; ledFg = P.muted;
      }
      drawPill(ctx, w - 12, hdrY, ledTxt, ledBg, ledFg, ledFg,
        "800 " + (narrow ? "10.5" : "11.5") + "px " + FONT_MONO, "right");

      // Plot area
      var padL = narrow ? 46 : 58;
      var padR = 16;
      var padT = botY + 34;
      var padB = 34;
      var plotW = w - padL - padR;
      var plotH = Math.max(100, h - padT - padB);
      var tMax = 2850; // ps

      function xOf(tPs) { return padL + (tPs / tMax) * plotW; }

      ctx.fillStyle = P.bg;
      ctx.fillRect(padL, padT, plotW, plotH);

      // Vertical time grid (every 500 ps)
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      for (var tg = 0; tg <= 2500; tg += 500) {
        var xg = xOf(tg);
        ctx.beginPath();
        ctx.moveTo(xg, padT);
        ctx.lineTo(xg, padT + plotH);
        ctx.stroke();
      }

      // Compute CK rising edges in [0, tMax]
      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, plotW, plotH);
      ctx.clip();

      var ckTop = padT + plotH * 0.14;
      var ckBot = padT + plotH * 0.44;
      var dqsTop = padT + plotH * 0.58;
      var dqsBot = padT + plotH * 0.88;

      // Yellow metastability bands around every CK rising edge when jitter ON
      for (var cyc = -3; cyc <= 4; cyc++) {
        var tEdge = ev.tCk + cyc * T_CK;
        if (tEdge < -META_HALF || tEdge > tMax + META_HALF) continue;

        if (state.jitterOn) {
          var bx0 = xOf(tEdge - META_HALF);
          var bx1 = xOf(tEdge + META_HALF);
          ctx.fillStyle = P.dark ? "rgba(250,204,21,0.20)" : "rgba(234,179,8,0.22)";
          ctx.fillRect(bx0, padT, Math.max(3, bx1 - bx0), plotH);
        }

        // Cycle marker tag at top of plot
        if (tEdge >= 40 && tEdge <= tMax - 40) {
          var cycTxt = cyc === 0 ? "0 tCK (正規)" : ((cyc > 0 ? "+" : "") + cyc + " tCK");
          ctx.fillStyle = cyc === 0 ? P.blue : P.muted;
          ctx.font = (cyc === 0 ? "800 " : "600 ") + "10.5px " + FONT_MONO;
          ctx.textAlign = "center";
          ctx.textBaseline = "top";
          ctx.fillText(narrow && cyc === 0 ? "0 tCK" : cycTxt, xOf(tEdge), padT + 3);
        }
      }

      // Draw CK_t periodic square wave (Blue)
      ctx.beginPath();
      var firstPt = true;
      var tStep = 4;
      for (var t = 0; t <= tMax; t += tStep) {
        var ph = (((t - ev.tCk) % T_CK) + T_CK) % T_CK;
        var ckHi = ph < T_CK * 0.5;
        var x = xOf(t);
        var y = ckHi ? ckTop : ckBot;
        if (firstPt) { ctx.moveTo(x, y); firstPt = false; }
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle = P.blue;
      ctx.lineWidth = 2.3;
      ctx.stroke();

      // Draw DQS_t strobe pulse (Green) with rising edge at ev.tDqs
      var dqsRise = ev.tDqs;
      var dqsFall = dqsRise + T_CK * 0.48;
      ctx.beginPath();
      ctx.moveTo(xOf(0), dqsBot);
      ctx.lineTo(xOf(Math.max(0, dqsRise - 8)), dqsBot);
      ctx.lineTo(xOf(dqsRise + 8), dqsTop);
      ctx.lineTo(xOf(Math.min(tMax, dqsFall - 8)), dqsTop);
      ctx.lineTo(xOf(Math.min(tMax, dqsFall + 8)), dqsBot);
      ctx.lineTo(xOf(tMax), dqsBot);
      ctx.strokeStyle = P.green;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Vertical sample line + arrow from DQS rising edge UP to CK_t
      var sx = xOf(dqsRise);
      var sampleColor = ev.lockKind === "ok" ? P.green :
        (ev.lockKind === "wrong_cycle" ? P.red : (ev.lockKind === "meta" ? P.orange : P.green));
      ctx.save();
      ctx.strokeStyle = sampleColor;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.8;
      ctx.beginPath();
      ctx.moveTo(sx, dqsTop);
      ctx.lineTo(sx, ckTop - 4);
      ctx.stroke();
      ctx.restore();

      H.drawArrow(ctx, sx, dqsTop - 2, sx, ckBot + 6, sampleColor, 2.2, 7);

      // Sample dot on CK_t waveform
      var ckValAtDqs = ev.inMeta ? (ckTop + ckBot) * 0.5 : (ev.maj === 1 ? ckTop : ckBot);
      ctx.beginPath();
      ctx.arc(sx, ckValAtDqs, 5.5, 0, Math.PI * 2);
      ctx.fillStyle = sampleColor;
      ctx.fill();
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      // Draw 8-sample majority-vote mini dots right next to the bottom-left inside plot
      var dotY = padT + plotH - 11;
      var dotX0 = padL + 8;
      ctx.fillStyle = P.muted;
      ctx.font = "700 10px " + FONT_SANS;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("8回サンプル:", dotX0, dotY);
      var dotsStart = dotX0 + (narrow ? 62 : 68);
      for (var si = 0; si < 8; si++) {
        var bx = dotsStart + si * 13;
        var bitV = ev.samples[si];
        ctx.beginPath();
        ctx.arc(bx, dotY, 4.2, 0, Math.PI * 2);
        ctx.fillStyle = bitV ? P.green : P.axis;
        ctx.fill();
      }

      ctx.restore(); // end clip

      // Border
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, padT, plotW, plotH);

      // Left trace labels
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.font = "800 " + (narrow ? "11" : "12") + "px " + FONT_MONO;
      ctx.fillStyle = P.blue;
      ctx.fillText("CK_t", padL - 7, (ckTop + ckBot) * 0.5);
      ctx.fillStyle = P.green;
      ctx.fillText("DQS_t", padL - 7, (dqsTop + dqsBot) * 0.5);

      // Bottom time axis labels
      ctx.fillStyle = P.muted;
      ctx.font = "600 11px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var tl = 0; tl <= 2500; tl += 500) {
        ctx.fillText(tl === 0 ? "0" : (tl + "ps"), xOf(tl), padT + plotH + 6);
      }
    }

    var canvasHandle = H.bindCanvas(canvas, function (w) {
      return w < 460 ? 360 : 335;
    }, draw);

    syncControls();
    updateUI();

    return {
      redraw: function () {
        canvasHandle.redraw();
      }
    };
  });

  /* ==========================================================================
   * DEMO 3: tx_rx_eq
   * Ch.6 §6.1-6.2 TX 1-Tap FFE ＋ RX CTLE イコライザ連動シミュレータ
   * ========================================================================== */
  RT.register("tx_rx_eq", function (mountEl, cardEl, H) {
    var UI_NS = 0.3125; // DDR4-3200: 1 UI = 312.5 ps
    var F_NYQ = 1.6;    // GHz
    var SPP = 64;
    var V_REF = 0.85;
    var V_HALF = 0.35;  // 0.50 V .. 1.20 V
    var FFE_CONSEC = 0.26; // +-0.26 V -> 1.11 V ('1->1') & 0.59 V ('0->0'), POD12 tradeoff
    var MASK_HALF_MV = 68; // +-68 mV (136 mV JEDEC Rx eye mask)

    var PRESETS = [
      { label: "11101000 (孤立0)",      bits: [1, 1, 1, 0, 1, 0, 0, 0] },
      { label: "01010101 (ナイキスト)", bits: [0, 1, 0, 1, 0, 1, 0, 1] },
      { label: "11110000 (低周波)",     bits: [1, 1, 1, 1, 0, 0, 0, 0] }
    ];

    var state = {
      bits: [1, 1, 1, 0, 1, 0, 0, 0],
      ffeOn: false,   // default OFF so user flips FFE & CTLE to rescue lone '0'
      lossDb: -5.5,   // -2.0 .. -8.0 dB @ 1.6 GHz
      boostDb: 0.0    // 0.0 .. +6.0 dB @ 1.6 GHz
    };

    function getChannelFc(lossDb) {
      // 2-pole causal channel: |H_ch(f)| = 1 / (1 + (f/fc)^2) -> exact lossDb at 1.6 GHz
      var gN = Math.pow(10, lossDb / 20);
      return F_NYQ / Math.sqrt(Math.max(0.01, 1.0 / gN - 1.0));
    }

    function getCtleParams(boostDb) {
      // H_ctle(s) = (1 + s/wz) / ((1 + s/wp1)(1 + s/wp2)), unity DC gain, exact boostDb at 1.6 GHz
      if (boostDb <= 0.02) return { active: false, K: 1, fp1: 2.6, fp2: 5.5, fz: 2.6 };
      var fp1 = 2.6;
      var fp2 = 5.5;
      var denom = Math.sqrt(1 + Math.pow(F_NYQ / fp1, 2)) * Math.sqrt(1 + Math.pow(F_NYQ / fp2, 2));
      var target = Math.pow(10, boostDb / 20) * denom;
      var K = Math.sqrt(Math.max(0, target * target - 1)) / (F_NYQ / fp1);
      if (K < 1.0) K = 1.0;
      return { active: true, K: K, fp1: fp1, fp2: fp2, fz: fp1 / K };
    }

    function evalMagDbCh(fGHz, fc) {
      var m = 1.0 / (1.0 + Math.pow(fGHz / fc, 2));
      return 20 * Math.log10(Math.max(1e-6, m));
    }

    function evalMagDbCtle(fGHz, cp) {
      if (!cp.active) return 0.0;
      var num = Math.sqrt(1 + Math.pow(fGHz / cp.fz, 2));
      var den = Math.sqrt(1 + Math.pow(fGHz / cp.fp1, 2)) * Math.sqrt(1 + Math.pow(fGHz / cp.fp2, 2));
      return 20 * Math.log10(Math.max(1e-6, num / den));
    }

    function evalMagDbFfeRel(fGHz, ffeOn) {
      if (!ffeOn) return 0.0;
      // Relative high-frequency lift of 1-tap de-emphasis: |(c0 - c1 e^-j2pifUI) / (c0 - c1)|
      var c0 = 6 / 7;
      var c1 = 1 / 7;
      var ph = 2 * Math.PI * fGHz * UI_NS;
      var re = c0 - c1 * Math.cos(ph);
      var im = c1 * Math.sin(ph);
      var mag = Math.sqrt(re * re + im * im) / (c0 - c1); // 0 dB at DC, +2.92 dB at 1.6 GHz
      return 20 * Math.log10(Math.max(1e-6, mag));
    }

    function simulate() {
      var bits = state.bits;
      var nBits = bits.length; // 8
      var N = nBits * SPP;
      var dt = UI_NS / SPP;
      var fc = getChannelFc(state.lossDb);
      var aCh = 1.0 - Math.exp(-2 * Math.PI * fc * dt);
      var cp = getCtleParams(state.boostDb);

      function buildTx(useFfe) {
        var arr = new Float64Array(N);
        for (var i = 0; i < nBits; i++) {
          var b = bits[i];
          var bp = bits[(i + nBits - 1) % nBits];
          var v;
          if (!useFfe) {
            v = b ? V_HALF : -V_HALF;
          } else {
            if (b === bp) v = b ? FFE_CONSEC : -FFE_CONSEC; // 1.11 V / 0.59 V
            else v = b ? V_HALF : -V_HALF;                   // 1.20 V / 0.50 V
          }
          for (var s = 0; s < SPP; s++) arr[i * SPP + s] = v;
        }
        return arr;
      }

      function passChannel(inp) {
        var out = new Float64Array(N);
        var y1 = 0, y2 = 0;
        for (var rep = 0; rep < 10; rep++) {
          for (var n = 0; n < N; n++) {
            y1 += aCh * (inp[n] - y1);
            y2 += aCh * (y1 - y2);
            if (rep === 9) out[n] = y2;
          }
        }
        return out;
      }

      function passCtle(inp) {
        if (!cp.active) return inp;
        var ap1 = 1.0 - Math.exp(-2 * Math.PI * cp.fp1 * dt);
        var ap2 = 1.0 - Math.exp(-2 * Math.PI * cp.fp2 * dt);
        var out = new Float64Array(N);
        var p1 = 0, p2 = 0;
        for (var rep = 0; rep < 10; rep++) {
          for (var n = 0; n < N; n++) {
            p1 += ap1 * (inp[n] - p1);
            var y1 = cp.K * inp[n] + (1.0 - cp.K) * p1;
            p2 += ap2 * (y1 - p2);
            if (rep === 9) out[n] = p2;
          }
        }
        return out;
      }

      var txRaw = buildTx(false);
      var txEq = buildTx(state.ffeOn);
      var rxNoEq = passChannel(txRaw);
      var rxChEq = passChannel(txEq);
      var rxEq = passCtle(rxChEq);

      // Fixed realistic receiver sampling phase (0.55 UI)
      var sampOff = Math.round(0.55 * SPP);
      var bitResults = [];
      var passCount = 0;
      var minMarginMv = 9999;
      var loneIdx = -1;
      var consecOneIdx = -1;

      for (var i = 0; i < nBits; i++) {
        var prevB = bits[(i + nBits - 1) % nBits];
        var nextB = bits[(i + 1) % nBits];
        if (loneIdx === -1 && bits[i] !== prevB && bits[i] !== nextB) loneIdx = i;
        if (consecOneIdx === -1 && bits[i] === 1 && prevB === 1) consecOneIdx = i;

        var idx = (i * SPP + sampOff) % N;
        var vEq = V_REF + rxEq[idx];
        var vRaw = V_REF + rxNoEq[idx];
        var marginMv = Math.round((bits[i] ? (vEq - V_REF) : (V_REF - vEq)) * 1000);
        var rawMarginMv = Math.round((bits[i] ? (vRaw - V_REF) : (V_REF - vRaw)) * 1000);
        var ok = marginMv >= MASK_HALF_MV;
        if (ok) passCount++;
        if (marginMv < minMarginMv) minMarginMv = marginMv;

        bitResults.push({
          idx: i,
          bit: bits[i],
          vEq: vEq,
          vRaw: vRaw,
          marginMv: marginMv,
          rawMarginMv: rawMarginMv,
          ok: ok
        });
      }

      var focusMarginMv = loneIdx >= 0 ? bitResults[loneIdx].marginMv : minMarginMv;
      var focusRawMv = loneIdx >= 0 ? bitResults[loneIdx].rawMarginMv : minMarginMv;
      var combinedNyqDb = state.lossDb + state.boostDb + evalMagDbFfeRel(F_NYQ, state.ffeOn);

      return {
        fc: fc,
        cp: cp,
        txEq: txEq,
        rxNoEq: rxNoEq,
        rxEq: rxEq,
        sampOff: sampOff,
        bitResults: bitResults,
        passCount: passCount,
        minMarginMv: minMarginMv,
        loneIdx: loneIdx,
        consecOneIdx: consecOneIdx,
        focusMarginMv: focusMarginMv,
        focusRawMv: focusRawMv,
        combinedNyqDb: combinedNyqDb
      };
    }

    var sim = simulate();

    // Build DOM
    var bitBtns = [];
    var bitRow = H.el("div", { class: "demo-bit-row" });
    for (var bi = 0; bi < 8; bi++) {
      (function (idx) {
        var lbl = H.el("small", { text: "b" + idx });
        var val = H.el("span", { text: String(state.bits[idx]) });
        var btn = H.el("button", {
          type: "button",
          class: "demo-bit-btn " + (state.bits[idx] ? "bit-1" : "bit-0"),
          onclick: function () {
            state.bits[idx] = state.bits[idx] ? 0 : 1;
            syncBitButtons();
            refresh();
          }
        }, lbl, val);
        bitBtns.push({ btn: btn, val: val });
        bitRow.appendChild(btn);
      })(bi);
    }

    var presetGroup = H.el("div", { class: "demo-group" },
      H.el("span", { class: "demo-group-label", text: "プリセット:" })
    );
    for (var pi = 0; pi < PRESETS.length; pi++) {
      (function (p) {
        presetGroup.appendChild(H.el("button", {
          type: "button",
          class: "demo-btn",
          text: p.label,
          onclick: function () {
            state.bits = p.bits.slice();
            syncBitButtons();
            refresh();
          }
        }));
      })(PRESETS[pi]);
    }

    var ffeBtn = H.el("button", {
      type: "button",
      class: "demo-btn",
      text: "TX 1-Tap FFE (-2.92 dB): OFF",
      onclick: function () {
        state.ffeOn = !state.ffeOn;
        syncEqButtons();
        refresh();
      }
    });

    var lossVal = H.el("span", { class: "demo-val", text: state.lossDb.toFixed(1) + " dB" });
    var lossSlider = H.el("input", {
      type: "range", min: "-8.0", max: "-2.0", step: "0.5", value: String(state.lossDb),
      oninput: function () {
        state.lossDb = Number(lossSlider.value);
        lossVal.textContent = state.lossDb.toFixed(1) + " dB";
        refresh();
      }
    });

    var boostVal = H.el("span", { class: "demo-val", text: "+" + state.boostDb.toFixed(1) + " dB" });
    var boostSlider = H.el("input", {
      type: "range", min: "0.0", max: "6.0", step: "0.5", value: String(state.boostDb),
      oninput: function () {
        state.boostDb = Number(boostSlider.value);
        boostVal.textContent = "+" + state.boostDb.toFixed(1) + " dB";
        refresh();
      }
    });

    var tb1 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "8-bit 列 (クリック反転):" }),
        bitRow
      ),
      presetGroup
    );
    var tb2 = H.el("div", { class: "demo-toolbar" },
      ffeBtn,
      H.el("label", { class: "demo-slider-wrap" }, "チャネル損失 (@Nyquist)", lossSlider, lossVal),
      H.el("label", { class: "demo-slider-wrap" }, "RX CTLE ブースト", boostSlider, boostVal)
    );

    var canvas = H.el("canvas", { class: "demo-canvas" });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mLone = makeMetric(H, "孤立ビット振幅余裕");
    var mCeil = makeMetric(H, "POD12 連続 '1' 天井");
    var mLoss = makeMetric(H, "合成損失 @ 1.6 GHz");
    var mPass = makeMetric(H, "8-bit 判定結果 (≥68 mV)");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mLone.box, mCeil.box, mLoss.box, mPass.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function syncBitButtons() {
      for (var i = 0; i < 8; i++) {
        var b = state.bits[i];
        bitBtns[i].val.textContent = String(b);
        bitBtns[i].btn.classList.toggle("bit-1", b === 1);
        bitBtns[i].btn.classList.toggle("bit-0", b === 0);
      }
    }

    function syncEqButtons() {
      ffeBtn.textContent = "TX 1-Tap FFE (-2.92 dB): " + (state.ffeOn ? "ON" : "OFF");
      ffeBtn.classList.toggle("is-success", state.ffeOn);
    }

    function refresh() {
      sim = simulate();
      updateMetrics();
      canvasHandle.redraw();
    }

    function updateMetrics() {
      var mMv = sim.focusMarginMv;
      mLone.val.textContent = (mMv >= 0 ? "+" : "") + mMv + " mV";
      setMetricState(mLone.box, mMv >= 110 ? "is-pass" : (mMv >= MASK_HALF_MV ? "is-warn" : "is-fail"));

      mCeil.val.textContent = state.ffeOn ? "1.11 V (-90 mV)" : "1.20 V (フル振幅)";
      setMetricState(mCeil.box, state.ffeOn ? "is-warn" : "");

      var cDb = sim.combinedNyqDb;
      mLoss.val.textContent = (cDb >= 0 ? "+" : "") + cDb.toFixed(1) + " dB";
      setMetricState(mLoss.box, Math.abs(cDb) <= 1.8 ? "is-pass" : (cDb < -3.5 ? "is-fail" : "is-warn"));

      mPass.val.textContent = sim.passCount + " / 8 PASS" + (sim.passCount < 8 ? " ✕" : " ✓");
      setMetricState(mPass.box, sim.passCount === 8 ? "is-pass" : "is-fail");

      noteEl.classList.remove("is-pass", "is-fail", "is-warn");
      var isAlt = state.bits.join("") === "01010101" || state.bits.join("") === "10101010";
      if (sim.passCount < 8) {
        noteEl.classList.add("is-fail");
        if (isAlt && state.ffeOn && state.boostDb < 0.5) {
          noteEl.textContent = "01010101 は毎回ビットが切り替わるため、連続ビットを弱める TX FFE だけでは振幅が増えません！ RX CTLE ブーストを +2〜3 dB 上げて高周波を直接持ち上げてください。";
        } else if (!state.ffeOn && state.boostDb < 0.5) {
          noteEl.textContent = "等化なし（" + state.lossDb.toFixed(1) + " dB 損失）では直前の連続ビットの残像（ISI）に引きずられ、孤立ビットが ±68 mV マスク帯へ侵入（" + mMv + " mV）しています。まず TX FFE を ON にし、さらに RX CTLE を上げてみましょう！";
        } else {
          noteEl.textContent = "まだ一部ビットが ±68 mV の余裕を満たせていません（最小 " + sim.minMarginMv + " mV）。TX FFE（連続ビットの予減衰）と RX CTLE（高域ピーキング）を組み合わせて右のボード線図を 0 dB 付近へ平坦化してください。";
        }
      } else {
        noteEl.classList.add("is-pass");
        if (state.ffeOn && state.boostDb > 0.4) {
          noteEl.textContent = "TX FFE（連続 '1' 天井を 1.20→1.11 V へ下げて ISI を予減衰）＋ RX CTLE（+" + state.boostDb.toFixed(1) + " dB 高域ブースト）の連携で 8/8 ビット全通過！ 右のボード線図でも 1.6 GHz まで紫線が平坦に回復しています。";
        } else if (state.ffeOn) {
          noteEl.textContent = "TX 1-Tap FFE が連続 '1→1' の天井を 1.11 V へ下げ、直後の '1→0' をフル振幅 0.50 V へスッと落とすことで孤立ビット余裕が " + sim.focusRawMv + " → " + sim.focusMarginMv + " mV へ改善しました！ さらに RX CTLE を足すと余裕が一気に広がります。";
        } else if (state.boostDb > 0.4) {
          noteEl.textContent = "RX CTLE の高域ブースト（+" + state.boostDb.toFixed(1) + " dB）が基板損失を打ち消し、8/8 ビットを通過しました！ TX FFE も ON にすると連続 '1' の電流トレードオフ（1.20→1.11 V）と引き換えに ISI をさらに抑えられます。";
        } else {
          noteEl.textContent = "チャネル損失が小さいため等化なしでも 8/8 ビット通過しています。実機でも短い基板では TX FFE を OFF にして消費電流を節約します。損失を -5.5〜-8.0 dB へ増やして比較してみましょう。";
        }
      }
    }

    function draw(ctx, w, h, P) {
      var stacked = w < 580;
      var wfBox, bodeBox;
      if (stacked) {
        wfBox = { x: 6, y: 6, w: w - 12, h: 274 };
        bodeBox = { x: 6, y: 288, w: w - 12, h: h - 294 };
      } else {
        var leftW = Math.round((w - 18) * 0.58);
        wfBox = { x: 6, y: 6, w: leftW, h: h - 12 };
        bodeBox = { x: 12 + leftW, y: 6, w: w - 18 - leftW, h: h - 12 };
      }

      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      /* ---------- PANEL 1: 8-bit Time Waveform ---------- */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, wfBox.x, wfBox.y, wfBox.w, wfBox.h, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      var narrowWf = wfBox.w < 380;
      ctx.font = "700 " + (narrowWf ? "11.5" : "12.5") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("8-bit 受信波形（赤破線: 対策なし / 緑実線: 等化後）", wfBox.x + 12, wfBox.y + 18);

      var padL = wfBox.x + (narrowWf ? 42 : 48);
      var padR = wfBox.x + wfBox.w - 12;
      var padT = wfBox.y + 46;
      var padB = wfBox.y + wfBox.h - 28;
      var plotW = padR - padL;
      var plotH = padB - padT;

      var vMin = 0.40, vMax = 1.32;
      function xT(ui) { return padL + (ui / 8) * plotW; }
      function yV(v) { return padT + (1 - (v - vMin) / (vMax - vMin)) * plotH; }

      ctx.fillStyle = P.bg;
      ctx.fillRect(padL, padT, plotW, plotH);

      // +-68 mV JEDEC Rx Mask exclusion strip around Vref = 0.85 V
      ctx.fillStyle = P.dark ? "rgba(248,113,113,0.14)" : "rgba(220,38,38,0.09)";
      ctx.fillRect(padL, yV(V_REF + 0.068), plotW, yV(V_REF - 0.068) - yV(V_REF + 0.068));

      // Grid lines (UI boundaries + voltages)
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      for (var bi = 0; bi <= 8; bi++) {
        var xu = xT(bi);
        ctx.beginPath();
        ctx.moveTo(xu, padT);
        ctx.lineTo(xu, padB);
        ctx.stroke();
      }
      var vLines = [0.50, 0.85, 1.11, 1.20];
      for (var vl = 0; vl < vLines.length; vl++) {
        var yv = yV(vLines[vl]);
        ctx.beginPath();
        ctx.moveTo(padL, yv);
        ctx.lineTo(padR, yv);
        ctx.stroke();
      }

      // Vref dashed line
      ctx.save();
      ctx.strokeStyle = P.axis;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(padL, yV(V_REF));
      ctx.lineTo(padR, yV(V_REF));
      ctx.stroke();
      ctx.restore();

      ctx.save();
      ctx.beginPath();
      ctx.rect(padL, padT, plotW, plotH);
      ctx.clip();

      var N = 8 * SPP;
      // Faint dotted TX output (with FFE) so ceiling drop 1.20 -> 1.11 V is crystal clear
      if (state.ffeOn) {
        ctx.beginPath();
        for (var n0 = 0; n0 < N; n0 += 2) {
          var txX = xT(n0 / SPP);
          var txY = yV(V_REF + sim.txEq[n0]);
          if (n0 === 0) ctx.moveTo(txX, txY); else ctx.lineTo(txX, txY);
        }
        ctx.strokeStyle = P.dark ? "rgba(251,146,60,0.45)" : "rgba(234,88,12,0.40)";
        ctx.setLineDash([2, 3]);
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // Red dashed: Unequalized RX waveform
      ctx.beginPath();
      for (var n1 = 0; n1 < N; n1 += 2) {
        var rxX = xT(n1 / SPP);
        var rxY = yV(V_REF + sim.rxNoEq[n1]);
        if (n1 === 0) ctx.moveTo(rxX, rxY); else ctx.lineTo(rxX, rxY);
      }
      ctx.strokeStyle = P.red;
      ctx.setLineDash([5, 4]);
      ctx.lineWidth = 2.0;
      ctx.stroke();
      ctx.setLineDash([]);

      // Green solid: Equalized RX waveform (TX FFE + RX CTLE)
      ctx.beginPath();
      for (var n2 = 0; n2 < N; n2 += 2) {
        var eqX = xT(n2 / SPP);
        var eqY = yV(V_REF + sim.rxEq[n2]);
        if (n2 === 0) ctx.moveTo(eqX, eqY); else ctx.lineTo(eqX, eqY);
      }
      ctx.strokeStyle = P.green;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      // Bit sample dots at each UI sampling point + PASS/FAIL mark
      var sampFrac = sim.sampOff / SPP;
      for (var j = 0; j < 8; j++) {
        var br = sim.bitResults[j];
        var sx = xT(j + sampFrac);
        var sy = yV(br.vEq);
        ctx.beginPath();
        ctx.arc(sx, sy, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = br.ok ? P.green : P.red;
        ctx.fill();
        ctx.strokeStyle = P.bg;
        ctx.lineWidth = 1.5;
        ctx.stroke();
      }

      // POD12 FFE ceiling annotation when FFE is ON and a consecutive '1->1' exists
      if (state.ffeOn && sim.consecOneIdx >= 0) {
        var cxAnn = xT(sim.consecOneIdx + 0.5);
        var cyAnn = yV(1.11);
        var lblX = H.clamp(cxAnn, padL + 64, padR - 64);
        drawPill(ctx, lblX, yV(1.255), "1.20→1.11 V", P.orangeSoft, P.orange, P.orange, "800 10.5px " + FONT_MONO);
        H.drawArrow(ctx, lblX, yV(1.22), cxAnn, cyAnn - 3, P.orange, 1.5, 5);
      }

      ctx.restore(); // end clip

      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(padL, padT, plotW, plotH);

      // Top bit headers + ✓/✕ badges above plot
      for (var k = 0; k < 8; k++) {
        var brk = sim.bitResults[k];
        var bx = xT(k + 0.5);
        ctx.font = "800 11px " + FONT_MONO;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.fillStyle = brk.ok ? P.green : P.red;
        ctx.fillText(brk.bit + (brk.ok ? "✓" : "✕"), bx, padT - 10);
      }

      // Y-axis voltage labels
      ctx.fillStyle = P.muted;
      ctx.font = "600 10.5px " + FONT_MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      ctx.fillText("1.20", padL - 5, yV(1.20));
      ctx.fillText("Vref", padL - 5, yV(0.85));
      ctx.fillText("0.50", padL - 5, yV(0.50));

      // X-axis UI labels
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      for (var ui = 0; ui < 8; ui++) {
        ctx.fillText("b" + ui, xT(ui + 0.5), padB + 6);
      }

      /* ---------- PANEL 2: Mini Bode Plot (0.1 .. 5.0 GHz log axis) ---------- */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, bodeBox.x, bodeBox.y, bodeBox.w, bodeBox.h, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "700 " + (bodeBox.w < 280 ? "11.5" : "12") + "px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("周波数応答 (ボード線図)", bodeBox.x + 12, bodeBox.y + 18);

      var bPadL = bodeBox.x + 42;
      var bPadR = bodeBox.x + bodeBox.w - 14;
      var bPadT = bodeBox.y + 46;
      var bPadB = bodeBox.y + bodeBox.h - 28;
      var bW = bPadR - bPadL;
      var bH = bPadB - bPadT;

      var fMin = 0.1, fMax = 5.0;
      var logMin = Math.log(fMin), logMax = Math.log(fMax);
      var dbMin = -14, dbMax = 8;

      function xF(f) { return bPadL + ((Math.log(f) - logMin) / (logMax - logMin)) * bW; }
      function yDb(db) { return bPadT + (1 - (db - dbMin) / (dbMax - dbMin)) * bH; }

      ctx.fillStyle = P.bg;
      ctx.fillRect(bPadL, bPadT, bW, bH);

      // Grid lines
      ctx.strokeStyle = P.grid;
      ctx.lineWidth = 1;
      var dbTicks = [-12, -6, 0, 6];
      for (var di = 0; di < dbTicks.length; di++) {
        var yd = yDb(dbTicks[di]);
        ctx.beginPath();
        ctx.moveTo(bPadL, yd);
        ctx.lineTo(bPadR, yd);
        ctx.stroke();
      }
      var fTicks = [0.1, 0.3, 1.0, 1.6, 5.0];
      for (var fi = 0; fi < fTicks.length; fi++) {
        var xf = xF(fTicks[fi]);
        ctx.beginPath();
        ctx.moveTo(xf, bPadT);
        ctx.lineTo(xf, bPadB);
        ctx.stroke();
      }

      // 0 dB reference line
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(bPadL, yDb(0));
      ctx.lineTo(bPadR, yDb(0));
      ctx.stroke();

      // 1.6 GHz Nyquist vertical dashed line
      ctx.save();
      ctx.strokeStyle = P.orange;
      ctx.setLineDash([4, 3]);
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(xF(F_NYQ), bPadT);
      ctx.lineTo(xF(F_NYQ), bPadB);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = P.orange;
      ctx.font = "800 10px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "bottom";
      ctx.fillText("1.6G (Nyq)", xF(F_NYQ), bPadT - 2);

      // Clip curves inside Bode box
      ctx.save();
      ctx.beginPath();
      ctx.rect(bPadL, bPadT, bW, bH);
      ctx.clip();

      var steps = 90;
      function plotCurve(fnDb, color, lw, dash) {
        ctx.beginPath();
        for (var s = 0; s <= steps; s++) {
          var f = Math.exp(logMin + (s / steps) * (logMax - logMin));
          var xp = xF(f);
          var yp = yDb(fnDb(f));
          if (s === 0) ctx.moveTo(xp, yp); else ctx.lineTo(xp, yp);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.setLineDash(dash || []);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // H_ch (red dashed)
      plotCurve(function (f) { return evalMagDbCh(f, sim.fc); }, P.red, 1.9, [5, 4]);
      // H_ctle (blue solid)
      plotCurve(function (f) { return evalMagDbCtle(f, sim.cp); }, P.blue, 2.0);
      // Combined H_ch + H_ctle (+ FFE relative boost if ON) in bold purple
      plotCurve(function (f) {
        return evalMagDbCh(f, sim.fc) + evalMagDbCtle(f, sim.cp) + evalMagDbFfeRel(f, state.ffeOn);
      }, P.purple, 2.8);

      // Dot marker at 1.6 GHz on Combined curve
      var nyqY = yDb(sim.combinedNyqDb);
      ctx.beginPath();
      ctx.arc(xF(F_NYQ), nyqY, 4.8, 0, Math.PI * 2);
      ctx.fillStyle = P.purple;
      ctx.fill();
      ctx.strokeStyle = P.bg;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Compact inline legend inside bottom-left of Bode plot
      var lgX = bPadL + 6;
      var lgY = bPadB - 38;
      ctx.fillStyle = P.dark ? "rgba(17,27,46,0.86)" : "rgba(255,255,255,0.88)";
      H_roundRect(ctx, lgX, lgY, 122, 34, 5);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 0.8;
      ctx.stroke();
      ctx.font = "700 10px " + FONT_SANS;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillStyle = P.red;
      ctx.fillText("--- チャネル H_ch", lgX + 6, lgY + 8);
      ctx.fillStyle = P.blue;
      ctx.fillText("━━ RX CTLE", lgX + 6, lgY + 18);
      ctx.fillStyle = P.purple;
      ctx.fillText("━━ 合成" + (state.ffeOn ? "(+FFE)" : ""), lgX + 6, lgY + 28);

      ctx.restore(); // end clip

      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(bPadL, bPadT, bW, bH);

      // Y-axis dB labels
      ctx.fillStyle = P.muted;
      ctx.font = "600 10.5px " + FONT_MONO;
      ctx.textAlign = "right";
      ctx.textBaseline = "middle";
      for (var dj = 0; dj < dbTicks.length; dj++) {
        var dv = dbTicks[dj];
        ctx.fillText((dv > 0 ? "+" : "") + dv + "dB", bPadL - 5, yDb(dv));
      }

      // X-axis GHz labels
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      ctx.fillText("0.1", xF(0.1), bPadB + 6);
      ctx.fillText("0.3", xF(0.3), bPadB + 6);
      ctx.fillText("1G", xF(1.0), bPadB + 6);
      ctx.fillText("5GHz", xF(5.0) - 6, bPadB + 6);
    }

    var canvasHandle = H.bindCanvas(canvas, function (w) {
      return w < 580 ? 520 : 340;
    }, draw);

    syncBitButtons();
    syncEqButtons();
    updateMetrics();

    return {
      redraw: function () {
        canvasHandle.redraw();
      }
    };
  });

  /* ==========================================================================
   * DEMO 4: strongarm_stepper
   * Ch.6 §6.3 StrongARM 動的ラッチ 4 段階コマ送り ＆ キックバック体験
   * ========================================================================== */
  RT.register("strongarm_stepper", function (mountEl, cardEl, H) {
    var PHASES = [
      { id: 0, btn: "① リセット",           title: "① リセット / プリチャージ (clk=0)" },
      { id: 1, btn: "② 増幅＆キックバック", title: "② 差動増幅 ＆ C_gd キックバック" },
      { id: 2, btn: "③ 正帰還決着",         title: "③ クロスカップル正帰還・再生" },
      { id: 3, btn: "④ 電流ゼロ保持",       title: "④ 決着 ＆ 消費電流ゼロ保持" }
    ];

    var DVIN_OPTS = [
      { mv: 10,  label: "10 mV (微小・遅い)", tRegDur: 96, tDecPs: 122 },
      { mv: 50,  label: "50 mV (標準)",       tRegDur: 54, tDecPs: 80  },
      { mv: 200, label: "200 mV (大振幅・速)", tRegDur: 32, tDecPs: 56  }
    ];

    var T_TOTAL = 280; // ps (matches Ch.6 Fig 6-4 textbook waveform 0..280 ps)
    var T_CLK_RISE = 72;
    var T_AMP_END = 122;

    var state = {
      tPs: 36,         // start in Phase ① Reset
      polarity: 1,     // 1 => vop > von (Logic '1'), 0 => vop < von (Logic '0')
      dvinIdx: 1,      // default 50 mV
      playing: false
    };

    function getPhaseBounds() {
      var dv = DVIN_OPTS[state.dvinIdx];
      var t3End = Math.min(242, T_AMP_END + dv.tRegDur);
      return {
        t1End: T_CLK_RISE,
        t2End: T_AMP_END,
        t3End: t3End,
        tDecPs: dv.tDecPs,
        dv: dv
      };
    }

    function getPhaseIdx(tPs) {
      var b = getPhaseBounds();
      if (tPs < b.t1End) return 0;
      if (tPs < b.t2End) return 1;
      if (tPs < b.t3End) return 2;
      return 3;
    }

    function getPhaseMidT(phaseIdx) {
      var b = getPhaseBounds();
      if (phaseIdx === 0) return b.t1End * 0.5;
      if (phaseIdx === 1) return (b.t1End + b.t2End) * 0.5;
      if (phaseIdx === 2) return (b.t2End + b.t3End) * 0.5;
      return Math.min(T_TOTAL - 14, b.t3End + (T_TOTAL - b.t3End) * 0.55);
    }

    // Smooth physical waveforms at any time tPs in [0, 280]
    function evalSignals(tPs) {
      var b = getPhaseBounds();
      var dvMv = b.dv.mv;
      var pol = state.polarity; // 1: vop > von -> dn faster, outn -> 0V, Q -> 1

      // clk: 0 -> 0.8 V sharp rise at T_CLK_RISE
      var clk = 0.80 / (1.0 + Math.exp(-(tPs - T_CLK_RISE) / 2.6));

      // Discharge speed asymmetry driven by ΔVin
      var asym = dvMv === 200 ? 0.34 : (dvMv === 50 ? 0.18 : 0.065);
      var tauFast = 27.0 * (1.0 - asym * 0.45);
      var tauSlow = 27.0 * (1.0 + asym * 1.10);

      var dt = Math.max(0, tPs - T_CLK_RISE);
      var vFastD = tPs < T_CLK_RISE ? 0.80 : 0.80 * Math.exp(-dt / tauFast);
      var vSlowD = tPs < T_CLK_RISE ? 0.80 : 0.80 * Math.exp(-dt / tauSlow);

      // Cross-coupled regeneration midpoint & steepness (t_reg ~ ln(VDD / ΔVin))
      var tMid = T_AMP_END + b.dv.tRegDur * 0.48;
      var tauReg = dvMv === 200 ? 5.2 : (dvMv === 50 ? 7.4 : 11.5);

      var vWinOut = tPs < (T_CLK_RISE + 24) ? 0.80 : (0.80 / (1.0 + Math.exp((tPs - tMid) / tauReg)));
      // Losing output dips slightly while both NMOS pull down, then snaps cleanly back to 0.80 V
      var dipCenter = tMid - tauReg * 0.9;
      var dipAmp = dvMv === 10 ? 0.27 : (dvMv === 50 ? 0.18 : 0.11);
      var vLoseOut = tPs < (T_CLK_RISE + 24) ? 0.80 :
        (0.80 - dipAmp * Math.exp(-Math.pow((tPs - dipCenter) / (tauReg * 2.1), 2)));

      // Slow drain stops discharging once winning out hits 0V and shuts off opposite branch
      var vSlowDClamped = Math.max(0.06, vSlowD);

      var dn = pol ? vFastD : vSlowDClamped;
      var dp = pol ? vSlowDClamped : vFastD;
      var outn = pol ? vWinOut : vLoseOut;
      var outp = pol ? vLoseOut : vWinOut;

      // Dynamic supply current I_DD (mA): 0 in Reset, peaks in Phase ②/③, drops to EXACT 0.00 mA in Phase ④!
      var idd = 0.0;
      if (tPs >= T_CLK_RISE - 4) {
        var riseGate = 1.0 / (1.0 + Math.exp(-(tPs - (T_CLK_RISE + 3)) / 2.5));
        var cutGate = 1.0 / (1.0 + Math.exp((tPs - (b.t3End - 6)) / 6.5));
        idd = 0.92 * riseGate * cutGate;
        if (tPs >= b.t3End + 6) idd = 0.0;
      }

      // Active-LOW NAND2 SR Latch output Q: holds previous value (~opposite) during ①②, updates cleanly in ③④!
      var prevQ = pol ? 0 : 1; // show clear transition from previous bit!
      var tLatch = tMid + tauReg * 1.15;
      var qTrans = 1.0 / (1.0 + Math.exp(-(tPs - tLatch) / 3.2));
      var qVal = prevQ + (pol - prevQ) * qTrans;

      // Kickback spike intensity peaks right when dn/dp plunge at clk rising edge (Phase ②)
      var kbPulse = tPs < T_CLK_RISE ? 0 :
        Math.exp(-Math.pow((tPs - (T_CLK_RISE + 18)) / 18, 2));

      return {
        clk: clk,
        dn: dn,
        dp: dp,
        outn: outn,
        outp: outp,
        idd: idd,
        qVal: qVal,
        qBit: qVal >= 0.5 ? 1 : 0,
        qLatched: tPs >= tLatch,
        kbPulse: kbPulse
      };
    }

    // Build DOM
    var prevBtn = H.el("button", {
      type: "button", class: "demo-btn", text: "◀ 前へ",
      onclick: function () {
        stopPlay();
        var cur = getPhaseIdx(state.tPs);
        state.tPs = getPhaseMidT((cur + 3) % 4);
        updateUI();
      }
    });
    var nextBtn = H.el("button", {
      type: "button", class: "demo-btn", text: "次へ ▶",
      onclick: function () {
        stopPlay();
        var cur = getPhaseIdx(state.tPs);
        state.tPs = getPhaseMidT((cur + 1) % 4);
        updateUI();
      }
    });

    var phaseBtns = [];
    var phaseGroup = H.el("div", { class: "demo-group" }, prevBtn);
    for (var pi = 0; pi < PHASES.length; pi++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn" + (idx === 0 ? " is-active" : ""),
          text: PHASES[idx].btn,
          onclick: function () {
            stopPlay();
            state.tPs = getPhaseMidT(idx);
            updateUI();
          }
        });
        phaseBtns.push(b);
        phaseGroup.appendChild(b);
      })(pi);
    }
    phaseGroup.appendChild(nextBtn);

    var playBtn = H.el("button", {
      type: "button",
      class: "demo-btn is-success",
      text: "▶ 自動再生",
      onclick: function () {
        if (state.playing) stopPlay(); else startPlay();
      }
    });

    var pol1Btn = H.el("button", {
      type: "button", class: "demo-btn is-active", text: "vop > von (論理 '1')",
      onclick: function () { state.polarity = 1; syncPolDvin(); updateUI(); }
    });
    var pol0Btn = H.el("button", {
      type: "button", class: "demo-btn", text: "vop < von (論理 '0')",
      onclick: function () { state.polarity = 0; syncPolDvin(); updateUI(); }
    });

    var dvinBtns = [];
    var dvinGroup = H.el("div", { class: "demo-group" },
      H.el("span", { class: "demo-group-label", text: "入力差 ΔVin:" })
    );
    for (var di = 0; di < DVIN_OPTS.length; di++) {
      (function (idx) {
        var b = H.el("button", {
          type: "button",
          class: "demo-btn" + (idx === state.dvinIdx ? " is-active" : ""),
          text: DVIN_OPTS[idx].label,
          onclick: function () {
            var curPh = getPhaseIdx(state.tPs);
            state.dvinIdx = idx;
            if (!state.playing) state.tPs = getPhaseMidT(curPh);
            syncPolDvin();
            updateUI();
          }
        });
        dvinBtns.push(b);
        dvinGroup.appendChild(b);
      })(di);
    }

    var tb1 = H.el("div", { class: "demo-toolbar" }, phaseGroup, playBtn);
    var tb2 = H.el("div", { class: "demo-toolbar" },
      H.el("div", { class: "demo-group" },
        H.el("span", { class: "demo-group-label", text: "入力極性:" }),
        pol1Btn, pol0Btn
      ),
      dvinGroup
    );

    var canvas = H.el("canvas", { class: "demo-canvas", style: { cursor: "pointer" } });
    var canvasWrap = H.el("div", { class: "demo-canvas-wrap" }, canvas);

    var mPhase = makeMetric(H, "現在フェーズ");
    var mIdd = makeMetric(H, "消費電流 I_DD");
    var mDec = makeMetric(H, "決着時間 (ΔVin 依存) / 出力 Q");
    var metricsEl = H.el("div", { class: "demo-metrics" }, mPhase.box, mIdd.box, mDec.box);
    var noteEl = H.el("div", { class: "demo-note" });

    mountEl.appendChild(tb1);
    mountEl.appendChild(tb2);
    mountEl.appendChild(canvasWrap);
    mountEl.appendChild(metricsEl);
    mountEl.appendChild(noteEl);

    function syncPolDvin() {
      pol1Btn.classList.toggle("is-active", state.polarity === 1);
      pol0Btn.classList.toggle("is-active", state.polarity === 0);
      for (var i = 0; i < dvinBtns.length; i++) {
        dvinBtns[i].classList.toggle("is-active", i === state.dvinIdx);
      }
    }

    var loop = H.createLoop(cardEl, function (dt) {
      if (!state.playing) return;
      state.tPs += dt * 58; // ~4.8 s per cycle
      if (state.tPs >= T_TOTAL) state.tPs -= T_TOTAL;
      updateUI();
    });

    function startPlay() {
      state.playing = true;
      playBtn.textContent = "⏸ 一時停止";
      loop.start();
    }
    function stopPlay() {
      state.playing = false;
      playBtn.textContent = "▶ 自動再生";
      loop.stop();
    }

    // Allow clicking/dragging directly on waveform region to scrub playhead!
    var wfPlotRect = { x: 0, y: 0, w: 1, h: 1 };
    var dragging = false;
    function scrubFromEvent(e) {
      var rect = canvas.getBoundingClientRect();
      var cx = (e.touches ? e.touches[0].clientX : e.clientX) - rect.left;
      var cy = (e.touches ? e.touches[0].clientY : e.clientY) - rect.top;
      if (cx >= wfPlotRect.x - 10 && cx <= wfPlotRect.x + wfPlotRect.w + 10 &&
          cy >= wfPlotRect.y - 10 && cy <= wfPlotRect.y + wfPlotRect.h + 10) {
        stopPlay();
        var frac = H.clamp((cx - wfPlotRect.x) / wfPlotRect.w, 0, 1);
        state.tPs = frac * T_TOTAL;
        updateUI();
        return true;
      }
      return false;
    }
    canvas.addEventListener("mousedown", function (e) { if (scrubFromEvent(e)) dragging = true; });
    window.addEventListener("mousemove", function (e) { if (dragging) scrubFromEvent(e); });
    window.addEventListener("mouseup", function () { dragging = false; });
    canvas.addEventListener("touchstart", function (e) { if (scrubFromEvent(e)) dragging = true; }, { passive: true });
    window.addEventListener("touchmove", function (e) { if (dragging) scrubFromEvent(e); }, { passive: true });
    window.addEventListener("touchend", function () { dragging = false; });

    function updateUI() {
      var ph = getPhaseIdx(state.tPs);
      var b = getPhaseBounds();
      var sig = evalSignals(state.tPs);

      for (var i = 0; i < phaseBtns.length; i++) {
        phaseBtns[i].classList.toggle("is-active", i === ph);
      }

      mPhase.val.textContent = PHASES[ph].btn;
      setMetricState(mPhase.box, ph === 3 ? "is-pass" : (ph === 1 ? "is-fail" : (ph === 2 ? "is-warn" : "")));

      mIdd.val.textContent = sig.idd.toFixed(2) + " mA" + (ph === 3 ? " (ゼロ!)" : "");
      setMetricState(mIdd.box, sig.idd < 0.02 ? "is-pass" : "is-warn");

      var qTxt = sig.qLatched ? ("Q = '" + state.polarity + "' 確定") : "前回 Q 保持中";
      mDec.val.textContent = b.tDecPs + " ps / " + qTxt;
      setMetricState(mDec.box, sig.qLatched ? "is-pass" : "");

      noteEl.classList.remove("is-pass", "is-fail", "is-warn");
      if (ph === 0) {
        noteEl.textContent = "【① リセット期 (clk=0)】上段の 4 個の PMOS (S1〜S4) が全 ON し、outn/outp だけでなく中間ノード dn/dp まで 0.8 V へ完全リセット（前ビットの履歴を消去）。Mtail は OFF なので消費電流ゼロ、後段 NAND2 SR は前回の Q を保持します。";
      } else if (ph === 1) {
        noteEl.classList.add("is-fail");
        noteEl.textContent = "【② 増幅＆キックバック (clk↑)】Mtail が ON して dn/dp が 0.8→0 V へ急降下！ " +
          (state.polarity ? "vop > von なので左の M1 が強く引き dn が先に落ちます。" : "vop < von なので右の M2 が強く引き dp が先に落ちます。") +
          " この瞬間、赤い破線矢印の通り M1/M2 の寄生容量 C_gd を通じて入力側へ「キックバック雑音」が逆流します（前段 CTLE が壁になってパッドを守ります）。";
      } else if (ph === 2) {
        noteEl.classList.add("is-warn");
        noteEl.textContent = "【③ 正帰還決着】先に落ちた中間ノードがインバータしきい値を切った瞬間、X 字クロスカップル (M3〜M6) が指数関数的に爆発！ 決着時間は τ_reg·ln(VDD/ΔVin) に比例するため、ΔVin = " + b.dv.mv + " mV では約 " + b.tDecPs + " ps かかります（10 mV と 200 mV を切り替えて比べてみてください）。";
      } else {
        noteEl.classList.add("is-pass");
        noteEl.textContent = "【④ 電流ゼロ保持】勝者側が 0.0 V に到達した瞬間、反対側の NMOS が完全 OFF になり電源→GND の電流パスが遮断されます（I_DD = 0.00 mA！）。後段 NAND2 SR が Q = '" + state.polarity + "' を確定し、次のリセット期間まで保持します。";
      }

      canvasHandle.redraw();
    }

    function drawMosChip(ctx, x, y, w, h, label, active, col, softCol, P) {
      ctx.fillStyle = active ? softCol : P.surface;
      H_roundRect(ctx, x - w / 2, y - h / 2, w, h, 5);
      ctx.fill();
      ctx.strokeStyle = active ? col : P.border;
      ctx.lineWidth = active ? 2.0 : 1.1;
      ctx.stroke();
      ctx.fillStyle = active ? col : P.muted;
      ctx.font = (active ? "800 " : "700 ") + "10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(label, x, y);
    }

    function draw(ctx, w, h, P) {
      var stacked = w < 580;
      var schBox, wfBox;
      if (stacked) {
        schBox = { x: 6, y: 6, w: w - 12, h: 288 };
        wfBox = { x: 6, y: 300, w: w - 12, h: h - 306 };
      } else {
        var halfW = Math.round((w - 18) * 0.50);
        schBox = { x: 6, y: 6, w: halfW, h: h - 12 };
        wfBox = { x: 12 + halfW, y: 6, w: w - 18 - halfW, h: h - 12 };
      }

      ctx.fillStyle = P.bg;
      ctx.fillRect(0, 0, w, h);

      var ph = getPhaseIdx(state.tPs);
      var b = getPhaseBounds();
      var sig = evalSignals(state.tPs);
      var pol = state.polarity;

      /* ========== PANEL 1: Interactive StrongARM Schematic ========== */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, schBox.x, schBox.y, schBox.w, schBox.h, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "700 12px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("StrongARM 回路状態", schBox.x + 12, schBox.y + 17);

      // Phase pill top-right of schematic
      var phCol = ph === 0 ? P.green : (ph === 1 ? P.red : (ph === 2 ? P.purple : P.green));
      var phSoft = ph === 0 ? P.greenSoft : (ph === 1 ? P.redSoft : (ph === 2 ? P.purpleSoft : P.greenSoft));
      drawPill(ctx, schBox.x + schBox.w - 10, schBox.y + 17, PHASES[ph].btn, phSoft, phCol, phCol, "800 10.5px " + FONT_SANS, "right");

      // Schematic coordinate grid inside schBox
      var sx0 = schBox.x + 12;
      var sy0 = schBox.y + 34;
      var sw = schBox.w - 24;
      var sh = schBox.h - 44;

      var coreW = sw * 0.74;
      var srX = sx0 + coreW + sw * 0.135;
      var xDn = sx0 + coreW * 0.21;
      var xOn = sx0 + coreW * 0.41;
      var xOp = sx0 + coreW * 0.62;
      var xDp = sx0 + coreW * 0.82;
      var xMid = (xOn + xOp) * 0.5;

      var yVdd = sy0 + 8;
      var yPre = sy0 + sh * 0.14;
      var yOut = sy0 + sh * 0.36;
      var yX   = sy0 + sh * 0.50;
      var yDn  = sy0 + sh * 0.64;
      var yIn  = sy0 + sh * 0.77;
      var yTail = sy0 + sh * 0.91;

      // Top VDD = 0.8 V rail
      ctx.strokeStyle = P.text;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(xDn - 14, yVdd);
      ctx.lineTo(xDp + 14, yVdd);
      ctx.stroke();
      ctx.fillStyle = P.text;
      ctx.font = "800 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.fillText("VDD = 0.8 V", xMid, yVdd - 7);

      // Vertical rails down from VDD through S1..S4
      var resetOn = (ph === 0);
      var preCols = [xDn, xOn, xOp, xDp];
      var preLbls = ["S1", "S2", "S3", "S4"];
      var preEnds = [yDn, yOut, yOut, yDn];

      for (var s = 0; s < 4; s++) {
        ctx.strokeStyle = resetOn ? P.green : P.border;
        ctx.lineWidth = resetOn ? 2.2 : 1.3;
        ctx.beginPath();
        ctx.moveTo(preCols[s], yVdd);
        ctx.lineTo(preCols[s], preEnds[s]);
        ctx.stroke();
        drawMosChip(ctx, preCols[s], yPre, 24, 18, preLbls[s], resetOn, P.green, P.greenSoft, P);
      }

      // Cross-coupled inverter wires (M3..M6) between outn/outp and dn/dp
      var regenOn = (ph === 2);
      var holdOn = (ph === 3);
      ctx.strokeStyle = regenOn ? P.purple : (holdOn ? P.axis : P.border);
      ctx.lineWidth = regenOn ? 2.6 : 1.5;

      // Left branch (outn -> M3/M5 -> dn) & Right branch (outp -> M4/M6 -> dp)
      ctx.beginPath();
      ctx.moveTo(xOn, yOut);
      ctx.lineTo(xOn, yDn);
      ctx.lineTo(xDn, yDn);
      ctx.moveTo(xOp, yOut);
      ctx.lineTo(xOp, yDn);
      ctx.lineTo(xDp, yDn);
      ctx.stroke();

      // X-cross coupling feedback wires (glowing bright purple/orange in Phase ③!)
      ctx.save();
      ctx.strokeStyle = regenOn ? P.orange : (holdOn ? P.purple : P.axis);
      ctx.lineWidth = regenOn ? 2.8 : 1.4;
      if (regenOn) {
        ctx.shadowColor = P.orange;
        ctx.shadowBlur = 6;
      }
      ctx.beginPath();
      ctx.moveTo(xOn, yOut + 6);
      ctx.lineTo(xOp, yX + 10);
      ctx.moveTo(xOp, yOut + 6);
      ctx.lineTo(xOn, yX + 10);
      ctx.stroke();
      ctx.restore();

      // M3/M5 & M4/M6 chips
      drawMosChip(ctx, xOn, yX, 34, 20, "M3/5", regenOn || holdOn, regenOn ? P.purple : P.blue, P.purpleSoft, P);
      drawMosChip(ctx, xOp, yX, 34, 20, "M4/6", regenOn || holdOn, regenOn ? P.purple : P.blue, P.purpleSoft, P);

      // Input diff pair wires (dn -> M1 -> tail, dp -> M2 -> tail)
      var ampOn = (ph === 1 || ph === 2);
      var m1Strong = (pol === 1);
      ctx.strokeStyle = ampOn ? P.blue : P.border;
      ctx.lineWidth = (ampOn && m1Strong) ? 3.2 : (ampOn ? 1.8 : 1.3);
      ctx.beginPath();
      ctx.moveTo(xDn, yDn);
      ctx.lineTo(xDn, yIn + 14);
      ctx.lineTo(xMid, yIn + 14);
      ctx.stroke();

      ctx.strokeStyle = ampOn ? P.blue : P.border;
      ctx.lineWidth = (ampOn && !m1Strong) ? 3.2 : (ampOn ? 1.8 : 1.3);
      ctx.beginPath();
      ctx.moveTo(xDp, yDn);
      ctx.lineTo(xDp, yIn + 14);
      ctx.lineTo(xMid, yIn + 14);
      ctx.stroke();

      // Tail vertical wire to GND
      ctx.strokeStyle = (ph >= 1 && ph <= 2) ? P.blue : P.border;
      ctx.lineWidth = (ph >= 1 && ph <= 2) ? 2.6 : 1.3;
      ctx.beginPath();
      ctx.moveTo(xMid, yIn + 14);
      ctx.lineTo(xMid, yTail + 14);
      ctx.stroke();

      // M1, M2, Mtail chips
      drawMosChip(ctx, xDn, yIn, 28, 20, "M1", ampOn, P.blue, P.blueSoft, P);
      drawMosChip(ctx, xDp, yIn, 28, 20, "M2", ampOn, P.blue, P.blueSoft, P);
      drawMosChip(ctx, xMid, yTail, 40, 19, "Mtail", ph >= 1, ph === 3 ? P.axis : P.blue, ph === 3 ? P.surface : P.blueSoft, P);

      // Input gate labels vop (left of M1) and von (right of M2)
      ctx.font = "800 10.5px " + FONT_MONO;
      ctx.fillStyle = pol ? P.green : P.muted;
      ctx.textAlign = "right";
      ctx.fillText("vop" + (pol ? "▲" : ""), xDn - 16, yIn + 2);
      ctx.fillStyle = !pol ? P.green : P.muted;
      ctx.textAlign = "left";
      ctx.fillText("von" + (!pol ? "▲" : ""), xDp + 16, yIn + 2);

      // Node voltage dots & live labels (dn, dp, outn, outp)
      function drawNodeDot(nx, ny, lbl, vVal, align, dyLbl) {
        var isLow = vVal < 0.35;
        ctx.beginPath();
        ctx.arc(nx, ny, 4, 0, Math.PI * 2);
        ctx.fillStyle = isLow ? P.purple : P.green;
        ctx.fill();
        ctx.font = "700 10px " + FONT_MONO;
        ctx.textAlign = align;
        ctx.fillStyle = P.text;
        ctx.fillText(lbl + ":" + vVal.toFixed(1) + "V", nx + (align === "left" ? 6 : -6), ny + (dyLbl || 0));
      }
      drawNodeDot(xOn, yOut, "outn", sig.outn, "right", -9);
      drawNodeDot(xOp, yOut, "outp", sig.outp, "left", -9);
      drawNodeDot(xDn, yDn, "dn", sig.dn, "left", -10);
      drawNodeDot(xDp, yDn, "dp", sig.dp, "right", -10);

      // PHASE ② BIG RED DASHED C_gd KICKBACK ARROWS!
      if (ph === 1) {
        ctx.save();
        ctx.strokeStyle = P.red;
        ctx.setLineDash([4, 3]);
        ctx.lineWidth = 2.4;
        // Shoot backward from dn -> vop and dp -> von!
        H.drawArrow(ctx, xDn - 3, yDn + 5, xDn - 26, yIn - 8, P.red, 2.4, 7);
        H.drawArrow(ctx, xDp + 3, yDn + 5, xDp + 26, yIn - 8, P.red, 2.4, 7);
        ctx.restore();
        drawPill(ctx, xMid, yDn + 1, "⚡ C_gd キックバック逆流!", P.redSoft, P.red, P.red, "800 10.5px " + FONT_SANS);
      }

      // PHASE ③ Positive feedback explosion callout
      if (ph === 2) {
        drawPill(ctx, xMid, yX - 18, "正帰還 爆発中!", P.orangeSoft, P.orange, P.orange, "800 10.5px " + FONT_SANS);
      }

      // PHASE ④ Zero static current bold green badge!
      if (ph === 3) {
        drawPill(ctx, xMid, yIn - 2, "I_DD = 0 mA (消費電流ゼロ!)", P.greenSoft, P.green, P.green, "800 11px " + FONT_SANS);
      }

      // Right-side NAND2 SR Latch box
      var srW = Math.max(54, sw * 0.24);
      var srH = 66;
      var srY = yOut + 8;
      // Wires from outn/outp into NAND2 SR
      ctx.strokeStyle = P.axis;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.moveTo(xOp, yOut);
      ctx.lineTo(srX - srW / 2, yOut);
      ctx.moveTo(xOn, yOut - 18);
      ctx.lineTo(srX - srW / 2, yOut - 18);
      ctx.stroke();

      ctx.fillStyle = sig.qLatched ? P.greenSoft : P.surface;
      H_roundRect(ctx, srX - srW / 2, srY - srH / 2, srW, srH, 7);
      ctx.fill();
      ctx.strokeStyle = sig.qLatched ? P.green : P.border;
      ctx.lineWidth = sig.qLatched ? 2.0 : 1.3;
      ctx.stroke();

      ctx.fillStyle = P.text;
      ctx.font = "800 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.fillText("NAND2", srX, srY - 17);
      ctx.fillText("SRラッチ", srX, srY - 4);
      ctx.font = "800 12px " + FONT_MONO;
      ctx.fillStyle = sig.qLatched ? P.green : P.muted;
      ctx.fillText(sig.qLatched ? ("Q = " + pol) : "前回Q保持", srX, srY + 15);

      /* ========== PANEL 2: Synchronized 5-Trace Waveforms ========== */
      ctx.fillStyle = P.panel;
      H_roundRect(ctx, wfBox.x, wfBox.y, wfBox.w, wfBox.h, 8);
      ctx.fill();
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.stroke();

      ctx.font = "700 12px " + FONT_SANS;
      ctx.fillStyle = P.text;
      ctx.textAlign = "left";
      ctx.textBaseline = "middle";
      ctx.fillText("同期 5 波形（クリック／ドラッグで任意時刻へ）", wfBox.x + 12, wfBox.y + 17);

      var wPadL = wfBox.x + 56;
      var wPadR = wfBox.x + wfBox.w - 12;
      var wPadT = wfBox.y + 34;
      var wPadB = wfBox.y + wfBox.h - 24;
      var wPlotW = wPadR - wPadL;
      var wPlotH = wPadB - wPadT;
      wfPlotRect = { x: wPadL, y: wPadT, w: wPlotW, h: wPlotH };

      function xW(t) { return wPadL + (t / T_TOTAL) * wPlotW; }

      ctx.fillStyle = P.bg;
      ctx.fillRect(wPadL, wPadT, wPlotW, wPlotH);

      // 4 shaded phase regions
      var regCols = P.dark ? [
        "rgba(148,163,184,0.08)",
        "rgba(248,113,113,0.12)",
        "rgba(167,139,250,0.14)",
        "rgba(74,222,128,0.10)"
      ] : [
        "rgba(148,163,184,0.10)",
        "rgba(254,202,202,0.34)",
        "rgba(233,213,255,0.36)",
        "rgba(187,247,208,0.32)"
      ];
      var boundsArr = [
        [0, b.t1End, "①"],
        [b.t1End, b.t2End, "②"],
        [b.t2End, b.t3End, "③"],
        [b.t3End, T_TOTAL, "④"]
      ];
      for (var ri = 0; ri < 4; ri++) {
        var rx0 = xW(boundsArr[ri][0]);
        var rx1 = xW(boundsArr[ri][1]);
        ctx.fillStyle = regCols[ri];
        ctx.fillRect(rx0, wPadT, rx1 - rx0, wPlotH);
        ctx.fillStyle = ri === ph ? P.text : P.muted;
        ctx.font = (ri === ph ? "800 " : "700 ") + "11px " + FONT_SANS;
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        ctx.fillText(boundsArr[ri][2], (rx0 + rx1) * 0.5, wPadT + 3);
      }

      // 5 trace lanes: clk, dn/dp, outn/outp, I_DD, Q
      var laneTop = wPadT + 18;
      var laneAreaH = wPlotH - 22;
      var laneH = laneAreaH / 5;
      var laneMeta = [
        { name: "clk",      col: P.red },
        { name: "dn/dp",    col: P.green },
        { name: "outn/p",   col: P.purple },
        { name: "I_DD",     col: P.orange },
        { name: "Q (SR)",   col: P.blue }
      ];

      for (var li = 0; li < 5; li++) {
        var ly0 = laneTop + li * laneH;
        if (li > 0) {
          ctx.strokeStyle = P.grid;
          ctx.lineWidth = 0.8;
          ctx.beginPath();
          ctx.moveTo(wPadL, ly0);
          ctx.lineTo(wPadR, ly0);
          ctx.stroke();
        }
        ctx.fillStyle = laneMeta[li].col;
        ctx.font = "800 10.5px " + FONT_MONO;
        ctx.textAlign = "right";
        ctx.textBaseline = "middle";
        ctx.fillText(laneMeta[li].name, wPadL - 6, ly0 + laneH * 0.52);
      }

      function yLane(laneIdx, norm01) {
        var top = laneTop + laneIdx * laneH + 5;
        var span = laneH - 10;
        return top + (1 - H.clamp(norm01, 0, 1)) * span;
      }

      // Plot all 5 traces across [0, T_TOTAL]
      var nPts = 140;
      function plotTrace(laneIdx, getter, color, lw, dash) {
        ctx.beginPath();
        for (var i = 0; i <= nPts; i++) {
          var t = (i / nPts) * T_TOTAL;
          var sVal = evalSignals(t);
          var x = xW(t);
          var y = yLane(laneIdx, getter(sVal));
          if (i === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.strokeStyle = color;
        ctx.lineWidth = lw;
        ctx.setLineDash(dash || []);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      // 0: clk
      plotTrace(0, function (s) { return s.clk / 0.80; }, P.red, 2.0);
      // 1: dn (solid green) & dp (dashed orange)
      plotTrace(1, function (s) { return s.dn / 0.80; }, P.green, 2.0);
      plotTrace(1, function (s) { return s.dp / 0.80; }, P.orange, 1.7, [4, 3]);
      // 2: outn (solid purple) & outp (dashed blue)
      plotTrace(2, function (s) { return s.outn / 0.80; }, P.purple, 2.2);
      plotTrace(2, function (s) { return s.outp / 0.80; }, P.blue, 1.8, [4, 3]);
      // 3: I_DD (filled orange pulse!)
      ctx.beginPath();
      ctx.moveTo(xW(0), yLane(3, 0));
      for (var k = 0; k <= nPts; k++) {
        var tk = (k / nPts) * T_TOTAL;
        ctx.lineTo(xW(tk), yLane(3, evalSignals(tk).idd / 1.0));
      }
      ctx.lineTo(xW(T_TOTAL), yLane(3, 0));
      ctx.closePath();
      ctx.fillStyle = P.orangeSoft;
      ctx.fill();
      plotTrace(3, function (s) { return s.idd / 1.0; }, P.orange, 2.0);
      // 4: Q
      plotTrace(4, function (s) { return s.qVal; }, P.blue, 2.2);

      // Live vertical playhead line
      var pxNow = xW(state.tPs);
      ctx.strokeStyle = P.text;
      ctx.lineWidth = 2.0;
      ctx.beginPath();
      ctx.moveTo(pxNow, wPadT);
      ctx.lineTo(pxNow, wPadB);
      ctx.stroke();

      // Playhead knob at top
      ctx.fillStyle = P.text;
      ctx.beginPath();
      ctx.moveTo(pxNow, wPadT + 8);
      ctx.lineTo(pxNow - 5, wPadT);
      ctx.lineTo(pxNow + 5, wPadT);
      ctx.closePath();
      ctx.fill();

      // Border
      ctx.strokeStyle = P.border;
      ctx.lineWidth = 1;
      ctx.strokeRect(wPadL, wPadT, wPlotW, wPlotH);

      // Time axis ticks
      ctx.fillStyle = P.muted;
      ctx.font = "600 10.5px " + FONT_MONO;
      ctx.textAlign = "center";
      ctx.textBaseline = "top";
      var tTicks = [0, 70, 140, 210, 280];
      for (var tt = 0; tt < tTicks.length; tt++) {
        ctx.fillText(tTicks[tt] + "ps", xW(tTicks[tt]), wPadB + 5);
      }
    }

    var canvasHandle = H.bindCanvas(canvas, function (w) {
      return w < 580 ? 590 : 350;
    }, draw);

    syncPolDvin();
    updateUI();

    return {
      redraw: function () {
        canvasHandle.redraw();
      }
    };
  });
})();

/* Auto-boot all interactive demo cards */
(function () {
  function run() {
    if (window.__DDR_DEMO_RUNTIME__) window.__DDR_DEMO_RUNTIME__.boot();
  }
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", run);
  } else {
    run();
  }
})();

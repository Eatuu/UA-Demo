(function () {
  "use strict";

  const state = {
    r: 59,
    g: 130,
    b: 246,
    a: 1
  };

  const PRESET_COLORS = [
    "#EF4444", "#F97316", "#F59E0B", "#EAB308", "#84CC16",
    "#22C55E", "#10B981", "#14B8A6", "#06B6D4", "#0EA5E9",
    "#3B82F6", "#6366F1", "#8B5CF6", "#A855F7", "#D946EF",
    "#EC4899", "#F43F5E", "#0F172A", "#64748B", "#FFFFFF"
  ];

  const elements = {
    previewOverlay: document.getElementById("previewOverlay"),
    previewHex: document.getElementById("previewHex"),
    contrastBadge: document.getElementById("contrastBadge"),
    nativeColorInput: document.getElementById("nativeColorInput"),
    hexDirectInput: document.getElementById("hexDirectInput"),
    redSlider: document.getElementById("redSlider"),
    greenSlider: document.getElementById("greenSlider"),
    blueSlider: document.getElementById("blueSlider"),
    alphaSlider: document.getElementById("alphaSlider"),
    redVal: document.getElementById("redVal"),
    greenVal: document.getElementById("greenVal"),
    blueVal: document.getElementById("blueVal"),
    alphaVal: document.getElementById("alphaVal"),
    presetGrid: document.getElementById("presetGrid"),
    codeHex: document.getElementById("codeHex"),
    codeHexa: document.getElementById("codeHexa"),
    codeRgb: document.getElementById("codeRgb"),
    codeRgba: document.getElementById("codeRgba"),
    codeHsl: document.getElementById("codeHsl"),
    codeHsla: document.getElementById("codeHsla"),
    codeCmyk: document.getElementById("codeCmyk"),
    codeCssVar: document.getElementById("codeCssVar"),
    toast: document.getElementById("toast")
  };

  let toastTimer = null;

  function toHexByte(num) {
    const clamped = Math.max(0, Math.min(255, Math.round(num)));
    return clamped.toString(16).padStart(2, "0").toUpperCase();
  }

  function rgbToHsl(r, g, b) {
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;
    const max = Math.max(rNorm, gNorm, bNorm);
    const min = Math.min(rNorm, gNorm, bNorm);
    const delta = max - min;

    let h = 0;
    let s = 0;
    const l = (max + min) / 2;

    if (delta !== 0) {
      s = l > 0.5 ? delta / (2 - max - min) : delta / (max + min);
      if (max === rNorm) {
        h = ((gNorm - bNorm) / delta) + (gNorm < bNorm ? 6 : 0);
      } else if (max === gNorm) {
        h = ((bNorm - rNorm) / delta) + 2;
      } else {
        h = ((rNorm - gNorm) / delta) + 4;
      }
      h /= 6;
    }

    return {
      h: Math.round(h * 360),
      s: Math.round(s * 100),
      l: Math.round(l * 100)
    };
  }

  function rgbToCmyk(r, g, b) {
    if (r === 0 && g === 0 && b === 0) {
      return { c: 0, m: 0, y: 0, k: 100 };
    }
    const rNorm = r / 255;
    const gNorm = g / 255;
    const bNorm = b / 255;
    const k = 1 - Math.max(rNorm, gNorm, bNorm);
    const c = (1 - rNorm - k) / (1 - k);
    const m = (1 - gNorm - k) / (1 - k);
    const y = (1 - bNorm - k) / (1 - k);

    return {
      c: Math.round(c * 100),
      m: Math.round(m * 100),
      y: Math.round(y * 100),
      k: Math.round(k * 100)
    };
  }

  function parseHexString(input) {
    const cleaned = input.trim().replace(/^#/, "");
    if (!/^[0-9a-fA-F]+$/.test(cleaned)) {
      return null;
    }
    if (cleaned.length === 3 || cleaned.length === 4) {
      const r = parseInt(cleaned[0] + cleaned[0], 16);
      const g = parseInt(cleaned[1] + cleaned[1], 16);
      const b = parseInt(cleaned[2] + cleaned[2], 16);
      const a = cleaned.length === 4 ? parseInt(cleaned[3] + cleaned[3], 16) / 255 : 1;
      return { r, g, b, a };
    }
    if (cleaned.length === 6 || cleaned.length === 8) {
      const r = parseInt(cleaned.slice(0, 2), 16);
      const g = parseInt(cleaned.slice(2, 4), 16);
      const b = parseInt(cleaned.slice(4, 6), 16);
      const a = cleaned.length === 8 ? parseInt(cleaned.slice(6, 8), 16) / 255 : 1;
      return { r, g, b, a };
    }
    return null;
  }

  function getContrastTextColor(r, g, b, a) {
    const effR = r * a + 255 * (1 - a);
    const effG = g * a + 255 * (1 - a);
    const effB = b * a + 255 * (1 - a);
    const yiq = (effR * 299 + effG * 587 + effB * 114) / 1000;
    return yiq >= 140 ? "#0F172A" : "#FFFFFF";
  }

  function formatAlpha(a) {
    return Number(a.toFixed(2)).toString();
  }

  function render() {
    const { r, g, b, a } = state;
    const hex = "#" + toHexByte(r) + toHexByte(g) + toHexByte(b);
    const alphaByte = toHexByte(a * 255);
    const hexa = hex + alphaByte;
    const alphaStr = formatAlpha(a);

    const rgbStr = "rgb(" + r + ", " + g + ", " + b + ")";
    const rgbaStr = "rgba(" + r + ", " + g + ", " + b + ", " + alphaStr + ")";

    const hsl = rgbToHsl(r, g, b);
    const hslStr = "hsl(" + hsl.h + ", " + hsl.s + "%, " + hsl.l + "%)";
    const hslaStr = "hsla(" + hsl.h + ", " + hsl.s + "%, " + hsl.l + "%, " + alphaStr + ")";

    const cmyk = rgbToCmyk(r, g, b);
    const cmykStr = "cmyk(" + cmyk.c + "%, " + cmyk.m + "%, " + cmyk.y + "%, " + cmyk.k + "%)";

    const activeHex = a < 1 ? hexa : hex;
    const cssVarStr = "--color-primary: " + activeHex + ";";

    const textColor = getContrastTextColor(r, g, b, a);
    elements.previewOverlay.style.backgroundColor = rgbaStr;
    elements.previewOverlay.style.color = textColor;
    elements.previewHex.textContent = activeHex;
    elements.contrastBadge.textContent = textColor === "#0F172A" ? "背景偏亮：适合深色前景" : "背景偏深：适合浅色前景";

    elements.nativeColorInput.value = hex.toLowerCase();
    if (document.activeElement !== elements.hexDirectInput) {
      elements.hexDirectInput.value = activeHex;
    }

    elements.redSlider.value = String(r);
    elements.greenSlider.value = String(g);
    elements.blueSlider.value = String(b);
    elements.alphaSlider.value = String(Math.round(a * 100));

    elements.redVal.textContent = String(r);
    elements.greenVal.textContent = String(g);
    elements.blueVal.textContent = String(b);
    elements.alphaVal.textContent = a.toFixed(2);

    elements.codeHex.textContent = hex;
    elements.codeHexa.textContent = hexa;
    elements.codeRgb.textContent = rgbStr;
    elements.codeRgba.textContent = rgbaStr;
    elements.codeHsl.textContent = hslStr;
    elements.codeHsla.textContent = hslaStr;
    elements.codeCmyk.textContent = cmykStr;
    elements.codeCssVar.textContent = cssVarStr;
  }

  function showToast(message) {
    elements.toast.textContent = message;
    elements.toast.classList.add("show");
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      elements.toast.classList.remove("show");
    }, 1800);
  }

  function copyText(text) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        showToast("已复制: " + text);
      }).catch(function () {
        fallbackCopy(text);
      });
    } else {
      fallbackCopy(text);
    }
  }

  function fallbackCopy(text) {
    const textarea = document.createElement("textarea");
    textarea.value = text;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    try {
      document.execCommand("copy");
      showToast("已复制: " + text);
    } catch (err) {
      showToast("复制失败，请手动选中复制");
    }
    document.body.removeChild(textarea);
  }

  function initPresets() {
    PRESET_COLORS.forEach(function (hex) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "preset-swatch";
      btn.style.backgroundColor = hex;
      btn.title = hex;
      btn.setAttribute("aria-label", "选择预设颜色 " + hex);
      btn.addEventListener("click", function () {
        const parsed = parseHexString(hex);
        if (parsed) {
          state.r = parsed.r;
          state.g = parsed.g;
          state.b = parsed.b;
          state.a = 1;
          render();
        }
      });
      elements.presetGrid.appendChild(btn);
    });
  }

  function bindEvents() {
    elements.nativeColorInput.addEventListener("input", function (e) {
      const parsed = parseHexString(e.target.value);
      if (parsed) {
        state.r = parsed.r;
        state.g = parsed.g;
        state.b = parsed.b;
        render();
      }
    });

    elements.hexDirectInput.addEventListener("input", function (e) {
      const parsed = parseHexString(e.target.value);
      if (parsed) {
        state.r = parsed.r;
        state.g = parsed.g;
        state.b = parsed.b;
        state.a = parsed.a;
        render();
      }
    });

    elements.hexDirectInput.addEventListener("blur", function () {
      render();
    });

    elements.redSlider.addEventListener("input", function (e) {
      state.r = parseInt(e.target.value, 10);
      render();
    });

    elements.greenSlider.addEventListener("input", function (e) {
      state.g = parseInt(e.target.value, 10);
      render();
    });

    elements.blueSlider.addEventListener("input", function (e) {
      state.b = parseInt(e.target.value, 10);
      render();
    });

    elements.alphaSlider.addEventListener("input", function (e) {
      state.a = parseInt(e.target.value, 10) / 100;
      render();
    });

    document.querySelectorAll(".copy-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        const targetId = btn.getAttribute("data-target");
        const codeEl = document.getElementById(targetId);
        if (codeEl) {
          copyText(codeEl.textContent);
        }
      });
    });
  }

  initPresets();
  bindEvents();
  render();
})();

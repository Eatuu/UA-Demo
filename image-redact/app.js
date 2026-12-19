(() => {
  "use strict";

  const state = {
    loaded: false,
    width: 0,
    height: 0,
    effect: "mosaic",
    blockSize: 18,
    blurRadius: 14,
    solidColor: "#111827",
    tool: "brush-circle",
    eraser: false,
    brushSize: 48,
    feather: 0,
    zoom: 1,
    panX: 0,
    panY: 0,
    compare: false,
    split: 0.5,
    holdOriginal: false,
    spaceDown: false,
    panning: false,
    draggingSplit: false,
    drawing: false,
    pointerImg: null,
    lastBrushPt: null,
    shapeStart: null,
    shapeCurrent: null,
    lassoPoints: [],
    history: []
  };

  const MAX_HISTORY = 20;

  const originalCanvas = document.createElement("canvas");
  const originalCtx = originalCanvas.getContext("2d");

  const resultCanvas = document.createElement("canvas");
  const resultCtx = resultCanvas.getContext("2d");

  const maskCanvas = document.createElement("canvas");
  const maskCtx = maskCanvas.getContext("2d");

  const scratchCanvas = document.createElement("canvas");
  const scratchCtx = scratchCanvas.getContext("2d");

  const effectCache = new Map();

  const el = {
    fileInput: document.getElementById("fileInput"),
    exportBtn: document.getElementById("exportBtn"),
    effectGroup: document.getElementById("effectGroup"),
    mosaicControls: document.getElementById("mosaicControls"),
    blurControls: document.getElementById("blurControls"),
    solidControls: document.getElementById("solidControls"),
    blockSize: document.getElementById("blockSize"),
    blockSizeVal: document.getElementById("blockSizeVal"),
    blurRadius: document.getElementById("blurRadius"),
    blurRadiusVal: document.getElementById("blurRadiusVal"),
    solidColor: document.getElementById("solidColor"),
    solidColorVal: document.getElementById("solidColorVal"),
    toolGroup: document.getElementById("toolGroup"),
    eraserToggle: document.getElementById("eraserToggle"),
    brushSize: document.getElementById("brushSize"),
    brushSizeVal: document.getElementById("brushSizeVal"),
    featherSize: document.getElementById("featherSize"),
    featherVal: document.getElementById("featherVal"),
    compareToggle: document.getElementById("compareToggle"),
    compareControls: document.getElementById("compareControls"),
    splitRange: document.getElementById("splitRange"),
    splitVal: document.getElementById("splitVal"),
    holdOriginalBtn: document.getElementById("holdOriginalBtn"),
    undoBtn: document.getElementById("undoBtn"),
    resetBtn: document.getElementById("resetBtn"),
    zoomOutBtn: document.getElementById("zoomOutBtn"),
    zoomRange: document.getElementById("zoomRange"),
    zoomInBtn: document.getElementById("zoomInBtn"),
    zoomVal: document.getElementById("zoomVal"),
    fitBtn: document.getElementById("fitBtn"),
    oneToOneBtn: document.getElementById("oneToOneBtn"),
    statusText: document.getElementById("statusText"),
    viewport: document.getElementById("viewport"),
    emptyState: document.getElementById("emptyState"),
    stageCanvas: document.getElementById("stageCanvas")
  };

  const stageCtx = el.stageCanvas.getContext("2d");

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function supportsCanvasFilter() {
    return typeof stageCtx.filter === "string";
  }

  function resizeStageCanvas() {
    const rect = el.viewport.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    el.stageCanvas.width = Math.max(1, Math.round(rect.width * dpr));
    el.stageCanvas.height = Math.max(1, Math.round(rect.height * dpr));
    stageCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
    render();
  }

  function setControlsEnabled(enabled) {
    el.exportBtn.disabled = !enabled;
    el.holdOriginalBtn.disabled = !enabled;
    el.resetBtn.disabled = !enabled;
    el.zoomOutBtn.disabled = !enabled;
    el.zoomRange.disabled = !enabled;
    el.zoomInBtn.disabled = !enabled;
    el.fitBtn.disabled = !enabled;
    el.oneToOneBtn.disabled = !enabled;
    updateUndoButton();
  }

  function updateUndoButton() {
    el.undoBtn.disabled = !state.loaded || state.history.length === 0;
  }

  function updateStatus() {
    if (!state.loaded) {
      el.statusText.textContent = "未加载图片";
      return;
    }
    const modeLabel = state.eraser
      ? "橡皮擦"
      : state.effect === "mosaic"
        ? "马赛克 " + state.blockSize + "px"
        : state.effect === "blur"
          ? "高斯模糊 " + state.blurRadius + "px"
          : "纯色 " + state.solidColor;
    el.statusText.textContent =
      state.width + " x " + state.height + " | " + modeLabel + " | 羽化 " + state.feather + "px";
  }

  function setZoom(nextZoom, anchorClientX, anchorClientY) {
    if (!state.loaded) return;
    const clamped = clamp(nextZoom, 0.1, 4);
    const rect = el.viewport.getBoundingClientRect();
    const ax = anchorClientX !== undefined ? anchorClientX - rect.left : rect.width / 2;
    const ay = anchorClientY !== undefined ? anchorClientY - rect.top : rect.height / 2;

    const imgX = (ax - state.panX) / state.zoom;
    const imgY = (ay - state.panY) / state.zoom;

    state.zoom = clamped;
    state.panX = ax - imgX * state.zoom;
    state.panY = ay - imgY * state.zoom;

    const pct = Math.round(state.zoom * 100);
    el.zoomRange.value = String(pct);
    el.zoomVal.textContent = pct + "%";
    render();
  }

  function fitToViewport() {
    if (!state.loaded) return;
    const rect = el.viewport.getBoundingClientRect();
    const pad = 32;
    const availW = Math.max(40, rect.width - pad * 2);
    const availH = Math.max(40, rect.height - pad * 2);
    const fitZoom = clamp(Math.min(availW / state.width, availH / state.height), 0.1, 4);
    state.zoom = fitZoom;
    state.panX = (rect.width - state.width * fitZoom) / 2;
    state.panY = (rect.height - state.height * fitZoom) / 2;
    const pct = Math.round(fitZoom * 100);
    el.zoomRange.value = String(pct);
    el.zoomVal.textContent = pct + "%";
    render();
  }

  function setOneToOne() {
    if (!state.loaded) return;
    const rect = el.viewport.getBoundingClientRect();
    state.zoom = 1;
    state.panX = (rect.width - state.width) / 2;
    state.panY = (rect.height - state.height) / 2;
    el.zoomRange.value = "100";
    el.zoomVal.textContent = "100%";
    render();
  }

  function loadImageFromFile(file) {
    if (!file || !file.type.startsWith("image/")) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      state.loaded = true;
      state.width = img.naturalWidth;
      state.height = img.naturalHeight;
      state.history = [];
      state.lassoPoints = [];
      effectCache.clear();

      for (const c of [originalCanvas, resultCanvas, maskCanvas, scratchCanvas]) {
        c.width = state.width;
        c.height = state.height;
      }

      originalCtx.clearRect(0, 0, state.width, state.height);
      originalCtx.drawImage(img, 0, 0);

      resultCtx.clearRect(0, 0, state.width, state.height);
      resultCtx.drawImage(originalCanvas, 0, 0);

      el.emptyState.classList.add("hidden");
      el.stageCanvas.classList.remove("hidden");
      setControlsEnabled(true);
      resizeStageCanvas();
      fitToViewport();
      updateStatus();
    };
    img.onerror = () => {
      URL.revokeObjectURL(url);
    };
    img.src = url;
  }

  function pushHistory() {
    if (!state.loaded) return;
    const snapshot = resultCtx.getImageData(0, 0, state.width, state.height);
    state.history.push(snapshot);
    if (state.history.length > MAX_HISTORY) {
      state.history.shift();
    }
    updateUndoButton();
  }

  function undo() {
    if (!state.loaded || state.history.length === 0) return;
    const snapshot = state.history.pop();
    resultCtx.putImageData(snapshot, 0, 0);
    updateUndoButton();
    render();
  }

  function resetAll() {
    if (!state.loaded) return;
    pushHistory();
    state.lassoPoints = [];
    resultCtx.clearRect(0, 0, state.width, state.height);
    resultCtx.drawImage(originalCanvas, 0, 0);
    render();
  }

  function buildMosaicCanvas(blockSize) {
    const key = "mosaic:" + blockSize;
    if (effectCache.has(key)) return effectCache.get(key);

    const w = state.width;
    const h = state.height;
    const smallW = Math.max(1, Math.ceil(w / blockSize));
    const smallH = Math.max(1, Math.ceil(h / blockSize));

    const tiny = document.createElement("canvas");
    tiny.width = smallW;
    tiny.height = smallH;
    const tinyCtx = tiny.getContext("2d");
    tinyCtx.imageSmoothingEnabled = true;
    tinyCtx.drawImage(originalCanvas, 0, 0, smallW, smallH);

    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const outCtx = out.getContext("2d");
    outCtx.imageSmoothingEnabled = false;
    outCtx.drawImage(tiny, 0, 0, smallW, smallH, 0, 0, w, h);

    effectCache.set(key, out);
    return out;
  }

  function buildBlurCanvas(radius) {
    const key = "blur:" + radius;
    if (effectCache.has(key)) return effectCache.get(key);

    const w = state.width;
    const h = state.height;
    const out = document.createElement("canvas");
    out.width = w;
    out.height = h;
    const outCtx = out.getContext("2d");

    if (supportsCanvasFilter()) {
      outCtx.filter = "blur(" + radius + "px)";
      outCtx.drawImage(originalCanvas, 0, 0);
      outCtx.filter = "none";
    } else {
      const scale = clamp(1 / (1 + radius * 0.22), 0.04, 1);
      const sw = Math.max(1, Math.round(w * scale));
      const sh = Math.max(1, Math.round(h * scale));
      const tmp = document.createElement("canvas");
      tmp.width = sw;
      tmp.height = sh;
      const tmpCtx = tmp.getContext("2d");
      tmpCtx.drawImage(originalCanvas, 0, 0, sw, sh);
      outCtx.imageSmoothingEnabled = true;
      outCtx.drawImage(tmp, 0, 0, sw, sh, 0, 0, w, h);
    }

    effectCache.set(key, out);
    return out;
  }

  function applyMaskToResult(drawMaskFn) {
    const w = state.width;
    const h = state.height;
    maskCtx.save();
    maskCtx.setTransform(1, 0, 0, 1, 0, 0);
    maskCtx.clearRect(0, 0, w, h);
    maskCtx.fillStyle = "#000000";
    if (state.feather > 0 && supportsCanvasFilter()) {
      maskCtx.filter = "blur(" + state.feather + "px)";
    }
    drawMaskFn(maskCtx);
    maskCtx.filter = "none";
    maskCtx.restore();

    scratchCtx.save();
    scratchCtx.setTransform(1, 0, 0, 1, 0, 0);
    scratchCtx.clearRect(0, 0, w, h);
    scratchCtx.drawImage(maskCanvas, 0, 0);
    scratchCtx.globalCompositeOperation = "source-in";

    if (state.eraser) {
      scratchCtx.drawImage(originalCanvas, 0, 0);
    } else if (state.effect === "mosaic") {
      scratchCtx.drawImage(buildMosaicCanvas(state.blockSize), 0, 0);
    } else if (state.effect === "blur") {
      scratchCtx.drawImage(buildBlurCanvas(state.blurRadius), 0, 0);
    } else {
      scratchCtx.fillStyle = state.solidColor;
      scratchCtx.fillRect(0, 0, w, h);
    }
    scratchCtx.restore();

    resultCtx.drawImage(scratchCanvas, 0, 0);
  }

  function stampBrushSegment(p0, p1) {
    const dist = Math.hypot(p1.x - p0.x, p1.y - p0.y);
    const step = Math.max(1, state.brushSize * 0.22);
    const count = Math.max(1, Math.ceil(dist / step));
    const half = state.brushSize / 2;

    applyMaskToResult((ctx) => {
      for (let i = 0; i <= count; i++) {
        const t = i / count;
        const x = p0.x + (p1.x - p0.x) * t;
        const y = p0.y + (p1.y - p0.y) * t;
        if (state.tool === "brush-square") {
          ctx.fillRect(x - half, y - half, state.brushSize, state.brushSize);
        } else {
          ctx.beginPath();
          ctx.arc(x, y, half, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    });
  }

  function applyRectOrEllipse(a, b) {
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    if (w < 2 || h < 2) return;

    pushHistory();
    applyMaskToResult((ctx) => {
      if (state.tool === "select-ellipse") {
        ctx.beginPath();
        ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        ctx.fill();
      } else {
        ctx.fillRect(x, y, w, h);
      }
    });
    render();
  }

  function commitLasso() {
    if (state.lassoPoints.length < 3) {
      state.lassoPoints = [];
      render();
      return;
    }
    const pts = state.lassoPoints.slice();
    state.lassoPoints = [];
    pushHistory();
    applyMaskToResult((ctx) => {
      ctx.beginPath();
      ctx.moveTo(pts[0].x, pts[0].y);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i].x, pts[i].y);
      }
      ctx.closePath();
      ctx.fill();
    });
    render();
  }

  function clientToImage(clientX, clientY) {
    const rect = el.viewport.getBoundingClientRect();
    return {
      x: (clientX - rect.left - state.panX) / state.zoom,
      y: (clientY - rect.top - state.panY) / state.zoom
    };
  }

  function isHandActive() {
    return state.tool === "hand" || state.spaceDown;
  }

  function updateCursor() {
    if (!state.loaded) {
      el.stageCanvas.style.cursor = "default";
      return;
    }
    if (state.panning) {
      el.stageCanvas.style.cursor = "grabbing";
    } else if (isHandActive()) {
      el.stageCanvas.style.cursor = "grab";
    } else {
      el.stageCanvas.style.cursor = "crosshair";
    }
  }

  function render() {
    const rect = el.viewport.getBoundingClientRect();
    stageCtx.clearRect(0, 0, rect.width, rect.height);
    if (!state.loaded) return;

    const drawW = state.width * state.zoom;
    const drawH = state.height * state.zoom;

    stageCtx.save();
    stageCtx.imageSmoothingEnabled = state.zoom < 2;

    if (state.holdOriginal) {
      stageCtx.drawImage(originalCanvas, state.panX, state.panY, drawW, drawH);
    } else if (state.compare) {
      const splitX = state.panX + drawW * state.split;
      stageCtx.drawImage(resultCanvas, state.panX, state.panY, drawW, drawH);

      stageCtx.save();
      stageCtx.beginPath();
      stageCtx.rect(state.panX, state.panY, Math.max(0, splitX - state.panX), drawH);
      stageCtx.clip();
      stageCtx.drawImage(originalCanvas, state.panX, state.panY, drawW, drawH);
      stageCtx.restore();

      stageCtx.strokeStyle = "#38bdf8";
      stageCtx.lineWidth = 2;
      stageCtx.beginPath();
      stageCtx.moveTo(splitX, state.panY);
      stageCtx.lineTo(splitX, state.panY + drawH);
      stageCtx.stroke();
    } else {
      stageCtx.drawImage(resultCanvas, state.panX, state.panY, drawW, drawH);
    }
    stageCtx.restore();

    if (state.drawing && state.shapeStart && state.shapeCurrent) {
      const x = state.panX + Math.min(state.shapeStart.x, state.shapeCurrent.x) * state.zoom;
      const y = state.panY + Math.min(state.shapeStart.y, state.shapeCurrent.y) * state.zoom;
      const w = Math.abs(state.shapeCurrent.x - state.shapeStart.x) * state.zoom;
      const h = Math.abs(state.shapeCurrent.y - state.shapeStart.y) * state.zoom;

      stageCtx.save();
      stageCtx.strokeStyle = "#38bdf8";
      stageCtx.lineWidth = 1.5;
      stageCtx.setLineDash([6, 4]);
      if (state.tool === "select-ellipse") {
        stageCtx.beginPath();
        stageCtx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
        stageCtx.stroke();
      } else {
        stageCtx.strokeRect(x, y, w, h);
      }
      stageCtx.restore();
    }

    if (state.tool === "select-lasso" && state.lassoPoints.length > 0) {
      stageCtx.save();
      stageCtx.strokeStyle = "#38bdf8";
      stageCtx.lineWidth = 1.75;
      stageCtx.beginPath();
      state.lassoPoints.forEach((pt, idx) => {
        const sx = state.panX + pt.x * state.zoom;
        const sy = state.panY + pt.y * state.zoom;
        if (idx === 0) stageCtx.moveTo(sx, sy);
        else stageCtx.lineTo(sx, sy);
      });
      if (state.pointerImg) {
        stageCtx.lineTo(
          state.panX + state.pointerImg.x * state.zoom,
          state.panY + state.pointerImg.y * state.zoom
        );
      }
      stageCtx.stroke();

      state.lassoPoints.forEach((pt, idx) => {
        const sx = state.panX + pt.x * state.zoom;
        const sy = state.panY + pt.y * state.zoom;
        stageCtx.fillStyle = idx === 0 ? "#f59e0b" : "#38bdf8";
        stageCtx.beginPath();
        stageCtx.arc(sx, sy, idx === 0 ? 5 : 3.5, 0, Math.PI * 2);
        stageCtx.fill();
      });
      stageCtx.restore();
    }

    if (
      state.pointerImg &&
      !isHandActive() &&
      (state.tool === "brush-circle" || state.tool === "brush-square")
    ) {
      const cx = state.panX + state.pointerImg.x * state.zoom;
      const cy = state.panY + state.pointerImg.y * state.zoom;
      const size = state.brushSize * state.zoom;
      stageCtx.save();
      stageCtx.strokeStyle = state.eraser ? "#f59e0b" : "#38bdf8";
      stageCtx.lineWidth = 1.5;
      if (state.tool === "brush-square") {
        stageCtx.strokeRect(cx - size / 2, cy - size / 2, size, size);
      } else {
        stageCtx.beginPath();
        stageCtx.arc(cx, cy, size / 2, 0, Math.PI * 2);
        stageCtx.stroke();
      }
      stageCtx.restore();
    }
  }

  let panStart = null;

  el.stageCanvas.addEventListener("pointerdown", (e) => {
    if (!state.loaded) return;
    el.stageCanvas.setPointerCapture(e.pointerId);

    if (state.compare && !state.holdOriginal) {
      const rect = el.viewport.getBoundingClientRect();
      const splitX = state.panX + state.width * state.zoom * state.split;
      if (Math.abs(e.clientX - rect.left - splitX) <= 10) {
        state.draggingSplit = true;
        return;
      }
    }

    if (e.button === 1 || isHandActive()) {
      state.panning = true;
      panStart = { x: e.clientX - state.panX, y: e.clientY - state.panY };
      updateCursor();
      return;
    }

    if (e.button !== 0) return;

    const pt = clientToImage(e.clientX, e.clientY);
    state.pointerImg = pt;

    if (state.tool === "select-lasso") {
      if (state.lassoPoints.length >= 3) {
        const first = state.lassoPoints[0];
        const distPx = Math.hypot((pt.x - first.x) * state.zoom, (pt.y - first.y) * state.zoom);
        if (distPx <= 12) {
          commitLasso();
          return;
        }
      }
      state.lassoPoints.push(pt);
      render();
      return;
    }

    if (state.tool === "select-rect" || state.tool === "select-ellipse") {
      state.drawing = true;
      state.shapeStart = pt;
      state.shapeCurrent = pt;
      render();
      return;
    }

    pushHistory();
    state.drawing = true;
    state.lastBrushPt = pt;
    stampBrushSegment(pt, pt);
    render();
  });

  el.stageCanvas.addEventListener("pointermove", (e) => {
    if (!state.loaded) return;

    if (state.draggingSplit) {
      const rect = el.viewport.getBoundingClientRect();
      const drawW = Math.max(1, state.width * state.zoom);
      state.split = clamp((e.clientX - rect.left - state.panX) / drawW, 0, 1);
      const pct = Math.round(state.split * 100);
      el.splitRange.value = String(pct);
      el.splitVal.textContent = pct + "%";
      render();
      return;
    }

    if (state.panning && panStart) {
      state.panX = e.clientX - panStart.x;
      state.panY = e.clientY - panStart.y;
      render();
      return;
    }

    const pt = clientToImage(e.clientX, e.clientY);
    state.pointerImg = pt;

    if (state.drawing) {
      if (state.tool === "select-rect" || state.tool === "select-ellipse") {
        state.shapeCurrent = pt;
      } else if (state.lastBrushPt) {
        stampBrushSegment(state.lastBrushPt, pt);
        state.lastBrushPt = pt;
      }
    }
    render();
  });

  function finishPointer() {
    if (state.draggingSplit) {
      state.draggingSplit = false;
      return;
    }
    if (state.panning) {
      state.panning = false;
      panStart = null;
      updateCursor();
      return;
    }
    if (state.drawing && (state.tool === "select-rect" || state.tool === "select-ellipse")) {
      const start = state.shapeStart;
      const end = state.shapeCurrent;
      state.drawing = false;
      state.shapeStart = null;
      state.shapeCurrent = null;
      if (start && end) {
        applyRectOrEllipse(start, end);
      }
      return;
    }
    state.drawing = false;
    state.lastBrushPt = null;
  }

  el.stageCanvas.addEventListener("pointerup", finishPointer);
  el.stageCanvas.addEventListener("pointercancel", finishPointer);
  el.stageCanvas.addEventListener("dblclick", () => {
    if (state.tool === "select-lasso" && state.lassoPoints.length >= 3) {
      commitLasso();
    }
  });

  el.stageCanvas.addEventListener(
    "wheel",
    (e) => {
      if (!state.loaded) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.12 : 1 / 1.12;
      setZoom(state.zoom * factor, e.clientX, e.clientY);
    },
    { passive: false }
  );

  el.fileInput.addEventListener("change", (e) => {
    const file = e.target.files && e.target.files[0];
    if (file) loadImageFromFile(file);
  });

  el.viewport.addEventListener("dragover", (e) => {
    e.preventDefault();
    el.viewport.classList.add("drag-over");
  });

  el.viewport.addEventListener("dragleave", () => {
    el.viewport.classList.remove("drag-over");
  });

  el.viewport.addEventListener("drop", (e) => {
    e.preventDefault();
    el.viewport.classList.remove("drag-over");
    const file = e.dataTransfer && e.dataTransfer.files && e.dataTransfer.files[0];
    if (file) loadImageFromFile(file);
  });

  window.addEventListener("paste", (e) => {
    const items = e.clipboardData && e.clipboardData.items;
    if (!items) return;
    for (const item of items) {
      if (item.type.startsWith("image/")) {
        loadImageFromFile(item.getAsFile());
        break;
      }
    }
  });

  el.effectGroup.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-effect]");
    if (!btn) return;
    state.effect = btn.dataset.effect;
    el.effectGroup.querySelectorAll(".seg-btn").forEach((b) => {
      b.classList.toggle("active", b === btn);
    });
    el.mosaicControls.classList.toggle("hidden", state.effect !== "mosaic");
    el.blurControls.classList.toggle("hidden", state.effect !== "blur");
    el.solidControls.classList.toggle("hidden", state.effect !== "solid");
    updateStatus();
  });

  function setTool(tool) {
    state.tool = tool;
    if (tool !== "select-lasso") {
      state.lassoPoints = [];
    }
    el.toolGroup.querySelectorAll(".tool-btn").forEach((b) => {
      b.classList.toggle("active", b.dataset.tool === tool);
    });
    updateCursor();
    render();
  }

  el.toolGroup.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-tool]");
    if (btn) setTool(btn.dataset.tool);
  });

  el.eraserToggle.addEventListener("change", () => {
    state.eraser = el.eraserToggle.checked;
    updateStatus();
    render();
  });

  el.blockSize.addEventListener("input", () => {
    state.blockSize = Number(el.blockSize.value);
    el.blockSizeVal.textContent = state.blockSize + " px";
    updateStatus();
  });

  el.blurRadius.addEventListener("input", () => {
    state.blurRadius = Number(el.blurRadius.value);
    el.blurRadiusVal.textContent = state.blurRadius + " px";
    updateStatus();
  });

  el.solidColor.addEventListener("input", () => {
    state.solidColor = el.solidColor.value;
    el.solidColorVal.textContent = state.solidColor;
    updateStatus();
  });

  document.querySelectorAll(".swatch").forEach((swatch) => {
    swatch.addEventListener("click", () => {
      state.solidColor = swatch.dataset.color;
      el.solidColor.value = state.solidColor;
      el.solidColorVal.textContent = state.solidColor;
      updateStatus();
    });
  });

  el.brushSize.addEventListener("input", () => {
    state.brushSize = Number(el.brushSize.value);
    el.brushSizeVal.textContent = state.brushSize + " px";
    render();
  });

  el.featherSize.addEventListener("input", () => {
    state.feather = Number(el.featherSize.value);
    el.featherVal.textContent = state.feather + " px";
    updateStatus();
  });

  el.compareToggle.addEventListener("change", () => {
    state.compare = el.compareToggle.checked;
    el.compareControls.classList.toggle("hidden", !state.compare);
    render();
  });

  el.splitRange.addEventListener("input", () => {
    const pct = Number(el.splitRange.value);
    state.split = pct / 100;
    el.splitVal.textContent = pct + "%";
    render();
  });

  function setHoldOriginal(active) {
    state.holdOriginal = active;
    render();
  }

  el.holdOriginalBtn.addEventListener("pointerdown", () => setHoldOriginal(true));
  el.holdOriginalBtn.addEventListener("pointerup", () => setHoldOriginal(false));
  el.holdOriginalBtn.addEventListener("pointerleave", () => setHoldOriginal(false));
  el.holdOriginalBtn.addEventListener("pointercancel", () => setHoldOriginal(false));

  el.undoBtn.addEventListener("click", undo);
  el.resetBtn.addEventListener("click", resetAll);

  el.zoomOutBtn.addEventListener("click", () => setZoom(state.zoom / 1.2));
  el.zoomInBtn.addEventListener("click", () => setZoom(state.zoom * 1.2));
  el.zoomRange.addEventListener("input", () => setZoom(Number(el.zoomRange.value) / 100));
  el.fitBtn.addEventListener("click", fitToViewport);
  el.oneToOneBtn.addEventListener("click", setOneToOne);

  el.exportBtn.addEventListener("click", () => {
    if (!state.loaded) return;
    resultCanvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "redacted.png";
      a.click();
      URL.revokeObjectURL(url);
    }, "image/png");
  });

  window.addEventListener("keydown", (e) => {
    if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) {
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
      e.preventDefault();
      undo();
      return;
    }
    if (e.code === "Space") {
      e.preventDefault();
      state.spaceDown = true;
      updateCursor();
      return;
    }
    if (e.key.toLowerCase() === "h") {
      setTool("hand");
      return;
    }
    if (state.tool === "select-lasso" && state.lassoPoints.length > 0) {
      if (e.key === "Enter") {
        e.preventDefault();
        commitLasso();
      } else if (e.key === "Backspace") {
        e.preventDefault();
        state.lassoPoints.pop();
        render();
      } else if (e.key === "Escape") {
        e.preventDefault();
        state.lassoPoints = [];
        render();
      }
    }
  });

  window.addEventListener("keyup", (e) => {
    if (e.code === "Space") {
      state.spaceDown = false;
      updateCursor();
    }
  });

  window.addEventListener("resize", resizeStageCanvas);
  resizeStageCanvas();
})();

document.addEventListener("DOMContentLoaded", function () {
  var SVG_NS = "http://www.w3.org/2000/svg";

  var board = document.getElementById("drawing-board");
  var codeOutput = document.getElementById("code-output");
  var toolBtns = document.querySelectorAll(".tool-btn");

  var fillInput = document.getElementById("fill-color");
  var noFillInput = document.getElementById("no-fill");
  var strokeInput = document.getElementById("stroke-color");
  var strokeWidthInput = document.getElementById("stroke-width");
  var strokeWidthVal = document.getElementById("stroke-width-val");
  var opacityInput = document.getElementById("opacity");
  var opacityVal = document.getElementById("opacity-val");

  var canvasWidthInput = document.getElementById("canvas-width");
  var canvasHeightInput = document.getElementById("canvas-height");
  var btnResize = document.getElementById("btn-resize");

  var btnImport = document.getElementById("btn-import");
  var fileImport = document.getElementById("file-import");
  var btnUndo = document.getElementById("btn-undo");
  var btnClear = document.getElementById("btn-clear");
  var selectedPanel = document.getElementById("selected-panel");
  var btnDeleteSelected = document.getElementById("btn-delete-selected");

  var btnCopySvg = document.getElementById("btn-copy-svg");
  var btnDownloadSvg = document.getElementById("btn-download-svg");
  var copyToast = document.getElementById("copy-toast");

  var currentTool = "select";
  var isDrawing = false;
  var isDragging = false;
  var startX = 0;
  var startY = 0;
  var activeShape = null;
  var selectedShape = null;
  var penPoints = [];
  var dragOffset = { x: 0, y: 0 };

  function getPointFromEvent(evt) {
    var rect = board.getBoundingClientRect();
    var clientX = evt.clientX;
    var clientY = evt.clientY;
    if (evt.touches && evt.touches.length > 0) {
      clientX = evt.touches[0].clientX;
      clientY = evt.touches[0].clientY;
    }
    var scaleX = (Number(board.getAttribute("width")) || rect.width) / rect.width;
    var scaleY = (Number(board.getAttribute("height")) || rect.height) / rect.height;
    return {
      x: Math.round((clientX - rect.left) * scaleX),
      y: Math.round((clientY - rect.top) * scaleY)
    };
  }

  function getStyleProps(forceNoFill) {
    var fill = (forceNoFill || noFillInput.checked) ? "none" : fillInput.value;
    var stroke = strokeInput.value;
    var strokeWidth = strokeWidthInput.value;
    var opacity = (Number(opacityInput.value) / 100).toFixed(2);
    return { fill: fill, stroke: stroke, strokeWidth: strokeWidth, opacity: opacity };
  }

  function applyStyle(el, forceNoFill) {
    var tag = el.tagName.toLowerCase();
    var opacity = (Number(opacityInput.value) / 100).toFixed(2);
    if (tag === "image" || tag === "g") {
      if (opacity !== "1.00") {
        el.setAttribute("opacity", opacity);
      } else {
        el.removeAttribute("opacity");
      }
      return;
    }
    var isPath = tag === "path";
    var style = getStyleProps(Boolean(forceNoFill) || isPath);
    el.setAttribute("fill", style.fill);
    el.setAttribute("stroke", style.stroke);
    el.setAttribute("stroke-width", style.strokeWidth);
    if (isPath) {
      el.setAttribute("stroke-linecap", "round");
      el.setAttribute("stroke-linejoin", "round");
    }
    if (style.opacity !== "1.00") {
      el.setAttribute("opacity", style.opacity);
    } else {
      el.removeAttribute("opacity");
    }
  }

  function calcTrianglePoints(x1, y1, x2, y2) {
    var topX = Math.round((x1 + x2) / 2);
    var topY = Math.min(y1, y2);
    var leftX = Math.min(x1, x2);
    var rightX = Math.max(x1, x2);
    var bottomY = Math.max(y1, y2);
    return topX + "," + topY + " " + leftX + "," + bottomY + " " + rightX + "," + bottomY;
  }

  function calcStarPoints(cx, cy, outerR) {
    var innerR = outerR * 0.4;
    var pts = [];
    for (var i = 0; i < 10; i++) {
      var r = i % 2 === 0 ? outerR : innerR;
      var angle = (Math.PI / 5) * i - Math.PI / 2;
      var px = Math.round(cx + r * Math.cos(angle));
      var py = Math.round(cy + r * Math.sin(angle));
      pts.push(px + "," + py);
    }
    return pts.join(" ");
  }

  function selectShape(el) {
    if (selectedShape) {
      selectedShape.classList.remove("selected-shape");
    }
    selectedShape = el;
    if (selectedShape) {
      selectedShape.classList.add("selected-shape");
      selectedPanel.style.display = "block";
    } else {
      selectedPanel.style.display = "none";
    }
  }

  function formatAttributes(el) {
    var attrs = [];
    for (var i = 0; i < el.attributes.length; i++) {
      var attr = el.attributes[i];
      if (attr.name === "class" || attr.name === "data-tx" || attr.name === "data-ty") {
        continue;
      }
      attrs.push(attr.name + '="' + attr.value + '"');
    }
    return attrs.length > 0 ? " " + attrs.join(" ") : "";
  }

  function serializeSvgNode(node, indent) {
    var pad = "";
    for (var s = 0; s < indent; s++) {
      pad += " ";
    }
    var tag = node.tagName.toLowerCase();
    var attrStr = formatAttributes(node);
    if (node.children.length === 0) {
      return pad + "<" + tag + attrStr + " />";
    }
    var lines = [pad + "<" + tag + attrStr + ">"];
    for (var i = 0; i < node.children.length; i++) {
      lines.push(serializeSvgNode(node.children[i], indent + 2));
    }
    lines.push(pad + "</" + tag + ">");
    return lines.join("\n");
  }

  function buildCleanSvgMarkup() {
    var w = board.getAttribute("width") || "640";
    var h = board.getAttribute("height") || "420";
    var vb = board.getAttribute("viewBox") || ("0 0 " + w + " " + h);
    var openTag = '<svg width="' + w + '" height="' + h + '" viewBox="' + vb + '" xmlns="http://www.w3.org/2000/svg">';

    var lines = [openTag];
    var children = board.children;
    for (var i = 0; i < children.length; i++) {
      lines.push(serializeSvgNode(children[i], 2));
    }
    lines.push("</svg>");
    return lines.join("\n");
  }

  function updateCodeOutput() {
    codeOutput.value = buildCleanSvgMarkup();
  }

  function switchTool(toolName) {
    for (var j = 0; j < toolBtns.length; j++) {
      var btnTool = toolBtns[j].getAttribute("data-tool");
      if (btnTool === toolName) {
        toolBtns[j].classList.add("active");
      } else {
        toolBtns[j].classList.remove("active");
      }
    }
    currentTool = toolName;
    if (currentTool === "select") {
      board.classList.add("mode-select");
    } else {
      board.classList.remove("mode-select");
      selectShape(null);
    }
  }

  for (var i = 0; i < toolBtns.length; i++) {
    toolBtns[i].addEventListener("click", function () {
      switchTool(this.getAttribute("data-tool"));
    });
  }

  function findTopLevelChild(target) {
    var curr = target;
    while (curr && curr !== board) {
      if (curr.parentNode === board) {
        return curr;
      }
      curr = curr.parentNode;
    }
    return null;
  }

  function handlePointerDown(evt) {
    if (evt.button !== undefined && evt.button !== 0) {
      return;
    }
    evt.preventDefault();
    var pos = getPointFromEvent(evt);
    startX = pos.x;
    startY = pos.y;

    if (currentTool === "select") {
      var topEl = findTopLevelChild(evt.target);
      if (topEl) {
        selectShape(topEl);
        isDragging = true;
        var currentTx = Number(selectedShape.getAttribute("data-tx") || "0");
        var currentTy = Number(selectedShape.getAttribute("data-ty") || "0");
        dragOffset.x = pos.x - currentTx;
        dragOffset.y = pos.y - currentTy;
      } else {
        selectShape(null);
      }
      return;
    }

    isDrawing = true;
    var el = null;

    if (currentTool === "pen") {
      el = document.createElementNS(SVG_NS, "path");
      penPoints = ["M " + startX + " " + startY];
      el.setAttribute("d", penPoints.join(" "));
      applyStyle(el, true);
    } else if (currentTool === "rect") {
      el = document.createElementNS(SVG_NS, "rect");
      el.setAttribute("x", startX);
      el.setAttribute("y", startY);
      el.setAttribute("width", 0);
      el.setAttribute("height", 0);
      applyStyle(el, false);
    } else if (currentTool === "circle") {
      el = document.createElementNS(SVG_NS, "circle");
      el.setAttribute("cx", startX);
      el.setAttribute("cy", startY);
      el.setAttribute("r", 0);
      applyStyle(el, false);
    } else if (currentTool === "ellipse") {
      el = document.createElementNS(SVG_NS, "ellipse");
      el.setAttribute("cx", startX);
      el.setAttribute("cy", startY);
      el.setAttribute("rx", 0);
      el.setAttribute("ry", 0);
      applyStyle(el, false);
    } else if (currentTool === "line") {
      el = document.createElementNS(SVG_NS, "line");
      el.setAttribute("x1", startX);
      el.setAttribute("y1", startY);
      el.setAttribute("x2", startX);
      el.setAttribute("y2", startY);
      applyStyle(el, false);
    } else if (currentTool === "triangle" || currentTool === "star") {
      el = document.createElementNS(SVG_NS, "polygon");
      el.setAttribute("points", startX + "," + startY);
      applyStyle(el, false);
    }

    if (el) {
      board.appendChild(el);
      activeShape = el;
    }
  }

  function handlePointerMove(evt) {
    if (!isDrawing && !isDragging) {
      return;
    }
    var pos = getPointFromEvent(evt);

    if (isDragging && selectedShape) {
      var tx = pos.x - dragOffset.x;
      var ty = pos.y - dragOffset.y;
      selectedShape.setAttribute("data-tx", tx);
      selectedShape.setAttribute("data-ty", ty);
      selectedShape.setAttribute("transform", "translate(" + tx + ", " + ty + ")");
      updateCodeOutput();
      return;
    }

    if (!isDrawing || !activeShape) {
      return;
    }

    if (currentTool === "pen") {
      penPoints.push("L " + pos.x + " " + pos.y);
      activeShape.setAttribute("d", penPoints.join(" "));
    } else if (currentTool === "rect") {
      var x = Math.min(startX, pos.x);
      var y = Math.min(startY, pos.y);
      var w = Math.abs(pos.x - startX);
      var h = Math.abs(pos.y - startY);
      activeShape.setAttribute("x", x);
      activeShape.setAttribute("y", y);
      activeShape.setAttribute("width", w);
      activeShape.setAttribute("height", h);
    } else if (currentTool === "circle") {
      var dx = pos.x - startX;
      var dy = pos.y - startY;
      var r = Math.round(Math.sqrt(dx * dx + dy * dy));
      activeShape.setAttribute("r", r);
    } else if (currentTool === "ellipse") {
      var rx = Math.abs(pos.x - startX);
      var ry = Math.abs(pos.y - startY);
      activeShape.setAttribute("rx", rx);
      activeShape.setAttribute("ry", ry);
    } else if (currentTool === "line") {
      activeShape.setAttribute("x2", pos.x);
      activeShape.setAttribute("y2", pos.y);
    } else if (currentTool === "triangle") {
      activeShape.setAttribute("points", calcTrianglePoints(startX, startY, pos.x, pos.y));
    } else if (currentTool === "star") {
      var sdx = pos.x - startX;
      var sdy = pos.y - startY;
      var sr = Math.round(Math.sqrt(sdx * sdx + sdy * sdy));
      activeShape.setAttribute("points", calcStarPoints(startX, startY, sr));
    }

    updateCodeOutput();
  }

  function handlePointerUp() {
    if (isDrawing) {
      isDrawing = false;
      activeShape = null;
      penPoints = [];
      updateCodeOutput();
    }
    if (isDragging) {
      isDragging = false;
    }
  }

  board.addEventListener("mousedown", handlePointerDown);
  window.addEventListener("mousemove", handlePointerMove);
  window.addEventListener("mouseup", handlePointerUp);

  board.addEventListener("touchstart", handlePointerDown, { passive: false });
  window.addEventListener("touchmove", handlePointerMove, { passive: false });
  window.addEventListener("touchend", handlePointerUp);

  // 导入图像逻辑（支持 .svg 矢量图节点解析与 PNG/JPG/WebP 位图嵌入）
  btnImport.addEventListener("click", function () {
    fileImport.value = "";
    fileImport.click();
  });

  function importSvgNodes(svgText) {
    var parser = new DOMParser();
    var doc = parser.parseFromString(svgText, "image/svg+xml");
    var parsedSvg = doc.querySelector("svg");
    if (!parsedSvg || doc.querySelector("parsererror")) {
      showToast("SVG 文件解析失败");
      return;
    }

    var group = document.createElementNS(SVG_NS, "g");
    var allowedTags = {
      path: true,
      rect: true,
      circle: true,
      ellipse: true,
      line: true,
      polyline: true,
      polygon: true,
      g: true,
      text: true,
      image: true
    };

    function cloneSafeSvgElement(srcNode) {
      var tag = srcNode.tagName.toLowerCase();
      if (!allowedTags[tag]) {
        return null;
      }
      var newEl = document.createElementNS(SVG_NS, tag);
      for (var i = 0; i < srcNode.attributes.length; i++) {
        var attr = srcNode.attributes[i];
        if (attr.name.indexOf("on") === 0) {
          continue;
        }
        newEl.setAttribute(attr.name, attr.value);
      }
      if (tag === "text") {
        newEl.textContent = srcNode.textContent;
      }
      for (var c = 0; c < srcNode.children.length; c++) {
        var childClone = cloneSafeSvgElement(srcNode.children[c]);
        if (childClone) {
          newEl.appendChild(childClone);
        }
      }
      return newEl;
    }

    for (var i = 0; i < parsedSvg.children.length; i++) {
      var cloned = cloneSafeSvgElement(parsedSvg.children[i]);
      if (cloned) {
        group.appendChild(cloned);
      }
    }

    if (group.children.length === 0) {
      showToast("未在 SVG 中找到可导入的图形元素");
      return;
    }

    board.appendChild(group);
    switchTool("select");
    selectShape(group);
    updateCodeOutput();
    showToast("已导入 SVG 矢量图形");
  }

  function importRasterImage(dataUrl) {
    var imgObj = new Image();
    imgObj.onload = function () {
      var boardW = Number(board.getAttribute("width")) || 640;
      var boardH = Number(board.getAttribute("height")) || 420;
      var maxW = Math.round(boardW * 0.6);
      var maxH = Math.round(boardH * 0.6);
      var w = imgObj.naturalWidth || 200;
      var h = imgObj.naturalHeight || 200;

      if (w > maxW || h > maxH) {
        var ratio = Math.min(maxW / w, maxH / h);
        w = Math.round(w * ratio);
        h = Math.round(h * ratio);
      }

      var x = Math.round((boardW - w) / 2);
      var y = Math.round((boardH - h) / 2);

      var svgImg = document.createElementNS(SVG_NS, "image");
      svgImg.setAttribute("x", x);
      svgImg.setAttribute("y", y);
      svgImg.setAttribute("width", w);
      svgImg.setAttribute("height", h);
      svgImg.setAttribute("href", dataUrl);

      board.appendChild(svgImg);
      switchTool("select");
      selectShape(svgImg);
      updateCodeOutput();
      showToast("已导入图像至画布");
    };
    imgObj.onerror = function () {
      showToast("图像加载失败");
    };
    imgObj.src = dataUrl;
  }

  fileImport.addEventListener("change", function (evt) {
    var file = evt.target.files && evt.target.files[0];
    if (!file) {
      return;
    }
    var reader = new FileReader();
    var isSvg = file.type === "image/svg+xml" || file.name.toLowerCase().endsWith(".svg");

    if (isSvg) {
      reader.onload = function (e) {
        importSvgNodes(e.target.result);
      };
      reader.readAsText(file, "UTF-8");
    } else {
      reader.onload = function (e) {
        importRasterImage(e.target.result);
      };
      reader.readAsDataURL(file);
    }
  });

  strokeWidthInput.addEventListener("input", function () {
    strokeWidthVal.textContent = strokeWidthInput.value;
    if (selectedShape) {
      applyStyle(selectedShape, false);
      updateCodeOutput();
    }
  });

  opacityInput.addEventListener("input", function () {
    opacityVal.textContent = opacityInput.value;
    if (selectedShape) {
      applyStyle(selectedShape, false);
      updateCodeOutput();
    }
  });

  var styleControls = [fillInput, noFillInput, strokeInput];
  for (var k = 0; k < styleControls.length; k++) {
    styleControls[k].addEventListener("change", function () {
      if (selectedShape) {
        applyStyle(selectedShape, false);
        updateCodeOutput();
      }
    });
  }

  btnResize.addEventListener("click", function () {
    var w = Math.max(100, Math.min(2000, Number(canvasWidthInput.value) || 640));
    var h = Math.max(100, Math.min(2000, Number(canvasHeightInput.value) || 420));
    canvasWidthInput.value = w;
    canvasHeightInput.value = h;
    board.setAttribute("width", w);
    board.setAttribute("height", h);
    board.setAttribute("viewBox", "0 0 " + w + " " + h);
    updateCodeOutput();
  });

  btnUndo.addEventListener("click", function () {
    if (board.lastElementChild) {
      if (board.lastElementChild === selectedShape) {
        selectShape(null);
      }
      board.removeChild(board.lastElementChild);
      updateCodeOutput();
    }
  });

  btnClear.addEventListener("click", function () {
    while (board.firstChild) {
      board.removeChild(board.firstChild);
    }
    selectShape(null);
    updateCodeOutput();
  });

  btnDeleteSelected.addEventListener("click", function () {
    if (selectedShape && selectedShape.parentNode === board) {
      board.removeChild(selectedShape);
      selectShape(null);
      updateCodeOutput();
    }
  });

  var toastTimer = null;
  function showToast(msg) {
    copyToast.textContent = msg;
    copyToast.classList.add("show");
    if (toastTimer) {
      clearTimeout(toastTimer);
    }
    toastTimer = setTimeout(function () {
      copyToast.classList.remove("show");
    }, 1800);
  }

  function fallbackCopy(text, successMsg) {
    var tempArea = document.createElement("textarea");
    tempArea.value = text;
    tempArea.style.position = "fixed";
    tempArea.style.opacity = "0";
    document.body.appendChild(tempArea);
    tempArea.select();
    try {
      document.execCommand("copy");
      showToast(successMsg);
    } catch (e) {
      showToast("复制失败，请手动全选复制");
    }
    document.body.removeChild(tempArea);
  }

  function copyText(text, successMsg) {
    if (navigator.clipboard && window.isSecureContext) {
      navigator.clipboard.writeText(text).then(function () {
        showToast(successMsg);
      }).catch(function () {
        fallbackCopy(text, successMsg);
      });
    } else {
      fallbackCopy(text, successMsg);
    }
  }

  function downloadFile(content, filename, mimeType) {
    var blob = new Blob([content], { type: mimeType });
    var url = URL.createObjectURL(blob);
    var link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    setTimeout(function () {
      URL.revokeObjectURL(url);
    }, 100);
    showToast("已下载 " + filename);
  }

  btnCopySvg.addEventListener("click", function () {
    copyText(buildCleanSvgMarkup(), "已复制 SVG 代码");
  });

  btnDownloadSvg.addEventListener("click", function () {
    downloadFile(buildCleanSvgMarkup(), "drawing.svg", "image/svg+xml;charset=utf-8");
  });

  board.classList.add("mode-select");
  updateCodeOutput();
});

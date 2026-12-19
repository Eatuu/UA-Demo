document.addEventListener("DOMContentLoaded", function () {
    const canvas = document.getElementById("pixel-canvas");
    const ctx = canvas.getContext("2d");

    const colorPicker = document.getElementById("color-picker");
    const colorHex = document.getElementById("color-hex");
    const paletteContainer = document.getElementById("palette");
    const gridSizeSelect = document.getElementById("grid-size");
    const exportScaleSelect = document.getElementById("export-scale");
    const toggleGridCheckbox = document.getElementById("toggle-grid");
    const shapeFilledCheckbox = document.getElementById("shape-filled");
    const statusBar = document.getElementById("status-bar");

    const toolButtons = document.querySelectorAll(".tool-btn");
    const btnTheme = document.getElementById("btn-theme");
    const btnUndo = document.getElementById("btn-undo");
    const btnRedo = document.getElementById("btn-redo");
    const btnClear = document.getElementById("btn-clear");
    const btnExportPng = document.getElementById("btn-export-png");
    const inputImportImage = document.getElementById("input-import-image");

    const PRESET_COLORS = [
        "#000000", "#ffffff", "#ff4757", "#ff6b81", "#ffa502", "#eccc68",
        "#2ed573", "#7bed9f", "#1e90ff", "#70a1ff", "#5352ed", "#a4b0be",
        "#57606f", "#2f3542", "#8c7ae6", "#e1b12c", "#44bd32", "#0097e6"
    ];

    const SHAPE_TOOLS = ["line", "rect", "circle"];

    let gridSize = parseInt(gridSizeSelect.value, 10);
    let currentTool = "pencil";
    let currentColor = colorPicker.value;
    let showGrid = toggleGridCheckbox.checked;
    let isLightTheme = false;

    let isDrawing = false;
    let hasChangedInStroke = false;
    let shapeStart = null;
    let previewPoints = [];

    let pixels = createEmptyGrid(gridSize);
    let undoStack = [];
    let redoStack = [];

    function createEmptyGrid(size) {
        const grid = [];
        for (let y = 0; y < size; y++) {
            const row = new Array(size).fill(null);
            grid.push(row);
        }
        return grid;
    }

    function cloneGrid(grid) {
        return grid.map(function (row) {
            return row.slice();
        });
    }

    function saveHistory() {
        undoStack.push(cloneGrid(pixels));
        if (undoStack.length > 50) {
            undoStack.shift();
        }
        redoStack = [];
    }

    function initPalette() {
        while (paletteContainer.firstChild) {
            paletteContainer.removeChild(paletteContainer.firstChild);
        }
        PRESET_COLORS.forEach(function (hex) {
            const swatch = document.createElement("button");
            swatch.type = "button";
            swatch.className = "swatch";
            swatch.style.backgroundColor = hex;
            swatch.title = hex;
            swatch.addEventListener("click", function () {
                setColor(hex);
            });
            paletteContainer.appendChild(swatch);
        });
    }

    function setColor(hex) {
        currentColor = hex.toLowerCase();
        colorPicker.value = currentColor;
        colorHex.textContent = currentColor.toUpperCase();
    }

    function setTool(tool) {
        currentTool = tool;
        previewPoints = [];
        shapeStart = null;
        toolButtons.forEach(function (btn) {
            if (btn.dataset.tool === tool) {
                btn.classList.add("active");
            } else {
                btn.classList.remove("active");
            }
        });
        renderCanvas();
    }

    function isShapeTool(tool) {
        return SHAPE_TOOLS.indexOf(tool) !== -1;
    }

    function getLinePoints(x0, y0, x1, y1) {
        const points = [];
        let dx = Math.abs(x1 - x0);
        let dy = Math.abs(y1 - y0);
        let sx = x0 < x1 ? 1 : -1;
        let sy = y0 < y1 ? 1 : -1;
        let err = dx - dy;

        let cx = x0;
        let cy = y0;
        while (true) {
            points.push({ x: cx, y: cy });
            if (cx === x1 && cy === y1) {
                break;
            }
            const e2 = 2 * err;
            if (e2 > -dy) {
                err -= dy;
                cx += sx;
            }
            if (e2 < dx) {
                err += dx;
                cy += sy;
            }
        }
        return points;
    }

    function getRectPoints(x0, y0, x1, y1, filled) {
        const points = [];
        const minX = Math.min(x0, x1);
        const maxX = Math.max(x0, x1);
        const minY = Math.min(y0, y1);
        const maxY = Math.max(y0, y1);

        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                if (filled || x === minX || x === maxX || y === minY || y === maxY) {
                    points.push({ x: x, y: y });
                }
            }
        }
        return points;
    }

    function getEllipsePoints(x0, y0, x1, y1, filled) {
        const points = [];
        const minX = Math.min(x0, x1);
        const maxX = Math.max(x0, x1);
        const minY = Math.min(y0, y1);
        const maxY = Math.max(y0, y1);

        const cx = (minX + maxX) / 2;
        const cy = (minY + maxY) / 2;
        const rx = (maxX - minX) / 2 + 0.35;
        const ry = (maxY - minY) / 2 + 0.35;

        if (rx <= 0 || ry <= 0) {
            return [{ x: x0, y: y0 }];
        }

        const inside = new Set();
        for (let y = minY; y <= maxY; y++) {
            for (let x = minX; x <= maxX; x++) {
                const nx = (x - cx) / rx;
                const ny = (y - cy) / ry;
                if (nx * nx + ny * ny <= 1.0) {
                    inside.add(x + "," + y);
                }
            }
        }

        inside.forEach(function (key) {
            const parts = key.split(",");
            const x = parseInt(parts[0], 10);
            const y = parseInt(parts[1], 10);
            if (filled) {
                points.push({ x: x, y: y });
            } else {
                const hasOutsideNeighbor =
                    !inside.has((x + 1) + "," + y) ||
                    !inside.has((x - 1) + "," + y) ||
                    !inside.has(x + "," + (y + 1)) ||
                    !inside.has(x + "," + (y - 1));
                if (hasOutsideNeighbor) {
                    points.push({ x: x, y: y });
                }
            }
        });

        return points;
    }

    function computeShapePoints(tool, start, end) {
        if (!start || !end) {
            return [];
        }
        const filled = shapeFilledCheckbox.checked;
        if (tool === "line") {
            return getLinePoints(start.x, start.y, end.x, end.y);
        } else if (tool === "rect") {
            return getRectPoints(start.x, start.y, end.x, end.y, filled);
        } else if (tool === "circle") {
            return getEllipsePoints(start.x, start.y, end.x, end.y, filled);
        }
        return [];
    }

    function renderCanvas() {
        const width = canvas.width;
        const height = canvas.height;
        const cellSize = width / gridSize;

        ctx.clearRect(0, 0, width, height);

        const evenBg = isLightTheme ? "#ffffff" : "#2b2f3a";
        const oddBg = isLightTheme ? "#e5e7eb" : "#22252e";

        for (let y = 0; y < gridSize; y++) {
            for (let x = 0; x < gridSize; x++) {
                const isEven = (x + y) % 2 === 0;
                ctx.fillStyle = isEven ? evenBg : oddBg;
                ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);

                if (pixels[y][x]) {
                    ctx.fillStyle = pixels[y][x];
                    ctx.fillRect(x * cellSize, y * cellSize, cellSize, cellSize);
                }
            }
        }

        // Draw active shape preview
        if (previewPoints.length > 0) {
            ctx.fillStyle = currentColor;
            previewPoints.forEach(function (pt) {
                if (pt.x >= 0 && pt.x < gridSize && pt.y >= 0 && pt.y < gridSize) {
                    ctx.fillRect(pt.x * cellSize, pt.y * cellSize, cellSize, cellSize);
                }
            });
        }

        // Draw grid lines
        if (showGrid) {
            ctx.strokeStyle = isLightTheme ? "rgba(0, 0, 0, 0.14)" : "rgba(255, 255, 255, 0.12)";
            ctx.lineWidth = 1;
            ctx.beginPath();
            for (let i = 0; i <= gridSize; i++) {
                const pos = Math.round(i * cellSize) + 0.5;
                ctx.moveTo(pos, 0);
                ctx.lineTo(pos, height);
                ctx.moveTo(0, pos);
                ctx.lineTo(width, pos);
            }
            ctx.stroke();
        }
    }

    function getCellCoordinates(event) {
        const rect = canvas.getBoundingClientRect();
        const scaleX = canvas.width / rect.width;
        const scaleY = canvas.height / rect.height;
        const canvasX = (event.clientX - rect.left) * scaleX;
        const canvasY = (event.clientY - rect.top) * scaleY;
        const cellSize = canvas.width / gridSize;

        const x = Math.max(0, Math.min(gridSize - 1, Math.floor(canvasX / cellSize)));
        const y = Math.max(0, Math.min(gridSize - 1, Math.floor(canvasY / cellSize)));
        return { x: x, y: y };
    }

    function floodFill(startX, startY, targetColor, replacementColor) {
        if (targetColor === replacementColor) {
            return;
        }
        const stack = [[startX, startY]];
        while (stack.length > 0) {
            const current = stack.pop();
            const cx = current[0];
            const cy = current[1];

            if (cx < 0 || cx >= gridSize || cy < 0 || cy >= gridSize) {
                continue;
            }
            if (pixels[cy][cx] !== targetColor) {
                continue;
            }

            pixels[cy][cx] = replacementColor;
            stack.push([cx + 1, cy]);
            stack.push([cx - 1, cy]);
            stack.push([cx, cy + 1]);
            stack.push([cx, cy - 1]);
        }
    }

    function applyToolAt(x, y, isInitialClick) {
        if (x < 0 || x >= gridSize || y < 0 || y >= gridSize) {
            return;
        }

        if (currentTool === "pencil") {
            if (pixels[y][x] !== currentColor) {
                if (!hasChangedInStroke) {
                    saveHistory();
                    hasChangedInStroke = true;
                }
                pixels[y][x] = currentColor;
                renderCanvas();
            }
        } else if (currentTool === "eraser") {
            if (pixels[y][x] !== null) {
                if (!hasChangedInStroke) {
                    saveHistory();
                    hasChangedInStroke = true;
                }
                pixels[y][x] = null;
                renderCanvas();
            }
        } else if (currentTool === "bucket" && isInitialClick) {
            const targetColor = pixels[y][x];
            if (targetColor !== currentColor) {
                saveHistory();
                floodFill(x, y, targetColor, currentColor);
                renderCanvas();
            }
        } else if (currentTool === "eyedropper" && isInitialClick) {
            const picked = pixels[y][x];
            if (picked) {
                setColor(picked);
                setTool("pencil");
            }
        }
    }

    function updateStatus(x, y, extraMsg) {
        const suffix = extraMsg ? " | " + extraMsg : "";
        statusBar.textContent = "坐标: (" + x + ", " + y + ") | 尺寸: " + gridSize + "x" + gridSize + suffix;
    }

    canvas.addEventListener("mousedown", function (e) {
        if (e.button !== 0) {
            return;
        }
        isDrawing = true;
        hasChangedInStroke = false;
        const coords = getCellCoordinates(e);

        if (isShapeTool(currentTool)) {
            shapeStart = coords;
            previewPoints = computeShapePoints(currentTool, shapeStart, coords);
            renderCanvas();
        } else {
            applyToolAt(coords.x, coords.y, true);
        }
    });

    canvas.addEventListener("mousemove", function (e) {
        const coords = getCellCoordinates(e);
        updateStatus(coords.x, coords.y);
        if (!isDrawing) {
            return;
        }
        if (isShapeTool(currentTool) && shapeStart) {
            previewPoints = computeShapePoints(currentTool, shapeStart, coords);
            renderCanvas();
        } else {
            applyToolAt(coords.x, coords.y, false);
        }
    });

    window.addEventListener("mouseup", function () {
        if (isDrawing && isShapeTool(currentTool) && previewPoints.length > 0) {
            saveHistory();
            previewPoints.forEach(function (pt) {
                if (pt.x >= 0 && pt.x < gridSize && pt.y >= 0 && pt.y < gridSize) {
                    pixels[pt.y][pt.x] = currentColor;
                }
            });
            previewPoints = [];
            shapeStart = null;
            renderCanvas();
        }
        isDrawing = false;
        hasChangedInStroke = false;
    });

    toolButtons.forEach(function (btn) {
        btn.addEventListener("click", function () {
            setTool(btn.dataset.tool);
        });
    });

    btnTheme.addEventListener("click", function () {
        isLightTheme = !isLightTheme;
        if (isLightTheme) {
            document.body.classList.add("light-theme");
            btnTheme.textContent = "切换深色主题";
        } else {
            document.body.classList.remove("light-theme");
            btnTheme.textContent = "切换浅色主题";
        }
        renderCanvas();
    });

    colorPicker.addEventListener("input", function (e) {
        setColor(e.target.value);
    });

    toggleGridCheckbox.addEventListener("change", function (e) {
        showGrid = e.target.checked;
        renderCanvas();
    });

    gridSizeSelect.addEventListener("change", function (e) {
        const newSize = parseInt(e.target.value, 10);
        saveHistory();
        const newGrid = createEmptyGrid(newSize);
        const copyLimit = Math.min(gridSize, newSize);
        for (let y = 0; y < copyLimit; y++) {
            for (let x = 0; x < copyLimit; x++) {
                newGrid[y][x] = pixels[y][x];
            }
        }
        gridSize = newSize;
        pixels = newGrid;
        renderCanvas();
        updateStatus(0, 0, "画布尺寸已更新");
    });

    btnUndo.addEventListener("click", function () {
        if (undoStack.length === 0) {
            return;
        }
        redoStack.push(cloneGrid(pixels));
        pixels = undoStack.pop();
        gridSize = pixels.length;
        gridSizeSelect.value = String(gridSize);
        renderCanvas();
        updateStatus(0, 0, "已撤销");
    });

    btnRedo.addEventListener("click", function () {
        if (redoStack.length === 0) {
            return;
        }
        undoStack.push(cloneGrid(pixels));
        pixels = redoStack.pop();
        gridSize = pixels.length;
        gridSizeSelect.value = String(gridSize);
        renderCanvas();
        updateStatus(0, 0, "已重做");
    });

    btnClear.addEventListener("click", function () {
        saveHistory();
        pixels = createEmptyGrid(gridSize);
        renderCanvas();
        updateStatus(0, 0, "画布已清空");
    });

    // Export PNG image
    btnExportPng.addEventListener("click", function () {
        const scale = parseInt(exportScaleSelect.value, 10);
        const exportCanvas = document.createElement("canvas");
        exportCanvas.width = gridSize * scale;
        exportCanvas.height = gridSize * scale;
        const exportCtx = exportCanvas.getContext("2d");

        for (let y = 0; y < gridSize; y++) {
            for (let x = 0; x < gridSize; x++) {
                if (pixels[y][x]) {
                    exportCtx.fillStyle = pixels[y][x];
                    exportCtx.fillRect(x * scale, y * scale, scale, scale);
                }
            }
        }

        const link = document.createElement("a");
        link.download = "pixel-art-" + gridSize + "x" + gridSize + ".png";
        link.href = exportCanvas.toDataURL("image/png");
        link.click();
        updateStatus(0, 0, "已导出图片");
    });

    // Import image and pixelate onto grid
    inputImportImage.addEventListener("change", function (e) {
        const file = e.target.files[0];
        if (!file) {
            return;
        }
        const reader = new FileReader();
        reader.onload = function (event) {
            const img = new Image();
            img.onload = function () {
                saveHistory();
                const offCanvas = document.createElement("canvas");
                offCanvas.width = gridSize;
                offCanvas.height = gridSize;
                const offCtx = offCanvas.getContext("2d");
                offCtx.imageSmoothingEnabled = false;
                offCtx.drawImage(img, 0, 0, gridSize, gridSize);

                const imgData = offCtx.getImageData(0, 0, gridSize, gridSize).data;
                const newGrid = createEmptyGrid(gridSize);

                for (let y = 0; y < gridSize; y++) {
                    for (let x = 0; x < gridSize; x++) {
                        const idx = (y * gridSize + x) * 4;
                        const r = imgData[idx];
                        const g = imgData[idx + 1];
                        const b = imgData[idx + 2];
                        const a = imgData[idx + 3];

                        if (a >= 128) {
                            newGrid[y][x] = rgbToHex(r, g, b);
                        } else {
                            newGrid[y][x] = null;
                        }
                    }
                }
                pixels = newGrid;
                renderCanvas();
                updateStatus(0, 0, "图片已导入");
                inputImportImage.value = "";
            };
            img.onerror = function () {
                alert("无法加载该图片文件");
                inputImportImage.value = "";
            };
            img.src = event.target.result;
        };
        reader.readAsDataURL(file);
    });

    function rgbToHex(r, g, b) {
        const toHex = function (n) {
            const hex = n.toString(16);
            return hex.length === 1 ? "0" + hex : hex;
        };
        return "#" + toHex(r) + toHex(g) + toHex(b);
    }

    // Keyboard shortcuts
    window.addEventListener("keydown", function (e) {
        if (e.target.tagName === "INPUT" || e.target.tagName === "SELECT") {
            return;
        }
        const key = e.key.toLowerCase();
        if (key === "p") {
            setTool("pencil");
        } else if (key === "e") {
            setTool("eraser");
        } else if (key === "g") {
            setTool("bucket");
        } else if (key === "i") {
            setTool("eyedropper");
        } else if (key === "l") {
            setTool("line");
        } else if (key === "r") {
            setTool("rect");
        } else if (key === "c") {
            setTool("circle");
        } else if ((e.ctrlKey || e.metaKey) && key === "z") {
            e.preventDefault();
            if (e.shiftKey) {
                btnRedo.click();
            } else {
                btnUndo.click();
            }
        }
    });

    initPalette();
    renderCanvas();
});

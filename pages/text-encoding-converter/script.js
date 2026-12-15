/**
 * 智能文本编码识别与批量无损转换工具核心逻辑
 * 特点：
 * 1. 支持多文件批量导入、独立源编码检测、逐个点击预览与手动纠偏
 * 2. 动态构建 Unicode -> GBK / Big5 反向索引表，突破浏览器 TextEncoder 仅支持 UTF-8 的限制
 * 3. 内置零依赖纯 JS 标准 ZIP 归档生成器（含 CRC32 校验），支持多文件一键打包下载
 */

(function () {
    // DOM 元素引用
    const dropZone = document.getElementById('dropZone');
    const fileInput = document.getElementById('fileInput');
    const workspace = document.getElementById('workspace');
    const addMoreBtn = document.getElementById('addMoreBtn');
    const clearAllBtn = document.getElementById('clearAllBtn');

    const fileCountBadge = document.getElementById('fileCountBadge');
    const fileListBody = document.getElementById('fileListBody');

    const detectConfidenceEl = document.getElementById('detectConfidence');
    const sourceEncodingSelect = document.getElementById('sourceEncoding');
    const targetEncodingSelect = document.getElementById('targetEncoding');
    const targetLineEndingSelect = document.getElementById('targetLineEnding');

    const currentPreviewNameEl = document.getElementById('currentPreviewName');
    const previewTextEl = document.getElementById('previewText');
    const garbledWarningEl = document.getElementById('garbledWarning');
    const textStatsEl = document.getElementById('textStats');

    const copyBtn = document.getElementById('copyBtn');
    const exportSingleBtn = document.getElementById('exportSingleBtn');
    const exportBatchBtn = document.getElementById('exportBatchBtn');
    const toastEl = document.getElementById('toast');

    // 状态存储：多文件队列
    // 每项结构: { id, name, size, rawBuffer, sourceEncoding, detectReason, isManual, decodedText, hasGarbled, lineEnding }
    let fileItems = [];
    let activeFileId = null;

    // 反向编码表缓存 (用于将 UTF-8 文本编码回 GBK / Big5)
    const reverseTableCache = {};

    // 初始化事件绑定
    function init() {
        dropZone.addEventListener('click', () => fileInput.click());
        addMoreBtn.addEventListener('click', () => fileInput.click());

        // 支持全页面拖拽添加文件
        document.addEventListener('dragover', (e) => {
            e.preventDefault();
            dropZone.classList.add('drag-over');
        });

        document.addEventListener('dragleave', (e) => {
            if (e.relatedTarget === null) {
                dropZone.classList.remove('drag-over');
            }
        });

        document.addEventListener('drop', (e) => {
            e.preventDefault();
            dropZone.classList.remove('drag-over');
            if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                handleFiles(e.dataTransfer.files);
            }
        });

        fileInput.addEventListener('change', (e) => {
            if (e.target.files && e.target.files.length > 0) {
                handleFiles(e.target.files);
                fileInput.value = '';
            }
        });

        clearAllBtn.addEventListener('click', () => {
            fileItems = [];
            activeFileId = null;
            workspace.classList.add('hidden');
            dropZone.classList.remove('hidden');
            showToast('已清空所有文件');
        });

        sourceEncodingSelect.addEventListener('change', () => {
            const item = getActiveItem();
            if (!item) return;

            item.sourceEncoding = sourceEncodingSelect.value;
            item.detectReason = '手动指定';
            item.isManual = true;

            decodeFileItem(item);
            renderFileList();
            renderActivePreview();
        });

        copyBtn.addEventListener('click', copyDecodedText);
        exportSingleBtn.addEventListener('click', exportSingleFile);
        exportBatchBtn.addEventListener('click', exportBatchZip);
    }

    function getActiveItem() {
        return fileItems.find(item => item.id === activeFileId) || null;
    }

    // 批量读取并处理上传的文件
    async function handleFiles(fileList) {
        const files = Array.from(fileList);
        if (files.length === 0) return;

        let firstNewId = null;

        for (const file of files) {
            try {
                const buffer = await readFileAsArrayBuffer(file);
                const rawBuffer = new Uint8Array(buffer);
                const detection = detectEncoding(rawBuffer);

                const id = 'file_' + Date.now() + '_' + Math.random().toString(36).slice(2, 8);
                const item = {
                    id,
                    name: file.name,
                    size: file.size,
                    rawBuffer,
                    sourceEncoding: detection.encoding,
                    detectReason: detection.reason,
                    isManual: false,
                    decodedText: '',
                    hasGarbled: false,
                    lineEnding: '-'
                };

                decodeFileItem(item);
                fileItems.push(item);

                if (!firstNewId) {
                    firstNewId = id;
                }
            } catch (err) {
                showToast(`读取文件 ${file.name} 失败`);
            }
        }

        if (fileItems.length > 0) {
            dropZone.classList.add('hidden');
            workspace.classList.remove('hidden');

            if (!activeFileId || !getActiveItem()) {
                activeFileId = firstNewId || fileItems[0].id;
            } else if (firstNewId) {
                activeFileId = firstNewId;
            }

            renderFileList();
            renderActivePreview();
            showToast(`成功加载 ${files.length} 个文件`);
        }
    }

    function readFileAsArrayBuffer(file) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = () => reject(new Error('File read error'));
            reader.readAsArrayBuffer(file);
        });
    }

    // 对单个文件对象执行解码与状态分析
    function decodeFileItem(item) {
        let dataToDecode = item.rawBuffer;
        let decoderLabel = item.sourceEncoding;

        if (decoderLabel === 'UTF-8-BOM') {
            decoderLabel = 'utf-8';
            if (dataToDecode.length >= 3 && dataToDecode[0] === 0xEF && dataToDecode[1] === 0xBB && dataToDecode[2] === 0xBF) {
                dataToDecode = dataToDecode.subarray(3);
            }
        } else if (decoderLabel === 'UTF-16LE') {
            if (dataToDecode.length >= 2 && dataToDecode[0] === 0xFF && dataToDecode[1] === 0xFE) {
                dataToDecode = dataToDecode.subarray(2);
            }
        } else if (decoderLabel === 'UTF-16BE') {
            if (dataToDecode.length >= 2 && dataToDecode[0] === 0xFE && dataToDecode[1] === 0xFF) {
                dataToDecode = dataToDecode.subarray(2);
            }
        }

        try {
            const decoder = new TextDecoder(decoderLabel, { fatal: false });
            item.decodedText = decoder.decode(dataToDecode);
        } catch (err) {
            item.decodedText = '';
            showToast('当前浏览器不支持解码格式：' + decoderLabel);
        }

        item.hasGarbled = item.decodedText.includes('\uFFFD');

        const hasCRLF = /\r\n/.test(item.decodedText);
        const hasLFOnly = /(^|[^\r])\n/.test(item.decodedText);
        if (hasCRLF && hasLFOnly) {
            item.lineEnding = '混合';
        } else if (hasCRLF) {
            item.lineEnding = 'CRLF';
        } else if (hasLFOnly) {
            item.lineEnding = 'LF';
        } else {
            item.lineEnding = '无换行';
        }
    }

    // 渲染多文件列表表格
    function renderFileList() {
        fileCountBadge.textContent = `已加载 ${fileItems.length} 个文件`;
        fileListBody.innerHTML = '';

        fileItems.forEach((item) => {
            const tr = document.createElement('tr');
            if (item.id === activeFileId) {
                tr.classList.add('active-row');
            }

            const statusHtml = item.hasGarbled
                ? `<span class="status-warn">⚠️ 含乱码符</span>`
                : `<span class="status-ok">✔ 正常</span>`;

            tr.innerHTML = `
                <td class="file-name-cell" title="${escapeHtml(item.name)}">${escapeHtml(item.name)}</td>
                <td>${formatBytes(item.size)}</td>
                <td>${escapeHtml(item.sourceEncoding)}</td>
                <td>${item.lineEnding}</td>
                <td>${statusHtml}</td>
                <td class="text-right">
                    <button type="button" class="btn-remove" data-id="${item.id}" title="移除此文件">移除</button>
                </td>
            `;

            // 点击行切换当前预览文件
            tr.addEventListener('click', (e) => {
                if (e.target.classList.contains('btn-remove')) return;
                activeFileId = item.id;
                renderFileList();
                renderActivePreview();
            });

            // 点击移除按钮
            const removeBtn = tr.querySelector('.btn-remove');
            removeBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                removeFileItem(item.id);
            });

            fileListBody.appendChild(tr);
        });
    }

    function removeFileItem(id) {
        const index = fileItems.findIndex(item => item.id === id);
        if (index === -1) return;

        fileItems.splice(index, 1);

        if (fileItems.length === 0) {
            activeFileId = null;
            workspace.classList.add('hidden');
            dropZone.classList.remove('hidden');
            return;
        }

        if (activeFileId === id) {
            const nextIndex = Math.min(index, fileItems.length - 1);
            activeFileId = fileItems[nextIndex].id;
        }

        renderFileList();
        renderActivePreview();
    }

    // 渲染当前选中文件的预览与控件状态
    function renderActivePreview() {
        const item = getActiveItem();
        if (!item) return;

        currentPreviewNameEl.textContent = item.name;
        sourceEncodingSelect.value = item.sourceEncoding;
        detectConfidenceEl.textContent = item.detectReason;

        if (item.isManual) {
            detectConfidenceEl.style.backgroundColor = '#e0e7ff';
            detectConfidenceEl.style.color = '#3730a3';
        } else {
            detectConfidenceEl.style.backgroundColor = '#dcfce7';
            detectConfidenceEl.style.color = '#16a34a';
        }

        previewTextEl.value = item.decodedText;
        garbledWarningEl.classList.toggle('hidden', !item.hasGarbled);

        const charCount = item.decodedText.length;
        const lines = item.decodedText.split(/\r\n|\r|\n/);
        const lineCount = item.decodedText.length === 0 ? 0 : lines.length;
        textStatsEl.textContent = `字符数: ${charCount.toLocaleString()} | 行数: ${lineCount.toLocaleString()}`;
    }

    /**
     * 核心编码检测算法
     */
    function detectEncoding(bytes) {
        if (bytes.length === 0) {
            return { encoding: 'UTF-8', reason: '空文件默认' };
        }

        // 1. BOM 检测
        if (bytes.length >= 3 && bytes[0] === 0xEF && bytes[1] === 0xBB && bytes[2] === 0xBF) {
            return { encoding: 'UTF-8-BOM', reason: 'BOM 精确匹配' };
        }
        if (bytes.length >= 2 && bytes[0] === 0xFF && bytes[1] === 0xFE) {
            return { encoding: 'UTF-16LE', reason: 'UTF-16LE BOM' };
        }
        if (bytes.length >= 2 && bytes[0] === 0xFE && bytes[1] === 0xFF) {
            return { encoding: 'UTF-16BE', reason: 'UTF-16BE BOM' };
        }

        // 2. 抽样检测 (最多取前 64KB)
        const sample = bytes.subarray(0, Math.min(bytes.length, 65536));

        let isAscii = true;
        for (let i = 0; i < sample.length; i++) {
            if (sample[i] > 0x7F) {
                isAscii = false;
                break;
            }
        }
        if (isAscii) {
            return { encoding: 'UTF-8', reason: '纯 ASCII' };
        }

        // 3. 严格 UTF-8 验证
        let validLen = sample.length;
        if (sample.length === 65536) {
            while (validLen > 0 && (sample[validLen - 1] & 0xC0) === 0x80) {
                validLen--;
            }
            if (validLen > 0 && sample[validLen - 1] >= 0xC0) {
                validLen--;
            }
        }
        try {
            const utf8Decoder = new TextDecoder('utf-8', { fatal: true });
            utf8Decoder.decode(sample.subarray(0, validLen));
            return { encoding: 'UTF-8', reason: 'UTF-8 验证通过' };
        } catch (e) {
            // 进入本地编码评分
        }

        // 4. 候选双字节编码评分
        const candidates = ['GB18030', 'Big5', 'Shift_JIS', 'EUC-KR', 'Windows-1252'];
        let bestEncoding = 'GB18030';
        let bestScore = -Infinity;

        for (const enc of candidates) {
            const score = scoreCandidateEncoding(sample, enc);
            if (score > bestScore) {
                bestScore = score;
                bestEncoding = enc;
            }
        }

        return { encoding: bestEncoding, reason: '智能特征推断' };
    }

    function scoreCandidateEncoding(sample, encoding) {
        try {
            const decoder = new TextDecoder(encoding, { fatal: false });
            const text = decoder.decode(sample);
            let score = 0;
            let replacementCount = 0;
            let cjkCount = 0;

            for (let i = 0; i < text.length; i++) {
                const code = text.charCodeAt(i);
                if (code === 0xFFFD) {
                    replacementCount++;
                    score -= 10;
                } else if (code >= 0x4E00 && code <= 0x9FFF) {
                    cjkCount++;
                    score += 2;
                } else if ((code >= 0x3040 && code <= 0x30FF) && encoding === 'Shift_JIS') {
                    score += 3;
                } else if ((code >= 0xAC00 && code <= 0xD7AF) && encoding === 'EUC-KR') {
                    score += 3;
                } else if (code < 0x20 && code !== 0x09 && code !== 0x0A && code !== 0x0D) {
                    score -= 5;
                }
            }

            if (encoding === 'GB18030' && cjkCount > 0 && replacementCount === 0) {
                score += 1;
            }
            if (encoding === 'Windows-1252') {
                score -= 1;
            }

            return score;
        } catch (e) {
            return -Infinity;
        }
    }

    /**
     * 动态构建 Unicode -> 双字节编码 (GBK / Big5) 映射表
     */
    function getReverseEncodingMap(encodingName) {
        if (reverseTableCache[encodingName]) {
            return reverseTableCache[encodingName];
        }

        const decoder = new TextDecoder(encodingName);
        const map = new Map();
        const pair = new Uint8Array(2);

        if (encodingName === 'GBK') {
            for (let b1 = 0x81; b1 <= 0xFE; b1++) {
                pair[0] = b1;
                for (let b2 = 0x40; b2 <= 0xFE; b2++) {
                    if (b2 === 0x7F) continue;
                    pair[1] = b2;
                    const ch = decoder.decode(pair);
                    if (ch.length === 1 && ch !== '\uFFFD' && !map.has(ch)) {
                        map.set(ch, [b1, b2]);
                    }
                }
            }
        } else if (encodingName === 'Big5') {
            for (let b1 = 0x81; b1 <= 0xFE; b1++) {
                pair[0] = b1;
                for (let b2 = 0x40; b2 <= 0xFE; b2++) {
                    if (b2 > 0x7E && b2 < 0xA1) continue;
                    pair[1] = b2;
                    const ch = decoder.decode(pair);
                    if (ch.length === 1 && ch !== '\uFFFD' && !map.has(ch)) {
                        map.set(ch, [b1, b2]);
                    }
                }
            }
        }

        reverseTableCache[encodingName] = map;
        return map;
    }

    // 将单个文件转换为目标编码字节数组
    function convertItemToOutputBytes(item, targetEncoding, lineEndingMode) {
        let outputText = item.decodedText;

        if (lineEndingMode === 'LF') {
            outputText = outputText.replace(/\r\n|\r/g, '\n');
        } else if (lineEndingMode === 'CRLF') {
            outputText = outputText.replace(/\r\n|\r|\n/g, '\r\n');
        }

        if (targetEncoding === 'UTF-8') {
            return { bytes: new TextEncoder().encode(outputText), unmappedCount: 0 };
        }

        if (targetEncoding === 'UTF-8-BOM') {
            const contentBytes = new TextEncoder().encode(outputText);
            const result = new Uint8Array(3 + contentBytes.length);
            result.set([0xEF, 0xBB, 0xBF], 0);
            result.set(contentBytes, 3);
            return { bytes: result, unmappedCount: 0 };
        }

        if (targetEncoding === 'UTF-16LE' || targetEncoding === 'UTF-16BE') {
            const isLE = targetEncoding === 'UTF-16LE';
            const buffer = new ArrayBuffer(2 + outputText.length * 2);
            const view = new DataView(buffer);
            view.setUint8(0, isLE ? 0xFF : 0xFE);
            view.setUint8(1, isLE ? 0xFE : 0xFF);
            for (let i = 0; i < outputText.length; i++) {
                view.setUint16(2 + i * 2, outputText.charCodeAt(i), isLE);
            }
            return { bytes: new Uint8Array(buffer), unmappedCount: 0 };
        }

        if (targetEncoding === 'GBK' || targetEncoding === 'Big5') {
            const reverseMap = getReverseEncodingMap(targetEncoding);
            const byteList = [];
            let unmappedCount = 0;

            for (const char of outputText) {
                const code = char.codePointAt(0);
                if (code <= 0x7F) {
                    byteList.push(code);
                } else {
                    const mappedBytes = reverseMap.get(char);
                    if (mappedBytes) {
                        byteList.push(mappedBytes[0], mappedBytes[1]);
                    } else {
                        byteList.push(0x3F);
                        unmappedCount++;
                    }
                }
            }
            return { bytes: new Uint8Array(byteList), unmappedCount };
        }

        return { bytes: new TextEncoder().encode(outputText), unmappedCount: 0 };
    }

    // 导出当前选中的单个文件
    function exportSingleFile() {
        const item = getActiveItem();
        if (!item) return;

        const targetEncoding = targetEncodingSelect.value;
        const lineEndingMode = targetLineEndingSelect.value;
        const { bytes, unmappedCount } = convertItemToOutputBytes(item, targetEncoding, lineEndingMode);

        const dotIndex = item.name.lastIndexOf('.');
        const baseName = dotIndex !== -1 ? item.name.slice(0, dotIndex) : item.name;
        const ext = dotIndex !== -1 ? item.name.slice(dotIndex) : '.txt';
        const downloadName = `${baseName}_${targetEncoding}${ext}`;

        triggerDownload(new Blob([bytes], { type: 'application/octet-stream' }), downloadName);

        if (unmappedCount > 0) {
            showToast(`已导出 ${downloadName}（注意：${unmappedCount} 个生僻字已替换为 "?"）`);
        } else {
            showToast(`已成功导出：${downloadName}`);
        }
    }

    // 批量转换所有文件并打包为 ZIP 下载
    function exportBatchZip() {
        if (fileItems.length === 0) return;

        const targetEncoding = targetEncodingSelect.value;
        const lineEndingMode = targetLineEndingSelect.value;
        const zipEntries = [];
        const usedNames = new Set();
        let totalUnmapped = 0;

        for (const item of fileItems) {
            const { bytes, unmappedCount } = convertItemToOutputBytes(item, targetEncoding, lineEndingMode);
            totalUnmapped += unmappedCount;

            // 处理同名文件冲突（如不同目录拖入同名文件）
            let entryName = item.name;
            if (usedNames.has(entryName)) {
                const dotIndex = entryName.lastIndexOf('.');
                const baseName = dotIndex !== -1 ? entryName.slice(0, dotIndex) : entryName;
                const ext = dotIndex !== -1 ? entryName.slice(dotIndex) : '';
                let counter = 1;
                while (usedNames.has(`${baseName}_${counter}${ext}`)) {
                    counter++;
                }
                entryName = `${baseName}_${counter}${ext}`;
            }
            usedNames.add(entryName);

            zipEntries.push({
                name: entryName,
                data: bytes
            });
        }

        const zipBlob = buildZipBlob(zipEntries);
        const zipFileName = `converted_${targetEncoding}_${fileItems.length}files.zip`;
        triggerDownload(zipBlob, zipFileName);

        if (totalUnmapped > 0) {
            showToast(`已打包导出 ${fileItems.length} 个文件（共 ${totalUnmapped} 个超范围字符已替换为 "?"）`);
        } else {
            showToast(`已成功打包导出 ${fileItems.length} 个文件至 ${zipFileName}`);
        }
    }

    /**
     * 零依赖纯前端标准 ZIP 文件构建器 (Store 无压缩模式，兼容所有解压软件与 UTF-8 文件名)
     */
    function buildZipBlob(entries) {
        const encoder = new TextEncoder();
        const localFileParts = [];
        const centralDirParts = [];
        let offset = 0;

        // 预计算 CRC32 查找表
        const crcTable = new Uint32Array(256);
        for (let i = 0; i < 256; i++) {
            let c = i;
            for (let k = 0; k < 8; k++) {
                c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
            }
            crcTable[i] = c;
        }

        function computeCrc32(uint8Arr) {
            let crc = 0xFFFFFFFF;
            for (let i = 0; i < uint8Arr.length; i++) {
                crc = crcTable[(crc ^ uint8Arr[i]) & 0xFF] ^ (crc >>> 8);
            }
            return (crc ^ 0xFFFFFFFF) >>> 0;
        }

        // 获取 DOS 格式日期时间
        const now = new Date();
        const dosTime = ((now.getHours() & 0x1F) << 11) |
                        ((now.getMinutes() & 0x3F) << 5) |
                        ((Math.floor(now.getSeconds() / 2)) & 0x1F);
        const dosDate = (((now.getFullYear() - 1980) & 0x7F) << 9) |
                        (((now.getMonth() + 1) & 0x0F) << 5) |
                        (now.getDate() & 0x1F);

        for (const entry of entries) {
            const nameBytes = encoder.encode(entry.name);
            const dataBytes = entry.data;
            const crc = computeCrc32(dataBytes);
            const size = dataBytes.length;

            // 1. Local File Header (30 bytes + nameBytes)
            const localHeader = new ArrayBuffer(30 + nameBytes.length);
            const lv = new DataView(localHeader);
            lv.setUint32(0, 0x04034b50, true); // Local file header signature
            lv.setUint16(4, 20, true);         // Version needed to extract
            lv.setUint16(6, 0x0800, true);     // General purpose bit flag (Bit 11: UTF-8 filename)
            lv.setUint16(8, 0, true);          // Compression method (0 = Store)
            lv.setUint16(10, dosTime, true);
            lv.setUint16(12, dosDate, true);
            lv.setUint32(14, crc, true);
            lv.setUint32(18, size, true);      // Compressed size
            lv.setUint32(22, size, true);      // Uncompressed size
            lv.setUint16(26, nameBytes.length, true);
            lv.setUint16(28, 0, true);         // Extra field length
            new Uint8Array(localHeader, 30).set(nameBytes);

            localFileParts.push(localHeader, dataBytes);

            // 2. Central Directory Header (46 bytes + nameBytes)
            const centralHeader = new ArrayBuffer(46 + nameBytes.length);
            const cv = new DataView(centralHeader);
            cv.setUint32(0, 0x02014b50, true); // Central directory signature
            cv.setUint16(4, 20, true);         // Version made by
            cv.setUint16(6, 20, true);         // Version needed to extract
            cv.setUint16(8, 0x0800, true);     // UTF-8 filename flag
            cv.setUint16(10, 0, true);         // Compression method
            cv.setUint16(12, dosTime, true);
            cv.setUint16(14, dosDate, true);
            cv.setUint32(16, crc, true);
            cv.setUint32(20, size, true);
            cv.setUint32(24, size, true);
            cv.setUint16(28, nameBytes.length, true);
            cv.setUint16(30, 0, true);         // Extra field length
            cv.setUint16(32, 0, true);         // File comment length
            cv.setUint16(34, 0, true);         // Disk number start
            cv.setUint16(36, 0, true);         // Internal file attributes
            cv.setUint32(38, 0, true);         // External file attributes
            cv.setUint32(42, offset, true);    // Relative offset of local header
            new Uint8Array(centralHeader, 46).set(nameBytes);

            centralDirParts.push(centralHeader);
            offset += localHeader.byteLength + size;
        }

        const centralDirSize = centralDirParts.reduce((acc, part) => acc + part.byteLength, 0);

        // 3. End of Central Directory Record (22 bytes)
        const eocd = new ArrayBuffer(22);
        const ev = new DataView(eocd);
        ev.setUint32(0, 0x06054b50, true);
        ev.setUint16(4, 0, true);
        ev.setUint16(6, 0, true);
        ev.setUint16(8, entries.length, true);
        ev.setUint16(10, entries.length, true);
        ev.setUint32(12, centralDirSize, true);
        ev.setUint32(16, offset, true);
        ev.setUint16(20, 0, true);

        return new Blob([...localFileParts, ...centralDirParts, eocd], { type: 'application/zip' });
    }

    function triggerDownload(blob, filename) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
    }

    // 复制当前选中文本到剪贴板
    async function copyDecodedText() {
        const item = getActiveItem();
        if (!item || !item.decodedText) return;
        try {
            await navigator.clipboard.writeText(item.decodedText);
            showToast('已复制当前解码后的文本内容');
        } catch (err) {
            previewTextEl.select();
            document.execCommand('copy');
            showToast('已复制当前解码后的文本内容');
        }
    }

    function escapeHtml(str) {
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function formatBytes(bytes) {
        if (bytes === 0) return '0 B';
        const k = 1024;
        const sizes = ['B', 'KB', 'MB', 'GB'];
        const i = Math.floor(Math.log(bytes) / Math.log(k));
        return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
    }

    let toastTimer = null;
    function showToast(message) {
        toastEl.textContent = message;
        toastEl.classList.remove('hidden');
        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toastEl.classList.add('hidden');
        }, 3200);
    }

    init();
})();

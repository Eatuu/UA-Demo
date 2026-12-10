(() => {
    "use strict";

    const STORAGE_KEY = "local_2fa_accounts_v1";
    const BASE32_ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

    // DOM 引用
    const tokenListEl = document.getElementById("token-list");
    const emptyStateEl = document.getElementById("empty-state");
    const addPanelEl = document.getElementById("add-panel");
    const addFormEl = document.getElementById("add-form");
    const statusBannerEl = document.getElementById("status-banner");
    const fileImportEl = document.getElementById("file-import");

    let accounts = [];
    let bannerTimer = null;

    // 提示消息（使用 textContent 防止任何注入或转义问题）
    function showBanner(message, type = "success") {
        if (bannerTimer) {
            clearTimeout(bannerTimer);
        }
        statusBannerEl.textContent = message;
        statusBannerEl.className = `banner ${type}`;
        bannerTimer = setTimeout(() => {
            statusBannerEl.classList.add("hidden");
        }, 4000);
    }

    // 生成唯一 ID
    function generateId() {
        if (window.crypto && typeof window.crypto.randomUUID === "function") {
            return window.crypto.randomUUID();
        }
        return "id_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 9);
    }

    // 规范化并校验 Base32 密钥
    function normalizeSecret(raw) {
        if (typeof raw !== "string") return null;
        // 去除空格、连字符并转为大写，移除末尾填充 '='
        const cleaned = raw.replace(/[\s-]+/g, "").toUpperCase().replace(/=+$/, "");
        if (cleaned.length < 8) return null;
        for (let i = 0; i < cleaned.length; i++) {
            if (BASE32_ALPHABET.indexOf(cleaned[i]) === -1) {
                return null;
            }
        }
        return cleaned;
    }

    // Base32 解码为 Uint8Array
    function base32ToBytes(base32) {
        let bits = 0;
        let value = 0;
        const output = [];

        for (let i = 0; i < base32.length; i++) {
            const idx = BASE32_ALPHABET.indexOf(base32[i]);
            if (idx === -1) {
                throw new Error("无效的 Base32 字符");
            }
            value = (value << 5) | idx;
            bits += 5;

            if (bits >= 8) {
                output.push((value >>> (bits - 8)) & 0xff);
                bits -= 8;
            }
        }
        return new Uint8Array(output);
    }

    // 基于 Web Crypto API 计算标准 TOTP (RFC 6238 / HMAC-SHA1)
    async function generateTOTP(secret, digits = 6, period = 30) {
        const keyBytes = base32ToBytes(secret);
        const epoch = Math.floor(Date.now() / 1000);
        const counter = Math.floor(epoch / period);

        // 8 字节大端序计数器
        const counterBuffer = new ArrayBuffer(8);
        const counterView = new DataView(counterBuffer);
        const high = Math.floor(counter / 0x100000000);
        const low = counter >>> 0;
        counterView.setUint32(0, high, false);
        counterView.setUint32(4, low, false);

        const cryptoKey = await window.crypto.subtle.importKey(
            "raw",
            keyBytes,
            { name: "HMAC", hash: { name: "SHA-1" } },
            false,
            ["sign"]
        );

        const signature = await window.crypto.subtle.sign("HMAC", cryptoKey, counterBuffer);
        const hmac = new Uint8Array(signature);

        // 动态截断 (Dynamic Truncation)
        const offset = hmac[hmac.length - 1] & 0x0f;
        const binary =
            ((hmac[offset] & 0x7f) << 24) |
            ((hmac[offset + 1] & 0xff) << 16) |
            ((hmac[offset + 2] & 0xff) << 8) |
            (hmac[offset + 3] & 0xff);

        const mod = Math.pow(10, digits);
        const otp = (binary % mod).toString().padStart(digits, "0");
        return otp;
    }

    // 格式化验证码（如 123456 -> 123 456）
    function formatCode(code) {
        if (code.length === 6) {
            return code.slice(0, 3) + " " + code.slice(3);
        }
        if (code.length === 8) {
            return code.slice(0, 4) + " " + code.slice(4);
        }
        return code;
    }

    // 存储读写
    function loadAccounts() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (!raw) {
                accounts = [];
                return;
            }
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
                accounts = parsed;
            } else {
                accounts = [];
            }
        } catch (err) {
            console.error("读取本地数据失败:", err);
            accounts = [];
            showBanner("读取本地存储失败，数据可能已损坏。", "error");
        }
    }

    function saveAccounts() {
        try {
            localStorage.setItem(STORAGE_KEY, JSON.stringify(accounts));
        } catch (err) {
            console.error("保存本地数据失败:", err);
            showBanner("保存失败：浏览器存储空间不足或被禁用。", "error");
        }
    }

    // 安全渲染列表（全部使用 DOM API 与 textContent，彻底杜绝 innerHTML 带来的 XSS 与特殊字符转义错误）
    function renderList() {
        tokenListEl.replaceChildren();

        if (accounts.length === 0) {
            emptyStateEl.classList.remove("hidden");
            return;
        }
        emptyStateEl.classList.add("hidden");

        const fragment = document.createDocumentFragment();

        accounts.forEach((item) => {
            const card = document.createElement("article");
            card.className = "token-card";
            card.dataset.id = item.id;

            // 头部信息
            const header = document.createElement("div");
            header.className = "token-header";

            const meta = document.createElement("div");
            meta.className = "token-meta";

            const issuerEl = document.createElement("div");
            issuerEl.className = "token-issuer";
            issuerEl.textContent = item.issuer || "未命名服务";
            issuerEl.title = item.issuer || "未命名服务";

            const accountEl = document.createElement("div");
            accountEl.className = "token-account";
            accountEl.textContent = item.account;
            accountEl.title = item.account;

            meta.appendChild(issuerEl);
            meta.appendChild(accountEl);

            const deleteBtn = document.createElement("button");
            deleteBtn.type = "button";
            deleteBtn.className = "btn-delete";
            deleteBtn.textContent = "删除";
            deleteBtn.title = "删除此验证项";
            deleteBtn.addEventListener("click", () => handleDelete(item.id));

            header.appendChild(meta);
            header.appendChild(deleteBtn);

            // 验证码主体
            const body = document.createElement("div");
            body.className = "token-body";

            const codeEl = document.createElement("div");
            codeEl.className = "token-code";
            codeEl.textContent = "--- ---";
            codeEl.title = "点击复制验证码";

            const copyBtn = document.createElement("button");
            copyBtn.type = "button";
            copyBtn.className = "btn-copy";
            copyBtn.textContent = "复制";

            const triggerCopy = () => {
                const rawCode = card.dataset.currentCode;
                if (!rawCode) return;
                copyToClipboard(rawCode, copyBtn);
            };

            codeEl.addEventListener("click", triggerCopy);
            copyBtn.addEventListener("click", triggerCopy);

            body.appendChild(codeEl);
            body.appendChild(copyBtn);

            // 倒计时进度条
            const track = document.createElement("div");
            track.className = "progress-track";

            const bar = document.createElement("div");
            bar.className = "progress-bar";
            bar.style.width = "100%";

            track.appendChild(bar);

            card.appendChild(header);
            card.appendChild(body);
            card.appendChild(track);

            fragment.appendChild(card);
        });

        tokenListEl.appendChild(fragment);
        updateCodes();
    }

    // 刷新所有验证码与进度条
    async function updateCodes() {
        const nowSec = Date.now() / 1000;
        const cards = tokenListEl.querySelectorAll(".token-card");

        for (const card of cards) {
            const id = card.dataset.id;
            const item = accounts.find((acc) => acc.id === id);
            if (!item) continue;

            const period = Number(item.period) || 30;
            const digits = Number(item.digits) || 6;
            const elapsed = nowSec % period;
            const remaining = period - elapsed;
            const percent = Math.max(0, Math.min(100, (remaining / period) * 100));
            const isExpiring = remaining <= 5;

            const codeEl = card.querySelector(".token-code");
            const barEl = card.querySelector(".progress-bar");

            barEl.style.width = `${percent.toFixed(2)}%`;
            barEl.classList.toggle("expiring", isExpiring);
            codeEl.classList.toggle("expiring", isExpiring);

            const currentSlot = Math.floor(nowSec / period);
            if (card.dataset.slot !== String(currentSlot)) {
                try {
                    const code = await generateTOTP(item.secret, digits, period);
                    card.dataset.currentCode = code;
                    card.dataset.slot = String(currentSlot);
                    codeEl.textContent = formatCode(code);
                } catch (err) {
                    console.error("生成 TOTP 失败:", err);
                    codeEl.textContent = "密钥错误";
                }
            }
        }
    }

    // 复制到剪贴板（兼容 file:// 本地协议与 http/https）
    async function copyToClipboard(text, btnEl) {
        try {
            if (navigator.clipboard && window.isSecureContext) {
                await navigator.clipboard.writeText(text);
            } else {
                const textarea = document.createElement("textarea");
                textarea.value = text;
                textarea.style.position = "fixed";
                textarea.style.opacity = "0";
                document.body.appendChild(textarea);
                textarea.select();
                document.execCommand("copy");
                document.body.removeChild(textarea);
            }
            const originalText = btnEl.textContent;
            btnEl.textContent = "已复制";
            setTimeout(() => {
                btnEl.textContent = originalText;
            }, 1200);
        } catch (err) {
            showBanner("复制失败，请手动选中验证码复制。", "error");
        }
    }

    // 添加账号
    function handleAddSubmit(e) {
        e.preventDefault();
        const issuerInput = document.getElementById("issuer");
        const accountInput = document.getElementById("account");
        const secretInput = document.getElementById("secret");
        const digitsInput = document.getElementById("digits");
        const periodInput = document.getElementById("period");

        const issuer = issuerInput.value.trim();
        const account = accountInput.value.trim();
        const normalizedSecret = normalizeSecret(secretInput.value);
        const digits = Number(digitsInput.value) === 8 ? 8 : 6;
        const period = Number(periodInput.value) === 60 ? 60 : 30;

        if (!account) {
            showBanner("请输入账号名称。", "error");
            return;
        }
        if (!normalizedSecret) {
            showBanner("密钥格式无效：请确保为至少 8 位的 Base32 字符 (A-Z, 2-7)。", "error");
            return;
        }

        accounts.push({
            id: generateId(),
            issuer,
            account,
            secret: normalizedSecret,
            digits,
            period,
            createdAt: new Date().toISOString()
        });

        saveAccounts();
        renderList();
        addFormEl.reset();
        addPanelEl.classList.add("hidden");
        showBanner("验证项已成功添加。");
    }

    // 删除账号
    function handleDelete(id) {
        const target = accounts.find((item) => item.id === id);
        if (!target) return;
        const label = target.issuer ? `${target.issuer} (${target.account})` : target.account;
        if (!window.confirm(`确定要删除验证项“${label}”吗？删除后无法恢复。`)) {
            return;
        }
        accounts = accounts.filter((item) => item.id !== id);
        saveAccounts();
        renderList();
        showBanner("已删除该验证项。");
    }

    // 导出数据 (UTF-8 JSON 文件，自动处理特殊字符与换行转义)
    function handleExport() {
        if (accounts.length === 0) {
            showBanner("当前没有可导出的验证项。", "error");
            return;
        }

        const payload = {
            app: "Local-2FA-Authenticator",
            version: 1,
            exportedAt: new Date().toISOString(),
            accounts: accounts
        };

        // JSON.stringify 会严格按标准转义引号、反斜杠及控制字符
        const jsonString = JSON.stringify(payload, null, 2);
        // 添加 UTF-8 BOM 确保部分编辑器打开中文不乱码，同时保持标准 JSON 兼容
        const blob = new Blob([jsonString], { type: "application/json;charset=utf-8" });
        const url = URL.createObjectURL(blob);

        const dateStr = new Date().toISOString().slice(0, 10);
        const a = document.createElement("a");
        a.href = url;
        a.download = `2fa-backup-${dateStr}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);

        showBanner(`成功导出 ${accounts.length} 条验证项。`);
    }

    // 导入数据（严格校验结构、字段类型和 Base32 合法性，支持合并去重）
    function handleImportFile(e) {
        const file = e.target.files && e.target.files[0];
        // 清空 input 值，确保同一文件可重复触发 change
        e.target.value = "";
        if (!file) return;

        const reader = new FileReader();
        reader.onload = (event) => {
            try {
                // 去除可能存在的 UTF-8 BOM (﻿)
                const rawText = String(event.target.result || "").replace(/^\uFEFF/, "");
                const parsed = JSON.parse(rawText);

                // 兼容直接导出的对象格式 { accounts: [...] } 或纯数组格式 [...]
                const list = Array.isArray(parsed) ? parsed : parsed && parsed.accounts;
                if (!Array.isArray(list)) {
                    throw new Error("JSON 结构不匹配：缺少 accounts 数组");
                }

                let addedCount = 0;
                let skippedCount = 0;

                list.forEach((entry) => {
                    if (!entry || typeof entry !== "object") {
                        skippedCount++;
                        return;
                    }
                    const normalizedSecret = normalizeSecret(entry.secret);
                    const account = typeof entry.account === "string" ? entry.account.trim() : "";
                    const issuer = typeof entry.issuer === "string" ? entry.issuer.trim() : "";

                    if (!normalizedSecret || !account) {
                        skippedCount++;
                        return;
                    }

                    const digits = Number(entry.digits) === 8 ? 8 : 6;
                    const period = Number(entry.period) === 60 ? 60 : 30;

                    // 去重判断：同密钥且同账号名视为已存在
                    const exists = accounts.some(
                        (existing) =>
                            existing.secret === normalizedSecret &&
                            existing.account === account &&
                            existing.issuer === issuer
                    );

                    if (exists) {
                        skippedCount++;
                        return;
                    }

                    accounts.push({
                        id: generateId(),
                        issuer,
                        account,
                        secret: normalizedSecret,
                        digits,
                        period,
                        createdAt: typeof entry.createdAt === "string" ? entry.createdAt : new Date().toISOString()
                    });
                    addedCount++;
                });

                saveAccounts();
                renderList();
                showBanner(`导入完成：新增 ${addedCount} 条，跳过重复或无效项 ${skippedCount} 条。`);
            } catch (err) {
                console.error("导入解析失败:", err);
                showBanner(`导入失败：${err.message || "文件不是有效的 JSON 格式"}`, "error");
            }
        };

        reader.onerror = () => {
            showBanner("读取文件失败，请重试。", "error");
        };

        reader.readAsText(file, "UTF-8");
    }

    // 绑定事件
    function initEvents() {
        document.getElementById("btn-show-add").addEventListener("click", () => {
            addPanelEl.classList.remove("hidden");
            document.getElementById("issuer").focus();
        });

        document.getElementById("btn-cancel-add").addEventListener("click", () => {
            addPanelEl.classList.add("hidden");
            addFormEl.reset();
        });

        addFormEl.addEventListener("submit", handleAddSubmit);
        document.getElementById("btn-export").addEventListener("click", handleExport);
        document.getElementById("btn-import-trigger").addEventListener("click", () => {
            fileImportEl.click();
        });
        fileImportEl.addEventListener("change", handleImportFile);
    }

    // 启动初始化
    function init() {
        if (!window.crypto || !window.crypto.subtle) {
            showBanner("当前浏览器环境不支持 Web Crypto API，请使用现代浏览器（Chrome / Edge / Firefox / Safari）。", "error");
            return;
        }
        loadAccounts();
        initEvents();
        renderList();
        setInterval(updateCodes, 250);
    }

    init();
})();

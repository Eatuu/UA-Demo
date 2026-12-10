# 本地 2FA 身份验证器 (Local 2FA Authenticator)

一个纯前端、完全本地离线运行的双因素认证（TOTP / RFC 6238）网页应用，代码采用 HTML、CSS、JavaScript 三层完全分离结构。

## 文件结构

- `index.html`：页面结构与表单视图
- `style.css`：响应式页面样式与主题变量
- `app.js`：原生 Web Crypto API 的 TOTP 核心算法、LocalStorage 存储、JSON 导出/导入逻辑

## 使用方法

1. 解压压缩包到任意本地文件夹。
2. 直接双击 `index.html` 用现代浏览器（Chrome、Edge、Firefox、Safari 等）打开即可使用，**无需安装服务器或联网**。
3. 点击 **“+ 添加验证项”**，输入服务名称、账号以及平台提供的 Base32 密钥（自动过滤空格与短横线）。
4. 点击验证码或“复制”按钮即可一键复制当前动态口令。

## 安全与工程细节说明

- **防 XSS 与转义安全**：所有用户输入（服务名、账号备注等）均通过 `document.createElement` 与 `textContent` 渲染，完全避免 `innerHTML` 拼接导致的特殊字符（如 `<`、`>`、`&`、`"`、`'`）转义异常或脚本注入问题。
- **JSON 导出/导入**：
  - 导出使用标准 `JSON.stringify` 序列化与 UTF-8 编码下载，完整保留特殊符号与换行符。
  - 导入时自动剔除 UTF-8 BOM 头（`\uFEFF`），校验数据结构与 Base32 字符合法性，并自动跳过重复条目。

![预览-1](./images/预览-1.jpg)

![预览-2](./images/预览-2.jpg)

![预览-3](./images/预览-3.jpg)

---

Gemini 4 Hydrogen generated

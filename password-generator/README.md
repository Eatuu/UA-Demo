# 随机密码生成器

一个纯前端、本地运行的随机密码生成网页。不依赖任何框架或外部库，打开即可使用。

## 文件结构

```
password-generator/
├── index.html      # 页面结构
├── style.css       # 样式
├── script.js       # 逻辑
└── README.md       # 说明文档
```

## 如何使用

1. 用浏览器直接打开 `index.html`
2. 调整密码长度、勾选需要的字符类型
3. 点击「生成密码」
4. 点击密码右侧的复制按钮即可复制

> 密码完全在浏览器本地生成，不会上传到任何服务器。

## 功能说明

| 功能 | 说明 |
|------|------|
| 密码长度 | 6～64 位，默认 16 |
| 字符类型 | 大写 / 小写 / 数字 / 符号，可自由组合 |
| 强度指示 | 根据长度和字符类型实时评估 |
| 一键复制 | 支持现代浏览器 Clipboard API，旧浏览器自动降级 |
| 安全随机 | 使用 `crypto.getRandomValues` 生成 |

## 如何修改

### 1. 修改默认密码长度

打开 `index.html`，找到：

```html
<input type="range" id="length" min="6" max="64" value="16">
```

- `min` / `max`：允许的最小/最大长度
- `value`：默认长度

同时可在 `script.js` 开头确认滑块显示值是否一致。

### 2. 修改可选字符集

打开 `script.js`，找到：

```js
const charSets = {
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  numbers: '0123456789',
  symbols: '!@#$%^&*()_+-=[]{}|;:,.<>?'
};
```

直接增删字符即可。例如想去掉容易混淆的字符：

```js
numbers: '23456789',          // 去掉 0、1
symbols: '!@#$%^&*_+-=',      // 精简符号
```

### 3. 修改默认勾选的字符类型

打开 `index.html`，找到对应 checkbox：

```html
<input type="checkbox" id="uppercase" checked>   <!-- 去掉 checked 即默认不勾选 -->
<input type="checkbox" id="lowercase" checked>
<input type="checkbox" id="numbers" checked>
<input type="checkbox" id="symbols" checked>
```

### 4. 修改主题颜色

打开 `style.css`，顶部有 CSS 变量：

```css
:root {
  --bg: #0f172a;
  --card: #1e293b;
  --border: #334155;
  --text: #f1f5f9;
  --muted: #94a3b8;
  --primary: #3b82f6;      /* 主色调（按钮、滑块、勾选框） */
  --primary-hover: #2563eb;
  --success: #22c55e;
  --danger: #ef4444;
  --warning: #f59e0b;
}
```

改这些变量即可整体换色，例如改成绿色主题：

```css
--primary: #10b981;
--primary-hover: #059669;
```

### 5. 修改标题 / 文案

在 `index.html` 中搜索对应中文即可，例如：

- 标题：`🔐 随机密码生成器`
- 副标题：`安全、快速生成强密码`
- 按钮：`生成密码`
- 底部提示：`密码在本地生成，不会上传到任何服务器`

### 6. 修改强度评估逻辑

打开 `script.js`，找到 `updateStrength` 函数。当前规则大致为：

- 长度 ≥ 8 / 12 / 16 各加分
- 同时有大小写加分
- 有数字加分
- 有符号加分

可按需调整阈值或阈值。

## 部署

这是纯静态页面，可直接：

- 丢到任意静态托管（GitHub Pages、Vercel、Netlify、OSS 等）
- 或用本地服务器打开：

```bash
# 进入项目目录后
npx serve .
# 或
python -m http.server 8080
```

## 浏览器兼容性

- 现代浏览器（Chrome / Edge / Firefox / Safari）完整支持
- 复制功能在旧浏览器会自动降级为 `document.execCommand`

![预览-1](./images/预览-1.jpg)

---

Grok 4 Fast generated

import os
import json
import re

HTML_TEMPLATE = """<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8">
<title>AI 生成的小网页</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; height: 100vh; overflow: hidden; background: #f4f4f4; }
  
  /* 左侧可折叠侧边栏 */
  .sidebar {
    width: 260px;
    background: #1e1e1e;
    color: #fff;
    display: flex;
    flex-direction: column;
    transition: width 0.25s ease;
    flex-shrink: 0;
    overflow: hidden;
  }
  .sidebar.collapsed { width: 0; }
  
  /* 侧边栏头部：锁定 260px 防止收起动画挤压 */
  .sidebar-header {
    width: 260px;
    height: 48px;
    padding: 0 12px 0 16px;
    font-size: 15px;
    font-weight: bold;
    background: #141414;
    border-bottom: 1px solid #2a2a2a;
    display: flex;
    align-items: center;
    justify-content: space-between;
    white-space: nowrap;
  }
  
  .close-sidebar-btn {
    background: transparent;
    border: 1px solid #444;
    color: #ccc;
    border-radius: 4px;
    padding: 4px 8px;
    cursor: pointer;
    font-size: 12px;
    transition: all 0.15s;
  }
  .close-sidebar-btn:hover { background: #333; color: #fff; border-color: #666; }

  /* 搜索框区域 */
  .search-box {
    width: 260px;
    padding: 8px 10px;
    background: #191919;
    border-bottom: 1px solid #2a2a2a;
  }
  .search-input {
    width: 100%;
    padding: 6px 10px;
    border-radius: 4px;
    border: 1px solid #333;
    background: #252525;
    color: #fff;
    font-size: 13px;
    outline: none;
    transition: border-color 0.15s;
  }
  .search-input::placeholder { color: #777; }
  .search-input:focus { border-color: #007bff; background: #2a2a2a; }

  /* 项目导航列表 */
  .nav-list {
    width: 260px;
    flex: 1;
    overflow-y: auto;
    padding: 10px;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }
  
  .nav-item {
    padding: 10px 12px;
    cursor: pointer;
    border: none;
    border-radius: 6px;
    background: transparent;
    color: #ccc;
    text-align: left;
    transition: all 0.2s;
    display: flex;
    flex-direction: column;
    gap: 3px;
  }
  .nav-item:hover { background: #333; color: #fff; }
  .nav-item.active { background: #007bff; color: #fff; }
  .nav-item .title { font-size: 14px; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .nav-item .folder { font-size: 11px; opacity: 0.7; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }

  .empty-tip {
    color: #777;
    text-align: center;
    padding: 20px 10px;
    font-size: 13px;
    display: none;
  }

  /* 右侧主展示区 */
  .main-area { flex: 1; display: flex; flex-direction: column; min-width: 0; }
  
  /* 顶部工具栏 */
  .topbar {
    height: 48px;
    background: #fff;
    border-bottom: 1px solid #ddd;
    padding: 0 16px;
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }
  .topbar-left, .topbar-right { display: flex; align-items: center; gap: 8px; }
  
  .btn {
    padding: 6px 12px;
    border: 1px solid #ddd;
    background: #fff;
    border-radius: 4px;
    cursor: pointer;
    font-size: 13px;
    color: #333;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    transition: background 0.15s;
    white-space: nowrap;
    text-decoration: none;
  }
  .btn:hover:not(:disabled) { background: #f0f0f0; }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  
  #open-sidebar-btn { display: none; }
  
  .current-info { font-size: 14px; font-weight: bold; color: #333; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  
  iframe { flex: 1; width: 100%; border: none; background: #fff; }
</style>
</head>
<body>

  <!-- 左侧边栏 -->
  <aside class="sidebar" id="sidebar">
    <div class="sidebar-header">
      <span>📂 AI 小网页目录</span>
      <button class="close-sidebar-btn" id="close-sidebar-btn" title="收起目录">◀ 收起</button>
    </div>
    <div class="search-box">
      <input type="search" class="search-input" id="search-input" placeholder="🔍 过滤标题或文件夹 (Esc清空)..." autocomplete="off">
    </div>
    <div class="nav-list" id="nav-list">
      <div class="empty-tip" id="empty-tip">未找到匹配的练习</div>
    </div>
  </aside>

  <!-- 右侧主展示区 -->
  <main class="main-area">
    <header class="topbar">
      <div class="topbar-left">
        <button class="btn" id="open-sidebar-btn" title="展开目录">☰ 目录</button>
        <span class="current-info" id="current-title">加载中...</span>
      </div>
      <div class="topbar-right">
        <button class="btn" id="open-tab-btn" title="在新标签页中独立打开当前练习">↗ 新标签页打开</button>
        <button class="btn" id="refresh-btn" title="重新加载当前练习">🔄 刷新</button>
        <button class="btn" id="prev-btn">◀ 上一个</button>
        <button class="btn" id="next-btn">下一个 ▶</button>
      </div>
    </header>
    <iframe id="preview-frame"></iframe>
  </main>

  <script>
    const pages = __PAGES_DATA__;
    let currentIndex = 0;

    const sidebar = document.getElementById('sidebar');
    const openSidebarBtn = document.getElementById('open-sidebar-btn');
    const closeSidebarBtn = document.getElementById('close-sidebar-btn');
    const searchInput = document.getElementById('search-input');
    const navList = document.getElementById('nav-list');
    const emptyTip = document.getElementById('empty-tip');
    const previewFrame = document.getElementById('preview-frame');
    const currentTitle = document.getElementById('current-title');
    const openTabBtn = document.getElementById('open-tab-btn');
    const refreshBtn = document.getElementById('refresh-btn');
    const prevBtn = document.getElementById('prev-btn');
    const nextBtn = document.getElementById('next-btn');

    // 收起/展开侧边栏
    closeSidebarBtn.onclick = () => {
      sidebar.classList.add('collapsed');
      openSidebarBtn.style.display = 'inline-flex';
    };

    openSidebarBtn.onclick = () => {
      sidebar.classList.remove('collapsed');
      openSidebarBtn.style.display = 'none';
    };

    // 搜索过滤逻辑
    function filterList() {
      const keyword = searchInput.value.trim().toLowerCase();
      const items = document.querySelectorAll('.nav-item');
      let visibleCount = 0;

      items.forEach((item, idx) => {
        const page = pages[idx];
        const match = page.title.toLowerCase().includes(keyword) || page.folder.toLowerCase().includes(keyword);
        item.style.display = match ? 'flex' : 'none';
        if (match) visibleCount++;
      });

      emptyTip.style.display = (pages.length > 0 && visibleCount === 0) ? 'block' : 'none';
    }

    searchInput.addEventListener('input', filterList);
    searchInput.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        searchInput.value = '';
        filterList();
        searchInput.blur();
      }
    });

    // 在新标签页独立打开当前页面
    openTabBtn.onclick = () => {
      if (pages.length === 0) return;
      window.open(pages[currentIndex].path, '_blank');
    };

    // 刷新当前预览页面
    refreshBtn.onclick = () => {
      if (pages.length === 0) return;
      const currentSrc = previewFrame.src;
      previewFrame.src = '';
      setTimeout(() => {
        previewFrame.src = currentSrc;
      }, 10);
    };

    // 加载指定索引的页面
    function loadPage(index) {
      if (index < 0 || index >= pages.length) return;
      currentIndex = index;
      const page = pages[index];

      previewFrame.src = page.path;
      currentTitle.textContent = `${index + 1}. ${page.title} (${page.folder})`;

      document.querySelectorAll('.nav-item').forEach((item, idx) => {
        item.classList.toggle('active', idx === index);
      });

      prevBtn.disabled = index === 0;
      nextBtn.disabled = index === pages.length - 1;
    }

    prevBtn.onclick = () => loadPage(currentIndex - 1);
    nextBtn.onclick = () => loadPage(currentIndex + 1);

    // 键盘左右方向键切换（在搜索框输入时不触发）
    document.addEventListener('keydown', (e) => {
      if (document.activeElement === searchInput) return;
      if (e.key === 'ArrowLeft') loadPage(currentIndex - 1);
      if (e.key === 'ArrowRight') loadPage(currentIndex + 1);
    });

    if (pages.length === 0) {
      currentTitle.textContent = "未找到任何练习项目";
      emptyTip.textContent = "请确保子文件夹中包含 index.html";
      emptyTip.style.display = 'block';
      openTabBtn.disabled = true;
      refreshBtn.disabled = true;
      prevBtn.disabled = true;
      nextBtn.disabled = true;
    } else {
      pages.forEach((page, index) => {
        const btn = document.createElement('button');
        btn.className = 'nav-item';
        btn.innerHTML = `
          <span class="title">${index + 1}. ${page.title}</span>
          <span class="folder">📁 ${page.folder}</span>
        `;
        btn.onclick = () => loadPage(index);
        navList.insertBefore(btn, emptyTip);
      });
      loadPage(0);
    }
  </script>

</body>
</html>
"""

def natural_sort_key(s):
    return [int(text) if text.isdigit() else text.lower() for text in re.split(r'(\d+)', s)]

def extract_title(html_file_path, fallback_name):
    try:
        with open(html_file_path, 'r', encoding='utf-8', errors='ignore') as f:
            content = f.read()
            match = re.search(r'<title[^>]*>(.*?)</title>', content, re.IGNORECASE | re.DOTALL)
            if match:
                title = match.group(1).strip()
                if title and title.lower() != 'document':
                    return title
    except Exception:
        pass
    return fallback_name

def generate_index():
    base_dir = os.path.dirname(os.path.abspath(__file__))
    pages = []

    folders = sorted(
        [f for f in os.listdir(base_dir) if os.path.isdir(os.path.join(base_dir, f)) and not f.startswith('.')],
        key=natural_sort_key
    )

    for folder in folders:
        index_path = os.path.join(base_dir, folder, 'index.html')
        if os.path.exists(index_path):
            page_title = extract_title(index_path, folder)
            pages.append({
                "folder": folder,
                "title": page_title,
                "path": f"./{folder}/index.html"
            })

    pages_json = json.dumps(pages, ensure_ascii=False, indent=2)
    final_html = HTML_TEMPLATE.replace('__PAGES_DATA__', pages_json)

    output_path = os.path.join(base_dir, 'index.html')
    with open(output_path, 'w', encoding='utf-8') as f:
        f.write(final_html)

    print(f"✅ 扫描完成！共收录 {len(pages)} 个项目。")

if __name__ == '__main__':
    generate_index()

import csv
import os
import re
import threading
import time
import urllib.parse
import tkinter as tk
from tkinter import filedialog, messagebox, scrolledtext, ttk

import requests

DEFAULT_SPACE_URL = ""
UPPER_API_URL = "https://api.bilibili.com/audio/music-service/web/song/upper"
SONG_INFO_API_URL = "https://www.bilibili.com/audio/music-service-c/web/song/info"
STREAM_API_URL_PRIMARY = "https://www.bilibili.com/audio/music-service-c/web/url"
STREAM_API_URL_FALLBACK = "https://api.bilibili.com/audio/music-service/web/url"
NAV_API_URL = "https://api.bilibili.com/x/web-interface/nav"

QUALITY_OPTIONS = [
    ("标准音质 (128K)", 0),
    ("高品音质 (192K)", 1),
    ("极高音质 (320K / 无损优先)", 2),
]

ORDER_OPTIONS = [
    ("最新发布", 1),
    ("最多播放", 2),
    ("最多收藏", 3),
]


def sanitize_filename(name: str, max_len: int = 120) -> str:
    """清理 Windows/macOS 文件名非法字符"""
    cleaned = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", name).strip().strip(".")
    if not cleaned:
        cleaned = "untitled_audio"
    return cleaned[:max_len]


def parse_input_target(raw_input: str) -> tuple[str, str]:
    """
    解析输入链接或 ID：
    返回 ("single", auid_digits) 或 ("upper", uid_digits)
    """
    text = raw_input.strip()
    if not text:
        raise ValueError("请输入 UP 主空间链接、音频页面链接或数字 ID。")

    # 1. 匹配单曲链接，如 https://www.bilibili.com/audio/au3705534/ 或 au3705534
    au_match = re.search(r"(?:bilibili\.com/audio/au|^au)(\d+)", text, re.IGNORECASE)
    if au_match:
        return "single", au_match.group(1)

    # 2. 匹配 UP 主空间链接，如 https://space.bilibili.com/436763624/upload/audio
    uid_match = re.search(r"space\.bilibili\.com/(\d+)", text)
    if uid_match:
        return "upper", uid_match.group(1)

    # 3. 纯数字默认视为 UP 主 UID
    if text.isdigit():
        return "upper", text

    raise ValueError(
        "无法识别输入内容。请填写以下格式之一：\n"
        "1. UP 主空间链接：https://space.bilibili.com/436763624/upload/audio\n"
        "2. 单曲音频链接：https://www.bilibili.com/audio/au3705534/\n"
        "3. 纯数字 UP 主 UID 或 au编号（如 au3705534）"
    )


def clean_sessdata(raw_sess: str) -> str:
    """清理 SESSDATA 中的空白、引号与 URL 编码"""
    val = raw_sess.strip().strip('"').strip("'")
    if not val:
        return ""
    if "%" in val:
        try:
            val = urllib.parse.unquote(val)
        except Exception:
            pass
    return val


class BiliAudioDownloaderApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("B站音频批量提取与下载工具 V2")
        self.root.geometry("920x720")
        self.root.minsize(820, 640)

        self.is_running = False
        self.stop_event = threading.Event()
        self.extracted_audios: list[dict] = []
        self.checked_items: set[str] = set()  # 存储 Treeview item iid (即 str(auid))
        self.last_source_tag = ""

        self._build_ui()

    def _build_ui(self):
        main_frame = ttk.Frame(self.root, padding="12")
        main_frame.pack(fill=tk.BOTH, expand=True)

        # 1. 输入配置区
        cfg_frame = ttk.LabelFrame(main_frame, text="提取与下载参数配置", padding="10")
        cfg_frame.pack(fill=tk.X, pady=(0, 8))
        cfg_frame.columnconfigure(1, weight=1)

        # 第一行：目标链接
        ttk.Label(cfg_frame, text="目标链接 / ID：").grid(row=0, column=0, sticky=tk.W, pady=4)
        self.url_var = tk.StringVar(value=DEFAULT_SPACE_URL)
        self.url_entry = ttk.Entry(cfg_frame, textvariable=self.url_var)
        self.url_entry.grid(row=0, column=1, columnspan=3, sticky=tk.EW, padx=(4, 6), pady=4)
        ttk.Label(
            cfg_frame,
            text="支持空间主页链接、UID 或单曲 au 链接",
            foreground="#666666",
        ).grid(row=0, column=4, sticky=tk.W, pady=4)

        # 第二行：保存路径
        ttk.Label(cfg_frame, text="保存目录：").grid(row=1, column=0, sticky=tk.W, pady=4)
        self.dir_var = tk.StringVar(value=os.path.join(os.getcwd(), "bilibili_audios"))
        self.dir_entry = ttk.Entry(cfg_frame, textvariable=self.dir_var)
        self.dir_entry.grid(row=1, column=1, columnspan=3, sticky=tk.EW, padx=(4, 6), pady=4)
        self.browse_btn = ttk.Button(cfg_frame, text="选择文件夹...", command=self._choose_directory)
        self.browse_btn.grid(row=1, column=4, sticky=tk.EW, pady=4)

        # 第三行：排序、音质、SESSDATA
        ttk.Label(cfg_frame, text="列表排序：").grid(row=2, column=0, sticky=tk.W, pady=4)
        self.order_var = tk.StringVar(value=ORDER_OPTIONS[0][0])
        self.order_combo = ttk.Combobox(
            cfg_frame,
            textvariable=self.order_var,
            values=[item[0] for item in ORDER_OPTIONS],
            state="readonly",
            width=14,
        )
        self.order_combo.grid(row=2, column=1, sticky=tk.W, padx=(4, 12), pady=4)

        ttk.Label(cfg_frame, text="下载音质：").grid(row=2, column=2, sticky=tk.W, pady=4)
        self.quality_var = tk.StringVar(value=QUALITY_OPTIONS[2][0])
        self.quality_combo = ttk.Combobox(
            cfg_frame,
            textvariable=self.quality_var,
            values=[item[0] for item in QUALITY_OPTIONS],
            state="readonly",
            width=22,
        )
        self.quality_combo.grid(row=2, column=3, sticky=tk.W, padx=(4, 12), pady=4)

        # 第四行：SESSDATA
        ttk.Label(cfg_frame, text="SESSDATA (可选)：").grid(row=3, column=0, sticky=tk.W, pady=4)
        self.sess_var = tk.StringVar(value="")
        self.sess_entry = ttk.Entry(cfg_frame, textvariable=self.sess_var, show="*")
        self.sess_entry.grid(row=3, column=1, columnspan=3, sticky=tk.EW, padx=(4, 6), pady=4)
        self.show_sess_var = tk.BooleanVar(value=False)
        ttk.Checkbutton(
            cfg_frame,
            text="显示字符",
            variable=self.show_sess_var,
            command=self._toggle_sess_visibility,
        ).grid(row=3, column=4, sticky=tk.W, pady=4)

        # 2. 操作按钮栏
        btn_frame = ttk.Frame(main_frame)
        btn_frame.pack(fill=tk.X, pady=(0, 8))

        self.extract_btn = ttk.Button(
            btn_frame,
            text="1. 提取音频列表",
            command=self._start_extract_task,
        )
        self.extract_btn.pack(side=tk.LEFT, padx=(0, 6))

        self.download_selected_btn = ttk.Button(
            btn_frame,
            text="2. 下载已勾选项 (.m4a)",
            command=self._start_download_selected_task,
        )
        self.download_selected_btn.pack(side=tk.LEFT, padx=(0, 6))

        self.direct_download_btn = ttk.Button(
            btn_frame,
            text="单曲链接直接下载",
            command=self._start_direct_single_download,
        )
        self.direct_download_btn.pack(side=tk.LEFT, padx=(0, 6))

        self.stop_btn = ttk.Button(
            btn_frame,
            text="停止任务",
            command=self._stop_task,
            state=tk.DISABLED,
        )
        self.stop_btn.pack(side=tk.LEFT, padx=(0, 12))

        self.open_dir_btn = ttk.Button(
            btn_frame,
            text="打开保存目录",
            command=self._open_save_dir,
        )
        self.open_dir_btn.pack(side=tk.RIGHT)

        # 3. 音频列表勾选区 (PanedWindow 上下分栏，支持拖动调整高度)
        paned = ttk.PanedWindow(main_frame, orient=tk.VERTICAL)
        paned.pack(fill=tk.BOTH, expand=True)

        list_container = ttk.LabelFrame(paned, text="提取结果列表（点击行首勾选框选择要下载的曲目）", padding="8")
        paned.add(list_container, weight=3)

        # 列表工具条
        list_toolbar = ttk.Frame(list_container)
        list_toolbar.pack(fill=tk.X, pady=(0, 6))

        ttk.Button(list_toolbar, text="全选", width=8, command=self._select_all).pack(side=tk.LEFT, padx=(0, 4))
        ttk.Button(list_toolbar, text="全不选", width=8, command=self._deselect_all).pack(side=tk.LEFT, padx=(0, 4))
        ttk.Button(list_toolbar, text="反选", width=8, command=self._invert_selection).pack(side=tk.LEFT, padx=(0, 12))

        ttk.Label(list_toolbar, text="关键词筛选：").pack(side=tk.LEFT)
        self.filter_var = tk.StringVar()
        self.filter_var.trace_add("write", lambda *_: self._refresh_tree_view())
        filter_entry = ttk.Entry(list_toolbar, textvariable=self.filter_var, width=22)
        filter_entry.pack(side=tk.LEFT, padx=(2, 8))

        self.selection_summary_var = tk.StringVar(value="共 0 首，已勾选 0 首")
        ttk.Label(list_toolbar, textvariable=self.selection_summary_var, foreground="#0052cc").pack(side=tk.RIGHT)

        # Treeview 表格
        tree_frame = ttk.Frame(list_container)
        tree_frame.pack(fill=tk.BOTH, expand=True)

        columns = ("checked", "index", "auid", "title", "status")
        self.tree = ttk.Treeview(tree_frame, columns=columns, show="headings", selectmode="extended")
        self.tree.heading("checked", text="选择")
        self.tree.heading("index", text="序号")
        self.tree.heading("auid", text="AU编号")
        self.tree.heading("title", text="音频标题")
        self.tree.heading("status", text="状态")

        self.tree.column("checked", width=50, anchor=tk.CENTER, stretch=False)
        self.tree.column("index", width=55, anchor=tk.CENTER, stretch=False)
        self.tree.column("auid", width=105, anchor=tk.CENTER, stretch=False)
        self.tree.column("title", width=480, anchor=tk.W, stretch=True)
        self.tree.column("status", width=120, anchor=tk.CENTER, stretch=False)

        tree_scroll_y = ttk.Scrollbar(tree_frame, orient=tk.VERTICAL, command=self.tree.yview)
        self.tree.configure(yscrollcommand=tree_scroll_y.set)

        self.tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        tree_scroll_y.pack(side=tk.RIGHT, fill=tk.Y)

        self.tree.bind("<Button-1>", self._on_tree_click)
        self.tree.bind("<space>", self._on_tree_space)

        # 4. 进度条与日志区
        log_container = ttk.LabelFrame(paned, text="运行进度与日志", padding="8")
        paned.add(log_container, weight=2)

        prog_header = ttk.Frame(log_container)
        prog_header.pack(fill=tk.X, pady=(0, 6))

        self.progress_var = tk.DoubleVar(value=0.0)
        self.progress_bar = ttk.Progressbar(prog_header, variable=self.progress_var, maximum=100.0)
        self.progress_bar.pack(side=tk.LEFT, fill=tk.X, expand=True, padx=(0, 8))

        self.status_label_var = tk.StringVar(value="就绪")
        ttk.Label(prog_header, textvariable=self.status_label_var, width=22, anchor=tk.E).pack(side=tk.LEFT, padx=(0, 8))

        self.clear_log_btn = ttk.Button(prog_header, text="清除运行日志", command=self._clear_logs)
        self.clear_log_btn.pack(side=tk.RIGHT)

        self.log_text = scrolledtext.ScrolledText(log_container, height=10, state=tk.DISABLED, font=("Consolas", 9))
        self.log_text.pack(fill=tk.BOTH, expand=True)

    # ---------------- UI 交互辅助方法 ----------------

    def _toggle_sess_visibility(self):
        self.sess_entry.configure(show="" if self.show_sess_var.get() else "*")

    def _choose_directory(self):
        selected = filedialog.askdirectory(initialdir=self.dir_var.get() or os.getcwd())
        if selected:
            self.dir_var.set(selected)

    def _open_save_dir(self):
        target_dir = self.dir_var.get().strip()
        if not target_dir:
            return
        os.makedirs(target_dir, exist_ok=True)
        try:
            if os.name == "nt":
                os.startfile(target_dir)
            elif os.uname().sysname == "Darwin":
                os.system(f'open "{target_dir}"')
            else:
                os.system(f'xdg-open "{target_dir}"')
        except Exception as exc:
            self._log(f"[提示] 无法自动打开目录：{exc}")

    def _clear_logs(self):
        self.log_text.configure(state=tk.NORMAL)
        self.log_text.delete("1.0", tk.END)
        self.log_text.configure(state=tk.DISABLED)
        if not self.is_running:
            self.progress_var.set(0.0)
            self.status_label_var.set("日志已清空")

    def _log(self, message: str):
        timestamp = time.strftime("%H:%M:%S")
        line = f"[{timestamp}] {message}\n"

        def append():
            self.log_text.configure(state=tk.NORMAL)
            self.log_text.insert(tk.END, line)
            self.log_text.see(tk.END)
            self.log_text.configure(state=tk.DISABLED)

        self.root.after(0, append)

    def _set_progress(self, value: float, status_text: str):
        def update():
            self.progress_var.set(value)
            self.status_label_var.set(status_text)

        self.root.after(0, update)

    def _set_running_state(self, running: bool):
        def update():
            self.is_running = running
            state_normal = tk.DISABLED if running else tk.NORMAL
            self.extract_btn.configure(state=state_normal)
            self.download_selected_btn.configure(state=state_normal)
            self.direct_download_btn.configure(state=state_normal)
            self.browse_btn.configure(state=state_normal)
            self.stop_btn.configure(state=tk.NORMAL if running else tk.DISABLED)

        self.root.after(0, update)

    # ---------------- 表格勾选与筛选逻辑 ----------------

    def _update_selection_summary(self):
        total = len(self.extracted_audios)
        checked = len(self.checked_items)
        self.selection_summary_var.set(f"共 {total} 首，已勾选 {checked} 首")

    def _refresh_tree_view(self):
        keyword = self.filter_var.get().strip().lower()
        for row in self.tree.get_children():
            self.tree.delete(row)

        for audio in self.extracted_audios:
            auid_str = str(audio["id"])
            title = audio["title"]
            if keyword and keyword not in title.lower() and keyword not in f"au{auid_str}":
                continue
            mark = "☑" if auid_str in self.checked_items else "☐"
            self.tree.insert(
                "",
                tk.END,
                iid=auid_str,
                values=(mark, audio["index"], f"au{auid_str}", title, audio.get("status", "待下载")),
            )
        self._update_selection_summary()

    def _toggle_item_check(self, iid: str):
        if iid in self.checked_items:
            self.checked_items.remove(iid)
            mark = "☐"
        else:
            self.checked_items.add(iid)
            mark = "☑"
        if self.tree.exists(iid):
            vals = list(self.tree.item(iid, "values"))
            vals[0] = mark
            self.tree.item(iid, values=vals)
        self._update_selection_summary()

    def _on_tree_click(self, event):
        region = self.tree.identify("region", event.x, event.y)
        if region != "cell":
            return
        col = self.tree.identify_column(event.x)
        row_id = self.tree.identify_row(event.y)
        # 点击第一列（选择列）时切换勾选状态
        if row_id and col == "#1":
            self._toggle_item_check(row_id)

    def _on_tree_space(self, _event):
        selected = self.tree.selection()
        for iid in selected:
            self._toggle_item_check(iid)

    def _select_all(self):
        # 仅对当前筛选可见项全选
        for iid in self.tree.get_children():
            self.checked_items.add(iid)
            vals = list(self.tree.item(iid, "values"))
            vals[0] = "☑"
            self.tree.item(iid, values=vals)
        self._update_selection_summary()

    def _deselect_all(self):
        for iid in self.tree.get_children():
            self.checked_items.discard(iid)
            vals = list(self.tree.item(iid, "values"))
            vals[0] = "☐"
            self.tree.item(iid, values=vals)
        self._update_selection_summary()

    def _invert_selection(self):
        for iid in self.tree.get_children():
            self._toggle_item_check(iid)

    def _update_item_status(self, auid_str: str, status_text: str):
        for audio in self.extracted_audios:
            if str(audio["id"]) == auid_str:
                audio["status"] = status_text
                break

        def update_ui():
            if self.tree.exists(auid_str):
                vals = list(self.tree.item(auid_str, "values"))
                vals[4] = status_text
                self.tree.item(auid_str, values=vals)

        self.root.after(0, update_ui)

    # ---------------- 网络请求与解析核心 ----------------

    def _create_session(self, referer: str) -> tuple[requests.Session, int]:
        session = requests.Session()
        session.headers.update({
            "User-Agent": (
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                "AppleWebKit/537.36 (KHTML, like Gecko) "
                "Chrome/124.0.0.0 Safari/537.36"
            ),
            "Referer": referer,
            "Origin": "https://www.bilibili.com",
        })

        mid = 1
        sessdata = clean_sessdata(self.sess_var.get())
        if sessdata:
            session.cookies.set("SESSDATA", sessdata, domain=".bilibili.com")
            try:
                resp = session.get(NAV_API_URL, timeout=10)
                data = resp.json()
                if data.get("code") == 0 and data.get("data", {}).get("isLogin"):
                    mid = int(data["data"]["mid"])
                    uname = data["data"].get("uname", "")
                    session.cookies.set("DedeUserID", str(mid), domain=".bilibili.com")
                    self._log(f"[账号] 已登录：{uname} (MID={mid})")
                else:
                    self._log("[账号] SESSDATA 未通过登录校验，将使用访客默认 MID=1。")
            except Exception as exc:
                self._log(f"[账号] 校验登录态异常（使用默认 MID=1）：{exc}")

        return session, mid

    def _fetch_single_audio_info(self, session: requests.Session, auid: str) -> dict:
        resp = session.get(SONG_INFO_API_URL, params={"sid": auid}, timeout=15)
        resp.raise_for_status()
        payload = resp.json()
        if payload.get("code") != 0 or not payload.get("data"):
            raise RuntimeError(f"获取单曲信息失败 (code={payload.get('code')}): {payload.get('msg', '未知错误')}")
        info = payload["data"]
        title = (info.get("title") or f"au{auid}").strip()
        return {
            "index": 1,
            "id": int(auid),
            "auid": f"au{auid}",
            "title": title,
            "url": f"https://www.bilibili.com/audio/au{auid}/",
            "status": "待下载",
        }

    def _fetch_upper_audios(self, session: requests.Session, uid: str, order_code: int) -> list[dict]:
        audios = []
        pn = 1
        ps = 30
        while not self.stop_event.is_set():
            params = {
                "uid": uid,
                "pn": pn,
                "ps": ps,
                "order": order_code,
                "jsonp": "jsonp",
            }
            self._log(f"正在获取第 {pn} 页音频列表...")
            resp = session.get(UPPER_API_URL, params=params, timeout=15)
            resp.raise_for_status()
            payload = resp.json()
            if payload.get("code") != 0:
                raise RuntimeError(f"列表接口返回错误 (code={payload.get('code')}): {payload.get('msg')}")

            data = payload.get("data") or {}
            items = data.get("data") or []
            if not items:
                break

            for item in items:
                auid = item.get("id")
                title = (item.get("title") or f"au{auid}").strip()
                audios.append({
                    "index": len(audios) + 1,
                    "id": int(auid),
                    "auid": f"au{auid}",
                    "title": title,
                    "url": f"https://www.bilibili.com/audio/au{auid}/",
                    "status": "待下载",
                })

            page_count = data.get("pageCount", 1)
            self._set_progress(min(95.0, pn / max(1, page_count) * 100), f"已获取 {pn}/{page_count} 页")
            if pn >= page_count:
                break
            pn += 1
            time.sleep(0.4)

        return audios

    def _resolve_stream_url(self, session: requests.Session, auid: int, quality: int, mid: int) -> str:
        params = {
            "sid": auid,
            "songid": auid,
            "quality": quality,
            "privilege": 2,
            "mid": mid if mid > 0 else 1,
            "platform": "web",
        }
        headers = {"Referer": f"https://www.bilibili.com/audio/au{auid}/"}

        last_err = ""
        for api_url in (STREAM_API_URL_PRIMARY, STREAM_API_URL_FALLBACK):
            try:
                resp = session.get(api_url, params=params, headers=headers, timeout=15)
                resp.raise_for_status()
                payload = resp.json()
                if payload.get("code") == 0:
                    data = payload.get("data") or {}
                    cdns = data.get("cdns") or []
                    if cdns:
                        return cdns[0]
                    last_err = "接口未返回有效 CDN 流地址（可能需要登录或无权限）"
                else:
                    last_err = f"code={payload.get('code')}: {payload.get('msg')}"
            except Exception as exc:
                last_err = str(exc)

        raise RuntimeError(f"流地址解析失败 ({last_err})")

    def _download_single_file(
        self,
        session: requests.Session,
        audio: dict,
        save_dir: str,
        quality: int,
        mid: int,
        total_digits: int,
    ) -> str:
        auid = audio["id"]
        auid_str = str(auid)
        prefix = str(audio["index"]).zfill(total_digits)
        safe_title = sanitize_filename(audio["title"])
        filename = f"{prefix}_{safe_title}_au{auid}.m4a"
        final_path = os.path.join(save_dir, filename)
        temp_path = final_path + ".part"

        if os.path.exists(final_path) and os.path.getsize(final_path) > 1024:
            self._update_item_status(auid_str, "已存在(跳过)")
            return "skipped"

        self._update_item_status(auid_str, "解析中...")
        stream_url = self._resolve_stream_url(session, auid, quality, mid)

        self._update_item_status(auid_str, "下载中...")
        dl_headers = {
            "Referer": f"https://www.bilibili.com/audio/au{auid}/",
            "User-Agent": session.headers["User-Agent"],
        }

        try:
            with session.get(stream_url, headers=dl_headers, stream=True, timeout=30) as r:
                r.raise_for_status()
                with open(temp_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=65536):
                        if self.stop_event.is_set():
                            raise InterruptedError("用户手动停止")
                        if chunk:
                            f.write(chunk)
            os.replace(temp_path, final_path)
            self._update_item_status(auid_str, "已完成")
            return "downloaded"
        except Exception:
            if os.path.exists(temp_path):
                try:
                    os.remove(temp_path)
                except OSError:
                    pass
            raise

    def _export_list_files(self, save_dir: str, tag: str, audios: list[dict]):
        os.makedirs(save_dir, exist_ok=True)
        txt_path = os.path.join(save_dir, f"bilibili_audio_{tag}_urls.txt")
        csv_path = os.path.join(save_dir, f"bilibili_audio_{tag}_details.csv")

        with open(txt_path, "w", encoding="utf-8") as f:
            for item in audios:
                f.write(item["url"] + "\n")

        with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
            writer = csv.DictWriter(f, fieldnames=["index", "auid", "title", "url"])
            writer.writeheader()
            for item in audios:
                writer.writerow({
                    "index": item["index"],
                    "auid": item["auid"],
                    "title": item["title"],
                    "url": item["url"],
                })

        self._log(f"[导出] 链接文件：{txt_path}")
        self._log(f"[导出] 详情表格：{csv_path}")

    # ---------------- 任务调度入口 ----------------

    def _get_selected_order(self) -> int:
        label = self.order_var.get()
        for name, code in ORDER_OPTIONS:
            if name == label:
                return code
        return 1

    def _get_selected_quality(self) -> int:
        label = self.quality_var.get()
        for name, code in QUALITY_OPTIONS:
            if name == label:
                return code
        return 2

    def _stop_task(self):
        if self.is_running:
            self.stop_event.set()
            self._log("[操作] 正在安全停止任务，请稍候...")
            self.stop_btn.configure(state=tk.DISABLED)

    def _start_extract_task(self):
        if self.is_running:
            return
        try:
            mode, target_id = parse_input_target(self.url_var.get())
        except ValueError as err:
            messagebox.showwarning("输入提示", str(err))
            return

        save_dir = self.dir_var.get().strip()
        if not save_dir:
            messagebox.showwarning("路径提示", "请先指定保存目录。")
            return

        self.stop_event.clear()
        self._set_running_state(True)
        threading.Thread(
            target=self._worker_extract,
            args=(mode, target_id, save_dir),
            daemon=True,
        ).start()

    def _worker_extract(self, mode: str, target_id: str, save_dir: str):
        try:
            self._set_progress(5.0, "正在初始化...")
            referer = (
                f"https://www.bilibili.com/audio/au{target_id}/"
                if mode == "single"
                else f"https://space.bilibili.com/{target_id}/upload/audio"
            )
            session, _ = self._create_session(referer)

            if mode == "single":
                self._log(f"正在解析单曲音频信息：au{target_id}")
                audios = [self._fetch_single_audio_info(session, target_id)]
                tag = f"au{target_id}"
            else:
                self._log(f"开始提取 UP 主 (UID={target_id}) 的全部音频列表...")
                audios = self._fetch_upper_audios(session, target_id, self._get_selected_order())
                tag = f"uid_{target_id}"

            if self.stop_event.is_set():
                self._log("[停止] 提取任务已取消。")
                self._set_progress(0.0, "已停止")
                return

            if not audios:
                self._log("[结果] 未获取到任何公开音频。")
                self._set_progress(100.0, "无音频数据")
                return

            # 检查本地已有文件并标记初始状态
            total_digits = max(3, len(str(len(audios))))
            for item in audios:
                prefix = str(item["index"]).zfill(total_digits)
                safe_title = sanitize_filename(item["title"])
                fpath = os.path.join(save_dir, f"{prefix}_{safe_title}_au{item['id']}.m4a")
                if os.path.exists(fpath) and os.path.getsize(fpath) > 1024:
                    item["status"] = "已存在"

            self.extracted_audios = audios
            self.last_source_tag = tag
            # 默认全选，方便用户直接取消不需要的项或全选下载
            self.checked_items = {str(item["id"]) for item in audios}

            self.root.after(0, self._refresh_tree_view)
            self._export_list_files(save_dir, tag, audios)

            self._set_progress(100.0, f"提取完成 ({len(audios)} 首)")
            self._log(f"[完成] 共提取 {len(audios)} 首音频！请在上方列表勾选需要下载的曲目后点击「下载已勾选项」。")
        except Exception as exc:
            self._log(f"[错误] 提取失败：{exc}")
            self._set_progress(0.0, "提取出错")
        finally:
            self._set_running_state(False)

    def _start_download_selected_task(self):
        if self.is_running:
            return
        if not self.extracted_audios:
            messagebox.showinfo("提示", "当前列表为空，请先点击「1. 提取音频列表」或使用「单曲链接直接下载」。")
            return

        selected_audios = [
            item for item in self.extracted_audios if str(item["id"]) in self.checked_items
        ]
        if not selected_audios:
            messagebox.showwarning("未选择曲目", "请至少在列表中勾选 1 首需要下载的音频。")
            return

        save_dir = self.dir_var.get().strip()
        if not save_dir:
            messagebox.showwarning("路径提示", "请先指定保存目录。")
            return

        self.stop_event.clear()
        self._set_running_state(True)
        threading.Thread(
            target=self._worker_download_batch,
            args=(selected_audios, save_dir, len(self.extracted_audios)),
            daemon=True,
        ).start()

    def _start_direct_single_download(self):
        """针对输入的单个音频地址（au链接）直接解析并下载，无需两步操作"""
        if self.is_running:
            return
        try:
            mode, target_id = parse_input_target(self.url_var.get())
        except ValueError as err:
            messagebox.showwarning("输入提示", str(err))
            return

        if mode != "single":
            messagebox.showinfo(
                "链接类型提示",
                "当前输入的是 UP 主空间链接（非单曲 au 链接）。\n"
                "请先点击「1. 提取音频列表」，勾选需要的曲目后再下载；\n"
                "若要直接下载单曲，请输入类似 https://www.bilibili.com/audio/au3705534/ 的链接。",
            )
            return

        save_dir = self.dir_var.get().strip()
        if not save_dir:
            messagebox.showwarning("路径提示", "请先指定保存目录。")
            return

        self.stop_event.clear()
        self._set_running_state(True)
        threading.Thread(
            target=self._worker_direct_single,
            args=(target_id, save_dir),
            daemon=True,
        ).start()

    def _worker_direct_single(self, auid: str, save_dir: str):
        try:
            os.makedirs(save_dir, exist_ok=True)
            self._set_progress(15.0, "正在解析单曲...")
            referer = f"https://www.bilibili.com/audio/au{auid}/"
            session, mid = self._create_session(referer)

            item = self._fetch_single_audio_info(session, auid)
            self.extracted_audios = [item]
            self.checked_items = {str(item["id"])}
            self.root.after(0, self._refresh_tree_view)

            self._log(f"[单曲直下] 开始下载：{item['title']} (au{auid})")
            self._set_progress(50.0, "正在下载音频...")
            quality = self._get_selected_quality()

            res = self._download_single_file(session, item, save_dir, quality, mid, total_digits=1)
            if res == "skipped":
                self._log(f"[跳过] 本地已存在：{item['title']}")
            else:
                self._log(f"[成功] 单曲下载完成：{item['title']}")
            self._set_progress(100.0, "单曲下载完成")
        except InterruptedError:
            self._log("[停止] 单曲下载已手动中断。")
            self._set_progress(0.0, "已停止")
        except Exception as exc:
            self._update_item_status(auid, "下载失败")
            self._log(f"[失败] 单曲下载出错：{exc}")
            self._set_progress(0.0, "下载失败")
        finally:
            self._set_running_state(False)

    def _worker_download_batch(self, target_audios: list[dict], save_dir: str, total_list_count: int):
        try:
            os.makedirs(save_dir, exist_ok=True)
            session, mid = self._create_session("https://www.bilibili.com/audio/")
            quality = self._get_selected_quality()
            total_digits = max(3, len(str(total_list_count)))

            total = len(target_audios)
            downloaded_cnt = 0
            skipped_cnt = 0
            failed_cnt = 0

            self._log(f"开始批量下载已勾选的 {total} 首音频...")

            for idx, audio in enumerate(target_audios, start=1):
                if self.stop_event.is_set():
                    self._log("[停止] 批量下载任务已中断。")
                    break

                auid_str = str(audio["id"])
                title = audio["title"]
                self._set_progress((idx - 1) / total * 100.0, f"下载进度 {idx}/{total}")

                try:
                    status = self._download_single_file(session, audio, save_dir, quality, mid, total_digits)
                    if status == "skipped":
                        skipped_cnt += 1
                        self._log(f"({idx}/{total}) [跳过] {title} -> 本地文件已存在")
                    else:
                        downloaded_cnt += 1
                        self._log(f"({idx}/{total}) [成功] {title}")
                        time.sleep(0.45)
                except InterruptedError:
                    self._update_item_status(auid_str, "已中断")
                    self._log(f"({idx}/{total}) [中断] {title}")
                    break
                except Exception as exc:
                    failed_cnt += 1
                    self._update_item_status(auid_str, "失败")
                    self._log(f"({idx}/{total}) [失败] {title} -> {exc}")
                    time.sleep(0.5)

            if not self.stop_event.is_set():
                self._set_progress(100.0, f"完成 (成功:{downloaded_cnt} 跳过:{skipped_cnt} 失败:{failed_cnt})")
            else:
                self._set_progress(0.0, "已停止")

            self._log(
                f"任务结束汇总：新下载 {downloaded_cnt} 首，跳过已存在 {skipped_cnt} 首，失败 {failed_cnt} 首。"
            )
        except Exception as exc:
            self._log(f"[错误] 批量下载异常：{exc}")
            self._set_progress(0.0, "下载异常")
        finally:
            self._set_running_state(False)


def main():
    root = tk.Tk()
    try:
        style = ttk.Style()
        if "vista" in style.theme_names():
            style.theme_use("vista")
        elif "clam" in style.theme_names():
            style.theme_use("clam")
    except Exception:
        pass

    app = BiliAudioDownloaderApp(root)
    root.mainloop()


if __name__ == "__main__":
    main()

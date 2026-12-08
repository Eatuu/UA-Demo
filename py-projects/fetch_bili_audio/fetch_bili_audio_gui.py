import csv
import os
import re
import threading
import time
import urllib.parse
import tkinter as tk
from tkinter import filedialog, messagebox, ttk
import requests

DEFAULT_SPACE_URL = ""
UPPER_API_URL = "https://api.bilibili.com/audio/music-service/web/song/upper"
WEB_STREAM_URL = "https://www.bilibili.com/audio/music-service-c/web/url"
CLIENT_STREAM_URL = "https://api.bilibili.com/audio/music-service-c/url"
NAV_API_URL = "https://api.bilibili.com/x/web-interface/nav"

ORDER_OPTIONS = {
    "最新发布": 1,
    "最多播放": 2,
    "最多收藏": 3,
}

QUALITY_OPTIONS = {
    "标准音质 (128K)": 0,
    "高品音质 (192K)": 1,
    "极高音质 (320K / 最高可用)": 2,
}


def sanitize_filename(name: str, max_len: int = 120) -> str:
    cleaned = re.sub(r'[\\/:*?"<>|\r\n\t]+', "_", name).strip(" .")
    if not cleaned:
        cleaned = "untitled"
    return cleaned[:max_len]


def extract_uid(input_str: str) -> str:
    text = input_str.strip()
    if text.isdigit():
        return text
    match = re.search(r"space\.bilibili\.com/(\d+)", text)
    if match:
        return match.group(1)
    raise ValueError("无法从输入中识别出有效的 UP 主 UID，请检查链接格式。")


class BiliAudioDownloaderApp:
    def __init__(self, root: tk.Tk):
        self.root = root
        self.root.title("B站 UP 主音频链接提取 & .m4a 批量下载器")
        self.root.geometry("760x600")
        self.root.minsize(680, 540)

        self.is_running = False
        self.stop_event = threading.Event()
        self.current_mid = 1  # 默认非0有效正整数，避免触发 mid 缺失校验

        self._build_ui()

    def _build_ui(self):
        main_frame = ttk.Frame(self.root, padding=14)
        main_frame.pack(fill=tk.BOTH, expand=True)

        # 1. 目标链接设置
        url_frame = ttk.LabelFrame(main_frame, text="1. 目标空间设置", padding=10)
        url_frame.pack(fill=tk.X, pady=(0, 8))

        ttk.Label(url_frame, text="空间链接或 UID:").grid(row=0, column=0, sticky=tk.W, padx=(0, 8))
        self.url_var = tk.StringVar(value=DEFAULT_SPACE_URL)
        self.url_entry = ttk.Entry(url_frame, textvariable=self.url_var)
        self.url_entry.grid(row=0, column=1, sticky=tk.EW, padx=(0, 8))

        ttk.Label(url_frame, text="排序方式:").grid(row=0, column=2, sticky=tk.W, padx=(4, 6))
        self.order_var = tk.StringVar(value="最新发布")
        self.order_combo = ttk.Combobox(
            url_frame,
            textvariable=self.order_var,
            values=list(ORDER_OPTIONS.keys()),
            state="readonly",
            width=10,
        )
        self.order_combo.grid(row=0, column=3, sticky=tk.E)
        url_frame.columnconfigure(1, weight=1)

        # 2. 保存与下载选项
        opt_frame = ttk.LabelFrame(main_frame, text="2. 下载与导出选项", padding=10)
        opt_frame.pack(fill=tk.X, pady=(0, 8))

        ttk.Label(opt_frame, text="保存文件夹:").grid(row=0, column=0, sticky=tk.W, padx=(0, 8))
        self.dir_var = tk.StringVar(value=os.getcwd())
        self.dir_entry = ttk.Entry(opt_frame, textvariable=self.dir_var)
        self.dir_entry.grid(row=0, column=1, columnspan=2, sticky=tk.EW, padx=(0, 8))
        self.browse_btn = ttk.Button(opt_frame, text="浏览...", command=self.choose_dir, width=8)
        self.browse_btn.grid(row=0, column=3, sticky=tk.E)

        ttk.Label(opt_frame, text="执行模式:").grid(row=1, column=0, sticky=tk.W, padx=(0, 8), pady=(8, 0))
        self.mode_var = tk.StringVar(value="download")
        mode_box = ttk.Frame(opt_frame)
        mode_box.grid(row=1, column=1, sticky=tk.W, pady=(8, 0))
        ttk.Radiobutton(
            mode_box, text="一键提取并下载全部 .m4a", variable=self.mode_var, value="download"
        ).pack(side=tk.LEFT, padx=(0, 14))
        ttk.Radiobutton(
            mode_box, text="仅提取链接列表 (TXT + CSV)", variable=self.mode_var, value="links_only"
        ).pack(side=tk.LEFT)

        ttk.Label(opt_frame, text="期望音质:").grid(row=1, column=2, sticky=tk.E, padx=(8, 6), pady=(8, 0))
        self.quality_var = tk.StringVar(value="极高音质 (320K / 最高可用)")
        self.quality_combo = ttk.Combobox(
            opt_frame,
            textvariable=self.quality_var,
            values=list(QUALITY_OPTIONS.keys()),
            state="readonly",
            width=22,
        )
        self.quality_combo.grid(row=1, column=3, sticky=tk.E, pady=(8, 0))

        ttk.Label(opt_frame, text="SESSDATA (可选):").grid(row=2, column=0, sticky=tk.W, padx=(0, 8), pady=(8, 0))
        self.sessdata_var = tk.StringVar(value="")
        self.sessdata_entry = ttk.Entry(opt_frame, textvariable=self.sessdata_var)
        self.sessdata_entry.grid(row=2, column=1, columnspan=3, sticky=tk.EW, pady=(8, 0))

        opt_frame.columnconfigure(1, weight=1)

        # 3. 操作按钮与进度条
        ctrl_frame = ttk.Frame(main_frame)
        ctrl_frame.pack(fill=tk.X, pady=(0, 8))

        self.start_btn = ttk.Button(ctrl_frame, text="开始运行", command=self.start_task, width=14)
        self.start_btn.pack(side=tk.LEFT, padx=(0, 8))

        self.stop_btn = ttk.Button(ctrl_frame, text="停止任务", command=self.stop_task, width=12, state=tk.DISABLED)
        self.stop_btn.pack(side=tk.LEFT, padx=(0, 12))

        self.status_var = tk.StringVar(value="就绪")
        ttk.Label(ctrl_frame, textvariable=self.status_var).pack(side=tk.RIGHT)

        self.progress = ttk.Progressbar(main_frame, mode="determinate")
        self.progress.pack(fill=tk.X, pady=(0, 8))

        # 4. 运行日志
        log_frame = ttk.LabelFrame(main_frame, text="运行日志", padding=8)
        log_frame.pack(fill=tk.BOTH, expand=True)

        self.log_text = tk.Text(log_frame, height=16, state=tk.DISABLED, wrap=tk.WORD)
        scrollbar = ttk.Scrollbar(log_frame, orient=tk.VERTICAL, command=self.log_text.yview)
        self.log_text.configure(yscrollcommand=scrollbar.set)

        self.log_text.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar.pack(side=tk.RIGHT, fill=tk.Y)

    def choose_dir(self):
        selected = filedialog.askdirectory(initialdir=self.dir_var.get())
        if selected:
            self.dir_var.set(selected)

    def append_log(self, msg: str):
        def _update():
            self.log_text.configure(state=tk.NORMAL)
            self.log_text.insert(tk.END, msg + "\n")
            self.log_text.see(tk.END)
            self.log_text.configure(state=tk.DISABLED)

        self.root.after(0, _update)

    def set_status(self, text: str):
        self.root.after(0, lambda: self.status_var.set(text))

    def set_progress(self, value: float, maximum: float = 100.0):
        def _update():
            self.progress.configure(maximum=maximum, value=value)

        self.root.after(0, _update)

    def set_running_state(self, running: bool):
        def _update():
            self.is_running = running
            state = tk.DISABLED if running else tk.NORMAL
            self.start_btn.configure(state=state)
            self.url_entry.configure(state=state)
            self.order_combo.configure(state="disabled" if running else "readonly")
            self.dir_entry.configure(state=state)
            self.browse_btn.configure(state=state)
            self.quality_combo.configure(state="disabled" if running else "readonly")
            self.sessdata_entry.configure(state=state)
            self.stop_btn.configure(state=tk.NORMAL if running else tk.DISABLED)

        self.root.after(0, _update)

    def start_task(self):
        if self.is_running:
            return
        raw_url = self.url_var.get()
        save_dir = self.dir_var.get().strip()
        if not save_dir or not os.path.isdir(save_dir):
            messagebox.showerror("路径错误", "请选择一个有效的保存文件夹。")
            return

        try:
            uid = extract_uid(raw_url)
        except ValueError as err:
            messagebox.showerror("输入错误", str(err))
            return

        self.log_text.configure(state=tk.NORMAL)
        self.log_text.delete("1.0", tk.END)
        self.log_text.configure(state=tk.DISABLED)

        self.stop_event.clear()
        self.set_progress(0, 100)
        self.set_running_state(True)

        order_val = ORDER_OPTIONS[self.order_var.get()]
        quality_val = QUALITY_OPTIONS[self.quality_var.get()]
        mode_val = self.mode_var.get()
        sessdata = self.sessdata_var.get().strip()

        thread = threading.Thread(
            target=self._run_worker,
            args=(uid, order_val, save_dir, mode_val, quality_val, sessdata),
            daemon=True,
        )
        thread.start()

    def stop_task(self):
        if self.is_running:
            self.stop_event.set()
            self.append_log(">>> 正在请求停止任务，等待当前请求结束...")
            self.set_status("正在停止...")

    def _build_session(self, space_url: str, sessdata: str) -> requests.Session:
        session = requests.Session()
        session.headers.update(
            {
                "User-Agent": (
                    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                    "AppleWebKit/537.36 (KHTML, like Gecko) "
                    "Chrome/124.0.0.0 Safari/537.36"
                ),
                "Referer": space_url,
                "Origin": "https://www.bilibili.com",
            }
        )
        # 预访问一次主页以获取基础 buvid Cookie，减少风控与参数校验异常
        try:
            session.get("https://www.bilibili.com/", timeout=10)
        except Exception:
            pass

        self.current_mid = 1
        if sessdata:
            # 自动兼容用户复制时带引号或 URL 编码的情况
            clean_sess = urllib.parse.unquote(sessdata.strip().strip('"').strip("'"))
            session.cookies.set("SESSDATA", clean_sess, domain=".bilibili.com")
            try:
                resp = session.get(NAV_API_URL, timeout=10)
                nav_data = resp.json()
                if nav_data.get("code") == 0 and nav_data.get("data", {}).get("isLogin"):
                    mid = int(nav_data["data"].get("mid", 1))
                    uname = nav_data["data"].get("uname", "")
                    if mid > 0:
                        self.current_mid = mid
                        session.cookies.set("DedeUserID", str(mid), domain=".bilibili.com")
                        self.append_log(f"已验证登录账号: {uname} (mid={mid})")
                else:
                    self.append_log("提示: SESSDATA 未能识别到有效登录状态（可能已过期或复制不完整），将使用游客模式。")
            except Exception as e:
                self.append_log(f"提示: 校验登录状态时网络异常 ({e})，将继续尝试下载。")
        return session

    def _resolve_stream_url(self, session: requests.Session, auid: int, quality: int) -> str:
        """双接口解析音频流地址，自动携带有效非零 mid 避免 72000000 报错"""
        mid_to_send = self.current_mid if self.current_mid > 0 else 1

        # 策略 1: 通用客户端/网页兼容接口 (支持 128K/192K/320K，要求 songid + mid + privilege=2 + platform)
        client_params = {
            "songid": auid,
            "quality": quality,
            "privilege": 2,
            "mid": mid_to_send,
            "platform": "web",
        }
        try:
            resp = session.get(
                CLIENT_STREAM_URL,
                params=client_params,
                headers={"Referer": f"https://www.bilibili.com/audio/au{auid}/"},
                timeout=15,
            )
            resp.raise_for_status()
            payload = resp.json()
            if payload.get("code") == 0:
                cdns = (payload.get("data") or {}).get("cdns") or []
                if cdns:
                    return cdns[0]
        except Exception:
            pass

        # 策略 2: Web 端标准流接口 (兜底，sid + privilege=2 + quality + mid)
        web_params = {
            "sid": auid,
            "privilege": 2,
            "quality": quality,
            "mid": mid_to_send,
        }
        resp = session.get(
            WEB_STREAM_URL,
            params=web_params,
            headers={"Referer": f"https://www.bilibili.com/audio/au{auid}/"},
            timeout=15,
        )
        resp.raise_for_status()
        payload = resp.json()
        if payload.get("code") != 0:
            raise RuntimeError(f"流地址解析失败 (code={payload.get('code')}): {payload.get('msg')}")
        cdns = (payload.get("data") or {}).get("cdns") or []
        if not cdns:
            raise RuntimeError("未返回有效的音频 CDN 下载地址（可能需要大会员或版权受限）")
        return cdns[0]

    def _download_single_audio(
        self, session: requests.Session, auid: int, title: str, index: int, total: int, audio_dir: str, quality: int
    ) -> str:
        pad_width = len(str(total))
        safe_title = sanitize_filename(title)
        filename = f"{str(index).zfill(pad_width)}_{safe_title}_au{auid}.m4a"
        filepath = os.path.join(audio_dir, filename)

        if os.path.exists(filepath) and os.path.getsize(filepath) > 1024:
            return "skipped"

        stream_url = self._resolve_stream_url(session, auid, quality)

        dl_headers = {
            "Referer": f"https://www.bilibili.com/audio/au{auid}/",
            "Origin": "https://www.bilibili.com",
            "Range": "bytes=0-",
        }
        tmp_path = filepath + ".part"
        try:
            with session.get(stream_url, headers=dl_headers, stream=True, timeout=30) as r:
                r.raise_for_status()
                with open(tmp_path, "wb") as f:
                    for chunk in r.iter_content(chunk_size=65536):
                        if self.stop_event.is_set():
                            raise InterruptedError("用户手动停止任务")
                        if chunk:
                            f.write(chunk)
            if os.path.exists(filepath):
                os.remove(filepath)
            os.rename(tmp_path, filepath)
            return "downloaded"
        except Exception:
            if os.path.exists(tmp_path):
                try:
                    os.remove(tmp_path)
                except OSError:
                    pass
            raise

    def _run_worker(
        self, uid: str, order: int, save_dir: str, mode: str, quality: int, sessdata: str
    ):
        space_url = f"https://space.bilibili.com/{uid}/upload/audio"
        session = self._build_session(space_url, sessdata)

        all_audios = []
        page_num = 1
        page_size = 30

        try:
            self.append_log(f"目标 UP 主 UID: {uid}")
            self.set_status("正在获取音频列表...")

            while not self.stop_event.is_set():
                params = {
                    "uid": uid,
                    "pn": page_num,
                    "ps": page_size,
                    "order": order,
                    "jsonp": "jsonp",
                }
                self.append_log(f"正在读取列表第 {page_num} 页...")
                resp = session.get(UPPER_API_URL, params=params, timeout=15)
                resp.raise_for_status()
                payload = resp.json()

                if payload.get("code") != 0:
                    raise RuntimeError(f"列表接口返回异常 (code={payload.get('code')}): {payload.get('msg')}")

                data = payload.get("data") or {}
                items = data.get("data") or []
                page_count = max(int(data.get("pageCount", 1)), 1)

                if not items:
                    break

                for item in items:
                    auid = int(item.get("id"))
                    title = item.get("title", "").strip()
                    audio_url = f"https://www.bilibili.com/audio/au{auid}/"
                    all_audios.append(
                        {
                            "id": auid,
                            "auid": f"au{auid}",
                            "title": title,
                            "url": audio_url,
                        }
                    )

                self.append_log(f"第 {page_num}/{page_count} 页完成，累计发现 {len(all_audios)} 条音频。")
                if page_num >= page_count:
                    break

                page_num += 1
                time.sleep(0.4)

            if self.stop_event.is_set():
                self.append_log("任务已取消。")
                self.set_status("已停止")
                return

            if not all_audios:
                self.append_log("未获取到任何音频数据，请确认该 UP 主是否有公开的音频投稿。")
                self.set_status("无数据")
                return

            txt_path = os.path.join(save_dir, f"bilibili_audio_{uid}_urls.txt")
            csv_path = os.path.join(save_dir, f"bilibili_audio_{uid}_details.csv")

            with open(txt_path, "w", encoding="utf-8") as f:
                for audio in all_audios:
                    f.write(audio["url"] + "\n")

            with open(csv_path, "w", encoding="utf-8-sig", newline="") as f:
                writer = csv.DictWriter(f, fieldnames=["auid", "title", "url"])
                writer.writeheader()
                for audio in all_audios:
                    writer.writerow(
                        {"auid": audio["auid"], "title": audio["title"], "url": audio["url"]}
                    )

            self.append_log(f"\n链接清单已导出:\n- {txt_path}\n- {csv_path}")

            if mode == "links_only":
                self.set_progress(100, 100)
                self.set_status(f"提取完成 ({len(all_audios)} 条)")
                self.append_log("\n全部链接提取完成！")
                return

            total = len(all_audios)
            audio_dir = os.path.join(save_dir, f"bilibili_audio_{uid}_m4a")
            os.makedirs(audio_dir, exist_ok=True)
            self.append_log(f"\n开始批量下载 .m4a 音频，保存目录: {audio_dir}\n")

            downloaded_cnt = 0
            skipped_cnt = 0
            failed_cnt = 0

            for idx, audio in enumerate(all_audios, start=1):
                if self.stop_event.is_set():
                    self.append_log("\n用户已中断下载。")
                    self.set_status("已停止")
                    return

                self.set_status(f"正在下载 ({idx}/{total})...")
                try:
                    status = self._download_single_audio(
                        session=session,
                        auid=audio["id"],
                        title=audio["title"],
                        index=idx,
                        total=total,
                        audio_dir=audio_dir,
                        quality=quality,
                    )
                    if status == "skipped":
                        skipped_cnt += 1
                        self.append_log(f"({idx}/{total}) [跳过已存在] {audio['title']}")
                    else:
                        downloaded_cnt += 1
                        self.append_log(f"({idx}/{total}) [下载成功] {audio['title']}")
                        time.sleep(0.5)
                except InterruptedError:
                    self.append_log("\n下载已中断。")
                    self.set_status("已停止")
                    return
                except Exception as err:
                    failed_cnt += 1
                    self.append_log(f"({idx}/{total}) [失败] {audio['title']} -> {err}")
                    time.sleep(0.6)

                self.set_progress(idx, total)

            summary = (
                f"\n全部处理完成！总计 {total} 首 | 新下载 {downloaded_cnt} 首 | "
                f"跳过 {skipped_cnt} 首 | 失败 {failed_cnt} 首"
            )
            self.append_log(summary)
            self.set_status("任务完成")

        except Exception as exc:
            self.append_log(f"\n[错误] {exc}")
            self.set_status("执行出错")
        finally:
            self.set_running_state(False)


if __name__ == "__main__":
    root = tk.Tk()
    app = BiliAudioDownloaderApp(root)
    root.mainloop()

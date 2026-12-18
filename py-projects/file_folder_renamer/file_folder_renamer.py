import os
import re
import tkinter as tk
from tkinter import ttk, filedialog, messagebox


def natural_sort_key(text):
    """自然排序键：将字符串中的连续数字转换为整数比较，例如 2.jpg 排在 10.jpg 前面"""
    return [int(part) if part.isdigit() else part.lower() for part in re.split(r'(\d+)', text)]


class FileFolderToolApp:
    def __init__(self, root):
        self.root = root
        self.root.title("文件与文件夹名称提取 & 批量重命名工具")
        self.root.geometry("950x760")
        self.root.minsize(880, 700)

        self.items_data = []  # [{"full_path": ..., "dir": ..., "orig_name": ..., "is_dir": ..., "mtime": ..., "size": ..., "extracted": ..., "final_disk": ...}]
        self.last_rename_history = []  # [(new_path, old_path), ...]

        self._build_ui()
        self.toggle_mode_inputs()
        self.toggle_seq_inputs()

    def _build_ui(self):
        # ==========================================
        # 顶部：目标文件夹、扫描范围与排序方式
        # ==========================================
        frame_top = tk.LabelFrame(self.root, text="选择目标文件夹、扫描对象与排序方式", padx=12, pady=8, font=("微软雅黑", 9, "bold"), fg="#1565C0")
        frame_top.pack(fill=tk.X, padx=14, pady=(10, 6))

        # 第一行：路径选择
        row_path = tk.Frame(frame_top)
        row_path.pack(fill=tk.X, pady=(0, 6))
        tk.Label(row_path, text="文件夹路径：", font=("微软雅黑", 9)).pack(side=tk.LEFT)
        self.folder_path = tk.StringVar()
        tk.Entry(row_path, textvariable=self.folder_path, font=("微软雅黑", 9)).pack(side=tk.LEFT, padx=6, fill=tk.X, expand=True)
        tk.Button(row_path, text="浏览文件夹...", command=self.select_folder, width=12, font=("微软雅黑", 9)).pack(side=tk.LEFT)

        # 第二行：扫描对象与后缀控制
        row_filter = tk.Frame(frame_top)
        row_filter.pack(fill=tk.X, pady=(0, 6))
        tk.Label(row_filter, text="扫描对象：", font=("微软雅黑", 9)).pack(side=tk.LEFT)
        self.target_type = tk.StringVar(value="both")
        tk.Radiobutton(row_filter, text="仅文件", variable=self.target_type, value="files", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_filter, text="仅文件夹", variable=self.target_type, value="folders", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_filter, text="文件和文件夹", variable=self.target_type, value="both", command=self.auto_preview).pack(side=tk.LEFT, padx=4)

        tk.Label(row_filter, text="   |   ", fg="#CCCCCC").pack(side=tk.LEFT)
        self.ignore_ext = tk.BooleanVar(value=True)
        tk.Checkbutton(row_filter, text="忽略文件后缀名（如 .jpg .pdf）", variable=self.ignore_ext, command=self.auto_preview).pack(side=tk.LEFT, padx=4)

        self.include_sub = tk.BooleanVar(value=False)
        tk.Checkbutton(row_filter, text="包含子文件夹内项目", variable=self.include_sub, command=self.auto_preview).pack(side=tk.LEFT, padx=4)

        # 第三行：排序设置（直接影响提取列表顺序与自动编号顺序）
        row_sort = tk.Frame(frame_top)
        row_sort.pack(fill=tk.X)
        tk.Label(row_sort, text="排序依据：", font=("微软雅黑", 9)).pack(side=tk.LEFT)
        self.sort_by = tk.StringVar(value="natural")
        tk.Radiobutton(row_sort, text="自然名称 (1, 2, 10)", variable=self.sort_by, value="natural", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_sort, text="字符编码 (1, 10, 2)", variable=self.sort_by, value="alpha", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_sort, text="修改时间", variable=self.sort_by, value="mtime", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_sort, text="创建时间", variable=self.sort_by, value="ctime", command=self.auto_preview).pack(side=tk.LEFT, padx=4)
        tk.Radiobutton(row_sort, text="文件大小", variable=self.sort_by, value="size", command=self.auto_preview).pack(side=tk.LEFT, padx=4)

        tk.Label(row_sort, text="  |  排序方向：", font=("微软雅黑", 9)).pack(side=tk.LEFT)
        self.sort_order = tk.StringVar(value="asc")
        tk.Radiobutton(row_sort, text="升序 (A→Z / 旧→新 / 小→大)", variable=self.sort_order, value="asc", command=self.auto_preview).pack(side=tk.LEFT, padx=2)
        tk.Radiobutton(row_sort, text="降序 (Z→A / 新→旧 / 大→小)", variable=self.sort_order, value="desc", command=self.auto_preview).pack(side=tk.LEFT, padx=2)

        # ==========================================
        # 中部左右分栏：左侧[提取截取] vs 右侧[改名加工与编号]
        # ==========================================
        frame_mid = tk.Frame(self.root)
        frame_mid.pack(fill=tk.X, padx=14, pady=4)
        frame_mid.columnconfigure(0, weight=1)
        frame_mid.columnconfigure(1, weight=1)

        # --- 左栏：名字提取 / 截取规则 ---
        frame_left = tk.LabelFrame(frame_mid, text="名字提取 / 截取规则", padx=12, pady=8, font=("微软雅黑", 9, "bold"), fg="#2E7D32")
        frame_left.grid(row=0, column=0, sticky="nsew", padx=(0, 6))

        self.mode = tk.StringVar(value="all")

        # 选项1：完整保留
        r_all = tk.Frame(frame_left)
        r_all.pack(fill=tk.X, pady=3)
        tk.Radiobutton(r_all, text="保留完整名字（不截取）", variable=self.mode, value="all", command=self.toggle_mode_inputs).pack(side=tk.LEFT)

        # 选项2：从左往右
        r_lr = tk.Frame(frame_left)
        r_lr.pack(fill=tk.X, pady=3)
        tk.Radiobutton(r_lr, text="从左往右：第", variable=self.mode, value="lr", command=self.toggle_mode_inputs).pack(side=tk.LEFT)
        self.lr_start = tk.Entry(r_lr, width=4, justify=tk.CENTER)
        self.lr_start.insert(0, "1")
        self.lr_start.pack(side=tk.LEFT, padx=2)
        tk.Label(r_lr, text="字 到 第").pack(side=tk.LEFT)
        self.lr_end = tk.Entry(r_lr, width=4, justify=tk.CENTER)
        self.lr_end.pack(side=tk.LEFT, padx=2)
        tk.Label(r_lr, text="字（留空=末尾）").pack(side=tk.LEFT)

        # 选项3：从右往左
        r_rl = tk.Frame(frame_left)
        r_rl.pack(fill=tk.X, pady=3)
        tk.Radiobutton(r_rl, text="从右往左：获取最后", variable=self.mode, value="rl", command=self.toggle_mode_inputs).pack(side=tk.LEFT)
        self.rl_count = tk.Entry(r_rl, width=4, justify=tk.CENTER)
        self.rl_count.insert(0, "4")
        self.rl_count.pack(side=tk.LEFT, padx=2)
        tk.Label(r_rl, text="个字").pack(side=tk.LEFT)

        # 选项4：按分隔符
        r_sep = tk.Frame(frame_left)
        r_sep.pack(fill=tk.X, pady=3)
        tk.Radiobutton(r_sep, text="按符号截取：符号", variable=self.mode, value="sep", command=self.toggle_mode_inputs).pack(side=tk.LEFT)
        self.sep_char = tk.Entry(r_sep, width=4, justify=tk.CENTER)
        self.sep_char.insert(0, "_")
        self.sep_char.pack(side=tk.LEFT, padx=2)
        self.sep_dir = tk.StringVar(value="before")
        tk.Radiobutton(r_sep, text="前面", variable=self.sep_dir, value="before", command=self.auto_preview).pack(side=tk.LEFT)
        tk.Radiobutton(r_sep, text="后面", variable=self.sep_dir, value="after", command=self.auto_preview).pack(side=tk.LEFT)

        # --- 右栏：文本加工 & 自动编号（可选） ---
        frame_right = tk.LabelFrame(frame_mid, text="文本加工与自动编号（可选）", padx=12, pady=8, font=("微软雅黑", 9, "bold"), fg="#C62828")
        frame_right.grid(row=0, column=1, sticky="nsew", padx=(6, 0))

        # 替换
        r_rep = tk.Frame(frame_right)
        r_rep.pack(fill=tk.X, pady=3)
        tk.Label(r_rep, text="字符替换：把").pack(side=tk.LEFT)
        self.find_str = tk.Entry(r_rep, width=10)
        self.find_str.pack(side=tk.LEFT, padx=3)
        tk.Label(r_rep, text="替换为").pack(side=tk.LEFT)
        self.replace_str = tk.Entry(r_rep, width=10)
        self.replace_str.pack(side=tk.LEFT, padx=3)

        # 前后缀
        r_affix = tk.Frame(frame_right)
        r_affix.pack(fill=tk.X, pady=3)
        tk.Label(r_affix, text="添加前缀：").pack(side=tk.LEFT)
        self.prefix_str = tk.Entry(r_affix, width=10)
        self.prefix_str.pack(side=tk.LEFT, padx=(0, 10))
        tk.Label(r_affix, text="添加后缀：").pack(side=tk.LEFT)
        self.suffix_str = tk.Entry(r_affix, width=10)
        self.suffix_str.pack(side=tk.LEFT)

        # 编号开关与位置
        r_seq1 = tk.Frame(frame_right)
        r_seq1.pack(fill=tk.X, pady=3)
        self.use_seq = tk.BooleanVar(value=False)
        tk.Checkbutton(r_seq1, text="启用自动编号", variable=self.use_seq, font=("微软雅黑", 9, "bold"), command=self.toggle_seq_inputs).pack(side=tk.LEFT)

        self.seq_pos = tk.StringVar(value="prefix")
        self.rb_seq_pre = tk.Radiobutton(r_seq1, text="加在最前面", variable=self.seq_pos, value="prefix", command=self.auto_preview)
        self.rb_seq_pre.pack(side=tk.LEFT, padx=4)
        self.rb_seq_suf = tk.Radiobutton(r_seq1, text="加在最后面", variable=self.seq_pos, value="suffix", command=self.auto_preview)
        self.rb_seq_suf.pack(side=tk.LEFT)
        self.rb_seq_only = tk.Radiobutton(r_seq1, text="纯编号(替换原名)", variable=self.seq_pos, value="only", command=self.auto_preview)
        self.rb_seq_only.pack(side=tk.LEFT)

        # 编号详细参数
        r_seq2 = tk.Frame(frame_right)
        r_seq2.pack(fill=tk.X, pady=3)
        tk.Label(r_seq2, text="起始:").pack(side=tk.LEFT)
        self.seq_start = tk.Entry(r_seq2, width=4, justify=tk.CENTER)
        self.seq_start.insert(0, "1")
        self.seq_start.pack(side=tk.LEFT, padx=2)

        tk.Label(r_seq2, text="步长:").pack(side=tk.LEFT)
        self.seq_step = tk.Entry(r_seq2, width=3, justify=tk.CENTER)
        self.seq_step.insert(0, "1")
        self.seq_step.pack(side=tk.LEFT, padx=2)

        tk.Label(r_seq2, text="位数:").pack(side=tk.LEFT)
        self.seq_digits = tk.Entry(r_seq2, width=3, justify=tk.CENTER)
        self.seq_digits.insert(0, "3")
        self.seq_digits.pack(side=tk.LEFT, padx=2)

        tk.Label(r_seq2, text="连接符:").pack(side=tk.LEFT)
        self.seq_sep = tk.Entry(r_seq2, width=4, justify=tk.CENTER)
        self.seq_sep.insert(0, "_")
        self.seq_sep.pack(side=tk.LEFT, padx=2)

        # ==========================================
        # 第三步：功能分区明确的操作按钮栏
        # ==========================================
        frame_actions = tk.Frame(self.root, padx=14, pady=6)
        frame_actions.pack(fill=tk.X)

        tk.Button(
            frame_actions, text="↻ 刷新预览", command=self.preview,
            bg="#1976D2", fg="white", font=("微软雅黑", 9, "bold"), width=12, height=1
        ).pack(side=tk.LEFT, padx=(0, 12))

        # 提取专用区
        box_extract = tk.LabelFrame(frame_actions, text="【提取名字】操作", padx=8, pady=4, fg="#2E7D32", font=("微软雅黑", 8, "bold"))
        box_extract.pack(side=tk.LEFT, padx=(0, 12))
        tk.Button(box_extract, text="复制「提取结果」列", command=self.copy_result, width=16).pack(side=tk.LEFT, padx=3)
        tk.Button(box_extract, text="导出为 TXT / CSV", command=self.export_txt, width=15).pack(side=tk.LEFT, padx=3)

        # 重命名专用区
        box_rename = tk.LabelFrame(frame_actions, text="【批量改名】操作（直接修改磁盘文件）", padx=8, pady=4, fg="#C62828", font=("微软雅黑", 8, "bold"))
        box_rename.pack(side=tk.LEFT)
        tk.Button(
            box_rename, text="执行批量重命名", command=self.execute_rename,
            bg="#D32F2F", fg="white", font=("微软雅黑", 9, "bold"), width=15
        ).pack(side=tk.LEFT, padx=3)
        tk.Button(box_rename, text="撤销上次改名", command=self.undo_rename, width=12).pack(side=tk.LEFT, padx=3)

        # 绑定回车键自动刷新预览
        self.root.bind("<Return>", lambda event: self.preview())

        # ==========================================
        # 底部：三栏独立清晰对照表
        # ==========================================
        frame_status = tk.Frame(self.root, padx=14)
        frame_status.pack(fill=tk.X, pady=(2, 0))
        self.status_label = tk.Label(frame_status, text="就绪：请选择文件夹（修改参数后按回车或点「刷新预览」查看效果）", fg="#444444", font=("微软雅黑", 9))
        self.status_label.pack(side=tk.LEFT)

        frame_table = tk.Frame(self.root, padx=14, pady=6)
        frame_table.pack(fill=tk.BOTH, expand=True)

        columns = ("seq", "type", "orig", "extracted", "final_disk")
        self.tree = ttk.Treeview(frame_table, columns=columns, show="headings", selectmode="extended")
        self.tree.heading("seq", text="序号")
        self.tree.heading("type", text="类型")
        self.tree.heading("orig", text="1. 原名称")
        self.tree.heading("extracted", text="2. 提取结果（用于复制/导出）")
        self.tree.heading("final_disk", text="3. 批量重命名后完整名称")

        self.tree.column("seq", width=50, anchor=tk.CENTER, stretch=False)
        self.tree.column("type", width=65, anchor=tk.CENTER, stretch=False)
        self.tree.column("orig", width=260, anchor=tk.W)
        self.tree.column("extracted", width=260, anchor=tk.W)
        self.tree.column("final_disk", width=260, anchor=tk.W)

        scrollbar_y = ttk.Scrollbar(frame_table, orient=tk.VERTICAL, command=self.tree.yview)
        self.tree.configure(yscrollcommand=scrollbar_y.set)

        self.tree.pack(side=tk.LEFT, fill=tk.BOTH, expand=True)
        scrollbar_y.pack(side=tk.RIGHT, fill=tk.Y)

    def toggle_mode_inputs(self):
        mode = self.mode.get()
        self.lr_start.config(state=tk.NORMAL if mode == "lr" else tk.DISABLED)
        self.lr_end.config(state=tk.NORMAL if mode == "lr" else tk.DISABLED)
        self.rl_count.config(state=tk.NORMAL if mode == "rl" else tk.DISABLED)
        self.sep_char.config(state=tk.NORMAL if mode == "sep" else tk.DISABLED)
        self.auto_preview()

    def toggle_seq_inputs(self):
        state = tk.NORMAL if self.use_seq.get() else tk.DISABLED
        self.rb_seq_pre.config(state=state)
        self.rb_seq_suf.config(state=state)
        self.rb_seq_only.config(state=state)
        self.seq_start.config(state=state)
        self.seq_step.config(state=state)
        self.seq_digits.config(state=state)
        self.seq_sep.config(state=state)
        self.auto_preview()

    def select_folder(self):
        folder = filedialog.askdirectory()
        if folder:
            self.folder_path.set(folder)
            self.preview()

    def auto_preview(self):
        if self.folder_path.get().strip() and os.path.isdir(self.folder_path.get().strip()):
            self.preview()

    def transform_single_name(self, orig_name, is_dir, index):
        if is_dir:
            base_name = orig_name
            ext = ""
        else:
            base_name, ext = os.path.splitext(orig_name)

        work_str = base_name if (is_dir or self.ignore_ext.get()) else orig_name

        # 1. 左侧截取规则
        mode = self.mode.get()
        if mode == "all":
            res = work_str
        elif mode == "lr":
            s_str = self.lr_start.get().strip()
            e_str = self.lr_end.get().strip()
            start = max(0, int(s_str) - 1) if s_str else 0
            end = int(e_str) if e_str else None
            res = work_str[start:end]
        elif mode == "rl":
            c_str = self.rl_count.get().strip()
            count = int(c_str)
            res = work_str[-count:] if count > 0 else ""
        elif mode == "sep":
            sep = self.sep_char.get()
            if sep and sep in work_str:
                if self.sep_dir.get() == "before":
                    res = work_str.split(sep, 1)[0]
                else:
                    res = work_str.rsplit(sep, 1)[-1]
            else:
                res = work_str
        else:
            res = work_str

        # 2. 右侧文本加工（替换 + 前后缀）
        find_t = self.find_str.get()
        if find_t:
            res = res.replace(find_t, self.replace_str.get())

        res = f"{self.prefix_str.get()}{res}{self.suffix_str.get()}"

        # 3. 右侧自动编号
        if self.use_seq.get():
            start_num = int(self.seq_start.get().strip() or "1")
            step_num = int(self.seq_step.get().strip() or "1")
            digits = max(1, int(self.seq_digits.get().strip() or "1"))
            sep_char = self.seq_sep.get()

            current_num = start_num + index * step_num
            num_str = str(current_num).zfill(digits)

            pos = self.seq_pos.get()
            if pos == "prefix":
                res = f"{num_str}{sep_char}{res}" if res else num_str
            elif pos == "suffix":
                res = f"{res}{sep_char}{num_str}" if res else num_str
            elif pos == "only":
                res = num_str

        # 4. 计算实际重命名写入磁盘的完整名称
        if is_dir:
            final_disk_name = res
        else:
            if self.ignore_ext.get():
                final_disk_name = f"{res}{ext}"
            else:
                final_disk_name = res

        return res, final_disk_name

    def _build_item_dict(self, full_path, parent_dir, orig_name, is_dir):
        try:
            st = os.stat(full_path)
            mtime = st.st_mtime
            ctime = st.st_ctime
            size = 0 if is_dir else st.st_size
        except OSError:
            mtime = 0
            ctime = 0
            size = 0

        return {
            "full_path": full_path,
            "dir": parent_dir,
            "orig_name": orig_name,
            "is_dir": is_dir,
            "mtime": mtime,
            "ctime": ctime,
            "size": size
        }

    def sort_items(self, items):
        sort_by = self.sort_by.get()
        reverse = (self.sort_order.get() == "desc")

        if sort_by == "natural":
            items.sort(key=lambda x: natural_sort_key(x["orig_name"]), reverse=reverse)
        elif sort_by == "alpha":
            items.sort(key=lambda x: x["orig_name"].lower(), reverse=reverse)
        elif sort_by == "mtime":
            items.sort(key=lambda x: x["mtime"], reverse=reverse)
        elif sort_by == "ctime":
            items.sort(key=lambda x: x["ctime"], reverse=reverse)
        elif sort_by == "size":
            items.sort(key=lambda x: x["size"], reverse=reverse)

        return items

    def scan_items(self, folder):
        target = self.target_type.get()
        items = []

        if self.include_sub.get():
            for root_dir, dirs, files in os.walk(folder, topdown=False):
                if target in ("files", "both"):
                    for f in files:
                        full_p = os.path.join(root_dir, f)
                        items.append(self._build_item_dict(full_p, root_dir, f, False))
                if target in ("folders", "both"):
                    for d in dirs:
                        full_p = os.path.join(root_dir, d)
                        items.append(self._build_item_dict(full_p, root_dir, d, True))
        else:
            for entry in os.listdir(folder):
                full_p = os.path.join(folder, entry)
                is_d = os.path.isdir(full_p)
                if is_d and target in ("folders", "both"):
                    items.append(self._build_item_dict(full_p, folder, entry, True))
                elif (not is_d) and target in ("files", "both"):
                    items.append(self._build_item_dict(full_p, folder, entry, False))

        return self.sort_items(items)

    def preview(self):
        folder = self.folder_path.get().strip()
        if not folder or not os.path.isdir(folder):
            messagebox.showwarning("提示", "请先选择一个有效的目标文件夹！")
            return

        try:
            raw_items = self.scan_items(folder)
            self.items_data = []

            for row in self.tree.get_children():
                self.tree.delete(row)

            file_cnt = 0
            dir_cnt = 0

            for idx, item in enumerate(raw_items):
                extracted, final_disk = self.transform_single_name(item["orig_name"], item["is_dir"], idx)
                item["extracted"] = extracted
                item["final_disk"] = final_disk
                self.items_data.append(item)

                type_label = "文件夹" if item["is_dir"] else "文件"
                if item["is_dir"]:
                    dir_cnt += 1
                else:
                    file_cnt += 1

                self.tree.insert("", tk.END, values=(idx + 1, type_label, item["orig_name"], extracted, final_disk))

            self.status_label.config(text=f"共扫描到 {len(self.items_data)} 项（文件 {file_cnt} 个，文件夹 {dir_cnt} 个）")

        except ValueError:
            messagebox.showerror("参数错误", "截取位置或编号的起始、步长、位数必须是有效的整数！")
        except Exception as e:
            messagebox.showerror("错误", f"扫描预览时出错：\n{e}")

    def copy_result(self):
        if not self.items_data:
            messagebox.showinfo("提示", "当前列表为空，请先预览提取结果！")
            return
        lines = [item["extracted"] for item in self.items_data]
        self.root.clipboard_clear()
        self.root.clipboard_append("\n".join(lines))
        messagebox.showinfo("成功", f"已复制 {len(lines)} 条「提取结果」到剪贴板！")

    def export_txt(self):
        if not self.items_data:
            messagebox.showinfo("提示", "当前列表为空，没有可导出的内容！")
            return
        save_path = filedialog.asksaveasfilename(
            defaultextension=".txt",
            filetypes=[("文本文件", "*.txt"), ("CSV表格", "*.csv")],
            title="保存提取结果"
        )
        if save_path:
            lines = [item["extracted"] for item in self.items_data]
            with open(save_path, "w", encoding="utf-8-sig") as f:
                f.write("\n".join(lines))
            messagebox.showinfo("成功", f"已成功导出至：\n{save_path}")

    def execute_rename(self):
        if not self.items_data:
            messagebox.showinfo("提示", "请先选择文件夹并生成预览！")
            return

        self.preview()

        changes = []
        invalid_chars = set('\\/:*?"<>|')

        for item in self.items_data:
            old_path = item["full_path"]
            new_name = item["final_disk"].strip()

            if not new_name:
                messagebox.showerror("命名错误", f"「{item['orig_name']}」处理后的新名称为空，已中止重命名！")
                return

            if any(c in invalid_chars for c in new_name):
                messagebox.showerror("非法字符", f"新名称「{new_name}」包含系统禁止的符号 (\\ / : * ? \" < > |)，已中止！")
                return

            new_path = os.path.join(item["dir"], new_name)
            if old_path != new_path:
                changes.append((old_path, new_path, item["is_dir"]))

        if not changes:
            messagebox.showinfo("提示", "所有项目的重命名后名称与原名称一致，无需修改。")
            return

        # 包含子文件夹时，按路径深度从深到浅执行重命名，防止先改了父文件夹名导致子文件路径失效
        changes.sort(key=lambda x: x[0].count(os.sep), reverse=True)

        confirm = messagebox.askyesno(
            "确认批量重命名",
            f"即将把 {len(changes)} 个项目重命名为表格第 3 列显示的名称。\n\n操作后支持点击「撤销上次改名」恢复，是否继续？"
        )
        if not confirm:
            return

        existing_targets = [dst for _, dst, _ in changes if os.path.exists(dst) and dst not in {src for src, _, _ in changes}]
        if existing_targets:
            sample = os.path.basename(existing_targets[0])
            messagebox.showerror("名称冲突", f"目标名称已存在（例如：{sample}），为防止覆盖文件，操作已取消！")
            return

        success_history = []
        temp_moves = []
        try:
            for idx, (old_p, new_p, _) in enumerate(changes):
                tmp_p = f"{old_p}.__renaming_tmp_{idx}__"
                os.rename(old_p, tmp_p)
                temp_moves.append((tmp_p, old_p, new_p))

            for tmp_p, old_p, new_p in temp_moves:
                os.rename(tmp_p, new_p)
                success_history.append((new_p, old_p))

            self.last_rename_history = success_history
            messagebox.showinfo("完成", f"成功重命名 {len(success_history)} 个项目！")
            self.preview()

        except Exception as e:
            for new_p, old_p in reversed(success_history):
                if os.path.exists(new_p):
                    os.rename(new_p, old_p)
            for tmp_p, old_p, _ in temp_moves:
                if os.path.exists(tmp_p):
                    os.rename(tmp_p, old_p)
            messagebox.showerror("重命名失败", f"执行过程中发生错误，已自动回滚：\n{e}")

    def undo_rename(self):
        if not self.last_rename_history:
            messagebox.showinfo("提示", "没有可撤销的重命名记录。")
            return

        confirm = messagebox.askyesno("确认撤销", f"确定要将上次重命名的 {len(self.last_rename_history)} 个项目恢复为原名吗？")
        if not confirm:
            return

        restored = 0
        temp_moves = []
        try:
            # 同样按深度从深到浅恢复，保证嵌套文件夹安全还原
            ordered_history = sorted(self.last_rename_history, key=lambda x: x[0].count(os.sep), reverse=True)
            for idx, (current_p, orig_p) in enumerate(ordered_history):
                if os.path.exists(current_p):
                    tmp_p = f"{current_p}.__undo_tmp_{idx}__"
                    os.rename(current_p, tmp_p)
                    temp_moves.append((tmp_p, orig_p))

            for tmp_p, orig_p in temp_moves:
                os.rename(tmp_p, orig_p)
                restored += 1

            self.last_rename_history = []
            messagebox.showinfo("撤销成功", f"已恢复 {restored} 个项目的原名称！")
            self.preview()
        except Exception as e:
            messagebox.showerror("撤销出错", f"部分文件恢复失败：\n{e}")


if __name__ == "__main__":
    root = tk.Tk()
    app = FileFolderToolApp(root)
    root.mainloop()

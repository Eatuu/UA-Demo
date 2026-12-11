import tkinter as tk
from tkinter import messagebox
import winsound
import math
import wave
import struct
import io


class CountdownApp:
    def __init__(self, root):
        self.root = root
        self.root.title("多功能倒计时器")
        self.root.geometry("400x520")
        self.root.resizable(False, False)

        self.phase = "IDLE"
        self.remaining_seconds = 0
        self.work_seconds = 0
        self.delay_seconds = 0
        self.current_round = 0
        self.target_rounds = 1
        self.is_running = False
        self.timer_id = None
        self.active_toast = None

        self.chime_wav_bytes = self._generate_soft_chime()

        self.setup_ui()

    def _generate_soft_chime(self):
        sample_rate = 44100
        notes = [(523.25, 0.22), (783.99, 0.45)]
        buf = io.BytesIO()

        with wave.open(buf, 'wb') as wf:
            wf.setnchannels(1)
            wf.setsampwidth(2)
            wf.setframerate(sample_rate)

            frames = bytearray()
            for freq, duration in notes:
                num_samples = int(sample_rate * duration)
                for i in range(num_samples):
                    t = i / sample_rate
                    attack = min(1.0, i / (sample_rate * 0.015))
                    decay = math.exp(-4.5 * t)
                    envelope = attack * decay

                    val = (
                        0.75 * math.sin(2 * math.pi * freq * t) +
                        0.25 * math.sin(2 * math.pi * (freq * 2) * t)
                    )
                    sample = int(val * envelope * 22000)
                    frames.extend(struct.pack('<h', max(-32768, min(32767, sample))))

            wf.writeframes(frames)

        return buf.getvalue()

    def setup_ui(self):
        self.phase_label = tk.Label(self.root, text="准备就绪", font=("微软雅黑", 12, "bold"), fg="#7f8c8d")
        self.phase_label.pack(pady=(20, 0))

        self.time_label = tk.Label(self.root, text="00:00:00", font=("Helvetica", 42, "bold"), fg="#2c3e50")
        self.time_label.pack(pady=5)

        self.progress_label = tk.Label(self.root, text="当前进度: 0 / 3 组", font=("微软雅黑", 10), fg="#34495e")
        self.progress_label.pack(pady=(0, 10))

        input_frame = tk.LabelFrame(self.root, text="单组倒计时时长", padx=10, pady=8)
        input_frame.pack(pady=5, fill="x", padx=20)

        time_box = tk.Frame(input_frame)
        time_box.pack()

        self.hour_var = tk.StringVar(value="0")
        self.min_var = tk.StringVar(value="5")
        self.sec_var = tk.StringVar(value="0")

        tk.Entry(time_box, textvariable=self.hour_var, width=4, font=("Arial", 12), justify="center").grid(row=0, column=0)
        tk.Label(time_box, text="时").grid(row=0, column=1, padx=5)
        tk.Entry(time_box, textvariable=self.min_var, width=4, font=("Arial", 12), justify="center").grid(row=0, column=2)
        tk.Label(time_box, text="分").grid(row=0, column=3, padx=5)
        tk.Entry(time_box, textvariable=self.sec_var, width=4, font=("Arial", 12), justify="center").grid(row=0, column=4)
        tk.Label(time_box, text="秒").grid(row=0, column=5, padx=5)

        quick_frame = tk.Frame(input_frame)
        quick_frame.pack(pady=(8, 0))

        presets = [("10秒(测试)", 10), ("1分钟", 60), ("5分钟", 300), ("25分钟", 1500)]
        for idx, (text, sec) in enumerate(presets):
            btn = tk.Button(quick_frame, text=text, font=("微软雅黑", 8), command=lambda s=sec: self.set_preset(s))
            btn.grid(row=0, column=idx, padx=3)

        loop_frame = tk.LabelFrame(self.root, text="循环组数与组间延迟", padx=10, pady=8)
        loop_frame.pack(pady=8, fill="x", padx=20)

        tk.Label(loop_frame, text="循环组数:").grid(row=0, column=0, sticky="w", pady=4)
        self.rounds_var = tk.StringVar(value="3")
        self.rounds_entry = tk.Entry(loop_frame, textvariable=self.rounds_var, width=6, justify="center")
        self.rounds_entry.grid(row=0, column=1, padx=5)
        tk.Label(loop_frame, text="组").grid(row=0, column=2, sticky="w")

        self.infinite_var = tk.BooleanVar(value=False)
        tk.Checkbutton(loop_frame, text="无限循环", variable=self.infinite_var, command=self.toggle_infinite).grid(row=0, column=3, padx=(15, 0))

        tk.Label(loop_frame, text="组间延迟:").grid(row=1, column=0, sticky="w", pady=4)
        self.delay_var = tk.StringVar(value="10")
        tk.Entry(loop_frame, textvariable=self.delay_var, width=6, justify="center").grid(row=1, column=1, padx=5)
        tk.Label(loop_frame, text="秒 (每组结束后的倒计时)").grid(row=1, column=2, columnspan=2, sticky="w")

        notify_frame = tk.LabelFrame(self.root, text="提醒设置 (右下角后台浮动通知)", padx=10, pady=6)
        notify_frame.pack(pady=5, fill="x", padx=20)

        self.mute_var = tk.BooleanVar(value=False)
        tk.Checkbutton(
            notify_frame,
            text="静音模式 (仅弹窗)",
            variable=self.mute_var
        ).pack(side="left")

        tk.Button(
            notify_frame,
            text="🔊 试听铃声",
            font=("微软雅黑", 8),
            command=lambda: self.play_chime(force=True)
        ).pack(side="right")

        ctrl_frame = tk.Frame(self.root)
        ctrl_frame.pack(pady=15)

        self.start_btn = tk.Button(ctrl_frame, text="开始", width=8, bg="#2ecc71", fg="white", font=("微软雅黑", 10, "bold"), command=self.start_timer)
        self.start_btn.grid(row=0, column=0, padx=8)

        self.pause_btn = tk.Button(ctrl_frame, text="暂停", width=8, bg="#f39c12", fg="white", font=("微软雅黑", 10, "bold"), command=self.pause_timer)
        self.pause_btn.grid(row=0, column=1, padx=8)

        self.reset_btn = tk.Button(ctrl_frame, text="重置", width=8, bg="#e74c3c", fg="white", font=("微软雅黑", 10, "bold"), command=self.reset_timer)
        self.reset_btn.grid(row=0, column=2, padx=8)

    def toggle_infinite(self):
        if self.infinite_var.get():
            self.rounds_entry.config(state="disabled")
        else:
            self.rounds_entry.config(state="normal")

    def set_preset(self, total_seconds):
        self.reset_timer()
        self.hour_var.set(str(total_seconds // 3600))
        self.min_var.set(str((total_seconds % 3600) // 60))
        self.sec_var.set(str(total_seconds % 60))
        self.update_display(total_seconds)

    def update_display(self, seconds):
        h = seconds // 3600
        m = (seconds % 3600) // 60
        s = seconds % 60
        self.time_label.config(text=f"{h:02d}:{m:02d}:{s:02d}")

    def update_status_ui(self):
        total_str = "∞" if self.infinite_var.get() else str(self.target_rounds)
        self.progress_label.config(text=f"当前进度: 第 {self.current_round} / {total_str} 组")

        if self.phase == "WORK":
            self.phase_label.config(text="🔥 倒计时进行中", fg="#27ae60")
            self.time_label.config(fg="#2c3e50")
        elif self.phase == "DELAY":
            self.phase_label.config(text="⏳ 组间延迟倒计时...", fg="#e67e22")
            self.time_label.config(fg="#e67e22")
        else:
            self.phase_label.config(text="准备就绪", fg="#7f8c8d")
            self.time_label.config(fg="#2c3e50")

    def play_chime(self, force=False):
        if self.mute_var.get() and not force:
            return
        try:
            winsound.PlaySound(self.chime_wav_bytes, winsound.SND_MEMORY | winsound.SND_ASYNC)
        except Exception:
            self.root.bell()

    def show_background_toast(self, title, message, duration=3500):
        self.play_chime()

        if self.active_toast and self.active_toast.winfo_exists():
            self.active_toast.destroy()

        toast = tk.Toplevel(self.root)
        self.active_toast = toast
        toast.overrideredirect(True)
        toast.attributes("-topmost", True)
        toast.configure(bg="#2c3e50", padx=15, pady=12)

        width, height = 290, 95
        screen_w = self.root.winfo_screenwidth()
        screen_h = self.root.winfo_screenheight()
        x = screen_w - width - 20
        y = screen_h - height - 60
        toast.geometry(f"{width}x{height}+{x}+{y}")

        header = tk.Frame(toast, bg="#2c3e50")
        header.pack(fill="x")
        tk.Label(header, text=title, font=("微软雅黑", 10, "bold"), fg="#2ecc71", bg="#2c3e50").pack(side="left")

        close_btn = tk.Button(
            header, text="✕", font=("Arial", 9), fg="#bdc3c7", bg="#2c3e50",
            bd=0, command=toast.destroy, cursor="hand2"
        )
        close_btn.pack(side="right")

        tk.Label(
            toast, text=message, font=("微软雅黑", 9), fg="white",
            bg="#2c3e50", justify="left", wraplength=260
        ).pack(anchor="w", pady=(6, 0))

        toast.after(duration, lambda: toast.destroy() if toast.winfo_exists() else None)

    def start_timer(self):
        if self.is_running:
            return

        if self.phase == "IDLE":
            try:
                h = int(self.hour_var.get() or 0)
                m = int(self.min_var.get() or 0)
                s = int(self.sec_var.get() or 0)
                self.work_seconds = h * 3600 + m * 60 + s
                self.delay_seconds = max(0, int(self.delay_var.get() or 0))
                self.target_rounds = 1 if self.infinite_var.get() else max(1, int(self.rounds_var.get() or 1))
            except ValueError:
                messagebox.showerror("输入错误", "时间、组数和延迟秒数必须为有效整数！")
                return

            if self.work_seconds <= 0:
                return

            self.current_round = 1
            self.phase = "WORK"
            self.remaining_seconds = self.work_seconds

        self.is_running = True
        self.update_status_ui()
        self.tick()

    def tick(self):
        if not self.is_running:
            return

        if self.remaining_seconds > 0:
            self.update_display(self.remaining_seconds)
            self.remaining_seconds -= 1
            self.timer_id = self.root.after(1000, self.tick)
        else:
            self.update_display(0)
            self.handle_phase_complete()

    def handle_phase_complete(self):
        is_infinite = self.infinite_var.get()

        if self.phase == "WORK":
            if not is_infinite and self.current_round >= self.target_rounds:
                self.is_running = False
                self.phase = "IDLE"
                self.phase_label.config(text="✅ 全部组数已完成！", fg="#2ecc71")
                self.show_background_toast(
                    "✅ 全部倒计时完成",
                    f"共完成了 {self.current_round} 组倒计时任务！",
                    duration=5000
                )
                return

            if self.delay_seconds > 0:
                self.show_background_toast(
                    f"⏰ 第 {self.current_round} 组完成",
                    f"进入 {self.delay_seconds} 秒组间延迟倒计时..."
                )
                self.phase = "DELAY"
                self.remaining_seconds = self.delay_seconds
                self.update_status_ui()
                self.tick()
            else:
                self.show_background_toast(
                    f"⏰ 第 {self.current_round} 组完成",
                    f"立即开始第 {self.current_round + 1} 组倒计时！"
                )
                self.current_round += 1
                self.remaining_seconds = self.work_seconds
                self.update_status_ui()
                self.tick()

        elif self.phase == "DELAY":
            self.current_round += 1
            self.phase = "WORK"
            self.remaining_seconds = self.work_seconds
            self.show_background_toast(
                "🔥 延迟结束，开始新一轮",
                f"正在进行第 {self.current_round} 组倒计时！"
            )
            self.update_status_ui()
            self.tick()

    def pause_timer(self):
        if self.is_running and self.timer_id:
            self.root.after_cancel(self.timer_id)
            self.is_running = False
            self.phase_label.config(text="⏸ 已暂停", fg="#f39c12")

    def reset_timer(self):
        if self.timer_id:
            self.root.after_cancel(self.timer_id)
        self.is_running = False
        self.phase = "IDLE"
        self.remaining_seconds = 0
        self.current_round = 0
        self.update_display(0)
        self.phase_label.config(text="准备就绪", fg="#7f8c8d")
        total_str = "∞" if self.infinite_var.get() else self.rounds_var.get()
        self.progress_label.config(text=f"当前进度: 0 / {total_str} 组")


if __name__ == "__main__":
    root = tk.Tk()
    app = CountdownApp(root)
    root.mainloop()

#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""
简单的测试程序 - 用于测试 Frida Hook

这个程序会每隔几秒弹出一个 MessageBox，
你可以用 03_hook_messagebox.js 来拦截它。

使用方法：
1. 运行这个程序：python test_messagebox.py
2. 在另一个终端运行：frida -n python.exe -l 03_hook_messagebox.js
3. 观察 Frida 如何拦截 MessageBox 调用
"""

import ctypes
import time

# 加载 user32.dll
user32 = ctypes.windll.user32

# MessageBox 类型常量
MB_OK = 0x00000000
MB_OKCANCEL = 0x00000001
MB_YESNO = 0x00000004
MB_ICONINFORMATION = 0x00000040
MB_ICONWARNING = 0x00000030
MB_ICONERROR = 0x00000010

print("=" * 60)
print("Frida 测试程序 - MessageBox 弹窗")
print("=" * 60)
print("\n说明：")
print("1. 这个程序会每隔 5 秒弹出一个 MessageBox")
print("2. 请在另一个终端运行 Frida 脚本来拦截：")
print("   frida -n python.exe -l 03_hook_messagebox.js")
print("\n按 Ctrl+C 可以退出程序\n")
print("=" * 60)

counter = 1

try:
    while True:
        print(f"\n[{time.strftime('%H:%M:%S')}] 第 {counter} 次弹窗...")

        # 调用 MessageBoxW（Unicode 版本）
        result = user32.MessageBoxW(
            0,  # hWnd (NULL = 桌面窗口)
            f"这是第 {counter} 次测试弹窗\n\n如果 Frida 正在运行，它会拦截这个调用！",  # 消息内容
            f"Frida 测试 #{counter}",  # 标题
            MB_OK | MB_ICONINFORMATION  # 类型
        )

        print(f"   用户点击了按钮，返回值: {result}")

        counter += 1

        # 等待 5 秒
        print("   等待 5 秒...")
        time.sleep(5)

except KeyboardInterrupt:
    print("\n\n程序已退出。")

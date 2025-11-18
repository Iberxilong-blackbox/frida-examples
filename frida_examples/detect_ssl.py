#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
SSL 库检测工具
用于检测目标程序使用的 SSL/TLS 库（Schannel、BoringSSL、OpenSSL 等）
"""

import frida
import sys
import time

def on_message(message, data):
    """处理 Frida 脚本的消息"""
    if message['type'] == 'send':
        print(message['payload'])
    elif message['type'] == 'error':
        print(f"[错误] {message['stack']}")

def main():
    print("=" * 60)
    print("SSL/TLS 库检测工具")
    print("=" * 60)
    print()
    print("本工具将检测目标程序使用的 SSL 库类型")
    print("支持检测: Schannel, BoringSSL, OpenSSL, WinHTTP")
    print()

    # 选择附加方式
    print("请选择附加方式:")
    print("1. 附加到运行中的进程 (通过进程名)")
    print("2. 附加到运行中的进程 (通过 PID)")
    print("3. 启动新进程并注入")
    print()

    attach_choice = input("请输入选项 (1-3): ").strip()

    session = None

    try:
        if attach_choice == '1':
            # 通过进程名附加
            process_name = input("\n请输入进程名 (例如: chrome.exe): ").strip()
            print(f"\n⏳ 正在附加到进程: {process_name}...")
            session = frida.attach(process_name)

        elif attach_choice == '2':
            # 通过 PID 附加
            pid = int(input("\n请输入进程 PID: ").strip())
            print(f"\n⏳ 正在附加到 PID: {pid}...")
            session = frida.attach(pid)

        elif attach_choice == '3':
            # 启动新进程
            exe_path = input("\n请输入可执行文件路径: ").strip()
            print(f"\n⏳ 正在启动进程: {exe_path}...")
            pid = frida.spawn([exe_path])
            session = frida.attach(pid)
            print(f"✅ 进程已启动 (PID: {pid})")

        else:
            print("❌ 无效的选项")
            return

        print(f"✅ 已附加到进程\n")

        # 读取并加载脚本
        print(f"📜 正在加载检测脚本...")
        with open('detect_ssl_library.js', 'r', encoding='utf-8') as f:
            script_code = f.read()

        script = session.create_script(script_code)
        script.on('message', on_message)
        script.load()

        print("✅ 脚本已加载\n")
        print("=" * 60)
        print("🔍 开始检测...")
        print("=" * 60)
        print()
        print("💡 重要提示:")
        print("   1. 脚本会先检查已加载的 DLL 和函数")
        print("   2. 然后动态监控 SSL 函数调用")
        print("   3. 请在程序中触发 HTTPS 连接（登录、刷新等）")
        print("   4. 观察检测结果")
        print("   5. 按 Ctrl+C 退出")
        print()

        # 如果是 spawn 模式，恢复进程
        if attach_choice == '3':
            frida.resume(pid)
            print("▶️  进程已恢复运行\n")

        # 保持运行
        sys.stdin.read()

    except frida.ProcessNotFoundError:
        print("❌ 找不到指定的进程")
        print("   请确保进程正在运行")
        print()
        print("💡 提示: 使用以下命令查看进程列表:")
        print("   tasklist | findstr \"进程名\"")

    except FileNotFoundError:
        print(f"❌ 找不到脚本文件: detect_ssl_library.js")
        print("   请确保脚本文件在当前目录")

    except KeyboardInterrupt:
        print("\n\n⏹️  用户中断")

    except Exception as e:
        print(f"❌ 发生错误: {e}")

    finally:
        if session:
            session.detach()
            print("\n✅ 已从进程分离")

if __name__ == '__main__':
    main()

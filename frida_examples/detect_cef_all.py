#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
检测所有同名进程是否为CEF程序
解决多进程程序的问题
"""

import frida
import sys

def check_process(pid, name):
    """检查单个进程是否为CEF程序"""
    try:
        print(f"\n{'='*60}")
        print(f"🔍 检测进程: {name} (PID: {pid})")
        print('='*60)

        session = frida.attach(pid)

        script_code = """
        var isCEF = false;
        var cefModules = [];

        Process.enumerateModules().forEach(function(module) {
            var name = module.name.toLowerCase();
            if (name.includes('cef') ||
                name.includes('chrome') ||
                name.includes('chromium') ||
                name.includes('electron')) {
                isCEF = true;
                cefModules.push(module.name);
            }
        });

        if (isCEF) {
            send({
                type: 'cef_detected',
                modules: cefModules,
                mainModule: Process.mainModule.name,
                arch: Process.arch
            });
        } else {
            send({
                type: 'not_cef',
                mainModule: Process.mainModule.name
            });
        }
        """

        script = session.create_script(script_code)

        def on_message(message, data):
            if message['type'] == 'send':
                payload = message['payload']

                if payload['type'] == 'cef_detected':
                    print(f"✅ 这是一个 CEF/Electron 进程！")
                    print(f"   主模块: {payload['mainModule']}")
                    print(f"   架构: {payload['arch']}")
                    print(f"   CEF 模块: {', '.join(payload['modules'])}")
                else:
                    print(f"❌ 不是 CEF 进程")
                    print(f"   主模块: {payload['mainModule']}")

        script.on('message', on_message)
        script.load()

        # 等待脚本执行
        import time
        time.sleep(1)

        session.detach()

    except frida.ProcessNotFoundError:
        print(f"❌ 进程 {pid} 不存在或已退出")
    except Exception as e:
        print(f"⚠️  检测失败: {e}")


def main():
    if len(sys.argv) < 2:
        print("用法:")
        print("  python detect_cef_all.py <进程名>")
        print("  python detect_cef_all.py Code.exe")
        print("  python detect_cef_all.py WeChat.exe")
        sys.exit(1)

    process_name = sys.argv[1]

    print(f"🔎 正在查找所有 {process_name} 进程...\n")

    # 获取所有进程
    device = frida.get_local_device()
    processes = device.enumerate_processes()

    # 筛选匹配的进程
    matched = [p for p in processes if p.name.lower() == process_name.lower()]

    if not matched:
        print(f"❌ 未找到进程: {process_name}")
        print("\n当前运行的进程:")
        for p in processes[:20]:  # 显示前20个
            print(f"  {p.pid:6d}  {p.name}")
        sys.exit(1)

    print(f"找到 {len(matched)} 个 {process_name} 进程\n")

    # 检测每个进程
    cef_processes = []
    for proc in matched:
        check_process(proc.pid, proc.name)

    print(f"\n{'='*60}")
    print("✅ 检测完成！")
    print('='*60)


if __name__ == '__main__':
    main()

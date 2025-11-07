// ===== Frida 入门示例 3: Hook MessageBoxW 函数 =====
// 这个脚本演示如何拦截 Windows API 调用

console.log("🎯 开始 Hook MessageBoxW...\n");

// 查找 MessageBoxW 函数的地址
var messageBoxAddr = Module.findExportByName("user32.dll", "MessageBoxW");

if (messageBoxAddr) {
    console.log("✅ 找到 MessageBoxW 函数地址:", messageBoxAddr);
    console.log("📌 正在安装 Hook...\n");

    // 安装 Hook
    Interceptor.attach(messageBoxAddr, {
        // onEnter: 函数调用前执行
        onEnter: function(args) {
            console.log("╔═════════════════════════════════════════════╗");
            console.log("║ 🔔 检测到 MessageBox 调用！                ║");
            console.log("╠═════════════════════════════════════════════╣");

            // MessageBoxW 的参数：
            // HWND hWnd, LPCWSTR lpText, LPCWSTR lpCaption, UINT uType

            // 读取参数（使用 UTF-16 编码，因为是 MessageBoxW）
            var hWnd = args[0];
            var lpText = args[1].readUtf16String();
            var lpCaption = args[2].readUtf16String();
            var uType = args[3].toInt32();

            console.log("║ 窗口句柄: " + hWnd);
            console.log("║ 标题: " + lpCaption);
            console.log("║ 内容: " + lpText);
            console.log("║ 类型: " + uType);
            console.log("╚═════════════════════════════════════════════╝\n");

            // 可选：修改参数
            // args[2].writeUtf16String("被 Frida 修改的标题！");
        },

        // onLeave: 函数返回后执行
        onLeave: function(retval) {
            console.log("↩️  MessageBox 返回值:", retval.toInt32());
            console.log("   (1=OK, 2=Cancel, 6=Yes, 7=No)\n");
        }
    });

    console.log("✅ Hook 安装成功！");
    console.log("💡 现在请在目标程序中触发 MessageBox（例如点击某个按钮）");
    console.log("   我会拦截并显示消息框的内容！\n");

} else {
    console.log("❌ 未找到 MessageBoxW 函数");
}

console.log("🔄 脚本运行中，按 Ctrl+C 退出...");

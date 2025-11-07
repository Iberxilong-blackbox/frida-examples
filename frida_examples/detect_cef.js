// ===== CEF 程序检测脚本 =====
// 快速判断当前进程是否使用 CEF 框架

console.log("🔍 正在检测 CEF 框架...\n");

var isCEF = false;
var cefModules = [];

// 枚举所有加载的模块
Process.enumerateModules().forEach(function(module) {
    var name = module.name.toLowerCase();

    // 检查是否包含 CEF 相关的关键字
    if (name.includes('cef') ||
        name.includes('chrome') ||
        name.includes('chromium') ||
        name.includes('blink') ||
        name.includes('v8')) {

        isCEF = true;
        cefModules.push({
            name: module.name,
            path: module.path,
            base: module.base,
            size: module.size
        });
    }
});

console.log("═══════════════════════════════════════");
if (isCEF) {
    console.log("✅ 这是一个 CEF 程序！");
    console.log("═══════════════════════════════════════\n");

    console.log("📦 检测到的 CEF 相关模块:\n");
    cefModules.forEach(function(mod, index) {
        console.log("模块 #" + (index + 1) + ":");
        console.log("  名称: " + mod.name);
        console.log("  路径: " + mod.path);
        console.log("  基地址: " + mod.base);
        console.log("  大小: " + (mod.size / 1024 / 1024).toFixed(2) + " MB");
        console.log("");
    });

    // 检查是否有 BoringSSL 相关导出函数
    console.log("🔐 检查 SSL 函数...\n");

    var sslFunctions = [
        "SSL_CTX_new",
        "SSL_CTX_set_keylog_callback",
        "SSL_write",
        "SSL_read",
        "SSL_get_session"
    ];

    var foundFunctions = [];

    sslFunctions.forEach(function(funcName) {
        try {
            var addr = Module.findExportByName(null, funcName);
            if (addr) {
                foundFunctions.push(funcName);
                console.log("  ✅ 找到: " + funcName + " @ " + addr);
            }
        } catch(e) {}
    });

    if (foundFunctions.length > 0) {
        console.log("\n🎯 可以 Hook 这些函数来提取 SSL 密钥！");
    } else {
        console.log("\n⚠️  未找到标准 SSL 函数导出");
        console.log("   （可能 SSL 函数是内部符号，需要用其他方法）");
    }

} else {
    console.log("❌ 这不是 CEF 程序");
    console.log("═══════════════════════════════════════\n");

    console.log("当前进程信息:");
    console.log("  进程名: " + Process.mainModule.name);
    console.log("  路径: " + Process.mainModule.path);
    console.log("");

    console.log("💡 提示: 尝试附加到其他程序，如:");
    console.log("   - Electron 应用（VS Code, Discord, Slack）");
    console.log("   - 使用 CEF 的客户端程序");
    console.log("   - 下载 CEF 示例程序测试");
}

console.log("\n✅ 检测完成！");
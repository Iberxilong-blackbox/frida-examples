// ===== 列出进程的所有模块 =====
// 用于分析程序的架构

console.log("📦 正在枚举所有加载的模块...\n");

var modules = Process.enumerateModules();

console.log("共找到 " + modules.length + " 个模块\n");
console.log("═══════════════════════════════════════\n");

// 显示所有模块
modules.forEach(function(module, index) {
    console.log("模块 #" + (index + 1) + ":");
    console.log("  名称: " + module.name);
    console.log("  路径: " + module.path);
    console.log("  基地址: " + module.base);
    console.log("  大小: " + (module.size / 1024 / 1024).toFixed(2) + " MB");
    console.log("");

    // 只显示前50个，避免输出太多
    if (index >= 49) {
        console.log("... (还有 " + (modules.length - 50) + " 个模块未显示)");
        return;
    }
});

console.log("\n═══════════════════════════════════════");

// 查找可能相关的模块
console.log("\n🔍 查找可能的 Chromium/CEF/Node/V8 相关模块:\n");

var keywords = ['chrom', 'cef', 'node', 'v8', 'electron', 'blink', 'ssl', 'crypto', 'boring'];
var found = [];

modules.forEach(function(module) {
    var name = module.name.toLowerCase();
    keywords.forEach(function(keyword) {
        if (name.includes(keyword)) {
            found.push({
                keyword: keyword,
                name: module.name,
                path: module.path,
                size: module.size
            });
        }
    });
});

if (found.length > 0) {
    console.log("✅ 找到 " + found.length + " 个相关模块:\n");
    found.forEach(function(item, index) {
        console.log((index + 1) + ". " + item.name);
        console.log("   关键字: " + item.keyword);
        console.log("   路径: " + item.path);
        console.log("   大小: " + (item.size / 1024 / 1024).toFixed(2) + " MB");
        console.log("");
    });
} else {
    console.log("❌ 未找到 Chromium/CEF 相关模块");
    console.log("   这可能是一个原生应用程序");
}

console.log("\n✅ 模块枚举完成！");
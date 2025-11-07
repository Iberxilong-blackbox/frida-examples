// ===== Frida 入门示例 2: 列出加载的模块（DLL）=====
// 这个脚本展示如何查看目标进程加载了哪些 DLL

console.log("🔍 正在扫描进程加载的模块...\n");

// 方法1：遍历所有模块
console.log("===== 所有加载的模块 =====");
Process.enumerateModules().forEach(function(module) {
    console.log("📦 " + module.name.padEnd(30) + " → " + module.base);
});

console.log("\n");

// 方法2：查找特定模块
console.log("===== 查找特定模块 =====");

var interestingModules = [
    "kernel32.dll",
    "user32.dll",
    "winhttp.dll",
    "secur32.dll",
    "schannel.dll"
];

interestingModules.forEach(function(moduleName) {
    var module = Process.findModuleByName(moduleName);
    if (module) {
        console.log("✅ 找到: " + moduleName.padEnd(20) + " 基地址: " + module.base);
    } else {
        console.log("❌ 未找到: " + moduleName);
    }
});

console.log("\n✅ 扫描完成！");
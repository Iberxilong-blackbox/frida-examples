// ===== Frida 入门示例 1: Hello World =====
// 这是最简单的 Frida 脚本，仅输出一条消息

console.log("========================================");
console.log("🎉 Frida 脚本已成功注入到目标进程！");
console.log("========================================");
console.log("");
console.log("当前进程信息：");
console.log("  进程名称:", Process.mainModule.name);
console.log("  进程路径:", Process.mainModule.path);
console.log("  进程架构:", Process.arch); // x86 或 x64
console.log("");
console.log("✅ 脚本运行中，按 Ctrl+C 退出...");
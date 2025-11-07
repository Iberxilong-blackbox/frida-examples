// ===== Frida 入门示例 4: 读取和搜索内存 =====
// 这个脚本展示如何读取进程内存和搜索特定字符串

console.log("🔍 开始内存分析...\n");

// ===== 1. 读取模块的一部分内存 =====
console.log("===== 示例 1: 读取模块内存 =====");
var mainModule = Process.mainModule;
console.log("主模块:", mainModule.name);
console.log("基地址:", mainModule.base);
console.log("大小:", mainModule.size, "字节\n");

// 读取前 64 字节（通常是 PE 头的一部分）
try {
    var header = mainModule.base.readByteArray(64);
    console.log("前 64 字节（十六进制）:");
    console.log(hexdump(header, { offset: 0, length: 64, header: true, ansi: true }));
} catch(e) {
    console.log("❌ 无法读取内存:", e.message);
}

console.log("\n");

// ===== 2. 搜索内存中的字符串 =====
console.log("===== 示例 2: 搜索内存中的字符串 =====");
console.log("🔎 搜索字符串 'http' (可能需要一些时间)...\n");

var searchString = "http";
var pattern = Memory.allocUtf8String(searchString);
var matches = Memory.scanSync(mainModule.base, mainModule.size, searchString);

if (matches.length > 0) {
    console.log("✅ 找到", matches.length, "处匹配");
    console.log("显示前 5 个结果:\n");

    matches.slice(0, 5).forEach(function(match, index) {
        console.log("匹配 #" + (index + 1) + ":");
        console.log("  地址:", match.address);

        // 读取匹配位置周围的 32 字节
        try {
            var context = match.address.readByteArray(32);
            console.log(hexdump(context, { offset: 0, length: 32, header: false, ansi: true }));
        } catch(e) {}
        console.log("");
    });
} else {
    console.log("❌ 未找到匹配");
}

// ===== 3. 搜索 UTF-16 字符串（Windows 常用）=====
console.log("\n===== 示例 3: 搜索 UTF-16 字符串 =====");
console.log("🔎 搜索 UTF-16 编码的 '.exe' 字符串...\n");

// 在 Windows 程序中，路径通常是 UTF-16 编码
var utf16Pattern = "2e 00 65 00 78 00 65 00"; // ".exe" 的 UTF-16 LE 十六进制

try {
    var utf16Matches = Memory.scanSync(mainModule.base, mainModule.size, utf16Pattern);

    if (utf16Matches.length > 0) {
        console.log("✅ 找到", utf16Matches.length, "处 UTF-16 '.exe' 匹配");
        console.log("显示前 3 个结果:\n");

        utf16Matches.slice(0, 3).forEach(function(match, index) {
            console.log("匹配 #" + (index + 1) + ":", match.address);

            // 尝试回溯读取完整路径
            try {
                // 从匹配位置往前读 100 字符，往后读 50 字符
                var strStart = match.address.sub(200);
                var possiblePath = strStart.readUtf16String(150);
                if (possiblePath) {
                    console.log("  可能的路径:", possiblePath);
                }
            } catch(e) {}
        });
    } else {
        console.log("❌ 未找到匹配");
    }
} catch(e) {
    console.log("❌ 搜索出错:", e.message);
}

console.log("\n✅ 内存分析完成！");

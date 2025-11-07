// ===== 高级 SSL 函数检测脚本 =====
// 在 libcef.dll 中搜索 SSL 相关函数（即使没有导出符号）

console.log("🔐 开始深度检测 SSL 函数...\n");

// 1. 查找 libcef.dll 模块
var libcef = Process.findModuleByName("libcef.dll");

if (!libcef) {
    console.log("❌ 未找到 libcef.dll");
    console.log("   当前可能不是 CEF 进程，或 libcef.dll 未加载");
} else {
    console.log("✅ 找到 libcef.dll");
    console.log("   路径: " + libcef.path);
    console.log("   基地址: " + libcef.base);
    console.log("   大小: " + (libcef.size / 1024 / 1024).toFixed(2) + " MB\n");

    console.log("═══════════════════════════════════════\n");
    console.log("📋 方法1: 检查导出函数\n");

    // 枚举所有导出函数
    var exports = libcef.enumerateExports();
    var sslExports = [];

    exports.forEach(function(exp) {
        var name = exp.name.toLowerCase();
        if (name.includes('ssl') ||
            name.includes('tls') ||
            name.includes('crypto') ||
            name.includes('encrypt')) {
            sslExports.push(exp);
        }
    });

    if (sslExports.length > 0) {
        console.log("✅ 找到 " + sslExports.length + " 个 SSL 相关导出函数:\n");
        sslExports.slice(0, 20).forEach(function(exp, index) {
            console.log("  " + (index + 1) + ". " + exp.name + " @ " + exp.address);
        });
        if (sslExports.length > 20) {
            console.log("  ... (还有 " + (sslExports.length - 20) + " 个)");
        }
    } else {
        console.log("❌ 未找到导出的 SSL 函数");
        console.log("   这是正常的！BoringSSL 通常不导出符号\n");
    }

    console.log("\n═══════════════════════════════════════\n");
    console.log("📋 方法2: 搜索内存中的函数签名\n");
    console.log("⚠️  这个方法需要一些时间...\n");

    // 搜索 SSL_write 函数的特征字节序列
    // BoringSSL 的 SSL_write 函数开头通常有特定的指令模式

    console.log("🔎 在 libcef.dll 中搜索 BoringSSL 函数特征...");
    console.log("   （这可能需要 10-30 秒，请耐心等待）\n");

    try {
        // 搜索字符串 "SSL" 出现的位置（可能是函数名字符串）
        var pattern = "53 53 4c"; // "SSL" 的 ASCII 十六进制
        var matches = Memory.scanSync(libcef.base, libcef.size, pattern);

        if (matches.length > 0) {
            console.log("✅ 在内存中找到 " + matches.length + " 处 'SSL' 字符串");
            console.log("   显示前 5 个位置:\n");

            matches.slice(0, 5).forEach(function(match, index) {
                console.log("  位置 #" + (index + 1) + ": " + match.address);

                // 尝试读取周围的字符串
                try {
                    var str = match.address.readCString(50);
                    if (str && str.length > 3) {
                        console.log("    内容: " + str);
                    }
                } catch(e) {}
            });
        } else {
            console.log("⚠️  未找到明显的 SSL 字符串");
        }
    } catch(e) {
        console.log("❌ 搜索出错: " + e.message);
    }

    console.log("\n═══════════════════════════════════════\n");
    console.log("📋 方法3: 查找关键 API 导出\n");

    // 检查一些 BoringSSL 可能导出的函数
    var possibleFunctions = [
        "SSL_library_init",
        "SSL_CTX_new",
        "SSL_CTX_free",
        "SSL_new",
        "SSL_free",
        "SSL_write",
        "SSL_read",
        "SSL_connect",
        "SSL_accept",
        "SSL_get_error",
        "SSL_set_bio",
        "BIO_new",
        "BIO_free",
        "ERR_get_error",
        "OPENSSL_init_ssl"
    ];

    var foundFuncs = [];

    possibleFunctions.forEach(function(funcName) {
        try {
            // 先在 libcef.dll 中查找
            var addr = Module.findExportByName("libcef.dll", funcName);
            if (addr) {
                foundFuncs.push({name: funcName, addr: addr, module: "libcef.dll"});
            } else {
                // 如果没找到，在所有模块中查找
                addr = Module.findExportByName(null, funcName);
                if (addr) {
                    foundFuncs.push({name: funcName, addr: addr, module: "未知"});
                }
            }
        } catch(e) {}
    });

    if (foundFuncs.length > 0) {
        console.log("✅ 找到 " + foundFuncs.length + " 个可用的 SSL 函数:\n");
        foundFuncs.forEach(function(func, index) {
            console.log("  " + (index + 1) + ". " + func.name);
            console.log("     地址: " + func.addr);
            console.log("     模块: " + func.module);
            console.log("");
        });

        console.log("🎯 你可以用这些函数来 Hook SSL 流量！");
    } else {
        console.log("❌ 未找到标准的 SSL 函数导出\n");
        console.log("💡 可能的原因:");
        console.log("   1. BoringSSL 函数是内部符号（最常见）");
        console.log("   2. 需要在程序建立 SSL 连接时才能定位函数");
        console.log("   3. 需要使用符号文件或反汇编来定位\n");

        console.log("🔧 建议的解决方案:");
        console.log("   1. 在 Steam 中访问商店页面（触发 HTTPS 连接）");
        console.log("   2. 使用 frida-trace 动态跟踪函数调用");
        console.log("   3. 使用内存模式匹配定位 SSL 函数");
    }
}

console.log("\n═══════════════════════════════════════");
console.log("✅ 检测完成！");
console.log("═══════════════════════════════════════\n");

console.log("💡 提示: 如果要退出，请输入 exit 或 quit");
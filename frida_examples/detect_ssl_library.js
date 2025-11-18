// ===== SSL 库检测脚本 =====
// 用于检测目标程序使用的 SSL/TLS 库
// 支持检测: Schannel, BoringSSL, OpenSSL, WinHTTP

console.log("🔍 SSL/TLS 库检测工具");
console.log("═══════════════════════════════════════\n");

var results = {
    schannel: false,
    boringssl: false,
    openssl: false,
    winhttp: false,
    modules: []
};

// ===== 第一步: 检查加载的模块 =====
console.log("📋 步骤 1: 检查已加载的 DLL 模块\n");

var moduleChecks = [
    { name: "secur32.dll", type: "Schannel" },
    { name: "schannel.dll", type: "Schannel" },
    { name: "libcef.dll", type: "CEF/BoringSSL" },
    { name: "libssl.dll", type: "OpenSSL" },
    { name: "libcrypto.dll", type: "OpenSSL" },
    { name: "ssleay32.dll", type: "OpenSSL (旧版)" },
    { name: "libeay32.dll", type: "OpenSSL (旧版)" },
    { name: "winhttp.dll", type: "WinHTTP" },
    { name: "wininet.dll", type: "WinINet" }
];

moduleChecks.forEach(function(check) {
    var module = Process.findModuleByName(check.name);
    if (module) {
        console.log("✅ 找到: " + check.name + " (" + check.type + ")");
        console.log("   路径: " + module.path);
        console.log("   基址: " + module.base);
        console.log("   大小: " + (module.size / 1024 / 1024).toFixed(2) + " MB\n");

        results.modules.push({
            name: check.name,
            type: check.type,
            path: module.path
        });

        if (check.type === "Schannel") {
            results.schannel = true;
        } else if (check.type.includes("BoringSSL")) {
            results.boringssl = true;
        } else if (check.type.includes("OpenSSL")) {
            results.openssl = true;
        } else if (check.type === "WinHTTP") {
            results.winhttp = true;
        }
    }
});

if (results.modules.length === 0) {
    console.log("⚠️  未找到任何已知的 SSL 库模块");
    console.log("   可能原因:");
    console.log("   1. SSL 库尚未加载（需要触发 HTTPS 连接）");
    console.log("   2. 使用了静态链接的 SSL 库");
    console.log("   3. 使用了自定义加密实现\n");
}

console.log("═══════════════════════════════════════\n");

// ===== 第二步: 检查关键函数是否存在 =====
console.log("📋 步骤 2: 检查关键 SSL 函数\n");

// Schannel 函数
var schannelFunctions = [
    "InitializeSecurityContextW",
    "InitializeSecurityContextA",
    "EncryptMessage",
    "DecryptMessage",
    "AcquireCredentialsHandleW",
    "QueryContextAttributesW"
];

console.log("🔐 Schannel 函数检测:");
var schannelFound = 0;
schannelFunctions.forEach(function(funcName) {
    var addr = Module.findExportByName("secur32.dll", funcName);
    if (addr) {
        console.log("  ✅ " + funcName + " @ " + addr);
        schannelFound++;
    }
});

if (schannelFound > 0) {
    console.log("  ➡️  检测到 " + schannelFound + " 个 Schannel 函数\n");
    results.schannel = true;
} else {
    console.log("  ❌ 未找到 Schannel 函数\n");
}

// BoringSSL/OpenSSL 函数
var opensslFunctions = [
    "SSL_library_init",
    "SSL_CTX_new",
    "SSL_new",
    "SSL_write",
    "SSL_read",
    "SSL_connect",
    "OPENSSL_init_ssl"
];

console.log("🔐 OpenSSL/BoringSSL 函数检测:");
var opensslFound = 0;
opensslFunctions.forEach(function(funcName) {
    // 先在 libcef.dll 中查找
    var addr = Module.findExportByName("libcef.dll", funcName);
    if (!addr) {
        // 再在其他模块中查找
        addr = Module.findExportByName(null, funcName);
    }
    if (addr) {
        console.log("  ✅ " + funcName + " @ " + addr);
        opensslFound++;
    }
});

if (opensslFound > 0) {
    console.log("  ➡️  检测到 " + opensslFound + " 个 OpenSSL/BoringSSL 函数\n");
    results.openssl = true;
    results.boringssl = true;
} else {
    console.log("  ❌ 未找到 OpenSSL/BoringSSL 函数\n");
}

// WinHTTP 函数
var winhttpFunctions = [
    "WinHttpConnect",
    "WinHttpOpenRequest",
    "WinHttpSendRequest",
    "WinHttpReceiveResponse"
];

console.log("🔐 WinHTTP 函数检测:");
var winhttpFound = 0;
winhttpFunctions.forEach(function(funcName) {
    var addr = Module.findExportByName("winhttp.dll", funcName);
    if (addr) {
        console.log("  ✅ " + funcName + " @ " + addr);
        winhttpFound++;
    }
});

if (winhttpFound > 0) {
    console.log("  ➡️  检测到 " + winhttpFound + " 个 WinHTTP 函数\n");
    results.winhttp = true;
} else {
    console.log("  ❌ 未找到 WinHTTP 函数\n");
}

console.log("═══════════════════════════════════════\n");

// ===== 第三步: 动态监控函数调用 =====
console.log("📋 步骤 3: 动态监控 SSL 函数调用\n");
console.log("⏳ 开始监控... (请在程序中触发 HTTPS 连接)\n");

var callDetected = {
    schannel: false,
    openssl: false,
    winhttp: false
};

// 监控 Schannel
if (results.schannel) {
    var DecryptMessage = Module.findExportByName("secur32.dll", "DecryptMessage");
    if (DecryptMessage) {
        Interceptor.attach(DecryptMessage, {
            onEnter: function(args) {
                if (!callDetected.schannel) {
                    console.log("🎯 检测到 Schannel DecryptMessage 调用!");
                    console.log("   ✅ 确认: 程序使用 Schannel 进行 SSL/TLS 通信\n");
                    callDetected.schannel = true;
                }
            }
        });
    }

    var EncryptMessage = Module.findExportByName("secur32.dll", "EncryptMessage");
    if (EncryptMessage) {
        Interceptor.attach(EncryptMessage, {
            onEnter: function(args) {
                if (!callDetected.schannel) {
                    console.log("🎯 检测到 Schannel EncryptMessage 调用!");
                    console.log("   ✅ 确认: 程序使用 Schannel 进行 SSL/TLS 通信\n");
                    callDetected.schannel = true;
                }
            }
        });
    }
}

// 监控 OpenSSL/BoringSSL
var SSL_write = Module.findExportByName(null, "SSL_write");
if (SSL_write) {
    Interceptor.attach(SSL_write, {
        onEnter: function(args) {
            if (!callDetected.openssl) {
                console.log("🎯 检测到 SSL_write 调用!");
                console.log("   ✅ 确认: 程序使用 OpenSSL/BoringSSL 进行 SSL/TLS 通信\n");
                callDetected.openssl = true;
            }
        }
    });
}

var SSL_read = Module.findExportByName(null, "SSL_read");
if (SSL_read) {
    Interceptor.attach(SSL_read, {
        onEnter: function(args) {
            if (!callDetected.openssl) {
                console.log("🎯 检测到 SSL_read 调用!");
                console.log("   ✅ 确认: 程序使用 OpenSSL/BoringSSL 进行 SSL/TLS 通信\n");
                callDetected.openssl = true;
            }
        }
    });
}

// 监控 WinHTTP
if (results.winhttp) {
    var WinHttpSendRequest = Module.findExportByName("winhttp.dll", "WinHttpSendRequest");
    if (WinHttpSendRequest) {
        Interceptor.attach(WinHttpSendRequest, {
            onEnter: function(args) {
                if (!callDetected.winhttp) {
                    console.log("🎯 检测到 WinHttpSendRequest 调用!");
                    console.log("   ✅ 确认: 程序使用 WinHTTP 进行网络通信\n");
                    callDetected.winhttp = true;
                }
            }
        });
    }
}

console.log("═══════════════════════════════════════\n");

// ===== 总结 =====
setTimeout(function() {
    console.log("📊 检测总结");
    console.log("═══════════════════════════════════════\n");

    console.log("已加载的 SSL 库:");
    if (results.modules.length > 0) {
        results.modules.forEach(function(mod) {
            console.log("  • " + mod.name + " (" + mod.type + ")");
        });
    } else {
        console.log("  • 无");
    }
    console.log("");

    console.log("检测到的 SSL 实现:");
    var detected = [];
    if (results.schannel) detected.push("Schannel");
    if (results.boringssl) detected.push("BoringSSL");
    if (results.openssl) detected.push("OpenSSL");
    if (results.winhttp) detected.push("WinHTTP");

    if (detected.length > 0) {
        detected.forEach(function(lib) {
            console.log("  • " + lib);
        });
    } else {
        console.log("  • 无法确定");
    }
    console.log("");

    console.log("═══════════════════════════════════════\n");

    console.log("💡 建议的抓包方案:\n");

    if (callDetected.schannel || results.schannel) {
        console.log("✅ 推荐使用 Schannel Hook 方案:");
        console.log("   • hook_schannel_decrypt.js");
        console.log("   • hook_schannel_encrypt.js");
        console.log("   ➡️  可以直接捕获明文数据\n");
    }

    if (callDetected.openssl || results.boringssl || results.openssl) {
        console.log("✅ 推荐使用 SSLKEYLOGFILE 方案:");
        console.log("   1. 设置环境变量: SSLKEYLOGFILE");
        console.log("   2. 使用 Wireshark 解密");
        console.log("   ➡️  参考: HTTPS流量抓包完全指南.md\n");
    }

    if (callDetected.winhttp || results.winhttp) {
        console.log("✅ 推荐使用 WinHTTP Hook 方案:");
        console.log("   • 06_simple_winhttp_monitor.js");
        console.log("   ➡️  可以直接捕获 HTTP 请求和响应\n");
    }

    if (!callDetected.schannel && !callDetected.openssl && !callDetected.winhttp) {
        console.log("⚠️  尚未检测到 SSL 函数调用");
        console.log("   请在程序中执行以下操作:");
        console.log("   1. 登录账号");
        console.log("   2. 访问需要网络的功能");
        console.log("   3. 刷新数据");
        console.log("   然后观察上方是否有新的检测结果\n");
    }

    console.log("═══════════════════════════════════════\n");
    console.log("✅ 检测完成！");
    console.log("   脚本将继续监控，按 Ctrl+C 退出\n");

}, 3000);

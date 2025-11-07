// ===== Frida 入门示例 6: 简化版 WinHTTP 监控 =====
// 这是你文档中完整脚本的简化版，更容易理解

console.log("🌐 开始监控 WinHTTP 流量...\n");

// ===== 1. Hook WinHttpConnect - 监控连接 =====
var WinHttpConnect = Module.findExportByName("winhttp.dll", "WinHttpConnect");

if (WinHttpConnect) {
    console.log("✅ 成功 Hook WinHttpConnect\n");

    Interceptor.attach(WinHttpConnect, {
        onEnter: function(args) {
            // WinHttpConnect 参数：
            // HINTERNET WinHttpConnect(
            //   HINTERNET hSession,      // [in] 会话句柄
            //   LPCWSTR pswzServerName, // [in] 服务器名称 ⭐
            //   INTERNET_PORT nServerPort, // [in] 端口 ⭐
            //   DWORD dwReserved
            // );

            this.serverName = args[1].readUtf16String();
            this.port = args[2].toInt32();
        },
        onLeave: function(retval) {
            if (!retval.isNull()) {
                console.log("═══════════════════════════════════════");
                console.log("🔗 新连接");
                console.log("   服务器: " + this.serverName);
                console.log("   端口: " + this.port);
                console.log("═══════════════════════════════════════\n");
            }
        }
    });
} else {
    console.log("❌ 未找到 winhttp.dll，目标程序可能不使用 WinHTTP");
}

// ===== 2. Hook WinHttpOpenRequest - 监控请求 =====
var WinHttpOpenRequest = Module.findExportByName("winhttp.dll", "WinHttpOpenRequest");

if (WinHttpOpenRequest) {
    console.log("✅ 成功 Hook WinHttpOpenRequest\n");

    Interceptor.attach(WinHttpOpenRequest, {
        onEnter: function(args) {
            // WinHttpOpenRequest 参数：
            // HINTERNET WinHttpOpenRequest(
            //   HINTERNET hConnect,
            //   LPCWSTR pwszVerb,       // [in] HTTP 方法（GET/POST）⭐
            //   LPCWSTR pwszObjectName, // [in] 请求路径 ⭐
            //   LPCWSTR pwszVersion,
            //   LPCWSTR pwszReferrer,
            //   LPCWSTR *ppwszAcceptTypes,
            //   DWORD dwFlags
            // );

            this.verb = args[1].isNull() ? "GET" : args[1].readUtf16String();
            this.path = args[2].isNull() ? "/" : args[2].readUtf16String();
        },
        onLeave: function(retval) {
            console.log("───────────────────────────────────────");
            console.log("📤 新请求");
            console.log("   方法: " + this.verb);
            console.log("   路径: " + this.path);
            console.log("───────────────────────────────────────\n");
        }
    });
}

// ===== 3. Hook WinHttpSendRequest - 监控发送 =====
var WinHttpSendRequest = Module.findExportByName("winhttp.dll", "WinHttpSendRequest");

if (WinHttpSendRequest) {
    console.log("✅ 成功 Hook WinHttpSendRequest\n");

    Interceptor.attach(WinHttpSendRequest, {
        onEnter: function(args) {
            // WinHttpSendRequest 参数：
            // BOOL WinHttpSendRequest(
            //   HINTERNET hRequest,
            //   LPCWSTR lpszHeaders,
            //   DWORD dwHeadersLength,
            //   LPVOID lpOptional,          // [in] 请求体（POST 数据）⭐
            //   DWORD dwOptionalLength,     // [in] 请求体长度 ⭐
            //   DWORD dwTotalLength,
            //   DWORD_PTR dwContext
            // );

            var lpOptional = args[3];
            var dwOptionalLength = args[4].toInt32();

            if (dwOptionalLength > 0 && !lpOptional.isNull()) {
                console.log("📦 发送数据:");

                try {
                    // 尝试作为文本读取
                    var body = lpOptional.readUtf8String(dwOptionalLength);
                    console.log("   " + body.substring(0, 200));
                    if (body.length > 200) {
                        console.log("   ... (还有 " + (body.length - 200) + " 字符)");
                    }
                } catch(e) {
                    // 如果不是文本，显示为二进制
                    console.log("   <二进制数据, " + dwOptionalLength + " 字节>");
                }

                console.log("");
            }
        }
    });
}

// ===== 4. Hook WinHttpReadData - 监控响应 =====
var WinHttpReadData = Module.findExportByName("winhttp.dll", "WinHttpReadData");

if (WinHttpReadData) {
    console.log("✅ 成功 Hook WinHttpReadData\n");

    Interceptor.attach(WinHttpReadData, {
        onEnter: function(args) {
            // WinHttpReadData 参数：
            // BOOL WinHttpReadData(
            //   HINTERNET hRequest,
            //   LPVOID lpBuffer,              // [out] 接收缓冲区 ⭐
            //   DWORD dwNumberOfBytesToRead,
            //   LPDWORD lpdwNumberOfBytesRead // [out] 实际读取字节数 ⭐
            // );

            this.lpBuffer = args[1];
            this.lpdwRead = args[3];
        },
        onLeave: function(retval) {
            if (retval.toInt32() === 1) { // TRUE
                try {
                    var bytesRead = this.lpdwRead.readU32();

                    if (bytesRead > 0) {
                        console.log("📥 接收数据 (" + bytesRead + " 字节):");

                        // 读取缓冲区内容
                        var data = this.lpBuffer.readByteArray(bytesRead);

                        // 尝试解析为文本
                        try {
                            var text = "";
                            var bytes = new Uint8Array(data);
                            for (var i = 0; i < bytes.length; i++) {
                                text += String.fromCharCode(bytes[i]);
                            }

                            // 如果是 JSON，格式化输出
                            if (text.trim().startsWith("{") || text.trim().startsWith("[")) {
                                try {
                                    var json = JSON.parse(text);
                                    console.log("   " + JSON.stringify(json, null, 2));
                                } catch(e) {
                                    // 不是有效的 JSON，直接输出
                                    console.log("   " + text.substring(0, 300));
                                }
                            } else {
                                console.log("   " + text.substring(0, 300));
                            }
                        } catch(e) {
                            console.log("   <二进制数据>");
                        }

                        console.log("");
                    }
                } catch(e) {}
            }
        }
    });
}

console.log("═══════════════════════════════════════");
console.log("✅ 所有 Hook 安装完成！");
console.log("💡 现在请在目标程序中触发网络请求");
console.log("🔄 脚本运行中，按 Ctrl+C 退出...");
console.log("═══════════════════════════════════════\n");

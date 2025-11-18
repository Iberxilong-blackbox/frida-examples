// ===== Schannel EncryptMessage Hook =====
// 用于捕获 Schannel 加密前的明文数据
// 适用于使用 Windows 原生 SSL 的程序

console.log("🔐 开始 Hook Schannel EncryptMessage...\n");

// 检查 secur32.dll 是否加载
var secur32 = Process.findModuleByName("secur32.dll");
if (!secur32) {
    console.log("❌ secur32.dll 未加载");
    console.log("   等待模块加载...\n");
}

// 等待模块加载的函数
function waitForModule(moduleName, callback) {
    var interval = setInterval(function() {
        var module = Process.findModuleByName(moduleName);
        if (module) {
            clearInterval(interval);
            console.log("✅ 模块已加载: " + moduleName);
            callback();
        }
    }, 500);
}

// 主 Hook 逻辑
function hookSchannel() {
    console.log("═══════════════════════════════════════");
    console.log("📋 开始 Hook Schannel 函数");
    console.log("═══════════════════════════════════════\n");

    // 查找 EncryptMessage 函数
    var EncryptMessage = Module.findExportByName("secur32.dll", "EncryptMessage");

    if (!EncryptMessage) {
        console.log("❌ 未找到 EncryptMessage 函数");
        return;
    }

    console.log("✅ 找到 EncryptMessage: " + EncryptMessage);
    console.log("");

    // Hook EncryptMessage
    Interceptor.attach(EncryptMessage, {
        onEnter: function(args) {
            // EncryptMessage 函数签名:
            // SECURITY_STATUS EncryptMessage(
            //   PCtxtHandle    phContext,      // args[0]
            //   ULONG          fQOP,           // args[1]
            //   PSecBufferDesc pMessage,       // args[2]
            //   ULONG          MessageSeqNo    // args[3]
            // );

            this.pMessage = args[2];
            this.timestamp = new Date().toISOString();

            console.log("───────────────────────────────────────");
            console.log("📤 [" + this.timestamp + "] EncryptMessage 调用");
            console.log("───────────────────────────────────────");

            try {
                // 解析 SecBufferDesc 结构
                var pMessage = ptr(this.pMessage);
                var cBuffers = pMessage.add(4).readU32();  // 缓冲区数量
                var pBuffers = pMessage.add(8).readPointer();  // 缓冲区数组指针

                console.log("缓冲区数量: " + cBuffers);

                // 遍历所有缓冲区
                for (var i = 0; i < cBuffers; i++) {
                    var ptrSize = Process.pointerSize;
                    var bufferOffset = (ptrSize === 8) ? (i * 24) : (i * 16);

                    var pBuffer = pBuffers.add(bufferOffset);
                    var cbBuffer = pBuffer.readU32();
                    var BufferType = pBuffer.add(4).readU32();
                    var pvBuffer = pBuffer.add(8).readPointer();

                    // SECBUFFER_DATA = 1 (包含应用数据)
                    if (BufferType === 1 && cbBuffer > 0 && !pvBuffer.isNull()) {
                        console.log("\n[缓冲区 #" + i + "]");
                        console.log("  类型: SECBUFFER_DATA");
                        console.log("  大小: " + cbBuffer + " 字节");

                        // 读取加密前的数据
                        var plaintextData = pvBuffer.readByteArray(Math.min(cbBuffer, 1024));

                        // 尝试解析为文本
                        try {
                            var text = pvBuffer.readUtf8String(Math.min(cbBuffer, 1024));
                            if (text && text.length > 0) {
                                console.log("\n📄 加密前的文本:");
                                console.log("─────────────────────────────────────");
                                console.log(text);
                                console.log("─────────────────────────────────────");
                            }
                        } catch(e) {}

                        // 显示十六进制
                        console.log("\n🔍 十六进制数据 (前256字节):");
                        console.log(hexdump(plaintextData, {
                            offset: 0,
                            length: Math.min(cbBuffer, 256),
                            header: true,
                            ansi: false
                        }));
                    }
                }

                console.log("\n═══════════════════════════════════════\n");

            } catch(e) {
                console.log("❌ 解析错误: " + e.message);
            }
        },
        onLeave: function(retval) {
            // SEC_E_OK = 0x00000000
            if (retval.toInt32() === 0) {
                // 加密成功
            } else {
                console.log("⚠️  EncryptMessage 返回错误: 0x" + retval.toString(16));
            }
        }
    });

    console.log("✅ EncryptMessage Hook 已安装");
    console.log("⏳ 等待 HTTPS 流量...\n");
}

// 启动
if (secur32) {
    hookSchannel();
} else {
    waitForModule("secur32.dll", hookSchannel);
}
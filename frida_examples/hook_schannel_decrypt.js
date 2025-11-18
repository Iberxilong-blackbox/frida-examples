// ===== Schannel DecryptMessage Hook =====
// 用于捕获 Schannel 解密后的明文数据
// 适用于使用 Windows 原生 SSL 的程序

console.log("🔐 开始 Hook Schannel DecryptMessage...\n");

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

    // 查找 DecryptMessage 函数
    var DecryptMessage = Module.findExportByName("secur32.dll", "DecryptMessage");

    if (!DecryptMessage) {
        console.log("❌ 未找到 DecryptMessage 函数");
        return;
    }

    console.log("✅ 找到 DecryptMessage: " + DecryptMessage);
    console.log("");

    // Hook DecryptMessage
    Interceptor.attach(DecryptMessage, {
        onEnter: function(args) {
            // DecryptMessage 函数签名:
            // SECURITY_STATUS DecryptMessage(
            //   PCtxtHandle    phContext,      // args[0]
            //   PSecBufferDesc pMessage,       // args[1]
            //   ULONG          MessageSeqNo,   // args[2]
            //   PULONG         pfQOP           // args[3]
            // );

            this.pMessage = args[1];
            this.timestamp = new Date().toISOString();
        },
        onLeave: function(retval) {
            // SEC_E_OK = 0x00000000
            if (retval.toInt32() === 0) {
                console.log("───────────────────────────────────────");
                console.log("📥 [" + this.timestamp + "] DecryptMessage 成功");
                console.log("───────────────────────────────────────");

                try {
                    // 解析 SecBufferDesc 结构
                    // typedef struct _SecBufferDesc {
                    //   ULONG      ulVersion;  // +0
                    //   ULONG      cBuffers;   // +4
                    //   PSecBuffer pBuffers;   // +8 (指针)
                    // } SecBufferDesc;

                    var pMessage = ptr(this.pMessage);
                    var cBuffers = pMessage.add(4).readU32();  // 缓冲区数量
                    var pBuffers = pMessage.add(8).readPointer();  // 缓冲区数组指针

                    console.log("缓冲区数量: " + cBuffers);

                    // 遍历所有缓冲区
                    for (var i = 0; i < cBuffers; i++) {
                        // typedef struct _SecBuffer {
                        //   ULONG cbBuffer;    // +0  大小
                        //   ULONG BufferType;  // +4  类型
                        //   PVOID pvBuffer;    // +8  数据指针
                        // } SecBuffer;

                        var bufferOffset = i * 16;  // 每个 SecBuffer 16 字节 (32位) 或 24 字节 (64位)

                        // 根据架构调整偏移
                        var ptrSize = Process.pointerSize;
                        if (ptrSize === 8) {
                            // 64位: cbBuffer(4) + padding(4) + BufferType(4) + padding(4) + pvBuffer(8) = 24
                            bufferOffset = i * 24;
                        }

                        var pBuffer = pBuffers.add(bufferOffset);
                        var cbBuffer = pBuffer.readU32();
                        var BufferType = pBuffer.add(4).readU32();
                        var pvBuffer = pBuffer.add(8).readPointer();

                        // SECBUFFER_DATA = 1 (包含应用数据)
                        if (BufferType === 1 && cbBuffer > 0 && !pvBuffer.isNull()) {
                            console.log("\n[缓冲区 #" + i + "]");
                            console.log("  类型: SECBUFFER_DATA");
                            console.log("  大小: " + cbBuffer + " 字节");

                            // 读取解密后的数据
                            var decryptedData = pvBuffer.readByteArray(Math.min(cbBuffer, 1024));

                            // 尝试解析为文本
                            try {
                                var text = pvBuffer.readUtf8String(Math.min(cbBuffer, 1024));
                                if (text && text.length > 0) {
                                    console.log("\n📄 解密后的文本:");
                                    console.log("─────────────────────────────────────");
                                    console.log(text);
                                    console.log("─────────────────────────────────────");
                                }
                            } catch(e) {}

                            // 显示十六进制
                            console.log("\n🔍 十六进制数据 (前256字节):");
                            console.log(hexdump(decryptedData, {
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
            }
        }
    });

    console.log("✅ DecryptMessage Hook 已安装");
    console.log("⏳ 等待 HTTPS 流量...\n");
}

// 启动
if (secur32) {
    hookSchannel();
} else {
    waitForModule("secur32.dll", hookSchannel);
}
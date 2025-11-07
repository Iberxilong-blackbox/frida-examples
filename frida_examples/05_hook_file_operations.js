// ===== Frida 入门示例 5: 监控文件操作 =====
// 监控程序打开、读取、写入了哪些文件

console.log("📂 开始监控文件操作...\n");

// ===== Hook CreateFileW =====
var createFileW = Module.findExportByName("kernel32.dll", "CreateFileW");

if (createFileW) {
    console.log("✅ Hook CreateFileW");

    Interceptor.attach(createFileW, {
        onEnter: function(args) {
            // CreateFileW 的参数：
            // HANDLE CreateFileW(
            //   LPCWSTR lpFileName,              // [in] 文件名
            //   DWORD dwDesiredAccess,          // [in] 访问模式
            //   DWORD dwShareMode,              // [in] 共享模式
            //   LPSECURITY_ATTRIBUTES lpSecurityAttributes,
            //   DWORD dwCreationDisposition,    // [in] 创建方式
            //   DWORD dwFlagsAndAttributes,
            //   HANDLE hTemplateFile
            // );

            var fileName = args[0].readUtf16String();
            var desiredAccess = args[1].toInt32();

            // 过滤掉系统文件和设备
            if (fileName && !fileName.includes("\\Device\\") && !fileName.includes("CONOUT$")) {
                this.fileName = fileName;

                var accessMode = "";
                if (desiredAccess & 0x80000000) accessMode += "读 ";
                if (desiredAccess & 0x40000000) accessMode += "写 ";

                console.log("╔═════════════════════════════════════════════");
                console.log("║ 📖 CreateFile 调用");
                console.log("║ 文件: " + fileName);
                console.log("║ 模式: " + accessMode);
            }
        },
        onLeave: function(retval) {
            if (this.fileName) {
                var handle = retval.toString();
                if (handle !== "0xffffffffffffffff" && handle !== "0xffffffff") {
                    console.log("║ ✅ 成功打开，句柄: " + handle);
                } else {
                    console.log("║ ❌ 打开失败");
                }
                console.log("╚═════════════════════════════════════════════\n");
            }
        }
    });
}

// ===== Hook ReadFile =====
var readFile = Module.findExportByName("kernel32.dll", "ReadFile");

if (readFile) {
    console.log("✅ Hook ReadFile");

    Interceptor.attach(readFile, {
        onEnter: function(args) {
            // ReadFile 参数：
            // BOOL ReadFile(
            //   HANDLE hFile,                    // [in] 文件句柄
            //   LPVOID lpBuffer,                 // [out] 缓冲区
            //   DWORD nNumberOfBytesToRead,      // [in] 要读取的字节数
            //   LPDWORD lpNumberOfBytesRead,     // [out] 实际读取的字节数
            //   LPOVERLAPPED lpOverlapped
            // );

            this.handle = args[0];
            this.buffer = args[1];
            this.bytesToRead = args[2].toInt32();
            this.bytesReadPtr = args[3];
        },
        onLeave: function(retval) {
            if (retval.toInt32() !== 0 && this.bytesReadPtr) {
                try {
                    var bytesRead = this.bytesReadPtr.readU32();
                    if (bytesRead > 0 && bytesRead <= 1024) { // 只显示小文件读取
                        console.log("📖 ReadFile: 读取了", bytesRead, "字节");
                    }
                } catch(e) {}
            }
        }
    });
}

// ===== Hook WriteFile =====
var writeFile = Module.findExportByName("kernel32.dll", "WriteFile");

if (writeFile) {
    console.log("✅ Hook WriteFile");

    Interceptor.attach(writeFile, {
        onEnter: function(args) {
            // WriteFile 参数类似 ReadFile
            this.handle = args[0];
            this.buffer = args[1];
            this.bytesToWrite = args[2].toInt32();
            this.bytesWrittenPtr = args[3];

            // 读取要写入的数据（前 100 字节）
            if (this.bytesToWrite > 0 && this.bytesToWrite <= 1024) {
                try {
                    var dataToWrite = this.buffer.readByteArray(Math.min(this.bytesToWrite, 100));
                    this.dataPreview = dataToWrite;
                } catch(e) {}
            }
        },
        onLeave: function(retval) {
            if (retval.toInt32() !== 0 && this.bytesWrittenPtr) {
                try {
                    var bytesWritten = this.bytesWrittenPtr.readU32();
                    if (bytesWritten > 0 && bytesWritten <= 1024) {
                        console.log("✍️  WriteFile: 写入了", bytesWritten, "字节");

                        if (this.dataPreview) {
                            console.log("   数据预览:");
                            console.log(hexdump(this.dataPreview, { offset: 0, length: 100, header: false, ansi: true }));
                        }
                    }
                } catch(e) {}
            }
        }
    });
}

console.log("\n✅ 文件操作监控已启动！");
console.log("💡 现在请在目标程序中执行文件操作（打开、读取、保存文件等）\n");
console.log("🔄 脚本运行中，按 Ctrl+C 退出...");

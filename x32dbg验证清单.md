# x32dbg 验证清单 - 基于 sspicli.dll 发现

## 已确认的信息

✅ 程序使用 Schannel 进行 TLS 加密
✅ 直接调用 `sspicli.dll!EncryptMessage`（绕过 secur32.dll）
✅ 每个 TLS 记录都会触发一次 EncryptMessage

---

## 验证清单

### ✅ 验证1: 确认 DecryptMessage 位置

**目的：** 确认解密函数也在 sspicli.dll

**操作：**
```
1. Ctrl+G → sspicli.DecryptMessage
2. F2 设置断点
3. F9 运行
4. 在程序中触发 HTTPS 请求（接收服务器响应）
5. 观察是否断下
```

**预期结果：**
- ✅ 断下 → 解密也在 sspicli.dll
- ❌ 不断下 → 尝试其他位置

---

### ✅ 验证2: 查看 EncryptMessage 的参数

**目的：** 确认明文数据的位置

**操作：**
```
1. 在 sspicli.EncryptMessage 断下时
2. 查看函数原型：
   SECURITY_STATUS EncryptMessage(
     PCtxtHandle    phContext,      // [ESP+4]  或 ECX
     ULONG          fQOP,           // [ESP+8]  或 EDX
     PSecBufferDesc pMessage,       // [ESP+C]  或 R8
     ULONG          MessageSeqNo    // [ESP+10] 或 R9
   );

3. 关键参数：pMessage (SecBufferDesc 结构)
   - 32位：通常在 [ESP+C]
   - 64位：通常在 R8 寄存器

4. 查看 pMessage 指向的内存：
   - 右键寄存器/栈值 → Follow in Dump
   - 解析 SecBufferDesc 结构
```

**SecBufferDesc 结构：**
```c
typedef struct _SecBufferDesc {
    ULONG      ulVersion;  // +0x00 (通常是 0)
    ULONG      cBuffers;   // +0x04 (缓冲区数量)
    PSecBuffer pBuffers;   // +0x08 (指向 SecBuffer 数组的指针)
} SecBufferDesc;

typedef struct _SecBuffer {
    ULONG cbBuffer;    // +0x00 (缓冲区大小)
    ULONG BufferType;  // +0x04 (类型，1=数据)
    PVOID pvBuffer;    // +0x08 (指向实际数据的指针)
} SecBuffer;
```

**查看明文数据：**
```
1. 找到 pMessage 地址（例如：0x12345678）
2. 在 Dump 窗口查看：
   +0x00: ulVersion (应该是 0)
   +0x04: cBuffers  (缓冲区数量，通常 2-4)
   +0x08: pBuffers  (指针，例如：0x23456789)

3. Follow pBuffers 指针：
   +0x00: cbBuffer  (大小，例如：512)
   +0x04: BufferType (类型，1=SECBUFFER_DATA)
   +0x08: pvBuffer  (指针，例如：0x34567890)

4. Follow pvBuffer 指针 → 这里就是明文数据！
   - 如果是 HTTP 请求，应该能看到 "GET", "POST", "Host:" 等
   - 如果是 JSON，应该能看到 {"key":"value"}
```

---

### ✅ 验证3: 查看调用栈

**目的：** 确认调用来源

**操作：**
```
1. 在 sspicli.EncryptMessage 断下时
2. 按 Alt+K 查看调用栈
```

**预期调用栈：**
```
sspicli.EncryptMessage        ← 当前位置
schannel.SslEncryptPacket     ← 实际加密
winhttp.dll+0x12345           ← HTTP 处理
libcef.dll+0x23456            ← CEF 网络层
你的程序.exe+0x34567          ← 应用代码
```

**关键信息：**
- 确认调用来自 WinHTTP
- 确认 CEF 使用了 WinHTTP（而不是直接用 Socket）

---

### ✅ 验证4: 对比加密前后的数据

**目的：** 确认加密过程

**操作：**
```
1. 在 EncryptMessage 入口断下
2. 记录 pvBuffer 指向的明文数据（前 32 字节）
3. 按 F8 单步执行到函数返回
4. 再次查看 pvBuffer 的数据
5. 对比变化
```

**预期结果：**
- 入口：明文（可读的 HTTP 数据）
- 出口：密文（随机字节）

---

### ✅ 验证5: 查看程序的导入表

**目的：** 确认程序直接导入了 sspicli.dll

**操作：**
```
1. 在 x32dbg 中：Symbols → 展开主程序
2. 查找 Import 部分
3. 搜索 sspicli.dll
```

**预期结果：**
```
Import from sspicli.dll:
  - EncryptMessage
  - DecryptMessage
  - InitializeSecurityContextW
  - AcquireCredentialsHandleW
  ...
```

**如果找到：**
- ✅ 确认程序直接链接 sspicli.dll
- ✅ 这就是为什么 secur32.dll 断点无效

---

### ✅ 验证6: 测试条件断点（减少中断频率）

**目的：** 只在发送大数据包时中断

**操作：**
```
1. 右键 sspicli.EncryptMessage 断点
2. Edit Breakpoint
3. 添加条件：
   [ESP+C]->pBuffers->cbBuffer > 100
   (只在数据 > 100 字节时断下)
4. 或使用日志断点：
   勾选 "Log"
   输入：EncryptMessage called, size={[ESP+C]->pBuffers->cbBuffer}
   取消勾选 "Break"
```

**效果：**
- 减少中断次数
- 或只记录日志，不中断程序

---

## 验证完成后的信息

完成以上验证后，你应该掌握：

1. ✅ DecryptMessage 的位置（sspicli.dll 或其他）
2. ✅ 明文数据在内存中的确切位置
3. ✅ SecBufferDesc 结构的布局
4. ✅ 调用链的完整路径
5. ✅ 程序的导入表信息
6. ✅ 如何高效地设置断点

---

## 下一步：Frida Hook 方案

基于验证结果，我们需要：

1. **Hook sspicli.dll!EncryptMessage**（不是 secur32.dll）
2. **Hook sspicli.dll!DecryptMessage**
3. **解析 SecBufferDesc 结构**
4. **提取明文数据**

详细的 Frida 脚本见：`hook_sspicli.js`

# x32dbg 动态验证 SSL 库使用方案

## 目标

通过设置断点，确定程序实际使用的 SSL 库。

---

## 步骤1: 在 Schannel 函数上设置断点

### 1.1 启动 x32dbg 并附加到进程

```
File → Attach → 选择你的 CEF 程序
```

**注意：** 如果是多进程，需要附加到**网络进程**或**渲染进程**，不是主进程。

### 1.2 设置断点

按 `Ctrl+G`（Go to），依次输入以下地址并设置断点（F2）：

```
secur32.EncryptMessage
secur32.DecryptMessage
secur32.InitializeSecurityContextW
secur32.InitializeSecurityContextA
```

**操作：**
1. `Ctrl+G` → 输入 `secur32.EncryptMessage`
2. 如果找到地址 → 按 `F2` 设置断点（红点）
3. 如果提示"未找到" → 说明函数未加载或不存在
4. 重复以上步骤设置其他断点

### 1.3 运行并测试

1. 按 `F9` 运行程序
2. 在程序中**触发 HTTPS 连接**（登录、刷新等）
3. 观察是否断下

**结果判断：**
- ✅ **断下了** → 程序使用 Schannel
  - 查看调用栈（`Alt+K`）确认调用来源
  - 记录断点位置

- ❌ **没断下** → 程序不使用 Schannel（或这个函数）
  - 继续下一步

---

## 步骤2: 在 Socket 发送函数上设置断点

如果 Schannel 没断下，说明可能使用 BoringSSL。我们在更底层的函数设置断点。

### 2.1 设置 Socket 发送断点

```
ws2_32.send
ws2_32.WSASend
ws2_32.sendto
```

**操作：**
```
Ctrl+G → ws2_32.send → F2
Ctrl+G → ws2_32.WSASend → F2
```

### 2.2 运行并测试

1. `F9` 运行
2. 触发 HTTPS 连接
3. 断下后，查看**调用栈**（`Alt+K`）

**调用栈分析：**

**情况A - 使用 Schannel：**
```
ws2_32.send
  ← secur32.EncryptMessage
    ← schannel.SslEncryptPacket
      ← 你的程序
```

**情况B - 使用 BoringSSL：**
```
ws2_32.send
  ← libcef.dll+0x12345678  (没有符号)
    ← libcef.dll+0x23456789
      ← libcef.dll+0x34567890
```

**情况C - 直接发送（未加密或自定义）：**
```
ws2_32.send
  ← 你的程序.exe+0x12345
```

### 2.3 查看发送的数据

断在 `send` 时：
1. 查看寄存器窗口
2. `send` 函数原型：
   ```c
   int send(
     SOCKET s,        // 寄存器或栈
     const char *buf, // 寄存器或栈 ← 重要！
     int len,         // 寄存器或栈
     int flags
   );
   ```

3. 找到 `buf` 参数（通常在 `EDX` 或栈上）
4. 右键 → Follow in Dump → 查看内存

**数据特征判断：**

**TLS 加密数据（BoringSSL 或 Schannel）：**
```
17 03 03 00 XX ...  (TLS Application Data)
16 03 03 ...        (TLS Handshake)
```

**明文 HTTP（不太可能）：**
```
47 45 54 20 2F ...  (GET / ...)
50 4F 53 54 20 ...  (POST ...)
```

**自定义协议：**
```
完全随机或特定的 Magic Bytes
```

---

## 步骤3: 搜索 libcef.dll 内部的 SSL 函数（高级）

即使符号被剥离，函数仍然存在。

### 3.1 在 libcef.dll 中搜索字符串

1. 打开内存映射：`Ctrl+M`
2. 找到 `libcef.dll` 的代码段
3. 右键 → Search for → String references

搜索关键字：
```
SSL
TLS
BoringSSL
handshake
certificate
```

### 3.2 查找可疑函数

如果找到字符串引用，双击跳转，然后：
1. 向上滚动找到函数开头
2. 分析函数逻辑
3. 设置断点测试

---

## 步骤4: 使用条件日志断点（避免频繁中断）

如果断点触发太频繁，可以使用日志断点：

1. 在断点上右键 → Edit Breakpoint
2. 勾选 `Log`
3. 输入日志内容：
   ```
   {p:csp} called from {csp}
   ```
4. 勾选 `Break` → 取消勾选（只记录，不中断）
5. 点击 OK

这样断点触发时会在日志窗口显示，但不会中断程序。

---

## 完整测试流程

```
1. 附加到 CEF 程序（选择正确的进程）
   ↓
2. 设置 Schannel 断点
   ↓
3. F9 运行 → 触发 HTTPS
   ↓
4. 断下了？
   ├─ 是 → 使用 Schannel
   │      → 查看调用栈确认
   │      → 使用 Schannel Hook 方案
   │
   └─ 否 → 设置 ws2_32.send 断点
          ↓
          F9 运行 → 触发 HTTPS
          ↓
          断下后查看调用栈
          ├─ 调用来自 libcef.dll → 使用 BoringSSL
          │                      → 尝试 SSLKEYLOGFILE
          │                      → 或用 Frida hook libcef 内部
          │
          └─ 调用来自 secur32.dll → 使用 Schannel
                                   → 使用 Schannel Hook 方案
```

---

## 常见问题

### Q1: 找不到 secur32.EncryptMessage

**原因：** 函数未加载或 DLL 未加载。

**解决：**
1. 先触发一次 HTTPS 连接
2. 然后再附加调试器
3. 或者在 `LoadLibrary` 上设置断点，等 secur32.dll 加载后再设置

### Q2: 断点太频繁，程序卡死

**解决：**
1. 使用条件断点
2. 或使用日志断点（不中断）
3. 或只在特定条件下断下：
   ```
   右键断点 → Condition → [ESP+8] > 100
   (只在发送数据 > 100 字节时断下)
   ```

### Q3: 调用栈全是地址，看不懂

**原因：** 符号被剥离。

**解决：**
1. 记录地址
2. 用 IDA Pro 或 Ghidra 静态分析 libcef.dll
3. 或者不管调用栈，直接看数据特征判断

---

## 预期结果

完成测试后，你应该能明确知道：

1. ✅ 程序使用 Schannel 还是 BoringSSL
2. ✅ 哪个函数负责加密/解密
3. ✅ 数据在哪个位置（寄存器/栈/内存）
4. ✅ 应该使用哪个抓包方案

---

## 下一步

根据测试结果：

**如果使用 Schannel：**
```cmd
cd C:\My_project\frida\frida_examples
python test_schannel_hook.py
```

**如果使用 BoringSSL：**
```cmd
# 方案1: SSLKEYLOGFILE（如果支持）
setx SSLKEYLOGFILE "C:\sslkeys.log" /M
# 重启电脑

# 方案2: Frida hook libcef 内部函数（高级）
# 需要逆向分析 libcef.dll 找到具体函数地址
```

**如果不确定：**
```cmd
# 使用 Frida 检测脚本
cd C:\My_project\frida\frida_examples
python detect_ssl.py
```

# Schannel HTTPS 抓包完整方案

## 概述

本文档针对使用 **Schannel.dll**（Windows 原生 SSL 库）的程序，提供完整的 HTTPS 流量抓包解决方案。

### 适用场景

- ✅ 目标程序使用 Schannel.dll 进行 SSL/TLS 加密
- ✅ 无法通过中间人代理（Fiddler、Burp）抓包
- ✅ 设置 SSLKEYLOGFILE 环境变量无效
- ✅ 需要获取 HTTPS 请求和响应的明文内容

---

## 方案对比

| 方案 | 难度 | 效果 | 是否需要 Wireshark | 说明 |
|------|------|------|------------------|------|
| **方案1: 直接捕获明文** | ⭐ 简单 | ✅ 完美 | ❌ 不需要 | Hook DecryptMessage/EncryptMessage |
| **方案2: 提取密钥解密** | ⭐⭐⭐ 困难 | ⚠️ 有限 | ✅ 需要 | 需要逆向 Schannel 内部结构 |
| **方案3: API Monitor** | ⭐ 简单 | ✅ 完美 | ❌ 不需要 | 图形化工具，无需编程 |

### 推荐方案

**对于你的需求，推荐使用方案1（直接捕获明文）**，原因：
1. 实现简单，不需要逆向 Schannel 内部结构
2. 可以直接获取 HTTP 请求和响应的完整内容
3. 不依赖 Wireshark 解密（Schannel 的密钥提取非常困难）

---

## 方案1: 使用 Frida 直接捕获明文（推荐）

### 原理

Schannel 在加密/解密时会调用：
- `EncryptMessage` - 加密前，参数中包含明文
- `DecryptMessage` - 解密后，返回值中包含明文

我们 hook 这两个函数，直接读取明文数据。

---

### 步骤1: 确认目标程序使用 Schannel

**方法A: 使用 Process Explorer**

1. 下载并运行 Process Explorer（管理员权限）
2. 找到目标进程
3. 按 `Ctrl+D` 查看加载的 DLL
4. 搜索 `schannel.dll` 或 `secur32.dll`

**方法B: 使用命令行**

```cmd
REM 获取进程 PID
tasklist | findstr "目标程序.exe"

REM 查看加载的 DLL
powershell -Command "Get-Process -Id <PID> | Select-Object -ExpandProperty Modules | Select-Object ModuleName | findstr /i 'schannel secur32'"
```

如果找到这些 DLL，说明使用了 Schannel。

---

### 步骤2: 安装 Frida

```cmd
REM 安装 Python（如果还没有）
REM 下载: https://www.python.org/downloads/

REM 安装 Frida
pip install frida frida-tools

REM 验证安装
frida --version
```

---

### 步骤3: 选择合适的脚本

本项目提供了 3 个脚本：

| 脚本文件 | 功能 | 使用场景 |
|---------|------|---------|
| `hook_schannel_decrypt.js` | 捕获**解密后**的数据 | 查看服务器返回的响应 |
| `hook_schannel_encrypt.js` | 捕获**加密前**的数据 | 查看客户端发送的请求 |
| `hook_schannel_keylog.js` | 尝试提取 TLS 密钥 | 高级用途（不推荐） |

**推荐组合：**
- 如果只关心响应内容 → 使用 `hook_schannel_decrypt.js`
- 如果需要完整通信 → 同时使用 decrypt 和 encrypt 脚本

---

### 步骤4: 运行脚本

#### 方法A: 使用测试脚本（推荐，适合新手）

```cmd
REM 进入脚本目录
cd C:\My_project\frida\frida_examples

REM 运行测试脚本
python test_schannel_hook.py
```

按照提示操作：
1. 选择要使用的脚本（推荐选 1 - decrypt）
2. 选择附加方式（推荐选 1 - 通过进程名）
3. 输入目标程序的进程名（例如：`目标程序.exe`）

#### 方法B: 直接使用 Frida 命令行

```cmd
REM 附加到运行中的进程
frida -n "目标程序.exe" -l hook_schannel_decrypt.js

REM 或者通过 PID 附加
frida -p <PID> -l hook_schannel_decrypt.js

REM 或者启动程序并注入
frida -f "C:\path\to\目标程序.exe" -l hook_schannel_decrypt.js --no-pause
```

---

### 步骤5: 触发 HTTPS 流量

在目标程序中执行需要网络通信的操作，例如：
- 登录
- 刷新列表
- 发送消息
- 访问功能页面

---

### 步骤6: 查看捕获的数据

终端会实时显示捕获的明文数据：

```
───────────────────────────────────────
📥 [2025-11-12T10:30:45.123Z] DecryptMessage 成功
───────────────────────────────────────
缓冲区数量: 4

[缓冲区 #1]
  类型: SECBUFFER_DATA
  大小: 512 字节

📄 解密后的文本:
─────────────────────────────────────
HTTP/1.1 200 OK
Content-Type: application/json

{"code":0,"msg":"success","data":{"user":"test"}}
─────────────────────────────────────

🔍 十六进制数据 (前256字节):
           0  1  2  3  4  5  6  7  8  9  A  B  C  D  E  F
00000000  48 54 54 50 2f 31 2e 31 20 32 30 30 20 4f 4b 0d  HTTP/1.1 200 OK.
00000010  0a 43 6f 6e 74 65 6e 74 2d 54 79 70 65 3a 20 61  .Content-Type: a
...
```

---

### 步骤7: 保存数据（可选）

如果需要保存捕获的数据，可以重定向输出：

```cmd
frida -n "目标程序.exe" -l hook_schannel_decrypt.js > captured_data.txt
```

或者修改脚本，添加文件写入功能。

---

## 方案2: 提取密钥用于 Wireshark 解密（高级）

### 为什么这个方案很困难？

Schannel **不支持** SSLKEYLOGFILE 环境变量，密钥存储在内部结构中，需要：
1. 逆向 `schannel.dll` 找到密钥存储位置
2. 解析复杂的内部数据结构
3. 提取 Client Random 和 Master Secret

### 实现难点

- Schannel 的内部结构没有公开文档
- 不同 Windows 版本的结构可能不同
- 需要深入的逆向工程知识

### 替代方案

如果确实需要在 Wireshark 中查看流量：
1. 使用**方案1**捕获明文
2. 将明文数据与 Wireshark 的时间戳对应
3. 或者直接分析明文数据，不使用 Wireshark

---

## 方案3: 使用 API Monitor（无需编程）

### 优点

- 图形化界面，操作简单
- 不需要编写代码
- 可以看到所有 Schannel 函数调用
- 可以直接查看函数参数中的明文

### 步骤

1. **下载 API Monitor**
   - 官网: http://www.rohitab.com/apimonitor
   - 下载 64 位版本（如果目标程序是 64 位）

2. **以管理员身份运行**

3. **配置监控过滤器**

   左侧勾选：
   ```
   ✅ Cryptography
     ✅ Schannel
   ✅ Network
     ✅ WinHTTP
     ✅ Windows Sockets 2
   ```

4. **附加到目标进程**
   - Monitor → Monitor Running Process
   - 找到目标程序并勾选
   - 点击 OK

5. **触发 HTTPS 流量**

   在目标程序中执行网络操作。

6. **查看捕获的数据**

   右侧会显示所有函数调用：
   - 双击 `DecryptMessage` 调用
   - 查看 `pMessage` 参数
   - 在 Buffer 面板中可以看到解密后的明文

7. **导出结果**
   - File → Save
   - 保存为 XML 或 CSV 格式

---

## 常见问题

### Q1: Hook 后没有任何输出

**可能原因：**
1. 目标程序还没有发起 HTTPS 请求
2. 目标程序不使用 Schannel（使用其他 SSL 库）
3. Frida 没有成功附加

**解决方法：**
```cmd
REM 验证 Frida 是否附加成功
frida-ps | findstr "目标程序"

REM 检查是否加载了 secur32.dll
REM 使用 Process Explorer 查看 DLL 列表
```

---

### Q2: 显示乱码或二进制数据

**原因：**
捕获的数据可能是：
- 压缩的 HTTP 响应（gzip）
- 二进制协议（protobuf、msgpack）
- 非 UTF-8 编码

**解决方法：**
1. 查看十六进制输出，手动分析
2. 如果是 gzip，使用工具解压：
   ```python
   import gzip
   data = b'\x1f\x8b...'  # 从十六进制复制
   print(gzip.decompress(data))
   ```

---

### Q3: 目标程序检测到 Frida 并退出

**原因：**
程序有反调试/反 hook 机制。

**解决方法：**
1. 使用虚拟机隔离分析
2. 使用 Frida 的反检测插件
3. 修改 Frida 的进程名和特征

---

### Q4: 32 位程序 hook 失败

**原因：**
结构体偏移在 32 位和 64 位下不同。

**解决方法：**
脚本已经处理了这个问题：
```javascript
var ptrSize = Process.pointerSize;
var bufferOffset = (ptrSize === 8) ? (i * 24) : (i * 16);
```

如果仍然失败，检查目标程序架构：
```cmd
REM 使用 Process Explorer 查看进程属性
REM 或使用命令行
wmic process where "name='目标程序.exe'" get ProcessId,ExecutablePath
```

---

## 与 Wireshark 配合使用

虽然无法用密钥解密，但可以配合使用：

### 步骤

1. **同时运行 Wireshark 和 Frida**
   ```cmd
   REM 终端1: 启动 Wireshark 抓包
   wireshark

   REM 终端2: 运行 Frida 脚本
   frida -n "目标程序.exe" -l hook_schannel_decrypt.js
   ```

2. **在 Wireshark 中过滤目标流量**
   ```
   ip.addr == 目标服务器IP
   ```

3. **对比时间戳**
   - Frida 输出的时间戳：`[2025-11-12T10:30:45.123Z]`
   - Wireshark 中找到对应时间的包
   - Follow TCP Stream 查看加密数据
   - 对比 Frida 捕获的明文

4. **分析协议**
   - 通过 Wireshark 了解通信模式
   - 通过 Frida 了解明文内容
   - 结合分析完整协议

---

## 进阶技巧

### 1. 自动解析 HTTP 请求

修改脚本，添加 HTTP 解析：

```javascript
// 检测是否是 HTTP 数据
if (text.startsWith('HTTP/') || text.startsWith('GET ') || text.startsWith('POST ')) {
    console.log("🌐 检测到 HTTP 流量");

    // 提取 URL
    var lines = text.split('\n');
    for (var i = 0; i < lines.length; i++) {
        if (lines[i].startsWith('Host: ')) {
            console.log("   服务器: " + lines[i].substring(6));
        }
    }
}
```

### 2. 过滤特定域名

只捕获特定服务器的流量：

```javascript
var targetHost = "api.example.com";

if (text.includes(targetHost)) {
    console.log("✅ 匹配目标服务器");
    // 显示数据
} else {
    // 忽略
    return;
}
```

### 3. 保存到文件

```javascript
var fs = require('fs');
var logFile = "C:\\captured_traffic.log";

fs.appendFileSync(logFile, text + "\n\n");
```

---

## 总结

### 你的抓包思路评估

你的原始思路：
> 通过 Wireshark 抓包 + Frida 提取密钥 → 解密

**评估：**
- ⚠️ 理论上可行，但实现**非常困难**
- Schannel 不像 OpenSSL 那样容易提取密钥
- 需要深入逆向 schannel.dll 内部结构

### 推荐的实际方案

**方案1（最简单）：**
```
Frida Hook DecryptMessage/EncryptMessage → 直接获取明文
```

**优点：**
- ✅ 实现简单，脚本已经写好
- ✅ 不需要 Wireshark
- ✅ 不需要逆向 Schannel
- ✅ 可以直接看到 HTTP 请求和响应

**缺点：**
- ❌ 无法在 Wireshark 中可视化
- ❌ 需要手动对应时间戳

### 下一步

1. ✅ 使用 `test_schannel_hook.py` 测试脚本
2. ✅ 选择 `hook_schannel_decrypt.js`
3. ✅ 附加到目标程序
4. ✅ 触发 HTTPS 流量
5. ✅ 查看捕获的明文数据

如果遇到问题，参考"常见问题"部分。

---

## 文件清单

本方案包含以下文件：

```
frida_examples/
├── hook_schannel_decrypt.js    # 捕获解密后的明文（推荐）
├── hook_schannel_encrypt.js    # 捕获加密前的明文
├── hook_schannel_keylog.js     # 尝试提取密钥（高级）
├── test_schannel_hook.py       # 测试脚本（推荐使用）
└── Schannel抓包方案.md         # 本文档
```

---

**祝抓包顺利！**

如有问题，请参考主文档《HTTPS流量抓包完全指南.md》。

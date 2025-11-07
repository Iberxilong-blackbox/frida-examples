# HTTPS流量抓包完全指南

## 目录

- [概述](#概述)
- [第一阶段：准备和诊断](#第一阶段准备和诊断)
  - [1.1 常见抓包工具对比](#11-常见抓包工具对比)
  - [1.2 识别软件的网络架构](#12-识别软件的网络架构)
  - [1.3 识别SSL/TLS库类型](#13-识别ssltls库类型)
- [第二阶段：基于不同SSL库的抓包方案](#第二阶段基于不同ssl库的抓包方案)
  - [2.1 OpenSSL/BoringSSL - SSLKEYLOGFILE方案](#21-opensslboringssl---sslkeylogfile方案)
  - [2.2 Schannel/WinHTTP - API Hook方案](#22-schannelwinhttp---api-hook方案)
  - [2.3 自定义加密协议](#23-自定义加密协议)
- [第三阶段：常见问题排查](#第三阶段常见问题排查)
- [第四阶段：高级技巧](#第四阶段高级技巧)
- [附录](#附录)

---

## 概述

### 适用场景

本指南适用于以下场景：
- ✅ 分析未知软件的网络通信协议
- ✅ 恶意软件流量分析
- ✅ 逆向工程网络协议
- ✅ 安全研究和渗透测试
- ✅ 调试自己的应用程序

### 前置知识

- 基本的网络协议知识（TCP/IP、HTTP/HTTPS）
- Windows命令行操作
- 理解进程、线程、环境变量的概念

---

## 第一阶段：准备和诊断

### 1.1 常见抓包工具对比

| 工具 | 类型 | 优点 | 缺点 | 适用场景 |
|------|------|------|------|---------|
| **Wireshark** | 网络层抓包 | 无法被绕过，功能强大 | HTTPS流量是加密的 | 所有场景的基础工具 |
| **Fiddler** | HTTP代理 | 可解密HTTPS，操作简单 | 容易被检测和绕过 | Web应用调试 |
| **Burp Suite** | HTTP代理 | 安全测试功能完善 | 付费，学习曲线陡 | 渗透测试 |
| **mitmproxy** | HTTP代理 | 开源，可编程 | 需要Python知识 | 自动化分析 |
| **Process Monitor** | 系统调用监控 | 看到文件、注册表、网络操作 | 不能解密内容 | 进程行为分析 |
| **API Monitor** | API调用监控 | 可以看到加密前的明文 | 配置复杂 | Schannel流量分析 |

### 工具选择决策树

```
是否需要解密HTTPS？
├─ 否 → 使用 Wireshark（网络层抓包）
│
└─ 是 → 软件是否检测代理工具？
    ├─ 否 → 使用 Fiddler/Burp Suite
    │
    └─ 是 → 软件使用什么SSL库？
        ├─ OpenSSL/BoringSSL → SSLKEYLOGFILE + Wireshark
        │
        └─ Schannel/WinHTTP → API Monitor 或 Frida Hook
```

---

### 1.2 识别软件的网络架构

#### **步骤1：确认进程数量**

**方法A：使用任务管理器**
1. 打开任务管理器（Ctrl+Shift+Esc）
2. 切换到"详细信息"标签
3. 查找软件的进程名
4. 记录有几个进程、各自的PID

**方法B：使用命令行**
```cmd
tasklist | findstr /i "软件进程名.exe"
```

**结果分析：**
- **一个进程** → 单进程架构（可能是多线程）
- **多个相同名称的进程** → 多进程架构
- **多个不同名称的进程** → 主进程+子进程架构

---

#### **步骤2：查看进程树（识别父子关系）**

**使用Process Explorer（推荐）：**

1. 下载：https://download.sysinternals.com/files/ProcessExplorer.zip
2. 以管理员身份运行
3. 查看树状结构：

```
主进程.exe (PID: 1234)
├── 子进程1.exe (PID: 2345)
├── 子进程2.exe (PID: 3456)
└── 子进程3.exe (PID: 4567)
```

**关键信息：**
- 如果有子进程，环境变量可能不会继承
- 如果是CEF/Electron应用，会有多个子进程

---

#### **步骤3：查看网络连接**

**使用资源监视器：**
```cmd
resmon.exe
→ 网络标签 → TCP连接
```

**使用命令行：**
```cmd
REM 先获取PID
tasklist | findstr /i "软件名"

REM 查看该PID的网络连接
netstat -ano | findstr <PID>
```

**结果示例：**
```
TCP    192.168.1.50:54321    1.2.3.4:443    ESTABLISHED    12345
TCP    192.168.1.50:54322    5.6.7.8:443    ESTABLISHED    12345
```

**分析：**
- 一个PID，多个连接 → **多线程架构**
- 多个PID，各自有连接 → **多进程架构**
- 连接端口443 → HTTPS流量
- 连接端口80 → HTTP流量

---

### 1.3 识别SSL/TLS库类型

这是**最关键的一步**，决定了后续使用什么解密方案！

#### **方法1：使用Process Explorer查看加载的DLL**

1. 启动目标软件
2. 打开Process Explorer
3. 找到目标进程
4. **View → Lower Pane View → DLLs**（或按Ctrl+D）
5. 在DLL列表中搜索关键字

**查找这些DLL：**

| DLL名称 | SSL库类型 | 是否支持SSLKEYLOGFILE | 备注 |
|---------|----------|---------------------|------|
| `libssl.dll` | OpenSSL | ✅ 是 | 最常见的开源SSL库 |
| `libcrypto.dll` | OpenSSL | ✅ 是 | OpenSSL的加密库 |
| `ssleay32.dll` | OpenSSL (旧版) | ✅ 是 | 旧版OpenSSL |
| `boringssl.dll` | BoringSSL | ✅ 是 | Google的OpenSSL分支 |
| `schannel.dll` | Windows Schannel | ❌ 否 | Windows原生SSL |
| `ncrypt.dll` | Windows CNG | ❌ 否 | Windows加密API |
| `bcrypt.dll` | Windows CNG | ❌ 否 | Windows基础加密 |
| `winhttp.dll` | WinHTTP (基于Schannel) | ❌ 否 | Windows HTTP客户端 |
| `wininet.dll` | WinINet (基于Schannel) | ❌ 否 | Internet Explorer API |

---

#### **方法2：使用命令行查看DLL**

```cmd
REM 1. 获取进程PID
tasklist | findstr /i "软件名"

REM 2. 列出所有DLL
powershell -Command "Get-Process -Id <PID> | Select-Object -ExpandProperty Modules | Select-Object ModuleName"

REM 3. 搜索SSL相关DLL
powershell -Command "Get-Process -Id <PID> | Select-Object -ExpandProperty Modules | Select-Object ModuleName | findstr /i 'ssl crypto schannel winhttp'"
```

---

#### **方法3：使用API Monitor监控函数调用（最准确）**

1. 下载API Monitor：http://www.rohitab.com/apimonitor
2. 以管理员身份运行
3. 左侧勾选：
   ```
   ✅ Cryptography → Schannel
   ✅ Cryptography → CryptoAPI
   ✅ Network → WinHTTP
   ```
4. **Monitor → Attach to Process** → 选择目标软件
5. 操作软件触发网络请求
6. 观察右侧调用日志

**如果看到这些函数 → 使用Schannel：**
```
InitializeSecurityContext
AcquireCredentialsHandle
EncryptMessage
DecryptMessage
```

**如果看到这些函数 → 使用OpenSSL：**
```
SSL_connect
SSL_write
SSL_read
SSL_CTX_new
```

**如果看到这些函数 → 使用WinHTTP：**
```
WinHttpConnect
WinHttpOpenRequest
WinHttpSendRequest
```

---

## 第二阶段：基于不同SSL库的抓包方案

### 2.1 OpenSSL/BoringSSL - SSLKEYLOGFILE方案

#### **原理**

OpenSSL/BoringSSL支持`SSLKEYLOGFILE`环境变量，会自动将TLS会话密钥写入指定文件。Wireshark可以读取这个文件来解密HTTPS流量。

---

#### **方案A：用户级环境变量（单进程应用）**

**适用场景：**
- 软件是单进程
- 或者子进程会继承环境变量

**操作步骤：**

1. **设置环境变量**

在cmd中运行：
```cmd
setx SSLKEYLOGFILE "%USERPROFILE%\sslkeys.log"
```

2. **重启命令窗口**

必须打开新的cmd窗口，环境变量才生效。

3. **从新窗口启动软件**

```cmd
REM 验证环境变量
echo %SSLKEYLOGFILE%

REM 启动软件
C:\path\to\software.exe
```

4. **配置Wireshark**

```
编辑 > 首选项 > Protocols > TLS
(Pre)-Master-Secret log filename: C:\Users\你的用户名\sslkeys.log
```

5. **开始抓包**

- 启动Wireshark抓包
- 操作软件产生HTTPS流量
- 在Wireshark中使用过滤器：`http`
- 应该能看到解密后的HTTP明文

---

#### **方案B：系统级环境变量（多进程应用/CEF架构）**

**适用场景：**
- 软件有子进程（如CEF、Electron）
- 用户级环境变量无法被子进程继承

**操作步骤：**

1. **设置系统环境变量（需要管理员权限）**

```cmd
REM 方法1：使用setx（推荐）
setx SSLKEYLOGFILE "C:\Users\你的用户名\sslkeys.log" /M

REM 方法2：通过图形界面
REM 此电脑 → 右键属性 → 高级系统设置 → 环境变量 → 系统变量 → 新建
REM 变量名：SSLKEYLOGFILE
REM 变量值：C:\Users\你的用户名\sslkeys.log
```

2. **重启电脑（必须！）**

系统环境变量只对重启后的新进程生效。

3. **验证环境变量**

重启后，打开新cmd窗口：
```cmd
echo %SSLKEYLOGFILE%
REM 应该显示：C:\Users\你的用户名\sslkeys.log

REM 验证系统注册表
reg query "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v SSLKEYLOGFILE
```

4. **正常启动软件**

现在可以从任何地方启动（桌面图标、开始菜单等），都会继承环境变量。

5. **配置Wireshark并抓包**

同方案A。

---

#### **验证SSLKEYLOGFILE是否工作**

**实时监控密钥文件：**

```cmd
powershell -Command "Write-Host 'Monitoring sslkeys.log...' -ForegroundColor Green; Get-Content 'C:\Users\你的用户名\sslkeys.log' -Wait -Tail 10"
```

**预期结果：**
- 当软件发起HTTPS请求时，应该实时显示新的`CLIENT_RANDOM`行
- 每个TLS会话对应一行密钥

**如果没有密钥写入：**
- 软件可能不支持SSLKEYLOGFILE
- 或者使用了不同的SSL库（如Schannel）

---

#### **常见问题：密钥文件被多个程序污染**

**问题：**
系统环境变量会影响所有支持SSLKEYLOGFILE的程序（Chrome、Firefox等），导致密钥文件混杂。

**解决方案1：隔离环境**
- 在虚拟机中分析目标软件
- 虚拟机中只运行目标软件

**解决方案2：临时启用**
```cmd
REM 分析前设置
setx SSLKEYLOGFILE "C:\analysis\sslkeys.log" /M

REM 重启电脑

REM 只运行目标软件，不运行浏览器等

REM 分析完成后删除
reg delete "HKLM\SYSTEM\CurrentControlSet\Control\Session Manager\Environment" /v SSLKEYLOGFILE /f

REM 再次重启
```

**解决方案3：不用担心**
- Wireshark会自动匹配每个TLS会话的密钥
- 混杂的密钥不会导致解密错误
- 只会让密钥文件变大

---

#### **常见问题：子进程不继承环境变量**

**症状：**
- 登录逻辑能解密（主进程）
- 运行逻辑不能解密（子进程）
- 密钥文件只有少量密钥

**验证方法：**

使用Process Explorer：
1. 查看进程树
2. 右键主进程 → Properties → Environment → 搜索`SSLKEYLOGFILE`（应该有）
3. 右键子进程 → Properties → Environment → 搜索`SSLKEYLOGFILE`（如果没有，则确认问题）

**解决方案：**
- 必须使用系统环境变量（`/M`参数）
- 必须重启电脑
- 如果仍然不行，考虑其他方案（Frida Hook、API Monitor等）

---

### 2.2 Schannel/WinHTTP - API Hook方案

#### **原理**

Windows原生的Schannel不支持SSLKEYLOGFILE。但我们可以：
1. 监控SSL函数调用
2. 在加密前/解密后捕获明文数据
3. Hook函数参数获取完整通信内容

---

#### **方案A：API Monitor（最简单，推荐）**

**优点：**
- 图形界面，操作简单
- 不需要编程
- 可以直接看到函数参数中的明文数据

**操作步骤：**

1. **下载并安装**

http://www.rohitab.com/apimonitor

2. **启动API Monitor（以管理员身份）**

3. **配置监控过滤器**

左侧"API Filter"展开并勾选：
```
✅ Cryptography
  ✅ Schannel
  ✅ CryptoAPI
✅ Network
  ✅ WinHTTP
  ✅ WinINet
  ✅ Windows Sockets 2
```

4. **附加到目标进程**

**方法1 - 监控已运行的进程：**
- Monitor → Monitor Running Process
- 找到目标软件进程
- 勾选并点击OK

**方法2 - 启动并监控：**
- Monitor → Monitor New Process
- 浏览选择软件可执行文件
- 点击OK启动

5. **触发网络活动**

操作软件，访问网页或执行需要网络通信的功能。

6. **分析捕获的调用**

右侧会实时显示函数调用，关键函数：

**Schannel函数：**
```
InitializeSecurityContext  - TLS握手
EncryptMessage            - 加密数据（参数中有明文）
DecryptMessage            - 解密数据（返回值中有明文）
```

**WinHTTP函数：**
```
WinHttpConnect            - 连接服务器（看到域名/IP）
WinHttpOpenRequest        - 创建请求（看到HTTP方法和路径）
WinHttpSendRequest        - 发送请求（看到请求头）
WinHttpReceiveResponse    - 接收响应
```

7. **查看明文数据**

**双击任意函数调用** → 下方详细视图

查看参数：
- `EncryptMessage`的`pMessage`参数 → 加密前的明文
- `DecryptMessage`的返回缓冲区 → 解密后的明文
- `WinHttpSendRequest`的`lpszHeaders` → HTTP头

**示例：找到HTTP请求**

1. 在Summary列搜索（Ctrl+F）：`POST`或`GET`
2. 双击找到的调用
3. 查看Buffer/Parameters面板
4. 可以看到完整的HTTP请求：
   ```
   POST /api/login HTTP/1.1
   Host: example.com
   Content-Type: application/json

   {"username":"test","password":"123456"}
   ```

8. **导出结果**

File → Save → 保存为XML或CSV，便于后续分析。

---

#### **方案B：使用Frida Hook（高级，需要编程）**

**优点：**
- 可以自动化
- 可以修改数据
- 适合批量分析

**前置条件：**
- 安装Python
- 安装Frida：`pip install frida frida-tools`

**操作步骤：**

1. **编写Frida脚本**

创建`hook_schannel.js`：

```javascript
// Hook EncryptMessage (加密前捕获明文)
Interceptor.attach(Module.findExportByName("secur32.dll", "EncryptMessage"), {
    onEnter: function(args) {
        console.log("[EncryptMessage] Called");

        // args[1] 是 pMessage 指针
        var pMessage = ptr(args[1]);

        // 读取缓冲区（简化版，实际需要解析SecBufferDesc结构）
        try {
            var buffer = pMessage.readByteArray(256);
            console.log(hexdump(buffer, {
                offset: 0,
                length: 256,
                header: true,
                ansi: true
            }));
        } catch(e) {}
    }
});

// Hook DecryptMessage (解密后捕获明文)
Interceptor.attach(Module.findExportByName("secur32.dll", "DecryptMessage"), {
    onLeave: function(retval) {
        console.log("[DecryptMessage] Returned");
    }
});

console.log("[*] Schannel hooks installed");
```

2. **附加到进程**

```bash
# 方法1：附加到运行中的进程
frida -p <PID> -l hook_schannel.js

# 方法2：启动进程并注入
frida -f C:\path\to\software.exe -l hook_schannel.js --no-pause
```

3. **查看输出**

终端会实时显示捕获的数据。

---

#### **方案C：使用Process Monitor查看网络模式**

**适用场景：**
只需要知道通信的目标地址和模式，不需要解密内容。

**操作步骤：**

1. 下载Process Monitor：https://learn.microsoft.com/sysinternals/downloads/procmon

2. 运行（以管理员身份）

3. 设置过滤器：
   ```
   Process Name = 软件名.exe
   Operation = TCP Connect / TCP Send / TCP Receive / UDP Send / UDP Receive
   ```

4. 观察结果：
   - 连接的IP地址和端口
   - 发送/接收的数据量
   - 通信频率

5. 右键任意事件 → Properties → 查看详细信息（虽然看不到加密内容）

---

### 2.3 自定义加密协议

#### **识别方法**

**症状：**
- Wireshark显示为TCP或UDP，而不是TLS
- 端口可能是443，但握手不符合TLS格式
- 数据看起来是随机字节流

**验证步骤：**

1. **在Wireshark中Follow TCP Stream**

右键包 → Follow → TCP Stream

2. **观察数据特征**

**如果是标准TLS：**
```
前几个字节：16 03 01 或 16 03 03 (TLS握手)
```

**如果是自定义协议：**
```
完全随机或有特定的Magic Bytes
例如：0xDEADBEEF、0xCAFEBABE
```

3. **搜索Magic Bytes**

在数据流中搜索可能的协议标识：
- 常见字符串（如`HTTP`、`JSON`、`XML`）
- 版本号（如`v1.0`）
- 特定的十六进制模式

---

#### **分析方法**

**方案A：逆向工程**

使用x64dbg或IDA Pro逆向软件：
1. 找到网络发送函数（`send`、`WSASend`等）
2. 向上追踪，找到加密函数
3. 分析加密算法（AES、RC4、自定义等）
4. 提取密钥

**方案B：内存Dump**

1. 使用Process Hacker或x64dbg
2. 在发送数据前设置断点
3. Dump内存，搜索明文数据
4. 分析加密前后的数据差异

**方案C：动态分析**

使用Frida Hook `send`函数：

```javascript
// hook_send.js
Interceptor.attach(Module.findExportByName("ws2_32.dll", "send"), {
    onEnter: function(args) {
        var buf = ptr(args[1]);
        var len = args[2].toInt32();

        console.log("[send] Length: " + len);
        console.log(hexdump(buf.readByteArray(len)));
    }
});
```

运行：
```bash
frida -p <PID> -l hook_send.js
```

---

## 第三阶段：常见问题排查

### 问题1：Fiddler/代理工具抓不到包

**可能原因：**

1. **软件不使用系统代理**
   - 直接使用Socket连接
   - 硬编码DNS

2. **软件检测到代理**
   - 证书固定（Certificate Pinning）
   - 代理检测逻辑

3. **软件使用非HTTP协议**
   - 自定义TCP/UDP协议
   - 代理工具无法拦截

**解决方案：**

1. 使用Wireshark（网络层，无法绕过）
2. 使用Proxifier强制代理
3. 如果遇到证书错误，尝试禁用证书验证（逆向修改）

---

### 问题2：设置了SSLKEYLOGFILE但没有密钥写入

**排查步骤：**

**1. 验证环境变量是否设置成功**

```cmd
echo %SSLKEYLOGFILE%
REM 应该显示文件路径，而不是 %SSLKEYLOGFILE%
```

**2. 验证软件能否看到环境变量**

使用Process Explorer：
- 右键进程 → Properties → Environment
- 搜索`SSLKEYLOGFILE`
- 如果找不到，环境变量没有被进程继承

**3. 检查软件使用的SSL库**

参考[1.3节](#13-识别ssltls库类型)，查看是否加载了OpenSSL相关DLL。

**4. 测试环境是否正常**

用Chrome测试：
```cmd
REM 关闭所有Chrome
REM 从新cmd窗口启动
chrome.exe https://www.google.com

REM 访问几个网站后关闭

REM 检查密钥文件
notepad %SSLKEYLOGFILE%
```

如果Chrome能写入，说明环境正常，问题在目标软件。

---

### 问题3：Wireshark无法解密，虽然密钥文件有内容

**排查步骤：**

**1. 验证Wireshark配置**

```
编辑 > 首选项 > Protocols > TLS
确认：(Pre)-Master-Secret log filename 路径正确
```

**2. 重启Wireshark**

修改配置后，必须：
- 停止当前抓包
- 关闭Wireshark
- 重新打开
- 重新加载pcapng文件

**3. 检查TLS版本兼容性**

某些TLS 1.3的加密套件可能不支持。

过滤器：
```
tls.handshake.ciphersuite
```

查看使用的加密套件，搜索是否已知不兼容。

**4. 验证密钥格式**

打开密钥文件，每行应该是：
```
CLIENT_RANDOM <32字节hex> <48字节hex>
```

如果格式错误，Wireshark无法使用。

**5. 手动匹配测试**

在Wireshark中：
1. 找到一个TLS握手包（Client Hello）
2. 展开查看Client Random值
3. 在密钥文件中搜索这个值
4. 如果找不到，说明这个会话的密钥没被记录

---

### 问题4：抓包时软件停止工作或改变行为

**可能原因：**

软件检测到分析环境，启用反调试/反检测机制。

**常见检测手段：**

1. **进程名检测**
   ```
   检测：wireshark.exe, fiddler.exe, procmon.exe, x64dbg.exe
   ```

2. **环境变量检测**
   ```
   检测：SSLKEYLOGFILE, HTTP_PROXY, HTTPS_PROXY
   ```

3. **网卡混杂模式检测**

   检测网卡是否在监听所有流量。

4. **调试器检测**
   ```
   IsDebuggerPresent()
   CheckRemoteDebuggerPresent()
   ```

**绕过方法：**

**1. 隐蔽抓包**

在另一台机器上抓包：
- 使用路由器端口镜像
- 或使用WiFi热点抓包

**2. 重命名工具**

```cmd
copy wireshark.exe svchost.exe
```

**3. 使用更隐蔽的工具**

```cmd
# Wireshark的命令行版本
dumpcap.exe -i 1 -w capture.pcap
```

**4. 移除环境变量，用纯Wireshark**

不解密HTTPS，只分析：
- 目标IP和域名（SNI）
- 通信频率和模式
- 数据包大小

---

## 第四阶段：高级技巧

### 技巧1：从Wireshark中提取特定流量

**导出HTTP对象：**

```
File > Export Objects > HTTP
```

可以提取所有HTTP响应（如果解密成功）。

**导出特定流：**

1. 右键包 → Follow → HTTP Stream
2. 在弹出窗口：Save As → 保存为文本

**使用tshark命令行导出：**

```bash
# 提取所有HTTP请求
tshark -r capture.pcapng -Y "http.request" -T fields -e http.request.uri

# 提取POST数据
tshark -r capture.pcapng -Y "http.request.method == POST" -T fields -e http.file_data
```

---

### 技巧2：自动化分析脚本

**使用Python + pyshark：**

```python
import pyshark

# 读取pcapng文件
cap = pyshark.FileCapture('capture.pcapng', display_filter='http')

for packet in cap:
    try:
        print(f"URL: {packet.http.host}{packet.http.request_uri}")
        print(f"Method: {packet.http.request_method}")
        print("---")
    except:
        pass

cap.close()
```

---

### 技巧3：分析加密流量的元数据

即使无法解密，也能获取有价值的信息：

**1. 域名（SNI）**

过滤器：
```
tls.handshake.extensions_server_name
```

**2. 证书信息**

过滤器：
```
tls.handshake.certificate
```

展开可以看到：
- 服务器证书的CN（Common Name）
- 证书颁发者
- 有效期

**3. 流量模式分析**

```
Statistics > Conversations > TCP
```

查看：
- 每个连接的数据传输量
- 连接持续时间
- 识别C&C心跳（周期性小包）

**4. JA3指纹**

TLS握手的指纹，用于识别客户端类型：

```
tls.handshake.type == 1
```

提取Cipher Suites等信息，生成JA3哈希。

---

### 技巧4：使用虚拟机隔离分析

**推荐配置：**

```
分析机（Windows虚拟机）
├── 安装恶意软件
├── 设置SSLKEYLOGFILE
├── 网络：桥接模式
└── 快照：分析前创建快照

宿主机
├── 运行Wireshark
├── 监听桥接网卡
└── 分析抓包结果
```

**优点：**
- 安全隔离
- 可重复分析（恢复快照）
- 宿主机上的Wireshark不会被检测

---

### 技巧5：绕过证书固定

**方法1：Frida脚本**

```javascript
// bypass_ssl_pinning.js
Java.perform(function() {
    // Android示例
    var OkHttpClient = Java.use("okhttp3.OkHttpClient");
    OkHttpClient.certificatePinner.returns(null);
});
```

**方法2：修改二进制**

使用x64dbg：
1. 找到证书验证函数（如`CertVerifyCertificateChainPolicy`）
2. 修改返回值为总是成功（`mov eax, 1; ret`）
3. 保存修改后的二进制

**方法3：系统级证书注入**

将Fiddler/Burp的证书安装到系统信任根：
```
certmgr.msc
→ 受信任的根证书颁发机构
→ 导入Fiddler证书
```

---

## 附录

### A. 常用Wireshark过滤器

| 目的 | 过滤器 |
|------|--------|
| 只显示HTTP | `http` |
| 只显示HTTPS/TLS | `tls` 或 `ssl` |
| 只显示特定IP | `ip.addr == 1.2.3.4` |
| 只显示特定端口 | `tcp.port == 443` |
| TLS握手 | `tls.handshake.type == 1` |
| HTTP POST | `http.request.method == POST` |
| HTTP GET | `http.request.method == GET` |
| 包含特定字符串 | `frame contains "password"` |
| 按域名过滤 | `tls.handshake.extensions_server_name contains "example.com"` |

### B. 工具下载清单

| 工具 | 下载链接 |
|------|----------|
| Wireshark | https://www.wireshark.org/download.html |
| Process Explorer | https://download.sysinternals.com/files/ProcessExplorer.zip |
| Process Monitor | https://download.sysinternals.com/files/ProcessMonitor.zip |
| API Monitor | http://www.rohitab.com/apimonitor |
| Fiddler Everywhere | https://www.telerik.com/download/fiddler-everywhere |
| Burp Suite | https://portswigger.net/burp/communitydownload |
| Frida | `pip install frida frida-tools` |
| x64dbg | https://x64dbg.com/ |

### C. 密钥文件格式说明

**CLIENT_RANDOM格式：**

```
CLIENT_RANDOM <client_random> <master_secret>
```

- `client_random`：32字节（64个十六进制字符），来自TLS握手的Client Hello
- `master_secret`：48字节（96个十六进制字符），TLS主密钥

**示例：**
```
CLIENT_RANDOM 5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b 7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d7e8f9a0b1c2d3e4f5a6b7c8d9e0f1a2b3c4d5e6f7a8b9c0d1e2f3a4b5c6d
```

### D. 进程架构类型对照

| 架构类型 | 特征 | 环境变量继承 | 示例软件 |
|---------|------|-------------|---------|
| 单进程单线程 | 一个PID，一个网络连接 | ✅ 容易 | 简单CLI工具 |
| 单进程多线程 | 一个PID，多个网络连接 | ✅ 容易 | 大部分桌面软件 |
| 多进程（父子） | 树状结构 | ⚠️ 可能失败 | 浏览器、IDE |
| CEF/Electron | 多个子进程（renderer, gpu, network） | ❌ 困难 | VS Code, Discord |
| 微服务架构 | 多个独立进程，各自通信 | ⚠️ 需分别设置 | 企业级应用 |

### E. SSL/TLS库对照表

| SSL库 | 开发者 | 开源 | 支持SSLKEYLOGFILE | 平台 | 常见用途 |
|-------|-------|------|------------------|------|---------|
| OpenSSL | OpenSSL Project | ✅ | ✅ | 跨平台 | 通用SSL库 |
| BoringSSL | Google | ✅ | ✅ | 跨平台 | Chrome, Android |
| LibreSSL | OpenBSD | ✅ | ✅ | 跨平台 | OpenBSD默认 |
| Schannel | Microsoft | ❌ | ❌ | Windows | Windows原生 |
| Secure Transport | Apple | ❌ | ❌ | macOS/iOS | Apple系统 |
| NSS | Mozilla | ✅ | ✅ | 跨平台 | Firefox |
| mbedTLS | Arm | ✅ | ❌ | 嵌入式 | IoT设备 |
| WolfSSL | wolfSSL Inc. | ✅ | ⚠️ | 跨平台 | 嵌入式, IoT |

### F. 反检测对照表

| 检测手段 | 检测目标 | 绕过方法 |
|---------|---------|---------|
| 进程名检测 | wireshark.exe, fiddler.exe | 重命名进程 |
| 环境变量检测 | SSLKEYLOGFILE | 分析后删除环境变量 |
| 混杂模式检测 | 网卡监听模式 | 使用端口镜像 |
| 窗口标题检测 | "Wireshark", "Fiddler" | 使用命令行工具 |
| 证书固定 | 中间人证书 | 二进制补丁/Frida Hook |
| 虚拟机检测 | VMware, VirtualBox | 使用物理机或高级反检测 |
| 调试器检测 | IsDebuggerPresent | ScyllaHide等反反调试工具 |
| 时间检测 | Sleep()行为异常 | 不使用调试器 |

### G. 网络协议识别

| 协议 | 端口 | 特征字节 | 识别方法 |
|------|------|---------|---------|
| HTTP | 80 | `GET`, `POST`, `HTTP/1.1` | 明文可见 |
| HTTPS/TLS | 443 | `16 03 01`, `16 03 03` | 前3字节 |
| WebSocket | 80/443 | `GET` + `Upgrade: websocket` | HTTP升级 |
| QUIC | 443 (UDP) | `0xc0...0xff` (首字节) | UDP + 特征 |
| DNS | 53 | 标准DNS报文结构 | 端口+结构 |
| SSH | 22 | `SSH-2.0-` | 明文握手 |
| FTP | 21 | `220`, `USER`, `PASS` | 明文命令 |
| SMTP | 25 | `HELO`, `EHLO`, `MAIL FROM` | 明文命令 |

### H. 快速参考命令

**查看进程和PID：**
```cmd
tasklist | findstr /i "进程名"
```

**查看进程的网络连接：**
```cmd
netstat -ano | findstr <PID>
```

**查看进程加载的DLL：**
```cmd
powershell -Command "Get-Process -Id <PID> | Select-Object -ExpandProperty Modules | Select-Object ModuleName"
```

**设置用户环境变量：**
```cmd
setx SSLKEYLOGFILE "%USERPROFILE%\sslkeys.log"
```

**设置系统环境变量（需管理员）：**
```cmd
setx SSLKEYLOGFILE "C:\sslkeys.log" /M
```

**验证环境变量：**
```cmd
echo %SSLKEYLOGFILE%
```

**实时监控密钥文件：**
```cmd
powershell -Command "Get-Content '%SSLKEYLOGFILE%' -Wait"
```

**统计密钥数量：**
```cmd
findstr /C:"CLIENT_RANDOM" %SSLKEYLOGFILE% | find /c "CLIENT_RANDOM"
```

**查找占用文件的进程：**
```cmd
openfiles /query /fo table | findstr /i "sslkeys.log"
```

---

## 总结

本指南涵盖了从基础到高级的HTTPS流量抓包分析方法。核心流程：

1. **识别软件架构**（进程/线程结构）
2. **识别SSL库类型**（OpenSSL vs Schannel）
3. **选择合适的抓包方案**（SSLKEYLOGFILE vs API Hook）
4. **排查常见问题**（环境变量、子进程、反检测）
5. **分析和提取数据**（Wireshark过滤器、导出）

**记住：**
- 始终从最简单的方法开始（Wireshark）
- 识别SSL库类型是关键
- 多进程架构需要系统环境变量
- Schannel需要API Monitor或Frida
- 反检测时使用隔离环境

祝分析顺利！

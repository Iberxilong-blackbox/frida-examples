# Frida 入门教程 - 实战示例

## 目录结构

```
frida_examples/
├── 01_hello_world.js              # 最简单的示例，验证注入成功
├── 02_list_modules.js             # 列出进程加载的所有 DLL
├── 03_hook_messagebox.js          # Hook MessageBox，拦截弹窗
├── 04_read_memory.js              # 读取和搜索进程内存
├── 05_hook_file_operations.js    # 监控文件读写操作
├── 06_simple_winhttp_monitor.js  # 监控 HTTPS 网络请求（简化版）
└── README.md                      # 本文件
```

---

## 学习路线（按顺序）

### 阶段 1：基础概念（示例 1-2）

**目标：理解 Frida 如何工作**

1. **01_hello_world.js** - 验证 Frida 能成功注入
2. **02_list_modules.js** - 学习如何查看进程信息

---

### 阶段 2：Hook 函数（示例 3）

**目标：学会拦截函数调用**

3. **03_hook_messagebox.js** - Hook Windows API，查看和修改参数

**关键概念：**
- `Module.findExportByName()` - 查找函数地址
- `Interceptor.attach()` - 安装 Hook
- `onEnter` - 函数调用前执行
- `onLeave` - 函数返回后执行
- `args[n]` - 读取函数参数
- `retval` - 读取返回值

---

### 阶段 3：内存操作（示例 4）

**目标：学会读取和搜索内存**

4. **04_read_memory.js** - 内存读取和字符串搜索

**关键概念：**
- `Process.mainModule` - 获取主模块信息
- `readByteArray()` - 读取内存
- `Memory.scanSync()` - 搜索内存
- `hexdump()` - 十六进制显示

---

### 阶段 4：实战应用（示例 5-6）

**目标：解决实际问题**

5. **05_hook_file_operations.js** - 监控文件操作
6. **06_simple_winhttp_monitor.js** - 监控网络请求（你的主要需求）

---

## 使用方法

### 方法 1：附加到已运行的进程

```cmd
# 1. 先运行目标软件
# 2. 查找进程 PID
tasklist | findstr "目标软件名"

# 3. 使用 Frida 附加
frida -p <PID> -l 01_hello_world.js
```

**示例：**
```cmd
# 查找微邮管家
tasklist | findstr "微邮管家"
# 输出：微邮管家_天空科技.exe    12345 ...

# 附加到进程
frida -p 12345 -l 01_hello_world.js
```

---

### 方法 2：启动进程并自动注入

```cmd
frida -f "C:\path\to\target.exe" -l 01_hello_world.js --no-pause
```

**参数说明：**
- `-f` : 启动指定程序
- `-l` : 加载脚本
- `--no-pause` : 不暂停，直接运行

---

### 方法 3：使用进程名（推荐）

```cmd
frida -n "目标软件.exe" -l 01_hello_world.js
```

**示例：**
```cmd
frida -n "微邮管家_天空科技.exe" -l 06_simple_winhttp_monitor.js
```

---

## 常用 Frida 命令

### 1. 列出所有进程
```cmd
frida-ps
```

### 2. 列出所有应用程序（非系统进程）
```cmd
frida-ps -a
```

### 3. 列出已安装的应用（移动端）
```cmd
frida-ps -U  # USB 连接的设备
```

### 4. 交互式运行（不加载脚本）
```cmd
frida -p <PID>
```

进入交互模式后，可以直接输入 JavaScript 代码：
```javascript
> Process.mainModule.name
"target.exe"

> Process.arch
"x64"

> Module.findExportByName("kernel32.dll", "CreateFileW")
0x7ff8a1b2c340
```

### 5. 从标准输入读取脚本
```cmd
frida -p <PID> < script.js
```

---

## 示例：运行第一个脚本

**步骤：**

1. **查找任意运行中的程序（例如计算器）**
   ```cmd
   frida-ps | findstr "Calculator"
   ```

2. **运行 Hello World 脚本**
   ```cmd
   frida -n "CalculatorApp.exe" -l 01_hello_world.js
   ```

3. **查看输出**
   ```
   ========================================
   🎉 Frida 脚本已成功注入到目标进程！
   ========================================

   当前进程信息：
     进程名称: CalculatorApp.exe
     进程路径: C:\Program Files\WindowsApps\...
     进程架构: x64

   ✅ 脚本运行中，按 Ctrl+C 退出...
   ```

4. **退出：按 Ctrl+C**

---

## 实战：监控微邮管家的网络请求

**完整操作流程：**

```cmd
# 1. 确保软件正在运行
tasklist | findstr "微邮管家"

# 2. 运行监控脚本
frida -n "微邮管家_天空科技.exe" -l 06_simple_winhttp_monitor.js

# 3. 在软件中执行操作（登录、刷新列表等）

# 4. 查看终端输出的请求和响应
```

**预期输出：**
```
═══════════════════════════════════════
🔗 新连接
   服务器: zpimtob.58.com
   端口: 443
═══════════════════════════════════════

───────────────────────────────────────
📤 新请求
   方法: GET
   路径: /api/visitors/list?page=1
───────────────────────────────────────

📥 接收数据 (1234 字节):
   {
     "code": 0,
     "msg": "success",
     "data": {
       "list": [...]
     }
   }
```

---

## 调试技巧

### 1. 检查模块是否加载

在脚本中添加：
```javascript
var module = Process.findModuleByName("winhttp.dll");
if (module) {
    console.log("✅ winhttp.dll 已加载");
} else {
    console.log("❌ winhttp.dll 未加载，请稍后再试");
}
```

### 2. 延迟 Hook（避免 DLL 未加载）

```javascript
setTimeout(function() {
    console.log("开始 Hook...");
    // 你的 Hook 代码
}, 2000); // 延迟 2 秒
```

### 3. 验证函数地址

```javascript
var addr = Module.findExportByName("user32.dll", "MessageBoxW");
if (addr) {
    console.log("函数地址:", addr);
} else {
    console.log("函数不存在！");
}
```

### 4. 处理异常

```javascript
try {
    var data = ptr.readUtf8String();
    console.log(data);
} catch(e) {
    console.log("读取失败:", e.message);
}
```

---

## 常见错误及解决

### 错误 1：Failed to attach

**原因：**
- 进程不存在
- 没有管理员权限
- 32位/64位不匹配

**解决：**
```cmd
# 以管理员权限运行 cmd
# 确认进程存在
tasklist | findstr "目标进程"

# 检查 Python 和目标进程的架构是否匹配
```

---

### 错误 2：Module not found

**原因：DLL 还未加载**

**解决：**
```javascript
// 等待模块加载
function waitForModule(moduleName, callback) {
    var interval = setInterval(function() {
        var module = Process.findModuleByName(moduleName);
        if (module) {
            clearInterval(interval);
            console.log("✅ 模块已加载:", moduleName);
            callback();
        } else {
            console.log("⏳ 等待模块加载:", moduleName);
        }
    }, 500);
}

waitForModule("winhttp.dll", function() {
    // 你的 Hook 代码
});
```

---

### 错误 3：Cannot read property

**原因：指针为空或无效**

**解决：**
```javascript
// 总是检查指针
if (!ptr.isNull()) {
    var str = ptr.readUtf16String();
}
```

---

## 进阶学习资源

**官方文档：**
- Frida 官网：https://frida.re/
- JavaScript API：https://frida.re/docs/javascript-api/
- 示例代码：https://frida.re/docs/examples/

**中文教程：**
- Frida 官方文档中文版（非官方）
- GitHub 上的中文教程项目

**推荐练习：**
1. Hook 不同的 Windows API（CreateProcess、RegOpenKey 等）
2. 修改函数参数和返回值
3. 追踪特定功能的调用链
4. 导出数据到文件

---

## 下一步

完成所有示例后，你可以：

1. ✅ 阅读你的文档中的完整 `monitor_http.js` 脚本
2. ✅ 学习如何生成 SSLKEYLOGFILE（高级）
3. ✅ 尝试 Hook 其他库（OpenSSL、libcurl 等）
4. ✅ 为自己的分析需求编写自定义脚本

---

**祝学习顺利！🎉**

如有问题，参考主文档《HTTPS流量抓包实战总结》的"常见问题"部分。

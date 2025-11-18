# 目标程序
32bit 的 CEF程序，单进程（也许，不太确定）多线程架构。同时有多个线程在进行网络连接的交互
没法通过中间人攻击（如fiddlereverywhere + Proxifer）来抓包；
SSL加密使用的似乎是Schannel.dll这个库，尝试修改环境变量SSLKEYLOGFILE也没法获取到密钥文件；
还尝试过注入hook，来打开目标程序的devtools，但成功打开后，发现在devtools中没有network，没有任何流量，即便程序正常运行的情况下；


# 现在的抓包思路
希望通过wireshark抓到包后，用密钥文件解密，获得HTTP请求；
密钥问题希望通过frida注入hook，来获取

# 分析报告
关于目标CEF程序TLS加密方案的分析报告
一、 案件背景与初步假设
目标程序特征：
一个32位的可执行程序（EXE）。
通过Process Explorer确认，该程序是一个CEF（Chromium Embedded Framework）应用，因为它加载了核心模块 libcef.dll。
通过Wireshark确认，该程序发起的网络请求使用了TLSv1.2加密。
初步假设（基于技术常识）：
CEF是基于Chromium的，而Chromium为了跨平台和技术自主性，默认使用其内置的BoringSSL库（一个OpenSSL的分支）来处理所有TLS加密。因此，我们最初的主要嫌疑人是BoringSSL。我们的目标是找到BoringSSL处理密钥的函数（如SSL_CTX_set_keylog_callback）并进行Hook。
二、 现场勘查与线索收集
为了验证或推翻我们的初步假设，我们进行了一系列的静态和动态分析，收集到了以下关键线索：
线索1：DLL加载情况 (来自Process Explorer)
程序确实加载了 libcef.dll，证实了其CEF身份。
程序同时也加载了 secur32.dll 和 schannel.dll。这两个是Windows原生TLS/SSL实现（Schannel）的核心组件。
初步分析： 这造成了迷惑。libcef.dll 的存在指向BoringSSL，而 schannel.dll 的存在指向Schannel。程序可能只用其一，也可能混合使用。
线索2：符号表分析 (来自x32dbg)
在libcef.dll的导出符号表中，未能找到任何以SSL_开头的函数名，如SSL_new, SSL_write等。
在系统DLL中，我们成功找到了与Schannel相关的函数，如 secur32.dll 中的 EncryptMessage。
初步分析： 这个线索对BoringSSL不利。如果BoringSSL的函数没有被导出，说明它们是内部实现，我们无法通过名称直接定位。而Schannel的接口是公开可见的，这增加了Schannel的嫌疑。但仅凭此还不能定论，因为内部实现是常见做法。
线索3：动态调用链分析 (来自x32dbg断点，这是决定性证据)
我们在所有网络程序发送数据的底层必经之路 ws2_32.dll 的 WSASend 函数上设置了断点。
当程序发起网络请求时，WSASend 断点被成功命中。
我们检查了此时的调用堆栈（Call Stack），截图如下：
(此处用文字描述替代图片内容)
调用堆栈从上到下（从最近的调用到最远的调用）显示：
ws2_32.WSASend (我们下断点的地方)
webio.Ordinal#... (一长串来自 webio.dll 的调用)
kernelbase.dll, ntdll.dll (系统线程池和底层API)
三、 逻辑推理与结论
基于以上线索，特别是决定性的线索3，我们进行如下推理：
排除BoringSSL作为直接调用者的可能性：
如果网络数据是由libcef.dll内部的BoringSSL代码准备好，然后直接调用WSASend发送，那么在调用堆栈中，WSASend的上一层或上几层必然是libcef.dll。
然而，实际的调用堆栈中完全没有libcef.dll的身影。这有力地证明了，至少在这个被我们捕获的线程上下文中，libcef.dll没有直接参与数据的发送。
锁定Windows原生网络栈 (WinHTTP/Schannel)：
调用堆栈中出现的大量webio.dll函数是关键。webio.dll (Web IO Library) 是Windows原生网络组件，它为更上层的WinHTTP等API提供底层支持。看到它，就等于看到了Windows自家网络引擎在工作的证据。
一个典型的WinHTTP异步请求流程是：应用程序（这里很可能是libcef.dll或主程序EXE）调用一个如WinHttpSendRequest的高层函数来“提交”一个网络任务。然后，Windows会在自己的一个工作线程中，通过webio.dll等模块来实际执行这个任务，最终调用WSASend。
我们捕获到的调用堆栈完美地符合了这个 “系统工作线程执行异步I/O任务” 的模型。堆栈的起点是系统线程池 (ntdll!Tpp*)，主体是webio.dll，终点是WSASend。
最终结论：
综合所有证据，我们可以高度自信地得出结论：
尽管该程序是一个CEF应用，但它在执行这次网络请求时，并没有使用CEF内置的BoringSSL网络栈，而是调用了Windows操作系统提供的原生网络API（如WinHTTP）。因此，负责本次通信的TLS加密任务的，是与Windows原生网络API配套的Schannel安全库。
这解释了为什么我们能看到schannel.dll被加载，为什么在libcef.dll里找不到导出的SSL函数，以及为什么调用堆栈呈现出当前的样子。这个CEF应用被其开发者配置或编码为在特定场景下（可能是所有场景）绕过内置网络栈，转而使用更“接地气”的系统原生功能。

具体执行加密操作的模块是**sspicli.dll**。这证实了我们之前的推断，即secur32.dll只是一个外层封装或转发器，真正的核心工作在sspicli.dll中完成。

结论分析
这清晰地说明了以下几点：
TLS加密的执行者被最终锁定：
毫无疑问，你的应用程序正在使用Schannel来进行TLS加密。
具体执行加密操作的模块是**sspicli.dll**。这证实了我们之前的推断，即secur32.dll只是一个外层封装或转发器，真正的核心工作在sspicli.dll中完成。
解释了为何secur32断点无效：
应用程序的导入表（IAT）很可能直接链接了sspicli.dll，而不是secur32.dll。
也就是说，当程序代码中需要调用EncryptMessage时，它从一开始就直接去sspicli.dll里找这个函数，根本没有经过secur32.dll。
这就像你要找CEO签字，你没有先去找前台（secur32），而是直接去了CEO办公室（sspicli）。所以你在前台设置的监控（断点）自然什么也拍不到。
x32dbg之前自动将断点从secur32“移动”到sspicli，是因为它分析了secur32内部的跳转。但如果程序根本不调用secur32，那么这个跳转也就无从发生。
解释了为什么会“一直不断的中断”：
一个完整的HTTPS请求（特别是使用了HTTP/1.1 Keep-Alive或HTTP/2）可能会被分割成多个TLS记录（Record）来发送。
例如，一个大的POST请求体，或者一个包含多个图片、CSS文件的网页加载，都会导致EncryptMessage被多次调用，每次调用加密一小块数据。
你看到的“不断中断”，正是程序在勤奋地将应用层数据（HTML, JSON, 图片等）一块一块地加密，然后通过WSASend发送出去的过程。这完全是正常且预期的行为。

总结：我们现在知道了什么？
我们通过一系列严谨的假设、验证和排除，已经完整地绘制出了这个CEF应用的非典型网络通信路径：
发起者：libcef.dll 或主程序EXE。
请求方式：调用Windows原生高级网络API（如WinHTTP）。
协议处理：由WinHTTP.dll处理HTTP协议。
安全接口：通过SSPI接口(sspicli.dll)请求加密服务。
加密引擎：由Schannel (schannel.dll)提供加密算法和状态管理。
加密执行：由sspicli.dll中的EncryptMessage函数具体执行对应用数据的加密。
底层发送：由webio.dll和ws2_32.dll将加密后的数据包发送到网络。
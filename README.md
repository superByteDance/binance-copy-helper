# ⚡ 币安跟单助手 (Binance Copy-Trading Slot Sniper · Open-Source v2.0)

> **永久免费开源 · 零授权码 · 100% 源码透明可审计**  
> 🌐 **在线可视化工作台 & 实机抢位演练**：[https://superbytedance.github.io/binance-copy-helper/](https://superbytedance.github.io/binance-copy-helper/)

外面卖几百 U 年费、还得绑机器授权码的「币安合约跟单抢位助手」，本质只是轮询币安公开带单详情接口并在空出名额时自动填写官方跟单弹窗。**闭源 `.exe` 接管你已登录的交易所浏览器风险极高——所以我们直接把它 100% 免费开源出来，每一行代码公开透明可审计。**

---

## ✨ 核心功能（它做什么 / 不做什么）

- ⚡ **24 小时监控币安官方跟单空位**：高频读取币安合约跟单公开接口（`currentCopyCount / maxCopyCount`），满员（如 `600 / 600`）一旦有人退出释放名额，毫秒级捕获触发。
- ⚡ **发现空位快速提交官方跟单申请**：支持 **定比跟单 (`Fixed Ratio`)** 与 **定额跟单 (`Fixed Amount`)**，自动校验带单员最低跟单门槛（`fixedRadioMinCopyUsd` / `fixedAmountMinCopyUsd`）、自动填入跟单金额与项目止损。
- ⚡ **不用一直守着手机刷新蹲位置**：内置双频空位声音提醒、干跑预填校验（`检查官网填写 · 不提交`）、`HTTP 429` 自动限频冷却与随机抖动防风控。
- 🔒 **绝对安全边界**：
  - **不是场外跟单，也不是代客自动交易 API 机器人**，仅辅助抢币安**官方跟单系统**名额；
  - **零后端收集、不索要 API Secret / 私钥 / 助记词 / Cookie**，全部逻辑在你的本地浏览器同源上下文中透明执行。

---

## 🚀 三种使用方式（按需任选）

### 方式一：在线可视化工作台 & 抢位全流程演练（免安装秒开）
直接访问 GitHub Pages 在线版：  
👉 **[https://superbytedance.github.io/binance-copy-helper/](https://superbytedance.github.io/binance-copy-helper/)**
- 可直接粘贴任意币安带单员主页链接或 `portfolioId` 读取容量与门槛；
- 点击右上角 **「⚡ 模拟空位释放演练」** 可直观体验从 `600/600` 满员轮询到 `599/600` 空位释放、毫秒校验并提交的完整链路。

### 方式二：油猴脚本 / Chrome 扩展（最推荐 · 同源零跨域 · 零命令行）
直接挂载在你自己已登录的 `www.binance.com`（或 `www.binance.info`）带单详情页右下角，无需启动任何本地服务：
1. **Tampermonkey 油猴版**：打开 [`userscript/binance-copy-sniper.user.js`](./userscript/binance-copy-sniper.user.js) 复制新建脚本保存，刷新币安带单员页面即可看到右下角抢位悬浮窗。
2. **Chrome 开发者扩展版**：下载本仓库，打开 Chrome 访问 `chrome://extensions` ➔ 开启右上角「开发者模式」➔ 点击「加载已解压的扩展程序」➔ 选择本仓库下的 [`extension/`](./extension) 文件夹即可。

### 方式三：本地 Playwright 独立桌面引擎（1:1 桌面客户端体验）
适合需要长时间独立窗口挂机蹲守顶流满员带单员的用户：

```bash
git clone https://github.com/superByteDance/binance-copy-helper.git
cd binance-copy-helper/desktop
npm install
npx playwright install chromium
npm start
```

启动后浏览器访问 `http://127.0.0.1:17888`：
1. 点击右上角 **「打开币安登录窗口 ↗」**，在弹出的本地持久化 Chromium 窗口中正常登录一次币安官网；
2. 粘贴目标带单员链接 ➔ 点击 **「读取带单者」** ➔ 设定定比/定额金额与止损；
3. 可先点 **「检查官网填写 · 不提交」** 做一次干跑验证，确认无误后点击 **「运行」** 即可 24 小时自动蹲守抢位。

---

## ⚠️ 风险提示与免责声明

1. 合约跟单本身具有高市场波动风险，抢到热门带单员名额不代表稳赚不赔，请务必设置合理的跟单金额与项目止损线。
2. 请将轮询间隔保持在合理区间（建议 `400ms ~ 1200ms`），避免极端高频请求触发币安前端 `HTTP 429` 临时限流。
3. 本项目采用 [MIT License](./LICENSE) 永久免费开源，严禁任何个人拿本开源代码套壳加授权码倒卖收费。

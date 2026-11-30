# NetEaseMusicActivator 接入与听歌打卡迁移方案

日期：2026-12-01
状态：**已实施（2026-12-01）**；方案保留作记录
范围：①评估 `C:\KaiFa\NetEaseMusicActivator` 接入 OpsMusic 的可行性；②把「听歌打卡」设置分区从播放设置移到其他设置

---

## 0.1 实施结果（2026-12-01）

- 新增 `electron/main/apis/netease/modules/daily_sign.ts`：八个 action 全部复用现有 `createOption` / `request` / weapi 加密与 cookie，不移植扩展的 `weapi.js`。
- 新增 `electron/main/services/neteaseDailySign.ts`：晨批 5 项、晚批 3 项；晚批固定 21:30 起，失败按 20 / 40 / 80 分钟重排，最晚 23:50；应用启动时补跑领取类任务。
- 不引入系统计划任务或浏览器依赖：只在应用运行时调度，启动即做首次签到。
- 新增 `dailySign:*` IPC 与 preload API；设置页在「其他设置」顶部新增「网易云签到」，包含开关、通知方式、启动补跑、窗口内重试与八任务状态面板。
- 「听歌打卡」分区已从播放设置移到其他设置，绑定路径不变。
- 通知方式支持应用内 toast / 系统通知 / 关闭；无窗口时自动回退系统通知。
- 验证：`pnpm typecheck`、`electron-vite build`、`pnpm test:node`（130）、`pnpm test:web`（220）通过。

---

## 0. 结论

- **接入可行，但不建议把扩展整体塞进 Electron。** 扩展的核心价值是任务协议与时序编排，不是 UI；移植这部分即可。
- OpsMusic 已具备接入的两块地基：主进程 weapi 加密与请求层、网页 cookie 登录态。扩展的 `weapi.js` 不需要搬，接口可以直接复用现有 `request(..., createOption(..., "weapi"))`。
- 优先级按 2026-12-01 拍板调整：**先移植任务协议，再把每日 VIP 任务统一编排到 21:30 之后**；基础签到仍在当天首次唤醒时执行。
- 应用每天运行，按**常开设计**：不引入 Windows 服务/计划任务，只保留启动补跑作为晚启动兜底。
- 主要约束是**账号风险**与**窗口边界**：21:30–23:59 晚批、乐签跨日不可补、接口无官方协议保证。
- 许可方向可行：OpsMusic 是 AGPL-3.0，扩展是 GPL-3.0，按 GPLv3/AGPLv3 第 13 节的组合条款可以并入；必须保留来源、版权与 GPL 声明。
- 「听歌打卡」移位是纯 schema 搬家，绑定路径不变，无数据迁移。

---

## 1. 现状盘点

### 1.1 OpsMusic 已有能力

| 能力       | 位置                                                         | 结论                                                                                                             |
| ---------- | ------------------------------------------------------------ | ---------------------------------------------------------------------------------------------------------------- |
| weapi 加密 | `electron/main/apis/netease/core/crypto.ts`（`weapi`）       | 已有 AES-128-CBC + RSA，扩展的 `weapi.js` 无需移植                                                               |
| 请求构造   | `electron/main/apis/netease/core/request.ts`                 | 自动注入 cookie、`csrf_token`，支持 `options.domain` 切换 `interface.music.163.com` / `interface3.music.163.com` |
| 登录态     | `electron/main/apis/netease/index.ts`（`getNeteaseCookies`） | 可直接读 `MUSIC_U` / `__csrf`，与扩展的 `chrome.cookies` 等价                                                    |
| 现有打卡   | `electron/main/services/neteaseScrobble.ts`                  | 这是「播放达标后上报听歌记录」，与扩展的每日签到是两件事                                                         |
| 常驻与托盘 | 主进程窗口/托盘链路                                          | 应用每日运行，可承载常规定时任务；不额外做 Windows 服务                                                          |

### 1.2 扩展的能力

`C:\KaiFa\NetEaseMusicActivator` 是 Manifest V3 浏览器扩展（`background.js` 约 44 KB，`weapi.js` 约 5.5 KB），做的是网易云**每日签到类任务**：

| 任务              | 接口                                                       | 触发                                        |
| ----------------- | ---------------------------------------------------------- | ------------------------------------------- |
| 网页/云贝每日签到 | `/api/point/dailyTask`、`pointmall/user/sign`              | 每天首次唤醒                                |
| 连续签到奖励      | 云贝签到阶段奖励（3/7/28 天）                              | 签到后领取                                  |
| 黑胶乐签          | `vip-center-bff/task/sign`（weapi 密文）                   | 每天首次 + 晚间复核/补打                    |
| 云贝任务奖励      | `usertool/task/todo/query` + `usertool/task/point/receive` | 21:30–23:59                                 |
| VIP 成长值        | `vipnewcenter/app/level/task/reward/getall`                | 21:30–23:59，每天一次                       |
| 乐签是否计入      | `level/growth/details` 流水                                | 晚间复核，判据是当天 `黑胶乐签每日打卡`(+3) |

扩展还带日期门（`taskDoneOn`）、20/40/80 分钟退避、跨日补跑、7 天日志等编排逻辑。这些是真正值得移植的部分。

### 1.3 关键差异

| 维度     | 浏览器扩展                  | OpsMusic 内实现                               |
| -------- | --------------------------- | --------------------------------------------- |
| 运行前提 | 浏览器打开                  | 应用每日运行（托盘也算）                      |
| 登录态   | 浏览器 cookie               | 应用内网页登录 cookie                         |
| 请求环境 | service worker + 临时标签页 | 主进程 Node/Electron 网络栈，无需开隐藏窗口   |
| 调度     | `chrome.alarms`             | 主进程定时器 + 启动补跑 + `powerMonitor` 唤醒 |
| 存储     | `storage.local`             | 现有配置存储或独立 JSON/SQLite                |
| 通知     | `chrome.notifications`      | 应用内 toast / 系统通知                       |

---

## 2. 可行性判断

### 2.1 技术可行

- 扩展的所有写接口都只要求登录 cookie 与 weapi 密文，这两样 OpsMusic 都有。
- 主进程可以在不打开窗口的情况下直接请求，反而比扩展「开标签页再执行」更干净。
- 任务逻辑是普通 JS，改写成 TypeScript 服务没有平台障碍。

### 2.2 必须接受的限制

1. **按应用每日运行设计。** 不引入 Windows 服务/计划任务；晚启动或重启时用启动补跑兜底。
2. **乐签跨日不可补。** 扩展自己也只在当天窗口内补打，过了午夜就是断签一天。
3. **接口不是官方协议。** 扩展 README 明确写了部分结论是实测观察，不是服务端保证；网易云改接口或加风控就会失效。
4. **账号风险。** 自动化签到/领取属于非官方客户端行为，无法承诺不触发风控。
5. **多客户端登录态。** 只使用应用内登录的 cookie；用户在网页端退出登录后任务会失败，需要提示重新登录。

### 2.3 许可

- OpsMusic：AGPL-3.0；扩展：GPL-3.0。
- GPLv3 第 13 节允许与 AGPLv3 组合，组合作品可按 AGPLv3 分发；移植部分继续保留 GPLv3 版权与许可声明。
- 落地要求：新增文件头部保留来源与版权说明；在 README 或 `NOTICE` 增加「任务协议逻辑来自 NetEaseMusicActivator（GPL-3.0）」；不删除原仓库许可文本。
- 这不是法律意见，正式发布前按仓库现有 AGPL 署名习惯做一次人工核对。

---

## 3. 方案对比

| 方案            | 做法                                                 | 优点                 | 缺点                                                            | 结论     |
| --------------- | ---------------------------------------------------- | -------------------- | --------------------------------------------------------------- | -------- |
| A. 整体嵌入     | 把扩展目录/构建产物塞进应用，用隐藏 BrowserWindow 跑 | 改动看似最少         | 保留浏览器扩展运行时、cookie 桥接、标签页依赖，体积与故障面都大 | 不推荐   |
| B. 选择性移植   | 复用现有 weapi/请求层，重写任务编排与 UI             | 与现有架构一致，可控 | 需要重写调度与状态                                              | **推荐** |
| C. 外置扩展     | 应用只做说明，继续用 Edge/Chrome 扩展                | 零代码风险           | 仍需浏览器常开，与「接进项目」目标不符                          | 备选     |
| D. 只做只读状态 | 应用展示扩展的运行结果，不执行任务                   | 风险最低             | 需要扩展额外暴露状态，价值有限                                  | 不推荐   |

---

## 4. 推荐实施

### 4.0 优先级（2026-12-01 调整）

1. **任务协议优先**：先把扩展用到的写接口搬成主进程 TS 模块，直接复用现有 weapi 与 cookie 请求层。
2. **每日 VIP 任务 21:30 后编排**：云贝任务奖励、VIP 成长值、乐签复核/补打统一从 21:30 起跑，不再按 21:00。
3. **应用常开**：调度按每日运行设计，不做外部计划任务；启动补跑只用于晚启动。

### 4.1 一期：签到主链路

目标：应用内可开关、可手动执行、每天自动完成基础签到与黑胶乐签。

1. 新增 `electron/main/apis/netease/modules/dailySign.ts`：封装 `dailyTask`、`pointmall/user/sign`、`vip-center-bff/task/sign`。
2. 新增 `electron/main/services/neteaseDailySign.ts`：日期门、任务串行、失败重试、启动补跑、21:30 晚批。
3. 设置项放在「其他设置」：启用开关、手动执行、上次结果、下次计划时间。
4. 主进程在应用启动后注册调度；`powerMonitor` 恢复时补一次检查。
5. 结果只写轻量状态（日期、成功/失败、原因），不落 cookie、不落接口原文。

### 4.2 二期：VIP 任务与复核（21:30 后）

1. 云贝任务奖励：`usertool/task/todo/query` + `usertool/task/point/receive`。
2. VIP 成长值：`vipnewcenter/app/level/task/reward/getall`。
3. 乐签流水复核：`level/growth/details` 翻页到尽头，按 `黑胶乐签每日打卡` + 3 判定；证据不足写「无法判定」，不写「未计入」。
4. 晚批重排：21:30 起按 20 → 40 → 80 分钟重排，最多 3 次（最晚 23:50）；全部落门才顺延次日。

### 4.3 文件级改动清单（预估）

| 类型 | 路径                                                                    |
| ---- | ----------------------------------------------------------------------- |
| 新增 | `electron/main/apis/netease/modules/dailySign.ts`                       |
| 新增 | `electron/main/services/neteaseDailySign.ts`                            |
| 修改 | `electron/main/apis/netease/index.ts`（导出模块）                       |
| 修改 | `electron/main/ipc/`（状态/手动执行通道）                               |
| 修改 | `electron/preload/` 与 `shared/types/apis.ts`（`window.api` 暴露）      |
| 修改 | `shared/defaults/settings.ts`、`shared/types/settings.ts`（开关与状态） |
| 修改 | `src/settings/categories/other.ts`（新分区）                            |
| 修改 | `src/i18n/locales/zh-CN.json`                                           |
| 修改 | `README.md` 或 `NOTICE`（来源与许可）                                   |

### 4.4 设置键建议

```text
system.neteaseDailySign.enabled        # 总开关
system.neteaseDailySign.lastRunDate    # 最近执行日期
system.neteaseDailySign.lastResult     # success / partial / failed / notLoggedIn
system.neteaseDailySign.lastMessage    # 简短中文结论
```

不复用「听歌打卡」的键，两者语义不同，混用会让开关互相影响。

### 4.5 验收

- 未登录：开关可开，但执行时明确提示「请先登录网易云」，不发写请求。
- 已登录：手动执行一次，三项基础任务各自有结论；断网/接口失败不写「今日已完成」。
- 调度：启动补跑、21:30 晚批、应用最小化到托盘仍可执行。
- 复用验证：`pnpm typecheck`、相关主进程单测、真机登录态各跑一次。

---

## 5. 听歌打卡移入其他设置

### 5.1 改动

- 从 `src/settings/categories/player.ts` 删除 `id: "scrobble"` 分区。
- 在 `src/settings/categories/other.ts` 增加同名分区，条目原样搬移。
- 绑定路径保持 `system.system.neteaseScrobbleEnabled` / `system.system.neteaseScrobbleMode`，**不改配置键，不做迁移**。
- 分区标题继续用 `settings.section.scrobble`（现为「听歌打卡」），无需新增 i18n。

### 5.2 影响

- 播放设置不再出现「听歌打卡」，其他设置新增「听歌打卡」。
- 设置搜索仍能命中两个条目，结果分类显示为「其他设置」。
- 开关、上报方式、`outputFallback` 提示链路均不受影响。
- 现有测试没有引用该分区，只需类型检查与真机确认。

---

## 6. 风险与不做的事

- 不把扩展的 `chrome.*` API、标签页执行、`storage.local` 结构搬进应用。
- 不在主进程保存 cookie 明文到新文件；继续走现有登录态。
- 不在没有登录态时偷偷注册游客账号（项目既有决策）。
- 不承诺「每天必签」；应用未运行错过当晚时，乐签不可补。
- 不把签到失败写成「已签到」；接口无结论时保持可重试。

---

## 7. 待拍板

1. 是否接入：只保留外置扩展（方案 C），还是进入方案 B 的一期。
2. 一期范围：先只做任务协议 + 基础签到，还是把 21:30 的 VIP 晚批一起纳入一期。
3. UI 位置：其他设置里新增「网易云签到」分区，还是并入「听歌打卡」分区。
4. 许可署名：接受在 README/NOTICE 标注 GPL-3.0 来源后继续。

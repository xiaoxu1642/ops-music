# PR-REVIEW-JS · 2026-11-30 审查问题修复（JS/TS/Vue 侧）

## Context

- 审查对象：本轮未提交 diff 中 JS/TS/Vue 侧 12 个文件 + 6 个新增测试文件；不含 Rust 侧（另由代理审查）。
- 依据：`docs/本仓库修复方案/20261130审查落地/` 下 M01/M02-M03/M04 方案与 `实施前拍板记录.md`。
- 两处拍板口径：
  - M01-001：恢复闲置销毁，删 `armIdleDestroy` 入口与内部 `check` 两处 mode 早退，保留 `hidden && !playing` 判定与 `show` 取消计时器。
  - M01-004：不加域名白名单，改响应约束——严格 `image/*`、5MB 上限（沿用既有）、15s 超时（沿用既有）。
- 方法：逐文件 `git diff` + 新增测试 Read；对每个 finding 先核调用方/守卫/测试再定性；区分基线已有与本轮引入。零 finding 是合法结论。
- 不修改任何文件、不跑 git 写操作、不启动应用。

## 五轴逐项结论

### 1. 正确性

- **M01-001（main.ts）**：两处 mode 早退已删，`check` 用 `shouldDestroyIdleMainWindow(!win.isVisible(), lightSnapshot().playing)`（main.ts:70），谓词为 `hidden && !playing`（idleDestroy.ts:12）。`playing=true` 时销毁被兜住并重新计时；`show` 事件仍 `cancelIdleDestroy`（main.ts:179），`closed` 也取消（:248）；`hide` 入口先 `cancelIdleDestroy` 再武装（:67）。本轮无遗漏的 hide/show 接线：`hideMainWindow`（:318）与 `close`（:168）都在 `hide()` 前切 tray，删 mode 门后计时器不再被立即短路，根因修复成立。
  - 边界确认：`ready-to-show` 的 `mainWindow?.show()`（:119）会触发 show→取消计时器；若窗口在隐藏期被销毁，`closed` 会清 timer；若 app 退出走 `before-quit`，进程退出自然回收 timer。show 取消链路完整。
  - 残留风险（非本轮引入）：`focusMainWindow` 在无窗口时重建走 `createMainWindow` 的 `ready-to-show` show（:279-280），同样触发 show 取消；无旁路。
- **M01-003（openExternalSafe）**：`new URL` 包 try/catch，畸形 URL 直接 return（main.ts:204-214）；`setWindowOpenHandler` 无条件 `deny`（:218），`will-navigate` 仍先 `preventDefault`（:223）；正常 http(s) 未受影响。根因修复成立。
- **M01-006（任务栏进度复位）**：`closed` 回调加 `taskbarProgressMode = "none"` / `taskbarProgressSentAt = 0`（main.ts:250-251）。声明在 :329/:332，虽位于 `createMainWindow` 定义之后，但 `closed` 回调运行时模块已完全求值，**无 TDZ**；新窗首帧进度直通（`modeChanged=true`）。修复成立。
- **M01-002（setShape 账本）**：`shapeWidth >= maxWidth` 分支先 `appliedContentShape = null` 再 `setShape([])`（taskbarLyric.ts:304-307），消除「收缩→展开→同宽再收缩」早退；根因修复成立。
- **M01-004（fetchRemoteBytes）**：handler 保留 `^https?://` 校验（system.ts:45），调用 `fetchBytes(url, { requireImage: true, timeoutMs: FETCH_BYTES_TIMEOUT_MS })`（:48-51）。`fetchBytes` 内严格 `image/*`（fetchBytes.ts:38-41），5MB 上限（:44-60）与 15s 超时（:33）沿用。按拍板口径实现，`requireImage` 路径收紧符合约束。唯一消费方 `src/utils/color.ts:201` 在失败时 `themeStore.coverColor = null`（:203-205），UI 有兜底，不会崩溃。
- **M01-005（nowPlaying 注释）**：注释改为「低频的 track-change 按生命周期门控下发」（nowPlaying.ts:42），与 `isLyricSyncAllowed()` 门控（:26-30）一致。纯文档。
- **M02-001（media.ts transformToken）**：`transformToken` 声明上移到 `resetLyricState` 前（:124），`resetLyricState`（:128）与 `clear`（:219）各加 `transformToken++`。`setLyric` 的 CJK 分支 `const token = ++transformToken`（:199）且 `.then()` 校验 `token !== transformToken`（:201）。执行时无 TDZ（声明在首次调用前），语义无变化。
  - 旁路排查：`setLyric(null, null)`（`src/core/player/index.ts:436`）在播放失败路径单独调用，走 `setLyric` 的 `hasContent=false` 分支，不递增 token；但本批前序 `lyricLoader.beginLoad()`（`index.ts:404`）必调 `resetLyricState()`，已递增 token，故 A 的在途转换仍被作废。
  - `watchLyricPreference.refreshPreference()`（`loader.ts:404`）走 `currentToken++` 但**不调** `resetLyricState`；若用户在 CJK 转换在途时改歌词来源偏好，旧 token 仍有效。此为基线既有结构（双层 token 漂移），不在本批修复范围（M02-001 方案只要求 reset/clear 两处），不构成本轮回归。
  - `applyLyricCjkTransform` 自身 catch 返回原始行（cjkTransform.ts:24-27），不 reject，`.then()` 无 `.catch()` 在本轮无新增风险。
- **M02-002（persistStorage）**：32 键上限 + `setItem` 达阈值先 flush（persistStorage.ts:16,57）；flush 逐项 `try/catch`，成功项 `pending.delete(key)`，失败项保留并 `console.warn`（:27-35）；`getItem` 仍 `pending.get(key) ?? localStorage.getItem(key)`（:55），pending 优先语义保持。
  - flush 重入：`setItem` 在 flush 内不会被同步调用（flush 只调 `localStorage.setItem`），无重入；定时器回调先置 `flushTimer=null` 再调 flush（:41-44），`clearTimeout(null)` 不发生（flush 内 `if (flushTimer !== null)` 守卫）。重入/重复调度风险不存在。
  - 边界：达阈值 flush 后若仍有 ≥32 个失败项残留，新 key 写入后 pending 可暂时 >32；这是极端配额失败下的退化，失败项本就有上界（status store 只持久化 13 个键），实际不会爆发。属 FYI 而非缺陷。
- **M03-001（preload onLayout）**：改为 `TaskbarLyricLayoutEvent` 类型导入，字段与 shared 定义（shared/types/window.ts:68-75）和主进程推送（taskbarLyric.ts:414-420）一致；`import type` 不引入运行时 require。正确。
- **M03-002（errors.ts 注释）**：改为「除静默码外，错误码同时作为 i18n 的 key」，与 `src/utils/errors.ts` 的 `SILENT_ERRORS` 一致。纯注释。
- **M04-001（useNowPlayingSync unmounted 守卫）**：
  - `unmounted` 为 composable 实例作用域（每次调用 `useNowPlayingSync()` 新建局部变量），不是模块级；方案里「模块级」措辞偏保守，本轮实现比方案更安全，多实例不共享标志。
  - `onBeforeUnmount` 首行置 `unmounted=true`（:195），`kickTick` 入口加守卫（:117）；`refreshLyric` 主 await 后（:143）、重试 await 后（:154）、catch 补拉条件（:150）三处均加守卫；`onMounted` 的 await 后（:169）也加守卫。
  - 正常首次挂载不误拦：`unmounted` 初始 `false`，仅 `onBeforeUnmount` 置 true；正常路径 3 个订阅仍注册、RAF 仍启动。
  - 覆盖缺口：`tick()` 内部 `rafId = playing.value ? requestAnimationFrame(tick) : null`（:114）未判 `unmounted`。但清理时 `cancelAnimationFrame(rafId)` + `rafId=null`，已排队的 tick 回调若在卸载后执行，会重新赋值 `rafId` 并自循环。不过 `kickTick` 已加守卫能阻止**新**的启动，残留循环需要「已排队 tick 恰好在卸载后执行」这一竞态；现有测试未覆盖此分支。见 Findings。
  - `onMounted` catch 分支（:171-173）只打日志，其后订阅注册不受 `unmounted` 守卫保护：若在 await 拒绝期间组件卸载，catch 后仍会 `unsubscribers.push(...)` 并 `kickTick()`（kickTick 有守卫拦住 RAF），导致 3 个订阅在卸载后注册却无人退订。这是与方案 1.5 第 4 步「onMounted 的 await 返回后加守卫」同类的缺口，catch 路径未覆盖。见 Findings。
- **M04-002（App.vue 双源合一）**：`--tbl-secondary-scale: 0.82` 定义在 `.container`（:331），CSS `font-size: calc(var(--tbl-font-size) * var(--tbl-secondary-scale))`（:468）；JS 通过 `container` 元素 `getComputedStyle` 读取该变量（:102-105），带 `SECONDARY_SCALE_FALLBACK=0.82` 兜底（:50）。DOM 中 `.container` 是 `.wrapper` 的子元素且包裹 `.lyric-line`（:257-261, :300），选择器有效。单一真源成立。
  - 性能：`reportContentWidth` 由 RAF 节流（`widthReportRaf`, :124），`getComputedStyle` 每次一读；方案 §2.7 提示「避免在每帧重复读」，但该函数本就是宽度变化时才调度，不是无条件每帧，且读取一个自定义属性开销极小。可接受（FYI）。

### 2. 可读性

- `openExternalSafe` 的 `let parsed: URL` + try/catch 直白，注释「畸形 URL 直接忽略，不能中断调用方的控制流」解释 why，符合项目约定。
- `fetchBytes.ts` 常量导出后保留本地别名 `DEFAULT_TIMEOUT_MS` / `MAX_BYTES`，避免改动函数体引用，属 surgical；注释明确收紧原因与风险，可读。
- `persistStorage.ts` 的 `MAX_PENDING_KEYS`/`console.warn` 注释清楚；catch 块注释「保留该项，等下一次 flush 重试」解释策略。
- `media.ts` token 上移并保留单行中文注释，符合「一行 docstring」风格。
- `useNowPlayingSync.ts` 的 `unmounted` 命名直白，守卫位置紧贴 await，意图清楚。
- `App.vue` 的 `SECONDARY_SCALE_FALLBACK` 注释说明为何保留兜底（样式未就绪），避免误读为双源。
- 无死代码、无 `// removed`、无无意义抽象；新增测试命名均为中文行为描述，可读。

### 3. 架构

- 所有改动均在原文件内修复，未新增模块、未引入依赖；模块边界不变。
- `TaskbarLyricLayoutEvent` 从 shared 单向 import 到 preload，符合「shared 为 IPC 契约唯一真源」的既有分层。
- `--tbl-secondary-scale` 在 CSS 定义、JS 读取，变量归渲染层样式所有，未把样式细节泄漏到主进程。
- `fetchBytes` 的超时/大小上限常量导出供 IPC 复用，避免双源；`FETCH_BYTES_TIMEOUT_MS` 在 system.ts 显式传入实际等于默认值，略有冗余但符合拍板「沿用现有常量、不新造 knob」。
- `media.ts` 的双 token（loader.currentToken / store.transformToken）漂移属基线架构问题，本批按方案只做最小改法，不扩范围。

### 4. 安全

- **M01-004 按拍板收紧**：严格 `image/*` 挡住空 MIME / `application/octet-stream` 借道外带（fetchBytes.ts:40-41），5MB 上限与 15s 超时保持。SSRF 面（环回/内网 IP）按拍板「不加白名单」接受为已知残留，记录在案。
- **真实封面 URL 来源核查**：`src/core/player/index.ts:222,249` 调 `extractColorFromUrl(meta?.cover ?? meta?.coverOriginal ?? null)`；封面来自 `src/utils/format/netease.ts:82-83` 的 `withPicSize(album?.picUrl)`，即网易云 `p1.music.126.net` CDN 图片。该 CDN 实际返回 `image/jpeg`，严格 `image/*` 不会让取色失效。播放链路 `electron/main/ipc/player.ts:124` 的 SMTC 封面拉取同样用 `requireImage: true`，本次收紧对其生效但 CDN 有正确 MIME，无回归。
- catch 吞错：`fetchBytes` 的 `catch { return null }`（:64-65）是基线行为；本轮未扩大吞错范围。`system.ts` 对 `!buf` 有 `systemLog.warn` + `{ success: false }`（:52-55），不静默失败；`color.ts` 消费侧失败兜底为 null（:203-205）。合法错误未被吞掉。
- `openExternalSafe` try/catch 仅吞 `new URL` 解析失败，正常协议白名单仍在，未放宽外链策略。
- 类型层 `import type` 无运行时副作用，无新攻击面。

### 5. 性能

- `fetchBytes` 流式累加 + 超限 abort（:48-61）保持，5MB 上限防 OOM；无变化。
- `persistStorage` 32 键上限给 `pending` Map 加有界约束，符合 AGENTS.md「in-memory caches must be bounded」；逐项 try/catch 无热路径放大（status store 13 键，1Hz flush）。
- `media.ts` 的 `transformToken++` 是整数自增，零开销。
- `useNowPlayingSync` 的 `unmounted` 布尔检查在 `kickTick` 与 await 后，开销可忽略；未新增 RAF 循环。
- `App.vue` 的 `getComputedStyle` 在 RAF 节流的宽度上报路径中调用一次，非每帧高频；未引入无界缓存或 compositing layer 变化。

## Findings

### Required

无。

### Optional

**O1 · `useNowPlayingSync` 的 `onMounted` catch 路径缺少 `unmounted` 守卫，卸载期间 snapshot 失败仍会注册 3 个订阅**

- 位置：`windows/shared/composables/useNowPlayingSync.ts:166-191`
- 证据：`onMounted` 在 `await requestSnapshot()`（:168）返回后有 `if (unmounted) return`（:169），但 catch 分支（:171-173）只打日志，随后无条件执行 `unsubscribers.push(...)`（:175-189）与 `kickTick()`（:191）。若组件在请求拒绝后的同步 catch 期间已卸载，`onBeforeUnmount` 已遍历空数组并清空，catch 后注册的 3 个退订函数无人调用。`kickTick` 有守卫能拦住 RAF，但订阅残留。
- 定性：与方案 1.5 第 4 步「await 返回后先判 unmounted」同类缺口的错误分支；单窗口常驻下卸载仅发生在退出，残留随进程销毁，无用户可见故障。本轮新增守卫覆盖的是主路径，未覆盖 catch。建议 catch 尾部也加 `if (unmounted) return;`，或在 `unsubscribers.push` 前统一判一次。

**O2 · `tick()` 内部续帧未判 `unmounted`，卸载瞬间已排队的 tick 可重置 `rafId`**

- 位置：`windows/shared/composables/useNowPlayingSync.ts:112-115`
- 证据：`tick` 执行 `syncOnce(); rafId = playing.value ? requestAnimationFrame(tick) : null;`。`onBeforeUnmount` 清理时 `cancelAnimationFrame(rafId); rafId=null`（:196-199），但若卸载前 `rafId` 对应的 tick 已入队且恰好在 cleanup 之后执行，会重新赋值 `rafId` 并启动自循环；`kickTick` 的守卫拦不住这个内部续帧。
- 定性：竞态窗口极窄，且残留循环随进程退出；建议按方案「彻底改法」方向在 `tick` 入口也加 `if (unmounted) return;`，与 `kickTick` 形成双保险。非阻塞。

### Nit

无。

### FYI

**F1 · 配额失败时 32 键上界可短暂突破**：`persistStorage.ts:57` 达阈值先 flush，但 flush 失败项保留在 `pending`；极端场景下新 key 写入后 `pending.size` 可 >32。status store 实际只持久化 13 个键（`src/stores/status.ts:169-186`），不会爆发；失败项会在后续 flush 重试成功时回收。

**F2 · `refreshPreference` 不经 `resetLyricState`，双层 token 漂移仍是基线遗留**：`src/services/lyric/loader.ts:404-406` 改歌词来源偏好时只 `currentToken++`，不递增 store 的 `transformToken`。本批按 M02-001 方案只做 reset/clear 两处最小改法，不扩范围；彻底改法（方案 A/B）仍未落地。

**F3 · `fetchBytes` 超时保持默认 15s 显式传入**：`system.ts:48-51` 显式传 `timeoutMs: FETCH_BYTES_TIMEOUT_MS` 等于函数默认值（fetchBytes.ts:31），属拍板要求「沿用现有常量」的冗余可读写法，无功能影响。

**F4 · SSRF 面按拍板接受为已知残留**：`system:fetchRemoteBytes` 仅校验 `^https?://`，未拦环回/内网 IP；拍板明确「不加白名单」，记录在案。

## 新增测试质量

- `main.spec.ts`：真接线测试——mock `setTimeout`/`clearTimeout` 断言 hide 后武装、show 后取消、playing/visible 兜底、closed 重建进度首帧、畸形 URL 不抛且 `deny`、正常外链仍打开。能捕获「删 mode 门」与「playing 兜底」回归，非纯实现细节。质量好。
- `fetchBytes.spec.ts`：表驱动断言严格 `image/*`（`image/jpeg` 通过；null/空/octet-stream/text/html 全拒），覆盖非 requireImage 不检查 MIME、超 5MB 拒绝。能捕获收紧回归。
- `system.spec.ts`：断言畸形/非 http(s) 不调 fetchBytes、合法 URL 透传常量、fetchBytes 拒绝时返回失败。handler 层约束被钉住。注意：该测试 mock 掉 fetchBytes，不能独立证明真实 CDN MIME 兼容（由 `fetchBytes.spec.ts` 与真实 CDN 语义补足）。
- `taskbarLyricShape.spec.ts`：构造「收缩→展开→同宽再收缩」序列断言第三次 `setShape` 被调用。精准捕获账本未清回归。
- `media.spec.ts`：可手动 resolve 的 CJK mock，覆盖 reset/clear 两条作废路径 + 连续两次转换最终取最后一次。能捕获 token 缺失回归。注意：未覆盖 `refreshPreference` 旁路（F2）。
- `persistStorage.spec.ts`：覆盖部分失败保留/重试成功、pagehide 失败→visibilitychange 重试、32 键上限提前 flush 全部落盘。能捕获逐项 try/catch 与上限回归。
- 整体：6 个新增测试均针对行为而非实现细节，能捕获对应修复的回归。O1/O2 的窄竞态未被覆盖（见 Findings）。

## Verification

引用主 agent 已知验证结果（本代理未重跑）：

- `pnpm typecheck`：exit 0（node + web 双目标）。
- `pnpm test` / `pnpm test:node` / `pnpm test:web`：7 条既有失败（`player.spec.ts` 5 条 + `settings.spec.ts` 2 条，commit `75e86a1` 退役 AutoMix 后未同步的测试债），**无新增失败**。
- Prettier：本轮代码文件全部通过格式检查。
- 本代理只读审查，未启动应用、未跑构建/测试、未做 git 写操作。

## Verdict

**Status: pass**

理由：本轮 12 个 JS/TS/Vue 文件均按拍板口径与方案最小改法实现，五条核心修复（M01-001 恢复销毁、M01-003 畸形 URL、M01-004 响应约束、M02-001 token 作废、M04-001 卸载守卫、M02-002 有界缓存）的根因均已修复；调用方、守卫、边界与错误路径已核，`playing` 兜底与 show 取消链路完整，真实网易云封面 CDN 返回 `image/jpeg` 不被严格 image/* 误伤；6 个新增测试能捕获对应回归；无 Critical/Required 问题。两条 Optional（卸载 catch 路径与 tick 续帧的窄竞态）属单窗口常驻下无用户可见故障的防御性补强，不阻塞合入；四条 FYI 为已知残留或基线遗留，均不属本轮引入。验证数字与基线一致、无新增失败。可进入后续提交/发版流程。

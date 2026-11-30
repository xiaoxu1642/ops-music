# PR 复审记录 · 2026-11-30 审查问题修复（Rust / native 侧）

## Context

- 审查对象：本轮「2026-11-30 审查落地」未提交 diff 中的 5 个 Rust 文件：
  - `C:\KaiFa\OpsMusic\native\media-ctrl\src\sys_media\windows.rs`（M07-001 / M07-002）
  - `C:\KaiFa\OpsMusic\native\opencc\src\lib.rs`（M10-001 / M10-002 / M10-003）
  - `C:\KaiFa\OpsMusic\native\taskbar-lyric\src\service.rs`（M08-001 / M08-002）
  - `C:\KaiFa\OpsMusic\native\taskbar-lyric\src\utils.rs`（M08-003）
  - `C:\KaiFa\OpsMusic\native\taskbar-thumbnail\src\lib.rs`（M09-001 / M09-002）
- 依据：`C:\KaiFa\OpsMusic\docs\本仓库修复方案\20261130审查落地\M05-M07-音频与媒体控制-修复方案.md`、`M08-M09-任务栏歌词与缩略图-修复方案.md`、`M10-opencc-修复方案.md`、`实施前拍板记录.md`。
- 规则：`pr-review` skill（适配层 + `source/SKILL.md` 五轴），用户全局 `AGENTS.md` §7/§8，项目 `AGENTS.md`。
- 审查方式：只读 `git diff -- <file>`、`git show HEAD:<file>`、源码精读、调用方与守卫核对；**未改任何源码、未跑 git 写操作、未启动应用、未 commit/push**。
- 工作树基线：HEAD `5a89ada50e3d02d47a8287a848e15c3d89c5da5c`，`.agent/baseline.json` `worktree_fingerprint=d5b0519c…`，`verified_at=2026-11-30T16:57:11+08:00`（既有未提交噪声不属于本轮范围）。
- 结论摘要：5 个文件、8 条修复项逐条核对，未发现 Critical / Required；2 条 Optional、1 条 FYI。Fix 均朝正确方向收敛，可放行。

---

## 五轴逐项结论

### 1. 正确性

**M07-001（锁外析构旧 context）——通过。**
`let old = g.replace(context); drop(g); drop(old);`（`windows.rs:240-244`）确实把 Drop 移出锁：`Option::replace(&mut self, …)` 按值返回旧 `Option<SmtcContext>`，`old` 是独立拥有值，不借用 `g`；`drop(g)` 先释放 `MutexGuard`，`drop(old)` 才触发旧 context 的 `Drop`。`Drop::drop`（`:73-80`）只调 `remove_handlers()` 与 `SetIsEnabled(false)`，二者均不访问 `CTX`，因此不会与持锁路径形成自锁。并发安全：回调闭包只捕获函数指针 `dispatch`，`dispatch`（`:84-93`）在锁内 clone `Arc<MediaThreadsafeFunction>` 后立即释放锁，事件派发不持有旧 context 引用；替换后新 context 的 `callback=None` 属基线既有行为（每次 `initialize` 都如此），不是本轮引入。锁中毒仍被 `if let Ok(mut g)` 静默吞掉——**基线已有**，本轮未触及，不计 finding。

**M07-002（返回明确错误）——通过。**
`register_event_handler`（`:274-283`）在 CTX 缺失时 `bail!("SMTC 尚未初始化，无法注册事件回调")`，锁中毒时返回 `map_err("SMTC 锁失败")`；错误经 `lib.rs:68-75` 的 `map_err(|e| napi::Error::from_reason(...))` 传到 JS。核调用方：`electron/main/services/media.ts:36-58` 的 `ensureLoaded()` 严格按 `initLogger → mc.initialize() → mc.onEvent(...) → mc.enable()` 顺序执行，且只执行一次（`loaded` 标志），`onEvent` 时 CTX 必为 `Some`；`mediaService.onEvent()`（`ipc/player.ts:995`）只是 JS 层存 handler，不触碰 native `onEvent`。`shutdown()` 仅在 `electron/main/core/index.ts:176` 退出路径调用，之后无 re-init；生命周期同步走 `mc?.disable()`（`:69`）而非 shutdown。结论：**正常能工作的路径不会拿到新错误**，收紧只影响原本静默失败的异常时序，符合方案预期。try/catch 会在 register 失败时跳过 `enable()`，但该分支在现有调用顺序下不可达。

**M10-001（Arc<OpenCC> 锁外转换）——通过。**
`with_opencc`（`lib.rs:34-58`）读命中路径与写路径都返回 `Arc::clone`，守卫在函数返回时释放，转换在调用方（`:80-81`、`:113-114`）锁外执行；两条路径的克隆对象均为拥有值，无锁外借用失效。写路径仍持有写锁做 `OpenCC::from_config` 冷启动初始化，属可接受范围；错误文案 `无法获取 OpenCC 缓存锁: {e}` 与 `初始化 OpenCC 失败 (...)` 均保持原样。`Arc<OpenCC>` 进入 `static LazyLock<RwLock<…>>` 要求 `OpenCC: Send + Sync`，已由编译通过（cargo test 4/4）实证满足，无需再拍板。读锁中毒时静默落入写路径并由写路径报错——基线行为一致。

**M10-002（上界 5000）——通过。**
`convert_batch`（`:90-115`）顺序为「规范化 → 空/none 短路 → 长度校验 → 配置解析 → 取实例」，符合方案。超长批次返回 `Status::InvalidArg` + `批次过大: n > 5000`，经 `electron/main/services/opencc.ts:48-53` 的 catch 回落原文，JS 无需改动。`none`/空配置带 5001 条时先短路返回原文而不报「批次过大」——符合方案「在空串/短路判断之后插入」的口径，且该情形无 CPU/锁开销。

**M10-003（none 短路顺序）——通过。**
`convert` / `convert_batch` 均先 `config.trim().to_ascii_lowercase()` 再判 `normalized_config.is_empty() || == "none"`，错误文案仍用原始 `config`（`:76`、`:109`），匹配面不变。新增测试覆盖 `"none"` / `" none "` / `" NONE "` / `"   "` 与非法配置的反例。

**M08-001（last_hwnd &mut 回写）——主路径通过，边界一致性见 Optional-1。**
`run_update_with_retry` 签名改为 `&mut Option<usize>`（`:188-194`），两个调用点（`:148`、`:156`）均传 `&mut last_hwnd`，两个可变借用指向不同局部变量，无冲突；重试窗口的 Reinit 分支用 `do_reinit(strategy, *last_hwnd)`（`:212`），`Option<usize>` 为 Copy，解引用取值正确。三条 Embed 分支写入的值口径一致（均存原始 `hwnd_ptr`，与 `take_valid_hwnd` 校验后用于 `embed_window` 的 `hwnd` 区分正确）。差异在守卫条件，见 Optional-1。

**M08-002（删显式 restore）——通过。**
`worker_loop` 末尾显式 `s.restore()` 已删除；`strategy` 局部变量在函数末 drop 必然触发 `LegacyStrategy::drop → restore`（`native/taskbar-lyric/src/strategy/win10.rs:206-209`）/ `Win11Strategy::drop → restore`（`win11.rs:167-170`，空实现）；`do_reinit` 的 `*strategy = None`（`service.rs:172`）仍保留，策略切换前恢复动作不丢失。`rg '\.restore\(\)'` 在 `service.rs` 中 0 命中、两个策略文件各 1 处 Drop 命中，符合方案静态断言。

**M08-003（docstring）——通过。**
`utils.rs:41` 上方补单行中文 docstring，明确「仅用于 GWL_STYLE/GWL_EXSTYLE 等 32 位样式位，禁止传指针类 index」，与两个实际调用点（`strategy/mod.rs:26`、`:32`）的 index 相符，零行为变化。

**M09-001（DWM 属性回滚）——通过。**
`enable()`（`lib.rs:229-240`）在 `SetWindowSubclass` 失败分支同步把 `DWMWA_FORCE_ICONIC_REPRESENTATION` 与 `DWMWA_HAS_ICONIC_BITMAP` 复位为 false，返回 `false`；成功路径顺序未变，`TARGET_HWND` 仍只在成功时写入。JS 侧 `thumbnail.ts:87` 的 `enabled = mod.enable(ptr)` 与 `:96-99` 的 `if (!enabled) return` 因此不会留下无人应答的残留态。

**M09-002（OWNER_THREAD 守卫）——主路径通过，首次并发语义见 Optional-2。**
`is_owner_thread`（`:49-63`）以 `OnceLock<ThreadId>` 绑定首次调用线程：重入返回 true；跨线程返回 false 并打日志；`OnceLock::set` 不会覆盖已有值，因此**重入不会覆盖 ThreadId**。三个 NAPI 入口 `enable`（:223）、`disable`（:246）、`set_cover`（:274）均加守卫，`#[napi]` 共 3 处、守卫 3 处，一一对应。返回值与 JS 期望一致：enable 返回 false → `thumbnail.ts` `enabled=false` 且不推封面，未置任何 DWM 属性，故不调用 native `disable()` 是自洽的；disable/set_cover 为 void no-op，JS 类型面无变化。首次绑定的 TOCTOU 见 Optional-2。

### 2. 可读性

- M07/M08/M10 改动均为局部替换，命名（`old`、`normalized_config`、`MAX_BATCH_SIZE`、`last_hwnd`）清晰，控制流比基线更直接：`with_opencc` 从「取实例 + 执行闭包」收窄为「只取实例」，职责边界更清楚。
- `is_owner_thread(owner: &OnceLock<ThreadId>)` 抽成可单测的内部函数而非在三个入口各写一遍，避免三份重复；新增测试用局部 `OnceLock` 而不污染全局 `OWNER_THREAD`，并行测试安全。
- `windows.rs:240-244` 的三行显式 `drop` 略显刻意，但正是「把析构移出锁」语义所必需，加注释反而冗余，保持现状合理。
- 中文注释/错误文案、单行 docstring 符合项目风格；未发现 separator 注释、编号枚举或复述型注释。

### 3. 架构

- 未引入新依赖（`Arc`、`OnceLock`、`ThreadId` 均标准库），未新增跨进程通道，NAPI 导出签名与 `index.d.ts` 均未手改。
- `with_opencc` 从「锁职责 + 业务职责混合」拆为「缓存/初始化」与「转换消费」两层，减少调用方需持有的概念数；符合项目「拆分逻辑而非 separator 注释」的约定。
- M08-002 把恢复责任收敛到策略 `Drop` 单一入口，消除双入口语义冗余；M09-002 的守卫留在 crate 内部而非上移到 JS，边界正确。
- 无特征逻辑泄漏进共享模块；各改动文件总行数均远低于 1000 行健康边界。

### 4. 安全

- 输入校验：opencc 把 NAPI 边界的 `config` 规范化后再匹配白名单解析，`none`/空短路不会绕过非法配置报错；`MAX_BATCH_SIZE` 为 NAPI 入口的长度护栏，错误走既有 catch 回落。
- 线程/资源：SMTC 锁外析构避免持锁 WinRT 调用；缩略图跨线程调用被拒且不触碰 `thread_local` 状态，避免 `RefCell` 重入 panic；DWM 属性失败回滚避免残留状态。
- 日志：`eprintln!` 只输出线程 ID（非敏感信息），无密钥/路径泄露。可诊断性限制见 FYI-3。
- 未发现注入、越界拷贝或权限相关问题；`set_dwm_flag` 忽略 `DwmSetWindowAttribute` 返回值属**基线已有**降级策略，本轮未改变。

### 5. 性能

- M10-001 是主要收益：转换（含 5000 条批量）移出 RwLock，锁持有时长不再随文本量线性增长，消除切模式/首次初始化被读锁挡住的路径；缓存命中仅一次 `Arc::clone`（原子自增），开销可忽略。
- M10-002 上界把单请求 CPU 占用封顶；M07-001 缩短锁持有窗口，降低媒体键派发与初始化互等概率。
- M09-002 的 `std::thread::current().id()` 每次入口调用一次，成本极小；守卫失败路径的 `eprintln` 为异常路径，不影响热路径。
- 未发现 N+1、无界循环或热路径大对象分配；M09-001 的回滚只在 subclass 失败时执行两次 `DwmSetWindowAttribute`。

---

## Findings

### Optional-1 · 重试窗口 Embed 的 `last_hwnd` 回写守卫与另两条分支不一致

- 位置：`C:\KaiFa\OpsMusic\native\taskbar-lyric\src\service.rs:202-208`（对照 `:103-109`、`:120-127`）
- 证据：主循环与 try_recv 两条分支写 `last_hwnd = Some(hwnd_ptr)` 的条件仅为 `take_valid_hwnd` 成功；重试窗口分支把 `*last_hwnd = Some(hwnd_ptr)` 放在 `if let Some(hwnd) = take_valid_hwnd(hwnd_ptr) && let Some(s) = strategy.as_ref()` 复合条件内，**额外要求 `strategy` 非空**。写入值口径一致，但守卫口径不一致。
- 影响：仅当 `create_strategy()` 两个策略均初始化失败（`strategy = None`）且 Embed 恰好落在重试窗口时，句柄不被记住；随后若 Reinit 成功建出策略，explorer 重启恢复会拿不到该 hwnd——正是 M08-001 要覆盖的场景。当前主线程路径下 `strategy=None` 概率低，故非 Required。
- 结构建议：把赋值移进外层 `if let Some(hwnd)` 内、`s.embed_window(hwnd)` 独立于 `if let Some(s)`，或抽一个「记住 hwnd + 嵌入」的统一动作，让三条分支共用（方案的「彻底改法」）。本轮不阻塞合并。

### Optional-2 · `OnceLock` 首次绑定的 check-then-set 存在并发 TOCTOU

- 位置：`C:\KaiFa\OpsMusic\native\taskbar-thumbnail\src\lib.rs:49-63`（`owner.get()` 于 :51，`let _ = owner.set(current);` 于 :61）
- 证据：两个线程同时首次进入时，二者都可能读到 `owner.get() == None`；`OnceLock::set` 线程安全且不会覆盖赢家（重入不覆盖已满足），但输家的 `set` 返回 `Err` 被 `let _ =` 丢弃，函数仍 `return true`，于是输家在**自己的** `thread_local` 上继续操作——恰好绕过该守卫要防的跨线程静默失效，且不会打日志。
- 影响：当前三个入口的调用方均在 Electron 主线程（`main.ts:121` 的 `ready-to-show`、`ipc/player.ts` 的封面更新、`ipc/config.ts:50-51` 的开关），构造不出并发首调，故定 Optional。但这是守卫自身语义的缺口，建议闭合。
- 结构建议：用 `let bound = owner.get_or_init(|| current); if *bound == current { true } else { eprintln!(…); false }` 一次原子完成绑定与判定，无需忽略 `set` 结果；`rejects_calls_from_other_threads` 可补一条并发首调断言。

### FYI-3 · 跨线程拒绝日志只走 stderr，不进应用日志目录

- 位置：`C:\KaiFa\OpsMusic\native\taskbar-thumbnail\src\lib.rs:55-58`
- 说明：该 crate 无 `tracing`/`log` 依赖（`Cargo.toml` 仅 napi/windows），方案 M09-002 明确允许「若无则按最小方式补一条」，故 `eprintln!` 可接受、不构成缺陷。 packaged 应用场景下 stderr 未必被 `electron/main/utils/logger` 收集到 `{userData}/app-data/logs/`，排查跨线程问题时需从进程 stderr 读取；后续若该模块接入统一 logger，替换此处即可。

### 基线已有（本轮未引入，不计 finding）

- `windows.rs:240` / `:268` 的 `if let Ok(mut g) = CTX.lock()` 静默吞掉锁中毒；`with_ctx`（`:95-107`）在 CTX=None 时返回 `Ok(())`（M07-003，方案明确本轮不改）。
- `windows.rs:294-303` 的 `cover_generation` 早于可能失败的同步更新（M07-004，方案明确本轮不改）。
- `set_dwm_flag` 忽略 `DwmSetWindowAttribute` 返回值；`thumbnail.ts:96-99` 的 `if (!enabled) return`（M09-001 的 RI 已由本轮回滚补齐，JS 侧按方案不动）。

---

## Verification

引用实施方提供的验证结果（本审查未重跑门禁，遵循「只审不改」与基线纪律）：

- `cargo test -p opencc`：**4/4 通过**（基线 2 个 + `normalize_none_with_whitespace` + `reject_overlong_batch`）。源码 `#[test]` 计数 = 4，与数字一致。
- `cargo test -p taskbar-thumbnail`：**3/3 通过**（`rejects_calls_from_other_threads`、`calculates_exact_bgra_buffer_length`、`extreme_dimensions_do_not_overflow`）。源码 `#[test]` 计数 = 3，与数字一致；新增测试用局部 `OnceLock`，不污染全局状态。
- `cargo test -p taskbar-lyric`：**0 测**（crate 无任何 `#[test]`，符合方案「不得拿 cargo test 充数」的约束）；`cargo test -p media-ctrl`：**0 测 Windows SMTC**（仅 `sys_media/linux.rs` 2 个用例），不得当作本轮改动的通过证据。
- Rust clippy：**零 warning**（实施方记录）。
- `audio-engine` 因本机缺 `libclang` 阻塞，**既有问题、非本轮引入**，不影响本轮 5 文件判定。
- 真机项（SMTC 高频 initialize + 媒体键并发、explorer 重启 5/5 回位、Win10/Win11 开关各 3 次、DWM 四条路径各 3 次、切 CJK 模式 20 次）本轮未执行，属方案留下的验收面；静态核对已全部完成。

---

## Verdict

**Status: pass**

理由：8 条修复项均朝方案指定的最小改法落地，五轴核对后无 Critical / Required。M07-001 的 Drop 确实移出锁且无借用失效/自锁；M07-002 的错误返回不会打断 `initialize → onEvent → enable` 的正常时序；M10 的 Arc 锁外转换、上界与规范化顺序正确且测试数字吻合；M08-001 主路径回写闭合、M08-002/003 符合静态断言；M09-001 回滚同步完成、M09-002 三入口齐备且返回值与 JS 期望一致。2 条 Optional 与 1 条 FYI 均为低概率边界/可诊断性建议，不阻塞合并；建议在小旭决定收口时按 Optional-1/2 的结构建议择机收敛，真机验收项按方案另批执行。

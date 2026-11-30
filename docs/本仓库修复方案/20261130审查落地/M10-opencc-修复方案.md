# M-10 opencc 修复方案（2026-11-30 审查落地）

日期：2026-11-30
依据：`.agent/review-20261130/M10.md`（唯一证据来源）+ `.agent/review-20261130/FIX_CONTRACT.md`（8 要素 + 纪律）
范围：M-10 opencc 的 3 条 🟡（M10-001 / M10-002 / M10-003），仅设计不改码
状态：**方案，未动任何代码**

---

## 0. 链路全景与实施顺序

三条 🟡 是**同一条 CJK 转换链**上的三个切面，不是三个独立 bug：

```
src/stores/media.ts:199（切歌/歌词更新触发）
  → src/utils/lyric/cjkTransform.ts:28（window.api.opencc.convertBatch）
    → electron/preload/index.ts:424-425
      → electron/main/ipc/opencc.ts:15-19（opencc:convertBatch，透传，无串行化）
        → electron/main/services/opencc.ts:49（错误 catch → 回落原文，:48-53）
          → native/opencc/src/lib.rs:90-107 convert_batch
            → with_opencc lib.rs:34-61（RwLock 读/写守卫内执行 f）
              → opencc.convert / texts.iter().map(...):82,104-106
```

分工与顺序（拍板）：

1. **M10-001 是根**：`with_opencc` 把锁和 CPU 工作绑在一个作用域里，读锁阻塞写锁、写锁阻塞所有读锁；IPC 无串行化 ⇒ 多渲染调用可并发进入。先做它，把转换移出锁，后面两条才有干净的作用面。
2. **M10-002 是规模边界**：在 001 的基础上给批量入口加长度上限/分段，防止单次调用把 CPU 时间线性堆在一条路径上。它依赖 001 的 `Arc<OpenCC>` 方案，排在 001 之后。
3. **M10-003 是参数边界**：规范化早于短路，`" none "` 走到错误分支。改动最小、与 001/002 无耦合，可与 002 同批落地。

跨模块印证：M02-001（歌词 CJK 转换异步结果越过切歌/清空竞态污染新歌歌词）是**渲染侧**的同类风险，与 M10-001 在 `src/stores/media.ts:199 → cjkTransform.ts:28` 这个接缝上对接。M10-001 落地时必须与 M02-001 的修复**同批验证切歌/清空场景**，否则只修原生侧仍可能在渲染侧留下串台。M02-001 不在本方案范围内，其结论不在此复述或改写。

域外只登记不处理：`electron/main/services/opencc.ts:27,45` 的 `config === "none"`、`src/utils/lyric/cjkTransform.ts:19` 的 `mode === "none"` 存在同口径短路，但分报告明确将其划为域外，本方案**不改这三处**。

---

## M10-001 · with_opencc 持锁执行转换回调

来源：`.agent/review-20261130/M10.md` §2 🟡 M10-001

### 1. 问题 ID + 标题

M10-001 · `with_opencc` 持锁执行转换回调（读/写两条路径均持锁）。

### 2. 根因

`native/opencc/src/lib.rs:34-61` 的 `with_opencc` 只负责取实例，却把业务闭包 `f` 放在 RwLock 守卫存活期间调用：

- 读命中路径：`:55-58` 的 `CONVERTER_CACHE.read()` 守卫尚未释放就 `return Ok(f(opencc))`。
- 冷启动路径：`:61-65` 的 `CONVERTER_CACHE.write()` 守卫存活期间 `Ok(f(instance))`，锁范围从「初始化」延长到「整次转换」。

调用方 `:82` 的 `opencc.convert(&text)` 与 `:104-106` 的 `texts.iter().map(|t| opencc.convert(t))` 都经 `f` 执行，因此锁持有时长随文本量线性增长。这不是偶发慢，而是锁的职责边界画错：`with_opencc` 同时承担「缓存查找/初始化」和「执行业务」两件事。

### 3. 影响面

- 触发条件：同进程内任一转换调用正在进行时，另一调用需要写锁（其它模式首次初始化）或读锁。
- 用户可见后果：切到未缓存的转换模式时，若同时有大批量歌词转换在跑，首次初始化被读锁挡住，表现为切模式卡顿；冷启动路径连其它读锁一起挡。
- 并发前提：API 经 NAPI 暴露，`electron/main/ipc/opencc.ts:15-19` 的 handler 无串行化，多个渲染调用可并发进入——不是理论上的单线程假设。
- 性质：**现存 bug**（锁竞争真实存在），不是纯理论风险；但分报告未跑压测，未给出实测阻塞时长。
- 自愈路径：转换结束后锁自动释放，无永久死锁；用户只会感知卡顿，不会永久卡死。

### 4. 最小改法

改 `native/opencc/src/lib.rs`：

1. `:34-61` 把 `CONVERTER_CACHE` 的值类型从裸实例改为 `Arc<OpenCC>`（即 `HashMap<String, Arc<OpenCC>>`），`with_opencc` 的返回类型从 `Result<R>` 改为 `Result<Arc<OpenCC>>`。
2. `with_opencc` 内**只做两件事**：读锁命中则克隆 `Arc` 并立即释放读锁返回；未命中则取写锁、构造实例、插入缓存、克隆 `Arc` 并释放写锁返回。删除 `F: FnOnce(&OpenCC) -> R` 泛型与所有 `f(...)` 调用。
3. `:82` 与 `:104-106` 的调用方改为先 `let opencc = with_opencc(&normalized_config, builtin)?;`，再在锁外执行 `opencc.convert(&text)` / `texts.iter().map(|t| opencc.convert(t)).collect()`。
4. 错误文案保持原样（`:63` 的「无法获取 OpenCC 缓存锁」），避免改变上层 catch 的匹配面。

`native/opencc/index.d.ts` 是 NAPI-RS 生成物，**不手改**；`convert` / `convert_batch` 的对外签名不变，`shared/types/opencc.ts` 无需动。

### 5. 彻底改法

同最小改法，无更本质方案；但要把它做完整：缓存与 `parse_builtin_config` 只负责产出 `Arc<OpenCC>`，`convert` / `convert_batch` 在锁外消费，批量入口按固定块大小分段（见 M10-002 彻底改法），使锁持有与 CPU 工作量彻底解耦。这是本条与 M10-002 的共同终态，最小改法已完成解耦的主体。

### 6. 验证方案

实施时（本方案产出阶段不跑）依次执行：

1. `cargo test -p opencc`：现有 2 个单测（`test_convert_s2t_and_t2s`、`test_convert_batch`）必须仍通过；新增 1 个并发断言测试——`with_opencc` 返回实例后、执行 `convert` 的闭包体内，`CONVERTER_CACHE.try_write().is_ok()` 必须为 `true`。期望结果：3/3 通过，断言为 true。
2. 新增断言：`with_opencc` 在锁外的返回值为 `Arc<OpenCC>`，对同一 config 连续取 2 次，两次 `Arc::ptr_eq` 为 `true`（证明缓存命中路径生效，没有每次重建）。
3. `pnpm typecheck`（node + web 双 target）：exit 0；`tsconfig.node.json:21` 的 `@splayer/opencc` 别名解析正常。
4. 真机验收（与 M02-001 同批）：设置里切 CJK 转换模式 20 次（覆盖已缓存与首次初始化两类），每次断言歌词文本按当前模式转换、无旧模式残留；同一时刻连续切歌 20 首，断言歌词无串台。允许的单次模式切换等待上限建议 100ms（阈值见 §待确认）。

### 7. 风险与回归

- `Arc<OpenCC>` 要求 `OpenCC` 为 `Send + Sync`；上游 `ferrous-opencc 0.4` 实现不在本仓、分报告未读，实施前需先确认该约束。若不满足，退回「每线程独立实例」方案，但那会改变缓存语义，必须单独拍板。
- 转换结果必须与改动前逐字一致：已有 `test_convert_s2t_and_t2s` / `test_convert_batch` 是回归底线，不得为了让测试通过而改断言。
- `index.d.ts` 不手改；若构建后生成物签名变化，需确认是 NAPI-RS 正常产物而非手工漂移。
- 不改 IPC/preload/渲染层，不引入新的通道或参数。
- 缓存语义（同 config 复用同一实例）不得 broken；否则会退化成每次转换都初始化，性能反而更差。

### 8. 批次建议

**P0 立即**。理由：它是竞态与阻塞的根，且与 M02-001 在同一切缝上互相印证；只修边界不修根，锁竞争仍然存在。

---

## M10-002 · convert_batch 无长度上限

来源：`.agent/review-20261130/M10.md` §2 🟡 M10-002

### 1. 问题 ID + 标题

M10-002 · `convert_batch` 无长度上限，大数据量长时间占用读锁。

### 2. 根因

`native/opencc/src/lib.rs:90-107` 在 NAPI 边界直接接收 `Vec<String>`，`:93` 只判 `texts.is_empty()`、无长度上限、无分段；`:85-87` 把整个 `texts.iter().map(...)` 作为闭包 `f` 交给 `with_opencc`，于是在单个 RwLock 读守卫内完成全部转换。规模没有护栏，锁持有时长由调用方决定。

JS 侧链路（分报告 §4）：`src/stores/media.ts:199` → `src/utils/lyric/cjkTransform.ts:28` 把整份歌词行传入 `convertBatch`；`node_modules/lyric-kit` 的 `transformLyricText` 实现不在本仓，单批规模现不可证——**方案不依赖该推断**，按 NAPI 边界的输入规模提出上界。

### 3. 影响面

- 触发条件：IPC 传入超长 `texts` 数组（NAPI 是系统边界，不受 UI 可选值约束）。
- 用户可见后果：单次调用长时间占读锁，叠加 M10-001 会放大为切模式/其它转换的明显卡顿；极端情况下主进程被单批转换拖住。
- 自愈路径：调用结束后锁释放；现有 `electron/main/services/opencc.ts:48-53` 的 catch 会回落原文，但**当前没有错误可回落**（无上限就不会因规模报错）。
- 性质：**隐含契约/边界缺失**（分报告未实测实际歌词行数，不声称线上已发生长时间占锁）；从 NAPI 边界看是可构造的反例，不是纯理论风险。

### 4. 最小改法

改 `native/opencc/src/lib.rs:90-107`：

1. 在 `convert_batch` 入口加常量上界（建议 `const MAX_BATCH_SIZE: usize = 5_000;`，最终值见 §待确认），在现有空串/短路判断之后、`with_opencc` 之前插入：

   ```rust
   if texts.len() > MAX_BATCH_SIZE {
       return Err(Error::new(
           Status::InvalidArg,
           format!("批次过大: {} > {MAX_BATCH_SIZE}", texts.len()),
       ));
   }
   ```

2. 错误沿现有路径自然向上：`electron/main/services/opencc.ts:48-53` 的 catch 会回落原文，无需改 JS。
3. 配合 M10-001 的最小改法，把 `texts.iter().map(...)` 移到锁外执行；本条只负责「上界」，不重复改锁结构。

取舍说明：**宁可让超长批次整体回落原文，也不让它长时间占锁**。回落是可接受的降级（用户看到未转换歌词），卡顿是不可接受的全局影响。这也是分报告给出的最小改法口径。

### 5. 彻底改法

结合 M10-001 的 `Arc<OpenCC>`：批量转换在锁外按固定块大小分段处理，每段独立取实例（或复用已取到的 `Arc`），锁只覆盖「取实例」这一步，不再随数组长度线性延长。分段后上界的作用从「拒绝服务」变为「防止单请求无限占用 CPU」，可保留也可按实测放宽。分报告未给出段大小建议值，实施前拍板。

### 6. 验证方案

1. 新增单测 `reject_overlong_batch`：`convert_batch(vec!["测试"; 5_001], "s2t".into())` 必须返回 `Err`，且 `Status` 为 `InvalidArg`；`convert_batch(vec!["测试"; 5_000], "s2t".into())` 必须返回 `Ok`，结果长度 5_000 且每项等于 `opencc.convert("测试")` 的已知输出。
2. `cargo test -p opencc`：现有 2 个 + 本条新增 1 个 = 3/3 通过（叠加 M10-001、M10-003 新增用例后按实际数量计）。
3. 边界断言：`texts = []`（空数组）仍返回 `Ok([])`，不被新上界误伤；`texts.len() == MAX_BATCH_SIZE` 刚好通过。
4. 真机（可选，不依赖 lyric-kit 推断）：通过 IPC 传 6_000 条文本，断言返回原文且日志无未捕获异常；再传 100 条，断言正常转换。

### 7. 风险与回归

- 最大风险是**真实歌词超过上界导致整份回落原文**：分报告已声明 lyric-kit 单批规模不可证，因此上界值不能在方案阶段定死；落地前需按实际歌词行数采样后拍板（§待确认）。
- 回落行为依赖 `electron/main/services/opencc.ts:48-53` 的 catch 链路存在且有效；改动后必须确认该 catch 仍能捕获 `InvalidArg`。
- 不得改 `index.d.ts`（生成物）与 `convert` 单条入口的行为。
- 现有 `test_convert_batch` 覆盖的是小批量，必须通过；新上界不能改变小批量语义。

### 8. 批次建议

**P1 下个迭代**。理由：需要 M10-001 先完成锁外改造，且上界值依赖真实歌词规模采样，不适合与 P0 同批拍脑袋定数。

---

## M10-003 · none 短路早于 trim()

来源：`.agent/review-20261130/M10.md` §2 🟡 M10-003

### 1. 问题 ID + 标题

M10-003 · `none` 短路早于 `trim()`，`" none "` 走错误分支而非无操作。

### 2. 根因

`native/opencc/src/lib.rs:69-82` 与 `:91-104` 的短路条件 `config.eq_ignore_ascii_case("none")` 在 `config.trim().to_ascii_lowercase()` **之前**求值。输入 `" none "` 时：短路不成立 → 规范化得到 `"none"` → `parse_builtin_config("none")` 落到 `:30` 的 `_ => None` → 抛出「不支持的 OpenCC 配置名: none 」。`convert_batch` 在 `:92` 与 `:96` 完全同构。根因是「参数规范化」与「语义短路」顺序颠倒，且两处入口重复实现同一逻辑，容易一起漂移。

### 3. 影响面

- 触发条件：IPC/NAPI 传入带首尾空白或大小写变体的 `"none"`（如 `" none "`、`" NONE "`）。NAPI 是系统边界，IPC 可传任意字符串，不是只能传 UI 字面量。
- 用户可见后果：上层 JS catch 后回落原文，**功能上不产生错误转换**；但会打错误日志，误导排查；参数规范化契约（none 表示不转换）被破坏。
- 自愈路径：无需自愈，回落原文即终态。
- 性质：**隐含契约破坏 + 日志误导**，不是功能错误；分报告将其列为 🟡 而非 🔴 与此一致。
- 域外同口径：`electron/main/services/opencc.ts:27,45`、`src/utils/lyric/cjkTransform.ts:19` 也存在 `=== "none"`，分报告明确不对它们下结论，本方案不纳入。

### 4. 最小改法

改 `native/opencc/src/lib.rs` 的 `convert`（`:69-82`）与 `convert_batch`（`:90-107`）：

1. 把规范化提到最前：`let normalized_config = config.trim().to_ascii_lowercase();`
2. 短路改为对规范化值判断：`if text.is_empty() || normalized_config.is_empty() || normalized_config == "none" { return Ok(text); }`（`convert_batch` 对应 `return Ok(texts);`）。
3. 删除原来的 `config.is_empty() || config.eq_ignore_ascii_case("none")` 判断与重复的 `let normalized_config = ...` 行，保持每个入口只有一次规范化。
4. 错误文案 `format!("不支持的 OpenCC 配置名: {config}")` 保持原样，避免改变日志匹配面。

顺序必须严格是「规范化 → 短路 → 解析」，否则同类 bug 会复现。

### 5. 彻底改法

抽出单一 `normalize_config(config) -> Option<BuiltinConfig>`，把 `none` / 空串语义与 `parse_builtin_config` 合并，供 `convert` 与 `convert_batch` 共用；两处入口不再各自维护短路条件，杜绝再漂移。该改法会改变 `:69-82` / `:90-107` 的控制流结构较大，但能一次性消除双份逻辑。

### 6. 验证方案

1. 新增单测 `normalize_none_with_whitespace`，覆盖 4 个输入，`convert("测试", config)` 全部返回 `Ok("测试")` 且不进入 `parse_builtin_config` 错误分支：`"none"`、`" none "`、`" NONE "`、`"   "`（纯空白）。
2. `convert_batch(vec!["测试", "中文"], " none ".into())` 返回 `Ok` 且两项均等于原文；`convert_batch(vec!["测试"], "   ".into())` 同上。
3. 反例必须仍报错：`convert("测试", "invalid-config".into())` 返回 `Err(InvalidArg)`，错误文案含 `不支持的 OpenCC 配置名`。
4. `cargo test -p opencc`：现有 2 个 + 新增 1 个 = 3/3 通过（叠加其它条目后按实际数量计）。
5. `pnpm typecheck`：exit 0（确认未波及 `shared/types/opencc.ts` 的类型口径）。

### 7. 风险与回归

- 行为变化：纯空白 / 带空白的 `none` 从「报错后 JS 回落原文」变成「原生直接返回原文」。最终用户看到的结果相同，但日志不再有错误——这是期望变化，不是回归。
- `InvalidArg` 对真正非法配置名必须继续报错；不能因为提前规范化就把所有未知配置静默当作 `none`。
- `convert` 与 `convert_batch` 的规范化顺序必须一致；只改一处会导致两个入口行为分叉，验证方案第 2 条专防这一点。
- 不动域外三处 `=== "none"`，不扩大范围。

### 8. 批次建议

**P1 下个迭代**（与 M10-002 同批）。理由：改动小、无功能错误、仅契约与日志问题；与 M10-002 同改 `lib.rs` 可共用一次 `cargo test -p opencc` 门禁，单独开工不划算。

---

## §待确认

1. **M10-002 的批次上界值**：本方案暂按 `5_000` 条写，该值来自分报告的示例措辞（「如 5_000 条」），不是实测结论。分报告明确 `node_modules/lyric-kit` 的 `transformLyricText` 实现不在本仓、真实歌词最大行数不可证。落地前需采样真实歌词行数后拍板；若最大行数接近或超过 5_000，改为「分段处理」而非「拒绝超限」。
2. **M10-001 的上游类型约束**：`Arc<OpenCC>` 要求 `OpenCC: Send + Sync`，`ferrous-opencc 0.4` 实现不在审查范围，分报告未读。实施前先确认；不满足则需重新拍板缓存方案。
3. **M10-001 真机等待阈值（建议 100ms）**：方案里给的 100ms 是验收建议值，非分报告给出的数据；实施时按实测分布调整并写回本方案。
4. **分段块大小**：M10-002 彻底改法的段大小分报告未给出，实施前拍板。
5. **分报告 §3 的待确认项**：读锁中毒路径（分报告判定源码中无触发路径，未单列问题）、14 个配置名与设置 UI 仅 7 项的口径差——均属域外/静态推断，本方案未据此改动，若后续改动缓存策略（引入锁内可能 panic 的初始化）必须回来重审。
6. **与 M02-001 的同批范围**：M02-001 的修复不在本方案内，但其验证必须与 M10-001 对齐。执行批次时需由主 agent 明确两案的先后与同批验收口径。

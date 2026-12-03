# R3-M03-001 快捷键独立复核（v2 C）

本回执保留子 AGENT 的源码核对与候选做法。主 AGENT 将配套查重限于 macOS 录制时的别名重合，Windows 真机按项目发布范围验收。实施范围及验收矩阵以 [修复方案 v2](修复方案-v2.md) 的 C 项为准。

## 结论

- R3-M03-001 仍成立。`CommandOrControl` 在解析层被固定为 Ctrl，macOS 的 Cmd 事件无法命中应用内快捷键。主进程 `globalShortcut` 路径交给 Electron 做平台解析，不存在同一个根因。
- v1 的候选 1 需要否决。`ParsedAccelerator` 增加 `cmdOrCtrl` 后让 match 使用 `ctrlKey || metaKey`，会忽略同时按下的另一个主修饰键。`CommandOrControl+Shift+X` 会在 Ctrl+Cmd+Shift+X 下误命中，`CommandOrControl+Ctrl+Shift+X` 也无法保证两个修饰键都按下。
- 推荐改为平台感知解析。由调用方传入已有的 `window.api.system.platform`，解析时把 `CommandOrControl` 映射为当前平台真正的主修饰键，`matchParsed` 继续保持四个 modifier 严格相等。平台参数只需改 3 个实时调用点，不涉及新增 IPC 或主进程注册语义。
- 用户已拍板的展示口径保留。`CommandOrControl` 和 `CmdOrCtrl` 在全部平台继续显示为 `Ctrl`。
- 录制值不需要强改为 `CommandOrControl`。macOS 的 Cmd 继续持久化为显式 `Cmd`，Control 持久化为显式 `Ctrl`。修复后两类值都能严格匹配，并保留用户对两个物理修饰键的区分。
- 不新增配置版本，不批量重写 `settings.json`。宽松兼容旧 macOS “用 CoC 表示物理 Ctrl”的自定义值会重新引入额外修饰键误匹配，不可自动区分来源，也不应猜测迁移。
- 平台别名进入语义匹配后，冲突检测必须使用带平台语义的 canonical identity。当前 UI 和主进程的字符串相等比较会漏掉 macOS 上 `CommandOrControl+X` 与 `Cmd+X` 的重复，以及 Windows/Linux 上 `CommandOrControl+X` 与 `Ctrl+X` 的重复。

## 实时源与调用链

| 位置                                                                        | 复核结果                                                                                                                                           |
| --------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| `C:\KaiFa\OpsMusic\shared\utils\accelerator.ts:92-143`                      | `parseAccelerator` 没有平台参数，`:130-133` 把 `commandorcontrol/cmdorctrl` 固定写成 `ctrl=true`。                                                 |
| `C:\KaiFa\OpsMusic\shared\utils\accelerator.ts:181-186`                     | `matchParsed` 对 `ctrl/meta/alt/shift` 四项严格比较，问题来自解析值错误。                                                                          |
| `C:\KaiFa\OpsMusic\shared\utils\accelerator.ts:193-226`                     | `formatAccelerator` 在 `:202-203` 固定把 CoC 显示为 `Ctrl`，在 `:204-205` 把显式 `cmd/command/meta/super` 都显示为 `Win`。                         |
| `C:\KaiFa\OpsMusic\shared\utils\accelerator.ts:233-289`                     | 录制端在 `:283` 只把 `event.ctrlKey` 写成 `CommandOrControl`，在 `:284` 把 `event.metaKey` 写成 `Cmd`。                                            |
| `C:\KaiFa\OpsMusic\src\core\hotkey\manager.ts:36-47`                        | `recompile` 是实时源中 `parseAccelerator` 的唯一调用点。`FORCE_OFF_INAPP_ACTIONS` 在 `:41` 跳过，其他已编译绑定在 `:55-63` 的首个命中处 dispatch。 |
| `C:\KaiFa\OpsMusic\src\core\hotkey\recorder.ts:31-37`                       | 实时预览把 Ctrl 显示为 `Ctrl`、meta 显示为 `Win`，没有平台分支。                                                                                   |
| `C:\KaiFa\OpsMusic\src\core\hotkey\recorder.ts:63`                          | `eventToAccelerator` 的唯一调用点。                                                                                                                |
| `C:\KaiFa\OpsMusic\src\core\hotkey\recorder.ts:69-75`                       | 全局录制要求 Ctrl、meta、Alt 至少一个，Shift 单独不算满足条件。                                                                                    |
| `C:\KaiFa\OpsMusic\src\components\settings\custom\HotkeyConfig.vue:164-173` | `formatAccelerator` 的唯一实时调用点在 `:172`。                                                                                                    |
| `C:\KaiFa\OpsMusic\src\components\settings\custom\HotkeyConfig.vue:64-103`  | 新 in-app 值只检查同 scope 重复，新 global 值检查 global/inApp 跨 scope 冲突。两个方向并不对称。                                                   |
| `C:\KaiFa\OpsMusic\src\stores\hotkey.ts:68-100`                             | `findInAppDuplicate` 与 `findGlobalConflict` 都只做原字符串完全相等。                                                                              |
| `C:\KaiFa\OpsMusic\electron\main\services\globalHotkey.ts:27-36`            | `readConfig` 只合并默认值与存档 binding，不对存量 accelerator 做平台语义规范化。                                                                   |
| `C:\KaiFa\OpsMusic\electron\main\services\globalHotkey.ts:57-104`           | `applyAll` 用 `normalizeAccelerator` 后的字符串做 global/global 去重，再交给 `globalShortcut.register`。                                           |
| `C:\KaiFa\OpsMusic\electron\main\services\globalHotkey.ts:125-136`          | `setBinding` 只做字符串规范化，没有平台语义去重。                                                                                                  |
| `C:\KaiFa\OpsMusic\electron\main\services\globalHotkey.ts:163-180`          | `probeAccelerator` 会临时注销正在占用的键再尝试注册，因此调用前的语义冲突预检必须可靠。                                                            |
| `C:\KaiFa\OpsMusic\electron\main\ipc\hotkey.ts:16-31`                       | IPC 将 getAll/set/reset/probe/getConflicts 直接转到 globalHotkey 服务，没有额外转换。                                                              |
| `C:\KaiFa\OpsMusic\electron\preload\index.ts:184-191`                       | `window.api.system.platform` 实际由 `process.platform` 注入。                                                                                      |
| `C:\KaiFa\OpsMusic\electron\preload\index.d.ts:24-26`                       | 该平台信号已声明为 `NodeJS.Platform`，渲染层可直接使用，不需要新增桥接。                                                                           |
| `C:\KaiFa\OpsMusic\shared\defaults\hotkeys.ts:29-121`                       | 默认配置保存的是 `CommandOrControl+...`，修复会直接覆盖默认及历史配置。                                                                            |
| `C:\KaiFa\OpsMusic\shared\defaults\hotkeys.ts:138-159`                      | 退役动作仍保留绑定并继续进入 manager，只有 `FORCE_OFF_INAPP_ACTIONS` 的四项被忽略。验收时不要选用被强制关闭的动作。                                |

全仓实时调用点已经收紧为以下五类，排除 `docs/本仓库竞品参考/**` 后没有其他第一方消费者：

- `parseAccelerator`，只有 `src/core/hotkey/manager.ts:44`。
- `matchParsed`，只有 `src/core/hotkey/manager.ts:59`。
- `eventToAccelerator`，只有 `src/core/hotkey/recorder.ts:63`。
- `formatAccelerator`，只有 `src/components/settings/custom/HotkeyConfig.vue:172`。
- `normalizeAccelerator`，由录制器内部调用，并在 `electron/main/services/globalHotkey.ts:71,132,164` 用于规范化、持久化和探测。

`srclight project=OpsMusic` 的调用图混入了 `docs/本仓库竞品参考/1/SPlayer-Next-HEAD`，且漏掉了部分实时调用点，因此本复核以实时 `rg` 和逐文件读取为准。`.archify/architecture-opsmusic-20261122-163000/opsmusic-architecture.html` 没有快捷键领域节点，无法补充本条的架构证据。vault 的快捷键现状记录指向 `guardRetiredShortcuts` 与 `before-input-event`，与本条自定义快捷键模块相邻但不同源。

## 关键判断

### 1. v1 附带项存在事实错误

`C:\KaiFa\OpsMusic\docs\本仓库修复方案\20261203-L2审查修复\修复方案.md:63` 写成“macOS 上 Ctrl 映射到 CoC，当前实际产出 Cmd”。实时代码实际是在 macOS 按 Control 时走到 `eventToAccelerator:283` 并产出 `CommandOrControl`，按 Cmd 时走到 `:284` 并产出 `Cmd`。

历史复核 `12-复核-R3-M03.md:81` 与 `:167` 括号内的源码解释冲突。以 `eventToAccelerator:283-284` 为准，物理 Control 写成 `CommandOrControl`，物理 Cmd 写成 `Cmd`。

### 2. CommandOrControl 的平台语义

- macOS 上 `CommandOrControl` 必须映射到 `meta=true`。
- Windows/Linux 上 `CommandOrControl` 必须映射到 `ctrl=true`。
- 显式 `Ctrl/Control` 在全部平台都只表示物理 Control。
- 显式 `Cmd/Command/meta/super` 继续表示 meta 键。
- `matchParsed` 不需要新增宽松分支。解析完成后，四项 modifier 继续严格比较，`event.code` 继续严格比较。

这样可以表达 Ctrl+Cmd+Shift+X、Ctrl+Win+Shift+X 等额外组合，也避免 `Ctrl+Shift+X` 与 `Cmd+Shift+X` 互相误命中。

### 3. 录制与持久化口径

建议保留显式键值，避免把所有主修饰键折叠成 CoC：

| 平台与事件                    | 建议持久化值          | 说明                                                                                |
| ----------------------------- | --------------------- | ----------------------------------------------------------------------------------- |
| macOS `event.metaKey`         | `Cmd`                 | 保留显式 Cmd，显示为 `Cmd`。                                                        |
| macOS `event.ctrlKey`         | `Ctrl`                | 修复旧实现把物理 Control 写成 CoC 的歧义。                                          |
| Windows/Linux `event.ctrlKey` | `CommandOrControl`    | 保持当前主修饰键 canonical 值，继续显示为 `Ctrl`。                                  |
| Windows/Linux `event.metaKey` | `Cmd`                 | Electron 在当前代码中按 meta/Super 处理，win32 显示为 `Win`，linux 显示为 `Super`。 |
| 同时按 Ctrl 与 meta           | 两个显式 token 都保留 | 经 `normalizeAccelerator` 排序后持久化，解析后要求两个 flag 同时为真。              |

录制实时预览必须和最终展示使用同一平台口径。macOS 上显式 Cmd 显示 `Cmd`，显式 Control 显示 `Ctrl`，默认 CoC 仍显示 `Ctrl`。这是用户已拍板展示规则的直接结果。

### 4. 显式 Cmd/Win 展示范围

可以调整的范围只限于显式 `cmd/command/meta/super` 分支：

- `darwin` 显示 `Cmd`。
- `win32` 显示 `Win`。
- `linux` 显示 `Super`。
- `ctrl/control` 继续显示 `Ctrl`。
- `commandorcontrol/cmdorctrl` 在所有平台继续显示 `Ctrl`，不随平台切换。

`formatAccelerator` 应显式接收 platform。不要让共享函数直接读 `process.platform`，否则同一纯函数在 Electron 主进程、渲染进程和测试中的行为会依赖宿主环境。

### 5. 已有配置兼容边界

- 保存结构 `HotkeyConfig.bindings[actionId].{inApp,global}` 保持不变。
- 默认配置继续使用 `CommandOrControl`，不批量改写。
- 显式 `Cmd`、`Ctrl`、CoC 的旧字符串都继续由同一解析器读取。
- `C:\KaiFa\OpsMusic\electron\main\services\globalHotkey.ts:27-36` 继续合并并读取旧 binding。
- `C:\KaiFa\OpsMusic\electron\main\store\migrations.ts:44-68` 当前迁移只清理退役字段和动作，没有 accelerator 语义转换。
- `C:\KaiFa\OpsMusic\electron\main\store\migrations.test.ts:88-94` 只证明退役动作会被剔除，不能证明 accelerator 的跨平台语义。
- 旧版 macOS 用户若曾按物理 Control 录入，当时会被持久化为 `CommandOrControl`。该字符串与默认主修饰键配置无法区分。修复后它会按平台语义变成 Cmd，无法无歧义自动迁移。推荐保留原配置并记录这一兼容边界。若必须兼容这类值，只能引入全新的绑定来源或版本元数据，成本明显高于本条修复。

### 6. 主进程与渲染层冲突去重

平台映射以后，视觉和语义上相同的别名会出现：

- macOS 上 `CommandOrControl+Shift+A` 与 `Cmd+Shift+A` 是同一个物理组合。
- Windows/Linux 上 `CommandOrControl+Shift+A` 与 `Ctrl+Shift+A` 是同一个物理组合。
- `CommandOrControl+Shift+A` 与 `CommandOrControl+Alt+Shift+A` 不是同一个组合。

仅复用 `normalizeAccelerator` 的字符串结果不够，因为它会保留 CoC 和显式 Ctrl/Cmd 的差异。建议从平台解析结果生成稳定的 semantic identity，例如按 `ctrl/meta/alt/shift + event.code` 编码：

- `src/stores/hotkey.ts:68-79` 的 in-app duplicate 比较改用 identity。
- `src/stores/hotkey.ts:81-100` 的跨 scope 比较改用 identity。
- 新增 in-app 绑定时也要检查其他动作的 global 绑定，补齐 `HotkeyConfig.vue:69-98` 当前的检查方向不对称。
- `electron/main/services/globalHotkey.ts:64,77` 的 `seenAccel` 改用 identity，避免 Electron 把第二项报成 OS occupied 而非 duplicate。
- 同一动作自身的 inApp 与 global 同键仍可按现状豁免，因为 global 命中后只 dispatch 一次。
- 已有重复配置不应自动删除。可以在初始化或应用配置时暴露冲突，由用户明确修改。

这一步是平台映射的必要配套。只修 `parseAccelerator` 会让默认键恢复命中，但别名重复仍可能静默遮蔽另一个动作。

### 7. 主进程 globalShortcut

`globalShortcut.register(norm, ...)` 继续接收原始规范化 accelerator。Electron 会按运行平台解释 `CommandOrControl`，主进程不需要改为 `parseAccelerator` 后自行拼接 Ctrl/Cmd。

平台参数只用于三处渲染侧语义和冲突身份。`normalizeAccelerator` 继续负责无序 token 的稳定排序、持久化和 Electron 输入，不承担平台 modifier 解析。

## 推荐落地顺序

1. 给 `parseAccelerator`、`formatAccelerator`、`eventToAccelerator` 增加显式 platform 参数。
2. 在解析阶段把 CoC 映射成平台主修饰键，保留显式 Ctrl/Cmd 的独立 flag。
3. `matchParsed` 保持严格比较，不增加 `cmdOrCtrl` 的宽松或匹配。
4. manager 在 `recompile` 时传入 `window.api.system.platform`。
5. recorder 传入同一平台值，修正 macOS 物理 Control 与 Cmd 的持久化分支，并让实时预览走同一平台展示逻辑。
6. `HotkeyConfig.vue` 调用 `formatAccelerator` 时传入同一平台值。
7. 增加 semantic identity，接入 UI 的 in-app/跨 scope 检查与主进程 global/global 检查。
8. 不改配置 schema，不批量迁移，不自动清理已有重复配置。

建议最终函数边界保持纯函数：

```ts
parseAccelerator(accel: string, platform: NodeJS.Platform): ParsedAccelerator | null
formatAccelerator(accel: string | null, platform: NodeJS.Platform): string
eventToAccelerator(event: KeyboardEvent, platform: NodeJS.Platform): string | null
matchParsed(event: KeyboardEvent, parsed: ParsedAccelerator): boolean
normalizeAccelerator(accel: string): string
```

## 可验证条件

### 自动化测试

现有 Vitest 路由 `C:\KaiFa\OpsMusic\vitest.config.ts:33-36` 包含 `src/**/*.spec.ts`，适合新增 `C:\KaiFa\OpsMusic\src\core\hotkey\accelerator.spec.ts`。不要新建 `tests/`、`scripts/` 或 `tools/`。

测试矩阵至少覆盖：

| 场景               | 必须断言                                                                                                                           |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------- |
| darwin 默认 CoC    | `CommandOrControl+Shift+A` 命中 meta+shift+KeyA，拒绝 ctrl-only。                                                                  |
| darwin 显式 Ctrl   | `Ctrl+Shift+A` 只命中 ctrl+shift+KeyA，拒绝 meta-only。                                                                            |
| darwin 显式 Cmd    | `Cmd+Shift+A` 命中 meta+shift+KeyA。                                                                                               |
| darwin 双修饰键    | `Ctrl+Cmd+Shift+A` 只有在 ctrl 与 meta 同时为真时命中。                                                                            |
| win32 CoC          | `CommandOrControl+Shift+A` 命中 ctrl+shift+KeyA，拒绝 meta-only。                                                                  |
| win32 显式 Cmd     | `Cmd+Shift+A` 命中 meta+shift+KeyA。                                                                                               |
| linux CoC          | 与 win32 相同，CoC 映射 Control。                                                                                                  |
| 多余修饰键         | 未写入 accelerator 的 ctrl/meta/alt/shift 任一项都会导致拒绝。                                                                     |
| macOS 录制         | meta 产出 `Cmd+...`，ctrl 产出 `Ctrl+...`，两者同时按下时都保留。                                                                  |
| Windows/Linux 录制 | ctrl 产出 `CommandOrControl+...`，meta 产出 `Cmd+...`。                                                                            |
| 展示               | CoC 在所有平台均为 `Ctrl`，显式 Cmd 在 darwin 为 `Cmd`，显式 Win 在 win32 为 `Win`，显式 Super 在 linux 为 `Super`。               |
| identity 与冲突    | darwin 的 CoC 与 Cmd 等价，CoC 与 Ctrl 不等价。win32/linux 的 CoC 与 Ctrl 等价，CoC 与 Cmd 不等价。额外 modifier 会改变 identity。 |

建议执行：

- `pnpm typecheck`
- `pnpm exec vitest run --config vitest.config.ts src/core/hotkey/accelerator.spec.ts`
- 若主进程 identity 或配置读取逻辑同步修改，再执行对应的 `electron/**/*.test.ts` 或新增的 `electron/**/*.spec.ts`

本次只做方案复核，未运行上述命令。

### macOS 真机验收

平台化纯函数测试可以在 Windows 主机执行，但 Electron 的实键与 OS 注册仍需 macOS 真机：

1. 默认 `CommandOrControl` 项显示 `Ctrl`，macOS 实际按 Cmd 能触发对应 in-app handler。
2. 同一默认项只按 Control 不触发。
3. 录入 Cmd 组合后显示并保存为 `Cmd`，保存后立即生效。
4. 录入 Control 组合后显示并保存为 `Ctrl`，保存后立即生效。
5. 同时按 Ctrl+Cmd 的自定义组合只在该双组合下触发。
6. 全局快捷键仍由主进程注册并广播，应用聚焦时只触发一次。
7. 设置页中 `Cmd+X` 与默认 `CommandOrControl+X` 被识别为 macOS 重复，无法静默保存为两个动作。

手工验收选择非 `FORCE_OFF_INAPP_ACTIONS` 的已编译绑定。`player.volumeUp`、`player.toggleShuffle` 等退役动作仍保留 handler 与绑定，可用于当前版本真机验证，但不应把它们重新暴露到设置页。

## 未覆盖面

- 本次没有修改代码、baseline、测试或配置，也没有运行项目门禁、启动 Electron 或操作快捷键。
- 当前环境为 Windows，没有 macOS 真机证据。`globalShortcut` 的 macOS 实注册、权限和系统占用行为未执行。
- `guardRetiredShortcuts` 与 `before-input-event` 是另一套硬编码键盘拦截。它们在主进程可能先于渲染层吞掉快捷键，例如 `C:\KaiFa\OpsMusic\electron\main\core\index.ts:83-100` 在生产环境拦截 Ctrl/Cmd+R。本条不负责统一该系统，验收也不应拿被它拦截的组合作为唯一证据。
- 没有覆盖输入框焦点、IME composing、`FORCE_OFF_INAPP_ACTIONS` 和 handler 返回 false 的完整交互组合。
- 没有覆盖键盘布局差异。当前匹配基于 `event.code`，不是按键字符。
- 没有验证所有历史 `settings.json` 变体。旧 macOS 物理 Control 被保存成 CoC 的歧义无法自动识别。
- `srclight project=OpsMusic` 本次索引结果包含竞品副本并漏掉部分实时调用点，不能用其空结果判断无调用。本次结论以实时源读取为准。

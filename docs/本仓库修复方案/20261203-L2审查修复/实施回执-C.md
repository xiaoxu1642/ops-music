# 实施回执 C · R3-M03-001 快捷键匹配、录制与查重

## 结论

R3-M03-001 已按 [修复方案 v2](修复方案-v2.md) §2.C 与 §3 实施：`CommandOrControl` / `CmdOrCtrl` 改为平台感知解析（darwin 映射 Meta，其余平台映射 Ctrl），`matchParsed` 保持四个修饰键与 `event.code` 严格比较；录制、展示、查重接入同一平台值。定向 Vitest 2 个文件 41 个用例全部通过，改动文件 Prettier 与 ESLint 通过。范围外文件未改，未 commit / push，未重算 baseline。macOS 真机与系统 `globalShortcut` 注册行为未验证（本机为 Windows）。

## 逐文件改动

### shared/utils/accelerator.ts

- L88-96：`parseAccelerator(accel: string, platform: NodeJS.Platform)` 增加必传平台参数。
- L134-139：`commandorcontrol` / `cmdorctrl` 在 darwin 置 `meta=true`，其余平台置 `ctrl=true`；显式 `Ctrl`/`Control` 与 `Cmd`/`Command`/`Meta`/`Super` 分支保持各自标志。
- L195-201：新增导出 `parsedEqual(a, b)`，比较四个修饰键与 `code`。
- L203-208：`formatAccelerator(accel, platform)` 增加平台参数。
- L217-221：两个平台别名在所有平台继续显示 `Ctrl`；显式 Meta 系 darwin 显示 `Cmd`，其余平台显示 `Win`（linux 沿用现状）。
- L244-253：`eventToAccelerator(event, platform)` 增加平台参数。
- L301-313：darwin 上 `ctrlKey → Ctrl`、`metaKey → Cmd`；win32/linux 上 `ctrlKey → CommandOrControl`、`metaKey → Cmd`。两键同按时两个显式 token 都保留，最终交给 `normalizeAccelerator` 排序。
- `matchParsed`、`normalizeAccelerator` 未改动。

### src/core/hotkey/manager.ts

- L44：`recompile()` 改为 `parseAccelerator(accel, window.api.system.platform)`，其余编译、`FORCE_OFF_INAPP_ACTIONS` 跳过与首个命中 dispatch 逻辑不变。

### src/core/hotkey/recorder.ts

- L19-30：`UseHotkeyRecorderOptions` 增加可选 `platform?: NodeJS.Platform`。
- L33-40：`buildLivePreview(event, platform)` 按平台输出：darwin Meta 预览 `Cmd`，其余平台 `Win`，Ctrl 恒为 `Ctrl`。
- L42-49：解构默认 `platform = window.api.system.platform`，与 `eventToAccelerator`、实时预览共用同一值（L69、L71）。
- `requireModifier` 判定仍直接读 `event.ctrlKey` / `metaKey` / `altKey`，未受平台映射影响。

### src/components/settings/custom/HotkeyConfig.vue

- L19：`const platform = window.api.system.platform`。
- L62-65：recorder 传入 `platform`。
- L70-88：新录 inApp 先查同 scope 重复，再查 `findInAppGlobalConflict`；命中跨 scope 时写入 `kind: "crossScope"` 与既有 `crossScopeWith` 文案。
- L90：新录 global 的 `findGlobalConflict` 传入 `platform`。
- L185：`formatAccelerator(accel, platform)`。

### src/stores/hotkey.ts

- L8-9：引入 `FORCE_OFF_INAPP_ACTIONS` 与 `parseAccelerator` / `parsedEqual`。
- L11-21：模块内 `isSameAccelerator(a, b, platform)`：字符串完全相等始终视为相同；仅 darwin 上再按解析结果比较，其余平台维持字符串语义。
- L82-95：`findInAppDuplicate(accelerator, excludeId?, platform = window.api.system.platform)`。
- L97-123：`findGlobalConflict(accelerator, excludeId?, platform = ...)`；另一动作的 inApp 命中前跳过 `FORCE_OFF_INAPP_ACTIONS`（其 inApp 不生效），global 仍参与比较。
- L125-142：新增 `findInAppGlobalConflict(accelerator, excludeId?, platform = ...)`；仅 darwin 且 `globalEnabled` 为 true 时检查另一动作的 global，命中返回动作 id。
- L144-156：导出新增 `findInAppGlobalConflict`。

### src/core/hotkey/accelerator.spec.ts（新建，25 用例）

覆盖 v2 §2.C 验收表：darwin 上 `CommandOrControl+Shift+X` 只命中 Cmd+Shift，显式 `Ctrl` 只命中 Control，显式 `Cmd` 只命中 Meta，`Ctrl+Cmd+Shift+X` 要求两个主修饰键同时按下；额外 Alt、缺 Shift、键码不同均拒绝。win32、linux 的 CoC → Ctrl 与显式 `Cmd` 命中 Meta；win32 `CommandOrControl+Cmd+X` 要求双键同按。录制：darwin Ctrl/Cmd/双按分别产出 `Ctrl+X`、`Cmd+X`、`Cmd+Ctrl+X`；win32 Ctrl → `CommandOrControl+X`、Meta → `Cmd+X`；linux CoC。展示：别名全平台 `Ctrl`，显式 Meta darwin `Cmd`、win32/linux `Win`。另含 `useHotkeyRecorder` 的实时预览与确认回调集成用例（darwin 预览 `Cmd`、win32 预览 `Win`、darwin 按 Ctrl+X 回传 `Ctrl+X`）。

### src/core/hotkey/hotkeyStore.spec.ts（新建，16 用例）

`setActivePinia(createPinia())` 建 store 后直接赋值 `bindings` / `globalEnabled`，全部显式传 platform。覆盖：darwin 别名与显式 Cmd 同 scope 重复、与物理 Ctrl 不等价、额外修饰键不重复；win32/linux 字符串比较；`excludeId` 自身豁免；darwin global 与另一动作 global / 有效 inApp 的重复；`FORCE_OFF_INAPP_ACTIONS` 的 inApp 被跳过；新录 inApp 与另一动作已启用 global 的 darwin 别名重合（双向录入）、win32 不检查、`globalEnabled=false` 不检查、同动作自身豁免。

## 做法与取舍

- **查重判定口径**：统一走 `isSameAccelerator`——字符串完全相等优先（保留原行为），darwin 上再比较 `parseAccelerator(..., "darwin")` 的四个修饰键与 `code`。因此 darwin 的 `CommandOrControl+X` 与 `Cmd+X` 等价、与 `Ctrl+X` 不等价；win32/linux 仍按字符串比较，不引入 `Ctrl`/`CoC` 的额外归并（v2 未要求，且实际产物中 CoC 就是首选 token）。
- **跨 scope 方向**：新录 global 沿用既有 global + 有效 inApp 检查，并按要求跳过 `FORCE_OFF_INAPP_ACTIONS`；新录 inApp 只补 darwin 的别名重合，且要求 `globalEnabled` 为 true，不新增纯字符串跨 scope 检查，所以 win32/linux 的 inApp→global 行为与修复前一致。同动作自身双作用域继续通过 `excludeId` 豁免；已有重合配置不自动清理。
- **linux 展示沿用 `Win`**：v2 与派单只承诺 macOS `Cmd` / Windows `Win`，显式 Meta 在 linux 的解析语义仍为 meta，仅文案沿袭现状；改为 `Super` 属于范围外行为变化，留作待确认项。
- **录制持久化**：macOS 物理 Control 落库为显式 `Ctrl`、Cmd 为显式 `Cmd`，不再把 Control 写成 `CommandOrControl`；预览与落库共用同一 platform，避免展示与实际触发口径分叉。未改 `normalizeAccelerator` 的排序与持久化语义，未改配置 schema，未做旧配置迁移，未改 `electron/main/services/globalHotkey.ts`（主进程仍把规范化原字符串交给 `globalShortcut.register`）。

## 验证命令与结果

- `pnpm exec prettier --write shared/utils/accelerator.ts src/core/hotkey/manager.ts src/core/hotkey/recorder.ts src/stores/hotkey.ts src/components/settings/custom/HotkeyConfig.vue src/core/hotkey/accelerator.spec.ts src/core/hotkey/hotkeyStore.spec.ts`
  - 结果：全部处理成功；manager / recorder / store / HotkeyConfig.vue 显示 unchanged，其余三个文件已格式化。
- `pnpm exec vitest run --config vitest.config.ts src/core/hotkey`
  - 结果：Test Files 2 passed (2)；Tests 41 passed (41)（accelerator.spec.ts 25 + hotkeyStore.spec.ts 16）；退出码 0。
- 附加定向检查：`pnpm exec eslint shared/utils/accelerator.ts src/core/hotkey/manager.ts src/core/hotkey/recorder.ts src/stores/hotkey.ts src/components/settings/custom/HotkeyConfig.vue src/core/hotkey/accelerator.spec.ts src/core/hotkey/hotkeyStore.spec.ts`
  - 结果：无输出、0 error。
- `git status --porcelain`：本人改动仅上述 5 个既有文件 + 2 个新建 spec；工作树中的 `electron/main/ipc/player.ts`、`playerTransition.spec.ts`、`src/i18n/locales/zh-CN.json`、`electron/main/store/pathGuard.test.ts` 为同仓其他分包改动，未触碰。

## 未执行项与原因

- **macOS 真机验收未执行**：环境为 Windows，无 macOS 设备。默认别名项按 Cmd 触发、物理 Control 不触发、实键保存即时生效、系统注册与权限行为均未验证；仅覆盖共享纯函数与模拟键盘事件（v2 §2.C 已把 mac 真机列为未验证项）。
- **Windows 真机交互未执行**（v2 验收表最后一行）：本轮为子会话定向实施，`--user-data-dir` 隔离启动、实键触发、录制/展示/触发核对留给主会话集成阶段。
- **全量门禁未跑**：按派单要求不跑 `pnpm typecheck` / `test:node` / `test:web`，由主会话集成时统一执行。
- **baseline 未重算**：按要求不重算；`worktree_fingerprint mismatch` 为已知情况。

## 待确认项

- linux 显式 Meta 展示是否要按 v2 复核建议改为 `Super`：本次按派单与 v2 §2.C 只改 mac/win，linux 保留 `Win`。
- 旧 macOS 上曾按物理 Control 录入、被持久化为 `CommandOrControl` 的历史值，修复后会解析为 Cmd，与默认值无法区分；按 v2 保留原配置不迁移，需用户重新录制才能恢复物理 Control 语义。
- 已有重合配置（如 darwin 上两个动作分别为 `CommandOrControl+X` 与 `Cmd+X`）不会自动清理，由运行时首个匹配与主进程注册行为处理；如需冲突提示属于后续独立需求。

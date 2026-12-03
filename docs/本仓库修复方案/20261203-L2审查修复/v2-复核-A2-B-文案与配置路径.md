# A2+B 复核回执 · 签到文案与配置路径防护

- 复核人：小包子 AGENT，主 AGENT 回读核验。
- 复核范围：`修复方案.md` 的 R2-M02-01、R3-M03-002；取证在 `docs/本仓库其他规范流程/L2-全仓审查-2026-12-03/13-复核-R2-M02.md`、`12-复核-R3-M03.md`
- 方法：只读 Archify 快照未改动（`.archify/architecture-opsmusic-20261122-163000/opsmusic-architecture.html` 已按 AGENTS 提示存在）；srclight 仅用于定位；直接读真实源核对
- 状态：方案审查，未动代码、baseline、测试、配置或其他文档；未跑门禁、未启动、未提交

## 1. 总体结论

| 条目       | 原方案结论                                         | 复核结论                                                     |
| ---------- | -------------------------------------------------- | ------------------------------------------------------------ |
| R2-M02-01  | 补 `"label": "签到状态"`                           | 同意。验收时直接读取 JSON 核对值。                           |
| R3-M03-002 | 在 `electron/main/store/` 新增 `pathGuard.test.ts` | 同意。测试入口可收集该命名，断言应覆盖三个保留段与合法路径。 |

## 2. R2-M02-01 · 文案（复核）

### 2.1 i18n 真实入口

- 唯一 i18n 入口：`src/i18n/index.ts:1-9`，`createI18n` 仅挂 `zh-CN` → `src/i18n/locales/zh-CN.json`。
- 缺键项 `neteaseDailySignPanel` 实际位置：`src/i18n/locales/zh-CN.json:1349-1370`，对象首键为 `title`，**无 `label`**（实测确认）。
- 相邻四项均有 `label`。主 AGENT 只读对账当前分类文件中的 113 个静态项键，只有该项缺 `label`。

### 2.2 设置项与渲染分支（双豁免）

- schema 项：`src/settings/categories/other.ts:43-49`，`key: neteaseDailySignPanel`、`type: custom`、`fullWidth: true`、`searchable: false`（无 binding、无 options，与复核一致）。
- 渲染分支：`src/components/settings/SettingsItem.vue:56` `v-if="item.type === 'custom' && item.fullWidth && item.component"` 走全宽组件分支；label span 在 `v-else` 分支内，`:68` 与 `:124`（button 类 label）均不触达该项。**主列表不渲染 label，属实。**
- 搜索分支：`src/components/settings/SettingsSearch.vue:34` `if (item.searchable === false) continue;` 先把该项排除，`:35` 的 `label` 取值不会执行。**当前搜索不回显原始 key，属实。**

### 2.3 契约依据

- `src/types/settings-schema.ts:34` 注释明文约定 `settings.{key}.label / .description` 为 i18n 前缀契约。该项未遵守。

### 2.4 最小改法确认

- 推荐：在 `zh-CN.json:1349` 对象首行补 `"label": "签到状态"`（与 `title` 同值），不动 schema、不动组件。与复核文一致。

### 2.5 未来验收（文案）

1. 解析 `zh-CN.json`，核对 `settings.neteaseDailySignPanel.label` 的值等于现有标题 `签到状态`。
2. 复核全宽分支继续展示面板自身的 `title`，设置搜索继续跳过 `searchable: false`。
3. `pnpm typecheck` 作为类型门禁。文案键使用动态拼接，存在性由第一项核对。

## 3. R3-M03-002 · 配置路径防护（复核）

### 3.1 防护真实代码

- `shared/utils/path.ts:23-36`：`keys.some(...)` 命中 `__proto__`/`constructor`/`prototype` 即 `return`（`shared/utils/path.ts:26-27`），写入前拦截。防护正确，无遗漏。

### 3.2 调用点与依赖

- 透传：`electron/main/store/utils.ts:1` re-export。
- 主进程配置写入：`electron/main/store/index.ts:8,116` 依赖 `setByPath`（`store.set(keyPath, value)` 最终走该函数）。
- 渲染端：`src/stores/settings.ts:21,290`、`src/settings/useSettingModel.ts:2,32,34` 依赖（复核文同结论）。

### 3.3 测试入口与用例路径

- `vitest.config.ts:35` include = `electron/**/*.spec.ts`、`src/**/*.spec.ts`、`windows/**/*.spec.ts`，**不含 shared/**。
- `package.json:39` `test:node` glob = `electron/**/*.test.ts`、`src/**/*.test.ts`，**不含 shared/**。
- `electron/main/store/` 目录现有 `migrations.test.ts`（`node:test` 风格），`test:node` 可覆盖——**新增 `pathGuard.test.ts` 放该目录可行，符合"tests/ 目录不得重建"政策**（复核文同结论）。

### 3.4 最小改法确认

- 推荐在 `electron/main/store/pathGuard.test.ts` 直接测试共享函数，逐项覆盖拦截、目标对象与原型保持原状态、合法嵌套写入。

### 3.5 未来验收（配置路径，防御性）

1. `pnpm test:node` 收集并通过新用例。分别覆盖 `__proto__`、`constructor`、`prototype` 的拒绝行为，确认已有键和对象原型保持原状态，也不创建中间对象。
2. 合法嵌套 `player.equalizer.bands` 正常写入且目标对象结构正确。
3. `pnpm test:web` 不回归。
4. 用隔离的对象确认全局对象原型无副作用。

## 4. 未覆盖面 / 边界

- 未跑任何门禁（typecheck/test/lint），未启动应用，未提交——本次只落方案。
- 配置路径条的验证对象是共享写入函数。真实设置文件、迁移链路和渲染端双向绑定未运行。
- 未覆盖 `R3-M03-001`（accelerator）与 `R1-M01`（SMTC），非本回执范围。
- 未跑 Rust 门禁（环境缺 libclang），未做真机验证。

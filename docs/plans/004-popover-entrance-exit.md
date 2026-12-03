# 004 — 弹层从触发点缩放，退出改用强 ease-out

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: MEDIUM
- **Category**: 物理性 / 缓动
- **Estimated scope**: 6 files + 1 配置

## Problem

下拉、选择器、Popover、Tooltip 的入场只有 `translateY`，没有缩放，也没有按触发点设置 `transform-origin`；所有退出动画使用 `ease-in`。结果是弹层像“从上面滑下来”，不像从触发按钮长出来；关闭时起步慢。

当前代码：

```ts
// uno.config.ts:22-36
"popover-in": "{ from { opacity: 0; transform: translateY(6px) } to { opacity: 1; transform: translateY(0) } }",
"popover-out": "{ from { opacity: 1; transform: translateY(0) } to { opacity: 0; transform: translateY(6px) } }",
"select-in": "{ from { opacity: 0; transform: translateY(-4px) } to { opacity: 1; transform: translateY(0) } }",
"select-out": "{ from { opacity: 1; transform: translateY(0) } to { opacity: 0; transform: translateY(-4px) } }",
```

```ts
// uno.config.ts:77-91
"popover-out": "ease-in",
"select-out": "ease-in",
"dialog-out": "ease-in",
"panel-out": "ease-in",
"drawer-out-right": "ease-in",
"drawer-out-left": "ease-in",
```

Reka 已经把触发点 origin 写进 CSS 变量：`--reka-select-content-transform-origin`、`--reka-dropdown-menu-content-transform-origin`、`--reka-popover-content-transform-origin`、`--reka-tooltip-content-transform-origin`、`--reka-context-menu-content-transform-origin`。

## Target

- 入场：`translateY + scale(0.97)`，180ms；选择器 150ms。
- 退出：同方向 `scale(0.97)`，120ms，`var(--ease-out)`。
- 所有弹层内容应用对应的 `transform-origin` 变量。
- 保留 `opacity`，不引入 `scale(0)`。

目标配置：

```ts
"popover-in": "{ from { opacity: 0; transform: translateY(6px) scale(0.97) } to { opacity: 1; transform: translateY(0) scale(1) } }",
"popover-out": "{ from { opacity: 1; transform: translateY(0) scale(1) } to { opacity: 0; transform: translateY(6px) scale(0.97) } }",
"select-in": "{ from { opacity: 0; transform: translateY(-4px) scale(0.97) } to { opacity: 1; transform: translateY(0) scale(1) } }",
"select-out": "{ from { opacity: 1; transform: translateY(0) scale(1) } to { opacity: 0; transform: translateY(-4px) scale(0.97) } }",
```

目标变量（加在 `src/styles/global.css` 的 `:root`）：

```css
--ease-out: cubic-bezier(0.23, 1, 0.32, 1);
--ease-in-out: cubic-bezier(0.77, 0, 0.175, 1);
```

## Repo conventions to follow

- 动效值集中在 `uno.config.ts` 的 `theme.animation`；不要在每个组件里手写 keyframes。
- Reka 的 origin 变量命名已在上方列出，直接使用，不要自造。
- `SDialog` 的居中缩放已经正确（0.96），本计划不改对话框；只处理 trigger-anchored 弹层。

## Steps

1. `src/styles/global.css`：在 `:root` 增加 `--ease-out` 与 `--ease-in-out`。
2. `uno.config.ts`：把 `popover-in/out`、`select-in/out` 的 keyframes 加上 `scale(0.97)`/`scale(1)`；`popover-in` 180ms、`popover-out` 120ms、`select-in` 150ms、`select-out` 100ms；把 `popover-in`、`popover-out`、`select-in`、`select-out` 的 timingFn 改为 `var(--ease-out)`。
3. `src/components/ui/SPopselect.vue:75`：class 增加 `origin-[var(--reka-select-content-transform-origin)]`。
4. `src/components/ui/SSelect.vue:71`：同样增加 `origin-[var(--reka-select-content-transform-origin)]`。
5. `src/components/ui/SDropdownMenu.vue:69`：增加 `origin-[var(--reka-dropdown-menu-content-transform-origin)]`。
6. `src/components/ui/SContextMenu.vue:44`：增加 `origin-[var(--reka-context-menu-content-transform-origin)]`。
7. `src/components/ui/SPopover.vue:146`：增加 `origin-[var(--reka-popover-content-transform-origin)]`。
8. `src/components/ui/STooltip.vue:45`：增加 `origin-[var(--reka-tooltip-content-transform-origin)]`。
9. `src/components/ui/SCombobox.vue:197`：增加 `origin-[var(--reka-combobox-content-transform-origin)]`。

## Boundaries

- 不改 `SDialog` 的居中动画（`scale(0.96)` 已是目标值）。
- 不改弹层内容布局、阴影、背景模糊。
- 不改 `drawer` 的位移方向；只把退出 timing 改为 `var(--ease-out)`。
- 不引入新依赖。

## Verification

- **Mechanical**：`pnpm typecheck`、`pnpm exec eslint` 上述组件、`pnpm exec electron-vite build`。
- **Feel check**：在设置页、播放栏、歌单菜单分别打开下拉/选择/Tooltip：
  - 弹层从触发按钮一侧放大出现，不从中心或上方“掉下来”；
  - 关闭时 120ms 内迅速消失，不拖尾；
  - 慢放 10% 确认 `scale(0.97)`，不是 `scale(0)`。
- **Done when**：所有 trigger-anchored 弹层都有 origin + scale，退出不再 `ease-in`。

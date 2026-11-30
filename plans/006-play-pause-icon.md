# 006 — 播放/暂停图标切换缩短到 140ms

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: MEDIUM
- **Category**: 目的与频率
- **Estimated scope**: 1 file，2 行

## Problem

`SIconSwap` 的图标交叉动画固定 300ms，播放/暂停按钮每天会按很多次；300ms 让主控制显得迟钝。该组件同时用于收藏，但收藏有独立的 burst 动画，基础切换也应更快。

当前代码：

```css
/* src/components/ui/SIconSwap.vue:47-52 */
.s-icon-swap {
  transition:
    opacity 0.3s cubic-bezier(0.2, 0, 0, 1),
    transform 0.3s cubic-bezier(0.2, 0, 0, 1);
}
```

## Target

- 基础交叉动画 140ms，使用项目强 ease-out。
- 保留 `SIconSwap` 的 burst 450ms / ring 550ms，不动收藏动画。
- `prefers-reduced-motion` 现有规则保留。

目标代码：

```css
.s-icon-swap {
  transition:
    opacity 140ms var(--ease-out),
    transform 140ms var(--ease-out);
}
```

## Repo conventions to follow

- `--ease-out` 由 `plans/004-popover-entrance-exit.md` 引入；若 004 尚未执行，使用 `cubic-bezier(0.23, 1, 0.32, 1)` 字面值。
- 播放/暂停使用 `PlayerControls.vue:69` 与 `FullPlayer/index.vue:505` 的 `SIconSwap`，不改模板结构。

## Steps

1. `src/components/ui/SIconSwap.vue`：把 `.s-icon-swap` 的两处 `0.3s cubic-bezier(0.2, 0, 0, 1)` 改为 `140ms var(--ease-out)`。
2. 确认 `.s-icon-pop` 与 `.s-icon-ring` 的 450ms/550ms 不变。

## Boundaries

- 不改 `SIconSwap` 的 `key` 重建逻辑、burst 计数、`scale(0.25)` 隐藏态。
- 不改收藏按钮布局或图标。
- 不新增依赖。

## Verification

- **Mechanical**：`pnpm typecheck`、`pnpm exec eslint src/components/ui/SIconSwap.vue`、`pnpm exec electron-vite build`。
- **Feel check**：连续快速点击播放/暂停 10 次：
  - 图标在 140ms 内完成交叉，没有 300ms 的拖沓；
  - 快速切换不会从零重播（transition 可中断）；
  - 收藏按钮仍有 burst 光环。
- **Done when**：播放/暂停图标切换明显快于旧版，收藏 burst 不受影响。

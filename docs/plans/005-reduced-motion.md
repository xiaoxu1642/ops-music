# 005 — 补齐 reduced-motion 的全局策略

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: MEDIUM
- **Category**: 无障碍
- **Estimated scope**: 1 file，约 12 行

## Problem

当前只有路线材质化、极光、Hero、图表、`SIconSwap`、`PlayerTimeInfo` 等少数位置处理了 `prefers-reduced-motion`；侧栏折叠、设置级联、弹层、封面 hover、页面头部折叠都没有。开启系统“减少动态效果”后，仍会有位移、缩放和布局动画。

当前代码：

```css
/* src/styles/global.css:228 — 只覆盖路线动画 */
@media (prefers-reduced-motion: reduce) {
  .route-materialize-enter-active,
  .route-materialize-leave-active {
    transition: opacity 0.25s ease;
  }
  .route-materialize-enter-from,
  .route-materialize-leave-to {
    filter: none;
    transform: none;
  }
}
```

## Target

在 `global.css` 增加一条全局降级：保留透明度/颜色反馈，去掉位移、缩放、高度与布局动画；无限关键帧动画只保留一帧。

目标代码：

```css
@media (prefers-reduced-motion: reduce) {
  *,
  *::before,
  *::after {
    animation-duration: 0.01ms !important;
    animation-iteration-count: 1 !important;
    transition-property: opacity, background-color, border-color, color, box-shadow !important;
    transition-duration: 150ms !important;
    scroll-behavior: auto !important;
  }
}

/* SLoading 的旋转是状态指示，不是装饰；保留它（SLoading 根节点用 .animate-spin） */
@media (prefers-reduced-motion: reduce) {
  .animate-spin {
    animation-duration: 1.2s !important;
    animation-iteration-count: infinite !important;
  }
  .animate-highlight-pulse {
    animation-duration: 1.5s !important;
    animation-iteration-count: 2 !important;
  }
}
```

## Repo conventions to follow

- 已有组件级 reduced-motion 规则保留，不要删除。
- 项目是桌面 Electron，`prefers-reduced-motion` 仍由 Windows 辅助功能设置驱动。
- 不引入 JS 媒体查询；CSS 足够。

## Steps

1. 在 `src/styles/global.css` 现有的 `@media (prefers-reduced-motion: reduce)` 段落后面追加上述全局规则。
2. 不改已有特定规则；全局规则只补充未覆盖的组件。
3. 确认 `transition-property` 允许 `opacity`/颜色，禁止 `transform`、`width`、`height`、`filter`。
4. `SLoading` 根节点使用 `.animate-spin`，保留其旋转；搜索定位的 `animate-highlight-pulse` 保留两次慢脉冲，避免定位提示消失。

## Boundaries

- 不把所有动画直接设为 `none`；保留淡入淡出与颜色反馈。
- 不停止 `SLoading` 的旋转状态指示。
- 不改系统主题、颜色、布局。
- 不影响正常模式下的动画。

## Verification

- **Mechanical**：`pnpm exec electron-vite build`、`pnpm typecheck`。
- **Feel check**：DevTools Rendering 面板选择 `prefers-reduced-motion: reduce`：
  - 侧栏折叠、设置分类切换、弹层出现不再位移/缩放；
  - Tooltip/Toast 仍有短暂透明度反馈；
  - 极光、Hero 呼吸、跑马灯停止连续运动。
- **Done when**：系统减少动态效果开启时，所有主要交互只保留颜色/透明度反馈。

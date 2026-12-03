# 003 — 侧栏折叠去掉布局属性动画

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: MEDIUM
- **Category**: 性能
- **Estimated scope**: 2 files，约 15 行修改

## Problem

侧栏折叠时同时动画 `width`、`margin`、菜单项 `height`、`padding`、封面/图标 `width/height`、分组 `max-height`。这些都会触发布局；侧栏折叠会带着整页主区域一起重排。

当前代码：

```vue
<!-- src/layouts/MainLayout.vue:163 -->
<aside class="shrink-0 bg-surface-panel overflow-y-auto z-10 transition-[width,margin] duration-300"
  :class="[appearance.sidebarCollapsed ? 'w-16' : 'w-60', sidebarClass]">
```

```vue
<!-- src/components/ui/SMenu.vue:98,110,129,135,138 -->
<div class="overflow-hidden transition-[max-height,opacity] duration-300" :class="collapsed ? 'max-h-0 opacity-0' : 'max-h-11 opacity-100'">
<div class="... transition-[background-color,color,height,padding] duration-250" ...>
<SImg class="... transition-[width,height] duration-300" ...>
<component :is="item.icon" :class="[sizeClass.icon, 'shrink-0 transition-[width,height] duration-300']" />
<span class="... transition-opacity duration-300" ...>
```

## Target

- 侧栏宽度与菜单行高**瞬时切换**，不再做 250–300ms 布局动画。
- 只保留文字/分组的 120ms 透明度过渡，让折叠仍有视觉反馈。
- `SMenu` 的菜单项只保留 `background-color/color` 过渡（150ms）。

目标代码形态：

```vue
<aside class="shrink-0 bg-surface-panel overflow-y-auto z-10" :class="...">
```

```vue
<div class="overflow-hidden" :class="collapsed ? 'max-h-0' : 'max-h-11'">
  <div class="transition-opacity duration-120" :class="collapsed ? 'opacity-0' : 'opacity-100'">
```

```vue
<div class="... transition-colors duration-150" ...>
<SImg class="... " ...> <!-- 删除 width/height transition -->
<component :is="item.icon" :class="[sizeClass.icon, 'shrink-0']" />
<span class="... transition-opacity duration-120" ...>
```

## Repo conventions to follow

- 侧栏折叠状态来自 `appearance.sidebarCollapsed`，不要改 store。
- 设置项/播放栏已有自己的宽度动画，本计划只处理侧栏及 `SMenu`。
- 按钮/图标的 hover 颜色过渡保留，不要一起删除。

## Steps

1. `src/layouts/MainLayout.vue:163`：删除 `transition-[width,margin] duration-300`，保留宽度类。
2. `src/components/ui/SMenu.vue:98`：删除 `transition-[max-height,opacity] duration-300`；把 `opacity-0/100` 移到内部内容层并使用 `duration-120`（若项目无 120，用 `duration-150`）。
3. `SMenu.vue:110`：`transition-[background-color,color,height,padding] duration-250` 改为 `transition-colors duration-150`。
4. `SMenu.vue:129,135`：删除 `transition-[width,height] duration-300`。
5. `SMenu.vue:138`：`duration-300` 改为 `duration-150`。

## Boundaries

- 不改侧栏宽度数值（`w-16` / `w-60`）、菜单项尺寸、图标尺寸。
- 不改 `MainLayout` 播放栏的 `left` 动画（另项处理）。
- 不新增 `will-change`。
- 不改移动端/触摸逻辑（桌面应用）。

## Verification

- **Mechanical**：`pnpm typecheck`、`pnpm exec eslint src/layouts/MainLayout.vue src/components/ui/SMenu.vue`、`pnpm exec electron-vite build`。
- **Feel check**：反复点击侧栏折叠按钮：
  - 宽度立即切换，文字/分组 150ms 淡出；
  - 主内容区不再跟随 300ms 慢慢变宽；
  - 菜单项 hover 颜色仍平滑。
- **Done when**：侧栏折叠不再包含 `width/margin/height/padding/max-height` 的 transition。

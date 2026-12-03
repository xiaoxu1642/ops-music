# 001 — 设置分类切换不再逐条滑入

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: HIGH
- **Category**: 目的与频率 / 性能
- **Estimated scope**: 3 files，约 40 行删除

## Problem

每次切换设置分类，右侧内容整体按 `activeCategory.id` 重新挂载；容器做 150ms 淡入，同时每个 section 标题和条目再叠加 `animate-slide-in-item`，并按全局索引产生最多 15 × 30ms = 450ms 的延迟。设置分类是每天会切很多次的高频操作，这段级联延迟会让内容“慢慢浮出来”，读取被无谓拖慢。

当前代码：

```vue
<!-- src/components/settings/SettingsContent.vue:100 -->
<div v-if="activeCategory" :key="activeCategory.id" class="animate-fade-in">
```

```ts
// src/components/settings/SettingsContent.vue:22-29
const sectionStartIndices = computed(() => {
  const indices: number[] = [];
  let idx = 0;
  for (const sec of activeCategory.value?.sections ?? []) {
    indices.push(idx);
    idx += 1 + sec.items.length;
  }
  return indices;
});
```

```vue
<!-- src/components/settings/SettingsSection.vue:38,53 -->
<h3 class="animate-slide-in-item ..." :style="itemStyle(0)">
<SettingsItem ... class="animate-slide-in-item" :style="itemStyle(i + 1)" />
```

```ts
// src/components/settings/SettingsSection.vue:27
const d = props.highlightKey ? "0s" : `${Math.min(props.startIndex + i, 15) * 0.03}s`;
```

`AboutSettings.vue` 也直接用了同一套级联，切换「关于」分类同样会延迟。

## Target

- 分类切换只保留容器 150ms 透明度淡入，不再对标题/条目做位移与 stagger。
- 保留搜索定位的 `animate-highlight-pulse`，它不是分类切换动画。
- `SettingsSection` 删除 `startIndex` 与 `itemStyle`；`SettingsContent` 删除 `sectionStartIndices`。
- `AboutSettings` 删除 `itemStyle` 与所有 `animate-slide-in-item`。

目标效果：点击分类后内容立即出现，最多 150ms 的透明度过渡；不再有 250ms 位移和 0–450ms 级联等待。

## Repo conventions to follow

- 动画类由 `uno.config.ts` 的 `theme.animation` 统一提供；`fade-in` 为 150ms `ease-out`，继续复用。
- 设置条目布局由 `SettingsItem.vue` 决定，本计划只删动画类，不改结构。
- 搜索高亮使用 `animate-highlight-pulse`（2s），保持不动。

## Steps

1. `src/components/settings/SettingsSection.vue`：删除 `startIndex` prop、`itemStyle` 函数及其默认值；标题去掉 `animate-slide-in-item` 和 `:style`；`SettingsItem` 去掉 `class="animate-slide-in-item"` 和 `:style`。
2. `src/components/settings/SettingsContent.vue`：删除 `sectionStartIndices` computed；删除模板里的 `:start-index="sectionStartIndices[si] ?? 0"`。
3. `src/components/settings/custom/AboutSettings.vue`：删除 `itemStyle` 函数；删除 6 处 `animate-slide-in-item` 及对应 `:style="itemStyle(n)"`（约 124–205 行）。
4. 不动 `SettingsContent.vue:100` 的 `animate-fade-in`。

## Boundaries

- 不删除 `animate-slide-in-item` 在 UnoCSS 中的定义；其他页面可能仍在使用。
- 不修改 `animate-highlight-pulse`、搜索定位、滚动定位逻辑。
- 不调整设置项间距、字号、卡片样式。
- 不新增依赖。

## Verification

- **Mechanical**：`pnpm typecheck`、`pnpm exec eslint src/components/settings/SettingsSection.vue src/components/settings/SettingsContent.vue src/components/settings/custom/AboutSettings.vue`、`pnpm exec electron-vite build`。
- **Feel check**：启动应用，连续快速切换「常规设置 → 播放设置 → 其他设置 → 关于」：
  - 内容在点击后立即出现，没有逐条上浮；
  - 只有整块 150ms 透明度过渡；
  - 设置搜索跳转仍能滚动定位并闪烁高亮。
- **Done when**：切换分类时不再出现 stagger；类型检查、lint、构建通过。

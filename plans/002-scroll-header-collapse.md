# 002 — 页面头部折叠改为瞬态布局 + 透明度

- **Status**: DONE (2026-12-01)
- **Commit**: c81e271
- **Severity**: HIGH
- **Category**: 性能 / 物理性
- **Estimated scope**: 2 files，约 20 行修改

## Problem

歌手页和歌单页在滚动超过 10px 时把头部从大尺寸切到小尺寸，回滚到顶部再展开。当前用 300ms 过渡同时动画 `width`、`height`、`gap`、`margin`、`font-size`、`line-height`、`grid-template-rows`，全部是布局属性；滚动触发的瞬间会让整个列表重新排版。

当前代码：

```vue
<!-- src/pages/Artist.vue:222-247 -->
<div class="flex mt-2 transition-[gap,margin] duration-300" :class="collapsed ? 'gap-3 mb-3' : 'gap-5 mb-4'">
  <SImg class="shrink-0 rounded-full transition-[width,height] duration-300" :class="collapsed ? 'size-20' : 'size-40'" />
  ...
  <h1 class="... transition-[font-size,line-height] duration-300" :class="collapsed ? 'text-xl' : 'text-3xl'">
  <div class="grid transition-[grid-template-rows,opacity] duration-300" :class="collapsed ? 'grid-rows-[0fr] opacity-0' : 'grid-rows-[1fr] opacity-100'">
```

`src/pages/Collection.vue:247-294` 结构相同；触发条件是 `scrollTop > 10` 与 `scrollTop === 0`。

## Target

- 头部尺寸切换改为**瞬时布局**：图片尺寸、字号、gap、margin、grid 行高都不做 transition。
- 只保留元信息区域的 150ms 透明度过渡，避免内容突然消失的割裂感。
- 不改变滚动阈值、折叠后的布局尺寸、内容。

目标代码形态：

```vue
<!-- 图片：瞬时尺寸，不再 transition -->
<SImg class="shrink-0 rounded-full" :class="collapsed ? 'size-20' : 'size-40'" />

<!-- 标题：瞬时字号 -->
<h1 class="font-bold text-on-surface truncate lh-normal" :class="collapsed ? 'text-xl' : 'text-3xl'">

<!-- 元信息：行高瞬时，内容透明度过渡 -->
<div class="grid" :class="collapsed ? 'grid-rows-[0fr]' : 'grid-rows-[1fr]'">
  <div class="overflow-hidden transition-opacity duration-150" :class="collapsed ? 'opacity-0' : 'opacity-100'">
```

## Repo conventions to follow

- 时间单位前端统一毫秒；这里用 Tailwind/UnoCSS 的 `duration-150`。
- 滚动逻辑在页面内用 `handleScroll` 维护 `collapsed`，不要改成 scroll-driven CSS（会引入新的连续动画）。
- 参考 `SettingsContent` 的 `animate-fade-in` 只做透明度、不做位移。

## Steps

1. `src/pages/Artist.vue`：删除 `transition-[gap,margin]`、`transition-[gap]`、`transition-[width,height]`、`transition-[font-size,line-height]`、`transition-[grid-template-rows,opacity]`；元信息内容层加 `transition-opacity duration-150`，把 `opacity-0/100` 放在内容层而不是 grid 容器。
2. `src/pages/Collection.vue`：做同样的 5 处删除与透明度调整。
3. 保持 `collapsed` 阈值、`gap-3/gap-5`、`size-20/size-40`、`text-xl/text-3xl`、`grid-rows` 数值不变。

## Boundaries

- 不改滚动监听、滚动位置恢复、页面数据加载。
- 不改头部以外的列表、tabs、操作按钮。
- 不引入 View Transitions、FLIP、新的动画库。
- 不调整 300ms 为其他尺寸动画；本计划明确选择“尺寸瞬时、透明度过渡”。

## Verification

- **Mechanical**：`pnpm typecheck`、`pnpm exec eslint src/pages/Artist.vue src/pages/Collection.vue`、`pnpm exec electron-vite build`。
- **Feel check**：打开歌手页/歌单页，滚动过 10px 再回顶：
  - 头部尺寸立即切换，不再有 300ms 的图片/字号缩放；
  - 元信息用 150ms 淡出/淡入；
  - DevTools Performance 录制滚动，确认没有 `Layout` 动画帧反复重排。
- **Done when**：滚动折叠过程中没有布局属性 transition；视觉上仍能感知折叠发生。

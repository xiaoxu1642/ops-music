---
tags:
  - OpsMusic
  - 动效
  - 频谱
  - CDP
  - 验证记录
type: project
---

# OpsMusic 底栏声音波纹动效落地与 CDP 验证（2026-11-24）

2026-11-24。来源：仓库 `C:\KaiFa\OpsMusic`，方案 `docs\本仓库修复方案\底栏声音波纹动效落地方案-v1-2026-11-24.md`。本轮按重审后的方案 100% 落地：不新增 IPC、服务或第二套 Canvas，复用现有 `player:spectrum` 和 `SpectrumCanvas`。

## 已落地

- `src/components/player/SpectrumCanvas.vue`：新增 `mode="bars" | "wave"`，默认 `bars`；`wave` 模式把 34 段频谱画成低矮连续波纹带。
- 切歌重置：监听 `media.track` 的 `source:id`，普通切歌和私人 FM 切歌都清空 `amp`、`realBars`、`lastRealAt`；降低动效模式回到 `IDLE_LEVEL`。
- 数据护栏：只接收长度等于 `SPECTRUM_BARS=34` 的 `bars`，避免空数组/长度变化污染 `amp`。
- 颜色：继续以 `--s-hue` 为真源，支持 `--waveform-color` 覆盖；修正 `hsl()` 覆盖色的 alpha 转换。
- `src/components/player/PlayerBar.vue`：底栏两处 `SpectrumCanvas` 挂载改为 `mode="wave"`；`.wave-veil` 高 30px、底部裁切、两端 mask、透明度提高，不增加点击区域。
- 全屏页 `src/components/player/FullPlayer/index.vue` 保持默认 `bars`，未改。
- `electron/preload/index.ts`：`onSpectrum` 从 `subscribe` 改为 `subscribeShared`，修复底栏与全屏页多实例订阅互斥导致真频谱被后挂载实例挤掉的问题。
- `.agent/baseline.json`：记录本次收口验证结果。

## CDP 验证

环境：dev 实例，`OPSMUSIC_CDP=1`、`REMOTE_DEBUGGING_PORT=9333`，Chrome 150 / Electron 43.2.0。使用临时 profile/页面进行只读验证；未碰正式队列与登录态。

- 真频谱通道：2 秒收到 41 帧，约 20Hz；峰值约 `0.585`，确认真 `bars` 持续进入渲染层。
- 底栏 canvas：尺寸 `894×30`，DPR 位图与 CSS 尺寸一致；绘制像素约 `2847–2884` 个；两端 mask 与 `--waveform-color` 覆盖均生效。
- 视觉：截图确认波形在底栏底部，位于控件背景层，不遮挡按钮、文字、进度条；窄区域两端的淡出正常。
- 暂停：状态切到 `paused` 后 RAF 停止，画布收敛为静态；切歌时平滑值和旧频谱缓存重置。
- 10 分钟内存：CDP JS heap 10 个采样点，`usedJSHeapSize` 约 `30.53–33.77MB`，首末基本持平，无持续增长；DOM 节点稳定 `1190`，canvas 稳定 `2`，页面始终可见。
- 应用 `app.getAppMetrics()` 三次采样：启动 `Browser 147MB / GPU 121MB / Utility 54MB / Tab 172MB`，中间 `160 / 137 / 53 / 186MB`，最后 `73 / 88 / 19 / 134MB`，无持续增长。

## 静态验证

- `bash scripts/verify-baseline.sh`：通过
- `git diff --check`：通过
- Prettier：通过
- ESLint：通过
- `pnpm typecheck:node`：通过
- `pnpm typecheck:web`：通过
- `pnpm test:web`：30 文件、232 测试通过
- `pnpm test:node`：27 套件、115 测试通过

## 关联

- 方案：`docs/本仓库修复方案/底栏声音波纹动效落地方案-v1-2026-11-24.md`
- 源码：`src/components/player/SpectrumCanvas.vue`、`src/components/player/PlayerBar.vue`、`electron/preload/index.ts`
- 状态：代码改动未提交；等待小旭在 dev 窗口人工确认。

---
title: OpsMusic 1.2.6 性能修复与发版记录
tags:
  - OpsMusic
  - 性能优化
  - 发版记录
  - CDP
  - v1.2.6
related:
  - OpsMusic/OpsMusic 00 MOC
  - OpsMusic/OpsMusic 03 踩坑与回归陷阱
  - OpsMusic/OpsMusic 04 打包发布与验收
type: project
date: 2026-11-16
status: active
version: 1.2.6
---

# OpsMusic 1.2.6 性能修复与发版记录

> 2026-11-16。来源：仓库 `C:\KaiFa\OpsMusic`，方案 `docs/本仓库修复方案/性能优化修复方案-全量扫描-P0P1P2-2026-11-16.md`。本笔记记录已落地内容、验证边界和发版回执，后续 A/B 实测前不要把收益当结论。

## 已落地

- P0-1：任务栏歌词从逐词 `--p` 渐变改为行级 `--sweep` 遮罩，保留脏检查、暂停定格与切歌重锚。
- P0-2：audio-engine 解码侧退役恒关闭的 FFT 第二路重采样，移除 `AudioChunk.fft_samples` 与 FFT 缓冲池；未动 automix 自己的 analysis FFT。
- P0-3：系统媒体时间轴 `setTimeline` 改为 1Hz 节流；`seeked`、总时长变化、首次调用直通。
- P0-4：暂停展开时 `usePlaybackTime` 保留 12 帧收尾后停 RAF；恢复播放、seek、歌词偏移、布局变化会重启。
- P0-5：构建配置新增 `manualChunks`，拆出 `markdown`、`storage`、`reka-ui`；未引入新依赖。
- P0-6：全屏背景过渡后隐藏 inactive layer，仅过渡期加 `will-change`，保留 `switchToken` 竞态保护。
- P1：歌词正文跨进程改为轻量版本通知、批量写标签封面去重 + 并发 3、歌手头像预取预算 + LRU、在线封面 256px bitmap LRU + 同 URL 合并、下载状态内存广播 + 300ms 防抖落库 + 退出 flush、隐藏/最小化门控、搜索防抖、歌词处理缓存、虚拟列表滚动响应式收敛。
- 主进程补：任务栏隐藏态悬停轮询退避到 1s、同 shape 早退避免空 `setShape`。
- 构建资源：两次 `git execSync` 合并为一次；`asarUnpack` 收敛；删除重复的 `public/icons/logo.ico`，Win icon 改指 `public/logo.ico`；任务栏歌词字体路径改相对路径。

## 未落地或保留缺口

- PCM 16/24/32 bit 特化未做：现有一处分支成本低于重构风险。
- 扫库缩略图延后生成未做：会改变扫描结果 `cover` 语义并波及主进程与渲染层。
- TSFN 过期丢弃未做：当前 N-API `NonBlocking` 队列满不可可靠检测；仅显式忽略返回值。
- WASAPI Drop 异步 join、MTA 拆分、UIA 收窄、DWM BGRA 缓存未做：均需真实 trace 或涉及生命周期风险。
- 歌手头像、虚拟列表、拖拽、播放器生命周期监听器等 P2 项按低风险原则部分保留。
- `src/main.ts` 的 1100ms splash 硬下限未改；`size-limit` 未引入，避免新增依赖与 lockfile 抖动。

## 验证

- 审查门：`Status: pass`。审查聚焦正确性、热路径成本、冗余、风格；格式与 `git diff --check` 通过。
- `pnpm typecheck`：通过。
- `pnpm test:node`：115 通过，0 失败。
- `pnpm test:web`：30 文件、232 项通过。
- `cargo test --manifest-path native/audio-engine/Cargo.toml --lib`：125 通过，4 忽略，0 失败。
- CDP/REA：页面 `http://localhost:14558/#/` 加载正常，资源与控制台无新代码异常；8 秒采样中空闲态、隐藏/暂停态 RAF/Paint/Layout/LongTask 均为 0。
- CDP 限制：renderer `visibilityState=hidden`，无法在当前会话可靠展开全屏播放器做可见态 A/B，因此不宣称全屏暂停优化百分比。
- release：`pnpm build:win` 通过，产物 `Ops Music-1.2.6-x64.zip` 138,057,067 字节。

## 发版回执

- 发版提交：`cfdefed4d0248758f46947037f890f9bf38664d1`，消息 `perf: 修复全仓性能热点并升至 1.2.6`。
- 推送：`origin/main` 从 `c6ecc87..cfdefed`。
- GitHub Release：https://github.com/xiaoxu1642/ops-music/releases/tag/v1.2.6
- 远端资产：`Ops.Music-1.2.6-x64.zip`，138,057,067 字节，与本地 zip 字节数一致。
- 本地 tag：`v1.2.6` → `cfdefed`；远端 `refs/tags/v1.2.6` 指向同一提交。历史远端 tag/release 未删。
- 桌面入口：`runtime\OpsMusic.exe` 版本 `1.2.6.0`；启动后主进程、GPU、网络、渲染进程正常，主窗口标题 `OpsMusic`，随后已关闭。
- `dist/` 产物已清，只保留空目录；用户数据目录未触碰。

## 工具状态

- vault-cortex：可用，本笔记由 MCP 写入。
- srclight：本次 `list_projects` / `index_status` 均返回 `couldn't start srclight: it ended: }`，属于端点启动失败，不是索引未命中；索引刷新未完成，需在 srclight 服务恢复后重跑。

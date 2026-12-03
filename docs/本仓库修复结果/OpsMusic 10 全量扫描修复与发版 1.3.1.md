---
title: OpsMusic 全量扫描修复与发版 1.3.1
tags:
  - OpsMusic
  - 全量扫描
  - 修复
  - 发版记录
  - v1.3.1
related:
  - OpsMusic/OpsMusic 00 MOC
  - OpsMusic/OpsMusic 08 全量性能修复与发版 1.2.9
  - OpsMusic/OpsMusic 09 墨极光设计与真实频谱 1.3.0
  - OpsMusic/OpsMusic 03 踩坑与回归陷阱
type: project
date: 2026-11-22
status: active
version: 1.3.1
---

# OpsMusic 全量扫描修复与发版 1.3.1

> 2026-11-22。来源：仓库 `C:\KaiFa\OpsMusic`，依据 `docs/本仓库审查结果/全量扫描-2026-11-22/修复方案-v1-2026-11-22.md`。731 文件全量审查确认 6 项 P1、78 项 P2、92 项 P3；本版关闭 6 项 P1 + 批次 B（IPC/错误处理）+ 批次 C（Rust 健壮性），批次 D 性能项实测后全部低于阈值未改热路径。

## 落地明细

- **批次 A · 六项 P1**（提交 `b1e7a4d`）：
  - `taskbar-lyric/service.rs` 重试窗口内 Reinit 就地 `do_reinit`，explorer 重启后歌词布局可恢复；
  - `audio-engine/output/playback.rs` 独占回退共享后补 `fft.set_sample_rate`，频谱频率轴不再偏移；
  - `Search.vue` 每 tab 独立 `fetchSeq` + 关键词/平台快照，旧响应与加载态不串台（审查补修：全局序号会让跨 tab 切换卡住 loading，改 per-tab）；
  - `TagEditorDialog.vue` `readSeq` + path 双匹配，快速切曲目不写错标签；
  - `useHomeDiscover.ts` 缓存带 `userId`、watch 用户身份，切账号/登出不复用旧推荐；
  - `MainLayout.vue` 滚动位置 Map 改上限 20 的有界 LRU。
- **批次 B · IPC 契约与错误处理**（提交 `2931766`）：删 3 个无 handler 的 download 孤儿通道；`subscribe` 先 `removeAllListeners`，多消费者通道（窗口最大化/全屏、任务栏歌词显隐）走 `subscribeShared` 避免回归；`config:reset` 按默认值重放 14 条运行态副作用；`fetchRemoteBytes` 失败返回 `success:false`；`stats:recordPlay` 写库异常走 scoped logger；配置损坏保留 `settings.json.bak` 并告警；player/core 多处静默 catch 补日志。
- **批次 C · Rust 健壮性**（提交 `83befdc`）：曲目号 `3/12` 先取 `/` 前段；同优先级歌词按归一化 key 稳定排序；设备切换 `Changed` 改纯唤醒信号 + `AtomicBool` 合并；`set_volume` 仅在 Playing 态取消 fade（审查补修：无条件取消会吞掉暂停渐出完成回调，导致"已暂停仍出声"）；扫描取消统一补发 `Done`；任务栏歌词窗口 `closed` 时 `appliedContentShape` 清零（该项实际在 TS 侧，由主 agent 补修）。

## 验证回执

- `pnpm typecheck`（node+web）通过；`pnpm test:node` 115/115、`pnpm test:web` 232/232 通过；`audio-engine`/`taskbar-lyric` `cargo check` 通过。
- pr-review 双代理交叉审查：初判各 1 条 Required（搜索跨 tab loading 卡死、`set_volume` 吞渐出回调），均修复后复验，**Status: pass**。
- `pnpm build:win` 1.3.1 产物：zip 132MB 校验通过、exe `ProductVersion 1.3.1.0`；首次构建因内存不足（exit 137）失败，改两步构建（native+jobs=1 → electron-builder）成功。
- 桌面入口复验：启动 `runtime/OpsMusic.exe`，进程存活、窗口标题 OpsMusic 正常显示。
- 发版：`origin/main` `05a328a` 已推送；GitHub Release `v1.3.1` 资产 138138871 字节与本地一致；本地旧 tag v1.2.6-v1.2.9 已删（远端保留）。

## 性能测量结论（批次 D）

后台 `OPSMUSIC_CDP=1` + 端口 9333 实证，四项均低于修复阈值，**未改任何热路径**：

| 项               | 实测                                                                | 判定 |
| ---------------- | ------------------------------------------------------------------- | ---- |
| 拖拽 3s 同步布局 | SSlider 0 次 Layout；1500 项队列拖拽 2 次、0 LongTask               | 不修 |
| 非合成属性动画   | 墨极光 keyframes 全 transform/opacity；空闲 0 Layout/0 Paint        | 不修 |
| 大列表拷贝/渲染  | 1500 项累积拷贝 0.4ms；队列弹层虚拟滚动首渲染 1 Layout              | 不修 |
| DB/主线程 P95    | play_history 310 行，getTopArtists p95 1.23ms；LongTask 空闲/拖拽 0 | 不修 |

新发现（留档供拍板）：空闲主线程占用约 10%（0.59s/6s），暂停全部 CSS 动画后回落到 0.12s——成本来自墨极光常驻动画的每帧样式重算（合成属性、合规，有 reduced-motion 降级），是否削减属产品决策。原始记录：`docs/本仓库审查结果/全量扫描-2026-11-22/性能测量记录-批次D-2026-11-22.md`。

## 缺口与边界

- PlayerTimeInfo 的 `background-position` 动画需播放态，dev 无音源未单独录得；musicbrainz/bilibili 网络超时未真实外呼测量，仅代码级核验。
- 未做图形界面目检；zip 完整性与 exe 版本已校验。
- srclight `reindex(project="OpsMusic")` 已触发且索引 DB mtime 更新，但 MCP 工具通道三次超时，freshness 回执无法确认；vault-cortex 服务未监听，笔记经文件系统更新。
- Archify 架构图未更新：本版全是函数内部 bugfix，模块/进程/数据流拓扑未变。

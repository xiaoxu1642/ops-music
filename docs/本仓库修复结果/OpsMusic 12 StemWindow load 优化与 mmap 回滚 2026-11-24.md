---
title: OpsMusic StemWindow load 优化与 mmap 回滚 2026-11-24
tags:
  - OpsMusic
  - AutoMix
  - 性能
  - StemWindow
  - mmap
  - 实验回滚
  - 发版记录
related:
  - OpsMusic/OpsMusic 00 MOC
  - OpsMusic/OpsMusic 03 踩坑与回归陷阱
  - OpsMusic/OpsMusic 04 打包发布与验收
  - OpsMusic/OpsMusic 10 全量扫描修复与发版 1.3.1
type: project
date: 2026-11-24
status: active
version: 1.3.2
---

> 2026-11-24，来源：仓库 `C:\KaiFa\OpsMusic` 与独立实验 worktree `codex/experiment-stem-mmap`。方案：`docs/本仓库修复方案/StemWindow-load优化与mmap实验方案-v1-2026-11-24.md`。

## 结论

- 主线采用 256 KiB 分块读入预分配 `Vec<f32>`，读后关闭文件，严格校验长度、4 字节对齐、实际读取长度、`samples.len()` 与 NaN/Inf；`read()`、`finished()` 语义与对外签名不变。
- mmap 实验默认关闭，需 `stem-mmap` feature + `SPLAYER_STEM_IO=mmap` 才进入实验路径；功能验证通过但命中硬回滚条件，不合并生产。
- 锁外 load + 代次复检暂不实施：不是内存峰值优化必要条件，且会扩大竞态面。
- 发版目标：1.3.2；归档实验 worktree 已完成。

## 主线实现

- `native/audio-engine/src/decoder/stems.rs`：`fs::read` 改为 `File::metadata` + 256 KiB 分块 `read_exact`，边解析 little-endian f32 边做有限性检查，显式 `drop(file)`。
- `native/audio-engine/src/decoder/tests/stems.rs`：新增最小/最大窗口、短 1 字节、多 1 字节、frames 越界、start NaN/Inf、样本 NaN/Inf、固定模式 `read()` 一致、load 后删除、Arc drop 后无残留句柄等 10 个用例。
- `native/audio-engine/src/decoder/tests/mod.rs`：注册 `stems` 测试模块。

## 实测数据

| 版本                            | 最大窗口峰值活动字节 |  峰值私有 |        loadMs 中位 |       loadMs p95 | 临时文件删除 |
| ------------------------------- | -------------------: | --------: | -----------------: | ---------------: | ------------ |
| HEAD `de1f6d9`（旧 `fs::read`） |            48.45 MiB | 49.34 MiB |           8.558 ms |         9.916 ms | 90/90        |
| 分块读快照 `0d33b5cb`           |            24.48 MiB | 25.28 MiB | 7.644 ms（-10.7%） | 8.322 ms（-16%） | 20/20        |

旧实现双份内存峰值与方案预期一致；分块读降到约一份 f32 samples。测量口径为 warm cache、独立进程、最大窗口 `frames=1_058_444`，OS 私有/工作集与 allocator 活跃字节互相印证。

## 调用链与生命周期

- incoming：`PrepareNextTask::compute` 前后检查取消，`resolve` 再检查 `cancelled` 与 `preload.id`；取消或过期时 `PreparedPlayback` drop，`Shared` 上 stems 随之释放。
- outgoing：实时源码已有 `spawn_blocking`，但 `install_stems` 仍在 `inner.lock()` 内 load；锁外 load 留第二阶段。
- source 校验：`load_token`、`preload.id` 与 `current_source` 均已复检；现有 preload 测试语义未变。
- cancel/stop/seek/load/退役路径均会释放 `Arc<StemWindow>`；分块读不改变引用路径。

## mmap 实验

- 实现：`StemSamples::Owned(Vec<f32>) / Mapped { map, len }`，`as_slice()` 供 `read()` 读取；mmap 失败回退 copy；长度、对齐、端序、NaN/Inf 全量校验不可跳过。
- 功能：copy 与 mmap `read()` 输出逐位一致；4 配置 × 2 窗口 SHA-256 一致；feature 关闭时 `SPLAYER_STEM_IO=mmap` 强制 copy。
- 硬回滚项：
  - 映射期间文件可被外部改写，`read()` 立即读到新值，无法证明不可变；
  - Windows 映射期间同名文件原子替换报 `Access denied`，unlink 后空间不回收到 drop；
  - 新增 unsafe 来自 `memmap2::MmapOptions::map` 调用点。
- 结论：回滚 mmap，不进入生产路径，不进设置 schema；worktree 已归档。

## 验证回执

- 主线：`cargo test -p audio-engine --lib` 139 passed / 0 failed / 4 ignored；`cargo build -p audio-engine --release --message-format short` 通过；`git diff --check`、rustfmt、`.agent/baseline.json` 校验通过。
- 实验：`cargo test --locked -p audio-engine --lib` 与 `--features stem-mmap` 均 128 passed / 0 failed / 4 ignored；正确性矩阵通过项与硬回滚项如上。
- 未做：真实播放 underrun、音频回调 deadline miss、cold cache A/B；这些属于 M4 全量 A/B 条件，当前实验已因硬回滚项停止投入。

## 关联

- 工作树：mmap 实验 worktree `C:\Users\Administrator\.codex\worktrees\stem-mmap\OpsMusic` 已归档。
- 发版手册：`docs/本仓库其他规范流程/本机发版手册.md`。

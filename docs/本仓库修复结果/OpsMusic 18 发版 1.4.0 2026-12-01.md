---
title: OpsMusic 发版 1.4.0
date: 2026-12-01
tags:
  - OpsMusic
  - 发版
  - 播放历史
  - 统计
  - 设置
status: active
release_commit: fb0bbdf
release_tag: v1.4.0
release_url: https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.0
release_asset: Ops.Music-1.4.0-x64.zip
release_asset_sha256: 0b441dc3d5105037c8972abd3f1d6a2b27e3151500983907958c4d89c1cf71d6
---

# OpsMusic · 发版 1.4.0（2026-12-01）

> 1.4.0 完成本地构建、runtime 替换、提交推送、tag 与 GitHub Release。基线按收口状态重算并通过校验，基线文件按仓库惯例本地保留未提交。

## 结果速览

| 项           | 结果                                                                      |
| ------------ | ------------------------------------------------------------------------- |
| 版本         | `package.json` 1.4.0；exe ProductVersion 1.4.0.0；`docs/download.md` 同步 |
| zip 产物     | `dist/Ops Music-1.4.0-x64.zip`，138,103,293 字节，115 文件                |
| zip 校验     | 7z `Everything is Ok`                                                     |
| SHA256       | `0B441DC3D5105037C8972ABD3F1D6A2B27E3151500983907958C4D89C1CF71D6`        |
| runtime      | `C:\KaiFa\OpsMusic\runtime` 已替换为 1.4.0.0，115 文件                    |
| 启动冒烟     | `fullUiReady 664ms`，启动段 0 ERROR                                       |
| 推送         | `main` 已推送至 `fb0bbdf`；tag `v1.4.0` 已推送                            |
| Release      | https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.0               |
| Release 资产 | `Ops.Music-1.4.0-x64.zip`，138,103,293 字节，SHA256 与本地 zip 一致       |

## 本版包含

- 修正网易云签到四项设置绑定，开关与选项读写真实后端配置。
- 图二/图三默认状态：记忆关闭选择开启、逐字上浮开启、逐行模糊开启、果冻感弹簧，并让果冻参数真正驱动歌词动画。
- 播放历史回填统计：官方最近播放和本地历史按 `source:id` 幂等补入统计，已有真实播放不重复计数，回填不计入收听时长。
- 统计页顶部改为播放历史口径，显示播放歌曲/专辑/歌手/累计收听；本地占用仍取曲库统计。
- 修正官方历史缺失时间覆盖、登录失效误报成功、同步失败节流失效。
- 修正外挂歌词授权：当前本地音源目录可放行同目录歌词，并兼容 Windows 路径大小写差异。
- 修正签到调度健壮性：关闭后不被在途批次重新拉起、隐藏窗口通知回退系统通知、流水扫描不重复复制。
- 修正果冻预设与歌词弹簧参数不一致、历史回填并发漏同步。

## 验证

- `pnpm typecheck`：通过。
- `pnpm test:node`：135 pass。
- `pnpm test:web`：220 pass。
- 变更文件 ESLint：No issues found。
- 变更文件 Prettier：All files formatted correctly。
- `pnpm build:win`：通过。
- 7z zip 完整性：Everything is Ok。
- runtime 冒烟：1.4.0.0，启动日志 `应用初始化完成`、`显示器刷新率`、`fullUiReady 664ms`，0 ERROR。
- PR review：最终 `No findings.` / `Status: pass`。

## 收口

- srclight `OpsMusic` reindex：14 files indexed、648 unchanged、0 removed、135 symbols、0 errors；freshness `verified-fresh`（662 checked）。
- `.agent/baseline.json` 已按 `fb0bbdf` 收口状态重算，`scripts/verify-baseline.sh` 输出 `baseline verify: ok`；基线文件按仓库惯例本地保留未提交。
- 工作树保留：未跟踪的竞品参考目录。

## GitHub Release

已创建并回读核验：https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.0

资产：`Ops.Music-1.4.0-x64.zip`，138,103,293 字节；GitHub 记录 digest `sha256:0b441dc3d5105037c8972abd3f1d6a2b27e3151500983907958c4d89c1cf71d6`，与本地产物一致。

## 本库关联

[[OpsMusic 17 发版 1.3.9 与网易云签到接入 2026-12-01]] · [[OpsMusic 04 打包发布与验收]] · [[OpsMusic 03 踩坑与回归陷阱]]

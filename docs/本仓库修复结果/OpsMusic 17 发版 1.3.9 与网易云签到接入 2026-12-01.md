---
title: OpsMusic 发版 1.3.9 与网易云签到接入
date: 2026-12-01
tags:
  - OpsMusic
  - 发版
  - 网易云签到
  - 播放历史
status: active
---

# OpsMusic · 发版 1.3.9（2026-12-01）

> 1.3.9 已完成构建、提交、打 tag 与推送；本版重点是网易云签到/播放历史同步、动效优化与设置项整理。基线已按收口状态重算并通过校验，按仓库惯例不把基线自身纳入提交。

## 结果速览

| 项       | 结果                                                                                                        |
| -------- | ----------------------------------------------------------------------------------------------------------- |
| 版本     | `package.json` 1.3.9；exe ProductVersion 1.3.9.0；`docs/download.md` 同步                                   |
| 发版提交 | `17b8dc4 chore: 发版 1.3.9（网易云签到、播放历史同步与动效优化）`                                           |
| 收口提交 | `fdb5aae chore: 更新 1.3.9 收口基线`                                                                        |
| Tag      | `v1.3.9`（annotated，已推送）                                                                               |
| zip 产物 | `dist/Ops Music-1.3.9-x64.zip`，138,101,607 字节，115 文件，7z `Everything is Ok`                           |
| runtime  | `dist/win-unpacked/OpsMusic.exe` 1.3.9.0；打包冒烟 `fullUiReady 669ms`，0 ERROR                             |
| 推送     | `main` 已推送（`5a89ada..17b8dc4`，随后 `fdb5aae`）；`v1.3.9` 已推送；直连失败，走本机代理 `127.0.0.1:7897` |

## 本版包含

### 网易云签到 / 激活器接入

- 接入 NetEaseMusicActivator 的每日任务协议，完成 8 类功能入口，入口放在「其他设置」的「强迫症设置」上方。
- 复用应用现有网易云 API 与登录态，不依赖外置浏览器；补充 API 不可用时的兜底设置。
- 听歌打卡从「播放设置」移入「其他设置」；应用内启动后补做首次签到，不强制每日拉起。
- 每日任务改为 21:30 后重新编排；通知走应用内 toast / 系统通知，不挂浏览器。
- 播放历史支持读取官方最近播放，并可将本地播放记录回传官方历史。

### 设置与视觉

- 外观设置中的「布局」两项（布局模式、页面切换动效）并入常规设置。
- 删除已无引用的 `src/settings/categories/appearance.ts`。
- 主搜索框与下拉搜索框的聚焦高亮改为透明。
- 6 个动效优化计划落地，含播放页过渡、列表与悬浮层节奏统一。

## 验证

- `pnpm typecheck`：通过。
- `pnpm test:node`：134 pass。
- `pnpm test:web`：220 pass。
- `pnpm build:win`：通过；zip 打包与 7z 完整性校验通过。
- `eslint` 仅检查变更文件：通过；全量 lint 的 257 error 仍全部来自未跟踪的 `docs/本仓库竞品参考/1/YesPlayMusic/`。
- 打包产物冒烟：`fullUiReady 669ms`，日志无 ERROR。

## 收口

- srclight `OpsMusic` reindex：63 files indexed、599 unchanged、27 removed、499 symbols、0 errors；freshness `verified-fresh`（662 checked）。
- `.agent/baseline.json` 已按 `fdb5aae` 重算，`scripts/verify-baseline.sh` 输出 `baseline verify: ok`；基线文件按惯例保留未提交。
- 工作树剩余：未跟踪的竞品参考目录，以及未提交的本地基线文件。

## 本库关联

[[OpsMusic 16 发版 1.3.8 与 AutoMix 彻底退役 2026-12-01]] · [[OpsMusic 04 打包发布与验收]] · [[OpsMusic 03 踩坑与回归陷阱]]

## GitHub Release

已创建：https://github.com/xiaoxu1642/ops-music/releases/tag/v1.3.9

资产：`Ops.Music-1.3.9-x64.zip`，138,101,607 字节，SHA256 `9c237cea8c284c8801815f41e17fa0769e795506737e3d281f103e92d1a752af`；已标记 Latest。

## 本地 runtime 补齐

- `dist/win-unpacked` 已全量覆盖到 `C:\KaiFa\OpsMusic\runtime`，runtime 为 1.3.9.0，115 文件 / 344,426,606 字节。
- 115 个文件 SHA256 与 `dist/win-unpacked` 全部一致。
- 桌面快捷方式仍指向 `C:\KaiFa\OpsMusic\runtime\OpsMusic.exe`，目标版本现为 1.3.9。
- `.agent/baseline.json` 复验：`baseline verify: ok`。

---
title: OpsMusic 发版 1.4.1
date: 2026-12-01
tags:
  - OpsMusic
  - 发版
  - 桌面歌词
  - 共享元素过渡
  - AMLL
status: active
release_commit: 3423657
release_tag: v1.4.1
release_url: https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.1
release_asset: Ops.Music-1.4.1-x64.zip
release_asset_sha256: 19bdf1471497fdfb991046c25120c9aa4f406b19d9a9d5163227cc74e1354e1a
---

---

title: OpsMusic 发版 1.4.1
date: 2026-12-01
tags:

- OpsMusic
- 发版
- 桌面歌词
- 共享元素过渡
- AMLL
  status: active
  release_commit: 3423657
  release_tag: v1.4.1
  release_url: https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.1
  release_asset: Ops.Music-1.4.1-x64.zip
  release_asset_sha256: 19bdf1471497fdfb991046c25120c9aa4f406b19d9a9d5163227cc74e1354e1a

---

# OpsMusic · 发版 1.4.1（2026-12-01）

> 本版回归桌面歌词链路，修复托盘播放事件与主窗口最小化/托盘生命周期，升级 AMLL 到 0.7.2 并补齐共享元素过渡。用户裁定抖音 Web App 场景的桌面歌词锁定态穿透问题为已知限制，不阻塞本版。

## 结果速览

| 项       | 结果                                                                      |
| -------- | ------------------------------------------------------------------------- |
| 版本     | `package.json` 1.4.1；exe ProductVersion 1.4.1.0；`docs/download.md` 同步 |
| commit   | `3423657 chore: 发版 1.4.1（桌面歌词回归与过渡升级）`                     |
| tag      | `v1.4.1`，已推送                                                          |
| Release  | https://github.com/xiaoxu1642/ops-music/releases/tag/v1.4.1               |
| 资产     | `Ops.Music-1.4.1-x64.zip`，138,145,980 字节，115 文件                     |
| ZIP 校验 | `Everything is Ok`                                                        |
| SHA256   | `19BDF1471497FDFB991046C25120C9AA4F406B19D9A9D5163227CC74E1354E1A`        |
| runtime  | `C:\KaiFa\OpsMusic\runtime` 已替换为 1.4.1.0，115 文件                    |
| 冒烟     | `fullUiReady 627ms`，启动段 0 ERROR                                       |

## 本版包含

- 回归独立桌面歌词窗口：开关、拖拽、悬停、置顶、锁定、设置、播放控制与主进程同步。
- 修复托盘播放控制事件在主窗口销毁/未就绪时丢失的问题，控制事件暂存并在窗口加载后补发。
- 最小化不再切四态、不再卸载完整 UI；关闭到托盘才进入 `tray` 生命周期。
- 任务栏歌词按新规则保活：前台/后台/最小化非全屏占用时保活，托盘态播放保活、暂停 5 分钟回收，独占/本应用全屏时自动销毁。
- 桌面歌词独立保活：用户开启后不受四态限制，用户关闭立即销毁，暂停 5 分钟回收。
- 共享元素过渡：封面卡片到详情页、播放栏到全屏播放器，支持 reduced-motion、取消与超时兜底。
- 升级 `@applemusic-like-lyrics/core` 0.7.2、`lyric-dom` 0.3.1、`lyric-kit` 0.7.0。
- 新增 OpsMusic 本机发版手册：`docs/本仓库其他规范流程/本机发版手册.md`。

## 验证

- `pnpm typecheck`：通过。
- `pnpm test:node`：135 pass。
- `pnpm test:web`：208 pass。
- 变更文件 ESLint：No issues found。
- 变更文件 Prettier：All files formatted correctly。
- `git diff --check`：通过。
- 发版前审查：`No findings.` / `Status: pass`。
- `pnpm build:win`：通过（`SKIP_NATIVE_BUILD=true`，无 native 源码改动）。
- 7z zip 完整性：Everything is Ok。
- runtime 冒烟：1.4.1.0，`应用初始化完成`、`显示器刷新率 240Hz`、`fullUiReady 627ms`，启动段 0 ERROR。

## 已知限制

- 抖音 Web App 场景下，桌面歌词锁定态覆盖视频中央时，鼠标穿透未完全验收；用户已明确裁定不作为本版阻塞，后续单独处理。

## 收口

- srclight reindex：1535 unchanged、0 indexed、0 removed、0 errors；freshness `verified-fresh`（1535 checked）。
- `.agent/baseline.json` 已按 `3423657` 收口状态重算，`scripts/verify-baseline.sh` 输出 `baseline verify: ok`；基线文件按仓库惯例本地保留、不纳入提交。
- 工作树保留：未跟踪的竞品参考目录。

## 本库关联

[[OpsMusic 18 发版 1.4.0 2026-12-01]] · [[OpsMusic 04 打包发布与验收]] · [[OpsMusic 03 踩坑与回归陷阱]]

---
title: OpsMusic 发版 1.3.7 与本地 runtime 替换
date: 2026-11-30
tags:
  - OpsMusic
  - 发版
  - runtime
status: active
---

# OpsMusic · 发版 1.3.7（2026-11-30）

> 本版把「2026-11-30 全仓审查」的 23 项修复落地，并完成本地 runtime 原地替换。未推送、未建 GitHub Release（等小旭下令）。

## 结果速览

| 项       | 结果                                                                                                   |
| -------- | ------------------------------------------------------------------------------------------------------ |
| 版本     | `package.json` 1.3.7；exe ProductVersion 1.3.7.0；CDP UA `OpsMusic/1.3.7`；下载页示例同步 1.3.7        |
| 提交     | `af016a6 chore: 发版 1.3.7（全仓审查 23 项修复 + 仓库整理）`                                           |
| Tag      | `v1.3.7`（本地，HEAD = tag = af016a6；**未推送**）                                                     |
| zip 产物 | `dist/Ops Music-1.3.7-x64.zip`，138,116,696 字节，`unzip -t` 全 OK                                     |
| runtime  | `C:\KaiFa\OpsMusic\runtime\` 原地替换 1.3.7.0，115 文件，app.asar + 5 个 .node 哈希与 dist 全 MATCH    |
| 冒烟     | CDP 9333：4 进程、UA 1.3.7、页面 `file:///.../app.asar/out/renderer/index.html#/` 正常加载；实例已关闭 |

## 本版包含

- **P0（6 项）**：M01-001 闲置销毁恢复（删两处 mode 早退）、M01-003 畸形 URL 漏返 deny、M01-004 `fetchRemoteBytes` 收紧为严格 `image/*` + 5MB/15s、M02-001 CJK 切歌竞态（transformToken 作废）、M08-001 taskbar-lyric Reinit 过期句柄、M10-001 opencc 持锁转换改 `Arc<OpenCC>` 锁外执行。
- **P1（11 项）**：M01-002 裁切账本、M01-006 进度复位、M02-002 有界持久化缓存、M04-001 卸载守卫、M04-002 字号 CSS 变量单源、M07-001 SMTC 锁外析构、M07-002 回调错误返回、M08-004 文档指针、M09-001 DWM 属性回滚、M10-002 批量上界 5000、M10-003 none 规范化顺序。
- **P2（6 项）**：M03-001 类型收敛、M03-002 注释口径、M01-005 注释漂移、M08-002 restore 去重、M08-003 截断注释、M09-002 主线程守卫。
- **未修**：M05-001（基线已修，文档标注）、M05-002/M07-003/M07-004（需真机确认，保留观察）。
- PR review 双代理均 `Status: pass`（0 Critical / 0 Required），4 条 Optional 已就地收敛并复验。

## 构建要点（环境坑复现）

1. **native 重编是必须的**：本轮改了 4 个 Rust crate（media-ctrl / opencc / taskbar-lyric / taskbar-thumbnail），用 `pnpm exec napi build --release --no-const-enum` 在各自目录单独编；`audio-engine` 未改源码，复用 04:59 的旧 `.node`。
2. **audio-engine 的 libclang 阻塞**：`cargo test/build -p audio-engine` 全在 `bindgen` 处 `Unable to find libclang`（exit 101）。本机无 `clang.dll`/`libclang.dll`。**本版没改该 crate 源码**，跳过不影响产物正确性；后续要动它必须先装 LLVM/libclang。
3. `build:unpack` 与 zip 都设 `SKIP_NATIVE_BUILD=true`（让 build 脚本别再去编 audio-engine）；zip 阶段加 `NODE_OPTIONS=--use-system-ca` 绕 TLS 证书坑，一次成功。
4. **.node 走 extraResources**（`resources/native/*.node`），不在 asar 里；5 个 .node 哈希源 vs dist vs zip 三处全 MATCH。
5. pre-commit 的 ESLint 拦过一次：`taskbarLyricShape.spec.ts` 3 个空方法 → 改 `vi.fn()` 实例字段后通过。

## 验证数字

- `pnpm typecheck`：exit 0。
- `pnpm test`：277/284（7 条既有失败：`settings.spec.ts` 2 + `player.spec.ts` 5，退役测试债，无新增）。
- Rust：opencc 4/4、taskbar-thumbnail 3/3、taskbar-lyric 0 测、media-ctrl 0 测（clippy 零 warning）、automix-worker 3/3、audio-engine 环境阻塞。
- 代码文件 Prettier 全过；`docs/本仓库竞品参考/1/YesPlayMusic/` 的嵌套 `.git` 已排除，**未进提交**（工作树残留该 untracked 目录，属正常）。

## 收口状态 / 待办

- **未推送、未打 GitHub Release**：`git push origin main` / `git push origin v1.3.7` / `gh release create` 等小旭下令；token 写权限按 [[OpsMusic 04 打包发布与验收]] §GitHub 坑先验。
- **真机验收另批**：托盘闲置销毁、explorer 重启歌词回位、CJK 切歌 20 次、SMTC 并发、DWM 封面等（本轮纪律禁止启动应用，仅做冒烟）。
- `.agent/baseline.json` 因工作树指纹既有不匹配未重算发版后基线（提交里只做了 Prettier 格式化）。

## 本库关联

[[OpsMusic 04 打包发布与验收]] · [[OpsMusic 14 NEXT无webview重写M0-M1交接-2026-11-29]] · [[OpsMusic 13 补丁发版 1.3.3 2026-11-24]]

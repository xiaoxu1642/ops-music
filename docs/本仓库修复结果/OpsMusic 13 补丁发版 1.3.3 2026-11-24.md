---
title: OpsMusic 补丁发版 1.3.3 2026-11-24
tags:
  - OpsMusic
  - 发版记录
  - v1.3.3
  - 补丁版本
  - 审查纠错
related:
  - OpsMusic/OpsMusic 00 MOC
  - OpsMusic/OpsMusic 12 StemWindow load 优化与 mmap 回滚 2026-11-24
  - OpsMusic/OpsMusic 04 打包发布与验收
type: project
date: 2026-11-24
status: active
version: 1.3.3
---

> 2026-11-24。来源：仓库 `C:\KaiFa\OpsMusic`。这是 1.3.2 发版流程纠错后的补丁小版本：审查未完全结束前发版 1.3.2 属流程错误，专项重审通过后发布 1.3.3。

## 变更

- `2bda302 fix: 修正发版审查建议项`：
  - `electron-builder.config.ts` 删除 zip 目标下无效的 `fileAssociations`；系统文件关联能力此前已退役，`electron/main/core/index.ts` 的 `open-file`/argv 入口与 `src/composables/useExternalFileHandler.ts` 的拖拽入口保留。
  - `electron/main/services/playerPreload.ts` AutoMix plan 先浅拷贝再设置 `preRoll`，避免改写缓存对象；stems 仍共享，提交链使用更新后的 plan。
  - `src/components/player/SpectrumCanvas.vue` 波形颜色解析兼容逗号与空格分隔 `hsl()`，4+ token、带 alpha、带 `calc` 表达式保持原字符串。
  - 删除渲染层冗余 `player.automixPreRollMs` 配置与 hydration；真实配置仍在 `shared/defaults/settings.ts`、`shared/types/settings.ts`，写入链经 `src/settings/useSettingModel.ts` → `src/stores/settings.ts` → `electron/main/ipc/config.ts`。
- `f37bd82 chore: 版本号升至 1.3.3`：`package.json` 与 `docs/download.md` Stable 行同步。

## 审查与验证

- 1.3.3 专项 PR review：`Status: pass`，无 Required；审查对象为 `2bda302` 相对 `ff6547e` 的 5 文件补丁及预期版本号变更。
- 验证：`git diff --check`、Prettier check、`pnpm typecheck`、`playerPreload.spec.ts` 22/22、`pnpm test:node` 115/115、`pnpm test:web` 248/248 通过。
- `scripts/verify-baseline.sh` 因基线记录 HEAD `e4a7554` 与当前 `f37bd82` 不一致失败，属陈旧基线，与本补丁无关；发版前未重算。

## 构建与发布回执

- `pnpm build:win` 在 vcvars64 + `LIBCLANG_PATH` 完整环境下成功；`OpsMusic.exe` `ProductVersion 1.3.3.0`、`FileVersion 1.3.3`。
- zip：`dist/Ops Music-1.3.3-x64.zip`，本地字节数 `138146611`；上传 GitHub 后资产名被规范化为 `Ops.Music-1.3.3-x64.zip`，远端字节数同为 `138146611`。
- tag：`v1.3.3` 已推送；GitHub Release：https://github.com/xiaoxu1642/ops-music/releases/tag/v1.3.3
- 桌面入口：`C:\KaiFa\OpsMusic\runtime\OpsMusic.exe` 已替换为 1.3.3.0；主进程日志确认两次启动均完成“应用初始化完成”与“主窗口首次显示”，初始界面正常。
- 本地旧 tag `v1.3.2` 已删除；远端 v1.3.1/v1.3.2/v1.3.3 按红线保留。`dist/` 已移到系统临时目录备份，未删除。

## 关联

- [[OpsMusic 12 StemWindow load 优化与 mmap 回滚 2026-11-24]]
- [[OpsMusic 10 全量扫描修复与发版 1.3.1]]
- [[OpsMusic 04 打包发布与验收]]

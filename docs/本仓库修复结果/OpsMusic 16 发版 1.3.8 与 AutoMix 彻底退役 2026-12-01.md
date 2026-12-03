---
title: OpsMusic 发版 1.3.8 与 AutoMix 彻底退役
date: 2026-12-01
tags:
  - OpsMusic
  - 发版
  - AutoMix退役
status: active
---

# OpsMusic · 发版 1.3.8（2026-12-01）

> 本版含 9 条审查 🟡 修复 + AutoMix 功能彻底删除（产品只保留 none/crossfade）+ 历史测试债清零。未推送、未建 GitHub Release（等小旭下令）。

## 结果速览

| 项       | 结果                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------ |
| 版本     | `package.json` 1.3.8；exe ProductVersion 1.3.8.0；下载页示例同步 1.3.8                                       |
| 提交     | `c81e271 chore: 发版 1.3.8（9条审查修复 + AutoMix彻底删除）`，67 文件 +1112/-5802                            |
| Tag      | `v1.3.8`（本地，HEAD = tag = c81e271；**未推送**）                                                           |
| zip 产物 | `dist/Ops Music-1.3.8-x64.zip`，138,103,484 字节，`unzip -t` 全 OK                                           |
| runtime  | `C:\KaiFa\OpsMusic\runtime\` 原地替换 1.3.8.0（115 文件），app.asar 哈希与 dist MATCH，5 个 .node 哈希 MATCH |
| 冒烟     | 4 进程、`应用初始化完成`、`fullUiReady 756ms`、0 ERROR                                                       |

## 本版包含

### 9 条审查 🟡 修复（第二轮全仓审查产出）

- **M01×4**：`system:fetchRemoteBytes` host 白名单（网易云/B站/咪咕封面 CDN）、`player:readLyricFile` 授权根路径、`apis:call` 合法调用白名单（补全网易云登录/点赞/收藏/歌单等所有渲染层实际调用）、`player.lyricOffsets` Map 上限 1000。
- **M02×1**：恢复 appearance/other 设置分类注册。
- **M05×1**：`auto_play=false` 时旧频谱线程不再 20Hz 空转（在 `take_for_async_load` 加 `stop_spectrum_timer()`）。
- **M08×1**：重试窗口内 `Update` 回写 `last_width`，explorer 重启后宽度不回退。
- M06×2 曾实施但**已回滚**：automix 退役，不属于本版。

### AutoMix 彻底删除（28 文件）

- native `automix-worker/` crate（含 Cargo workspace 成员 + Cargo.lock 条目）。
- `electron/main/services/automix/` 整个目录、`electron/main/ipc/automix.ts`、`scripts/package-automix-runtime.ts`、`scripts/export-automix-model.py`。
- preload automix API 与类型、shared types、`src/services/automix.ts`、孤儿组件 `AutoMixComponents.vue`、公开许可文本。
- 数据层 `transitionMode` 收敛为 `"none" | "crossfade"`（定义在 `shared/types/player.ts`），删除 automix 专属设置字段。
- **AGENTS.md 新增红线**：禁止构建 `automix-worker`（任何 `cargo build -p automix-worker` 等命令）。
- 交叉过渡（crossfade）路径完整保留，与 AutoMix 无关。

### 测试债清零

- `pnpm test:web` 从 7 失败 → **220/220 全绿**（AutoMix 退役遗留的 `player.spec.ts` 2+5 条 + 侧边栏路由 `/library`/`/liked` 2 条一并同步）。
- `pnpm test:node` 126/126；`pnpm typecheck` exit 0。
- `pnpm lint` 257 error 仍全在未跟踪竞品目录（项目自身 0 error，2 warning）。

## 构建要点（环境坑）

1. **libclang**：`audio-engine` 本轮改了源码，必须重编。本机无 libclang.dll，winget 装 LLVM 卡在 UAC；最终发现 **Python 3.15 自带 `clang/native/libclang.dll`**（`C:\Users\Administrator\AppData\Local\Programs\Python\Python315\Lib\site-packages\clang\native`），设 `LIBCLANG_PATH` 指向它即可编译，无需下载 LLVM。
2. **native 重编**：`audio-engine` / `taskbar-lyric` 用 `pnpm run build`（napi build --release --no-const-enum）生成 `.node`；`cargo build -p audio-engine --release` 2m06s、napi build 3m19s。automix-worker 白编一次后已回滚源码、清理 `target/release/automix-worker.exe`。
3. **build:win**：`SKIP_NATIVE_BUILD=true NODE_OPTIONS=--use-system-ca pnpm build:win`，zip 阶段 compression maximum 约 6 分钟（7za 满负载属正常）。
4. **Prettier 坑**：`npx prettier --write package.json` 因 postinstall 中的 npm 占位符导致 scripts/devDependencies 整段被误删，已从 HEAD 原始字节恢复（只改版本号）。**以后不要对 package.json 单独跑 prettier**。
5. **git add -A 坑**：误把 `docs/本仓库竞品参考/1/YesPlayMusic/`（嵌套 git 仓库）加入提交，已 `git rm --cached` + amend 排除。

## 验证数字

- `pnpm typecheck`：exit 0；`pnpm test:node`：126 pass / 0 fail；`pnpm test:web`：220 pass / 0 fail。
- `pnpm lint`：257 error / 336 warning，全在 `docs/本仓库竞品参考/`，项目自身 0 error（用 `npx eslint` 只查改动文件确认）。
- PR review：首轮 1 Critical（apis 白名单漏网易云写操作）已补全；复审 3 Required（components.d.ts 悬空引用、CDN 白名单过窄致 B站/咪咕取色失效、基线陈旧）均已修；最终 typecheck/test:web 复验通过。
- 产物：package.json 1.3.8 / exe 1.3.8.0 / download.md 1.3.8 三方一致；5 个 .node 源 vs dist MATCH；zip `unzip -t` 无错误。

## 收口状态 / 待办

- **未推送、未建 GitHub Release**：`git push origin main` / `git push origin v1.3.8` / `gh release create` 等小旭下令；token 写权限按 [[OpsMusic 04 打包发布与验收]] §GitHub 坑先验。
- 工作树仅剩 `.agent/baseline.json`（收口重算）与未跟踪竞品参考目录，属正常。
- 真机深验（低内存曲线、歌词窗口门控等）本轮未做，按小旭此前口径另批。

## 本库关联

[[OpsMusic 15 发版 1.3.7 与本地 runtime 替换 2026-11-30]] · [[OpsMusic 04 打包发布与验收]] · [[OpsMusic 14 NEXT无webview重写M0-M1交接-2026-11-29]]

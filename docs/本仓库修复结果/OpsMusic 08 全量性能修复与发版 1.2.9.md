---
title: OpsMusic 全量性能修复与发版 1.2.9
tags:
  - OpsMusic
  - 性能优化
  - 发版记录
  - CDP
  - Rust
  - v1.2.9
related:
  - OpsMusic/OpsMusic 00 MOC
  - OpsMusic/OpsMusic 04 打包发布与验收
  - OpsMusic/OpsMusic 07 整体性能审查 2026-11-19
type: project
date: 2026-11-20
status: active
version: 1.2.9
---

# OpsMusic 全量性能修复与发版 1.2.9

> 2026-11-20。来源：仓库 `C:\KaiFa\OpsMusic`，方案 `docs/本仓库修复方案/性能审查-CDP实测落地方案-2026-11-20.md`。本轮把性能审查报告的 P0/P1/P2 与追加三项全量落地，Rust 编译链首次在本机打通并纳入验证。

## 已落地（按优先级）

- **P0 lyric-change 契约断裂**：主进程只发 `{version}`，消费方原按完整快照用 `.lyric.filter` 会抛 TypeError。新增 `LyricChangeNotice` 收紧 preload/类型；`useNowPlayingSync` 收到通知后 `requestSnapshot` 拉正文，inFlight+pending 去重、异常补拉。CDP 干净 profile 实测无 TypeError、`requestSnapshot` 拿到完整歌词。
- **P1**：头像预取自我短路（删掉预写 undefined 的谎报）；播放/收藏历史有界裁剪（2 万/5000 条，**不保存旧历史**，用户拍板）；拖拽排序只在激活时采样 rect 消除每帧强制同步布局；AMLL 暂停 20 帧弹簧收尾后停 RAF（seek/偏移/歌词切换/可见恢复重新唤醒）；`player:event` 补 `removeAllListeners`。
- **P2**：数据库分块查询（playlists/getTracksByIds 按 500 分块，消除 N 次 prepare 与 SQL 变量上限）；`cache:getStats` 5s TTL 缓存 + 写路径失效（key 含缓存根路径）；托盘菜单签名早退（覆盖主题/播放态/like/模式/歌词开关）；隐藏窗口闲置销毁改 1min 复查 + **播放态不强毁**（见下）；will-change 按 hover/滚动/动画期挂载；歌手头像缓存 LRU(500) + 批量一次 triggerRef；去掉 reka-ui manualChunks 使 640K 退出首屏 preload；任务栏歌词移除冗余静态 will-change。
- **保留未改（有理由）**：splash 先按产品决策保留（本轮后续已改，见下）；SMarquee mask 本轮先按视觉权衡保留（后续已改）；统计热力图定制 tooltip 改原生 title 有确定视觉退化且收益未测 → 回退；Rust stems 缓冲池收益落噪声且去 Box 波及测试与队列内存 → 不做。
- **追加三项**：splash 1100→300ms；SMarquee 静态 mask 渐变替代逐帧动画（接受 delay 期左端提前渐隐的视觉差异）；Rust 两处 OnceLock 复用（analysis.rs MEL filterbank+FFT plan+chroma 长窗；spectral.rs 进程级 window/normalizer+正逆 plan）。

## 关键事实与坑

- **隐藏播放态绝不能销毁主窗口**。`idleDestroy.ts` 注释“播放/任务栏歌词/下载都在主进程”是错的：ended 自动切歌在渲染进程（`src/core/player/events.ts` → `nextTrack()`），SMTC/媒体按键经 `sendToMain` 转发。独立 review 首轮因此 fail，已改成只按 `shouldDestroyIdleMainWindow(hidden && !playing)` 判定，禁止“超时无条件强毁”。
- **Rust 编译链本机打通**：cargo fetch 走 rsproxy；`github.com/SPlayer-Dev/ffmpeg-audio` 直连被 reset，但 `~/.cargo/git` 已缓存 Cargo.lock 锁定的 commit `fe78660`，编译不重拉；bindgen 缺 libclang → `pip install libclang -i 清华源`，`LIBCLANG_PATH=C:\Users\Administrator\AppData\Local\Programs\Python\Python315\Lib\site-packages\clang\native`；编译命令前置 `PATH=/c/Users/Administrator/.cargo/bin:$PATH LIBCLANG_PATH=...`。
- baseline 记录停在 1.2.5，本轮已更新到 1.2.9 当前状态并用真 Python 直跑校验算法（Git Bash shim 会被 WindowsApps stub 拦截）。

## 验证

- typecheck 绿；Node 115 + Web 232 全过；改动文件 prettier/lint 全过（全量 lint 的 1 error + 2 warnings 是 HEAD 既存无关文件）。
- Rust：`cargo build --release --workspace` 通过；`cargo test --release -p audio-engine`（125 passed/4 ignored）+ `-p automix-worker`（3 passed）；改动 Rust 文件 `cargo fmt --check` 通过。
- 独立 diff review：全量落地轮 fail→修正播放态强毁→复核 pass；追加三项轮 Status pass（非阻断项 chroma 长窗已补缓存）。
- CDP 真机（隔离 profile + 端口，每条只测一次并清理）：首屏 `rekaPreloaded=false`（640K 退出 preload）、favicon 未请求、LongTask 0、splash 437ms 消失、`player.getStatus()` 正常、P0 歌词契约无异常。
- runtime 原地替换链：asar/.node 哈希与 `dist/win-unpacked` 一致，`ProductVersion 1.2.9.0`。

## 发版回执

- 版本号单一真源 `package.json` 1.2.8 → 1.2.9，`docs/download.md` 同步。
- 发版提交：`c0dad92 perf: 全量性能修复并发版 1.2.9`（23 文件，+416/-194）。
- 推送：`origin/main` 从 `b02ef82..c0dad92`；本地 tag `v1.2.9` 已推（annotated tag 对象 `0be7356`，normal）。本次 keyring fine-grained PAT **有写权限**（与 1.2.8 时只读 token 不同）。
- GitHub Release：https://github.com/xiaoxu1642/ops-music/releases/tag/v1.2.9
- 远端资产：`Ops.Music-1.2.9-x64.zip`，138,114,973 字节（与本地 zip 一致，`unzip -t` 全 OK，digest `sha256:71a9cf0f...`）。
- 本地构建坑（本轮新增）：改 package.json 版本号会触发 corepack 的 deps status check → `pnpm install` → postinstall 里 electron 下载失败；解法是注入 `ELECTRON_MIRROR=https://npmmirror.com/mirrors/electron/` + `ELECTRON_BUILDER_BINARIES_MIRROR=...` 后 `pnpm install --prefer-offline`（.npmrc 的键不会被 @electron/get 读取）；zip 阶段 `NODE_OPTIONS=--use-system-ca` 解证书校验失败。`pnpm config set registry --location project` 会改 `.npmrc`，提交前须 `git checkout -- .npmrc` 回退。
- runtime 已替换 1.2.9.0（115 文件，asar 哈希与产物一致）；冒烟：4 进程、当日日志 ERROR 0、应用初始化 171ms、主窗口首显 450ms，随后已关闭。

## 本库关联

[[OpsMusic 00 MOC]] · [[OpsMusic 04 打包发布与验收]] · [[OpsMusic 07 整体性能审查 2026-11-19]]

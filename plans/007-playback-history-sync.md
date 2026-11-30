# 007 — 播放历史同步官方最近播放

- **Status**: IMPLEMENTED (2026-12-01)
- **Commit**: c81e271
- **Severity**: MEDIUM
- **Category**: 功能 / 数据同步

## Problem

本地播放历史只记录 OpsMusic 内播放过的歌曲，和网易云官方“最近播放”是两套数据。现有的 `user_record`（`/api/v1/play/record`）返回的是听歌排行，不是“最近播放”。

官方最近播放接口是 `record/recent/song`（NeteaseCloudMusicApi），返回 `data.list[]`，每项含 `playTime` 与 `data` 歌曲对象。可以把它合并进本地历史，让应用内看到手机/客户端播放过的歌曲。

## Approaches

- A：进入播放历史页时自动同步一次（5 分钟内不重复）+ 手动“同步官方”按钮。推荐：符合“自动同步”要求，又不在后台轮询。
- B：只提供手动同步按钮。最省请求，但用户每次要自己点。
- C：后台定时轮询。请求频繁、无明确收益，不采用。

采用 A。上报到官方历史继续沿用现有“听歌打卡”（`neteaseScrobble`），本计划不重复实现上报。

## Design

- 主进程新增 `record_recent_song` module：`/api/record/recent/song`，weapi，`limit=100`；加入 `NON_CACHEABLE` 与 `ALLOWED_APIS`。
- 渲染端 `src/apis/history/netease.ts`：把 `data.list[].data` 映射为 `Track`，`playTime` 转毫秒；缺失时间时按返回顺序生成递减时间。
- 合并规则：按 `source:id` 去重；保留 `playedAt` 更新的一条；本地记录在时间相同时优先；最多 500 条。
- 播放历史页：进入页面且已登录时自动同步（5 分钟节流）；提供“同步官方”按钮与“听歌打卡上报设置”菜单项。
- 自动同步失败静默；手动同步失败 toast；未登录不请求。

## Non-goals

- 不同步官方“声音/有声书/歌单/专辑”分类，只同步 songs。
- 不后台轮询、不覆盖本地历史。
- 不新增官方历史写接口；上报仍由听歌打卡完成。

## Verification

- 单元测试：合并去重、时间优先、上限。
- `pnpm typecheck`、`pnpm test:node`、`pnpm test:web`、`electron-vite build`。
- 登录态真机：进入播放历史，确认官方最近播放合并、无重复、本地记录不丢；关闭听歌打卡时官方上报状态明确。

## 实施记录

- 接口实际路径修正为 `/api/play-record/song/list`（`/record/recent/song` 在 weapi 下返回 404）。
- 登录态真机校验：`code=200`，`data.total=300`，`data.list[]` 每项含 `playTime` 与 `data` 歌曲对象，字段与映射一致。
- 新增 `record_recent_song` 主进程模块、渲染端映射、历史合并工具与播放历史页同步入口。
- 播放历史页进入时自动同步（5 分钟节流），手动按钮与「听歌打卡上报设置」菜单已接入。

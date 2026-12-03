# 动效改进计划

Commit 基准：`c81e271`。这些计划只做动效/性能修正，不改变产品结构。

## 推荐执行顺序

| 顺序 | 计划                             | 严重度 | 状态 | 依赖           |
| ---- | -------------------------------- | ------ | ---- | -------------- |
| 1    | `001-settings-switch-motion.md`  | HIGH   | DONE | 无             |
| 2    | `003-sidebar-collapse-motion.md` | MEDIUM | DONE | 无             |
| 3    | `002-scroll-header-collapse.md`  | HIGH   | DONE | 无             |
| 4    | `004-popover-entrance-exit.md`   | MEDIUM | DONE | 无             |
| 5    | `005-reduced-motion.md`          | MEDIUM | DONE | 001–004 已落地 |
| 6    | `006-play-pause-icon.md`         | MEDIUM | DONE | 004            |

## 设计方向

- 保留「墨极光」的稀有场景动效（极光、Hero、播放器展开、收藏 burst）。
- 高频操作（设置切换、播放/暂停、弹层、侧栏折叠）优先“快、可中断、只动 transform/opacity”。
- 不用删除全部动画来换性能；先去掉布局属性动画和级联延迟。
- 不引入新依赖；Vue + UnoCSS 现有体系内完成。

## 执行前检查

- 每个计划执行前先跑 `scripts/verify-baseline.sh`；基线不匹配时先确认是否是既有未提交噪声。
- 一个计划一次提交范围；不要把多个计划的改动混在同一轮验证里。
- 每个计划完成后跑计划内的 Mechanical 与 Feel check。

## 后续

计划落地前先做生产构建下的性能 trace 基线（启动、滚动、侧栏折叠、设置切换），用 trace 结果决定是否调整 002/003 的目标值。

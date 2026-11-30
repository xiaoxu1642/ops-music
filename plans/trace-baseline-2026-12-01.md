# 性能基线 2026-12-01

- **Commit**: c81e271
- **构建**: `out/` 生产构建（`electron .`，非 dev server）
- **环境**: Windows 11，240Hz 显示器，临时 user-data-dir
- **场景**: 打开设置 → 依次切换 general / player / other / about → 关闭 → 主内容滚动到 1200 → 回到 0；约 3 秒

## 为什么不是完整 Chrome trace

Electron 43 在 CDP `Tracing.start` 上触发 `crdtp::ProtocolTypeTraits<std::string>` 断言并崩溃。改用等价的可复现基线：CDP `Performance.getMetrics` + 页面内 `PerformanceObserver`（longtask / layout-shift）+ `requestAnimationFrame` 帧间隔。原始 JSON 在 `%TEMP%\opsmusic-perf-baseline.json`。

## 结果

| 指标                     | 数值                               |
| ------------------------ | ---------------------------------- |
| 采样帧数                 | 689                                |
| 帧间隔 p50 / p95         | 4.2ms / 4.3ms                      |
| 最大帧间隔               | 33.3ms（1 次 >16.7ms，0 次 >50ms） |
| 长任务（>50ms）          | 0 次                               |
| LayoutShift              | 0 次，CLS 0                        |
| LayoutCount 增量         | 26                                 |
| RecalcStyleCount 增量    | 236                                |
| LayoutDuration 增量      | 9.66ms                             |
| RecalcStyleDuration 增量 | 23.56ms                            |
| TaskDuration 增量        | 261.45ms                           |
| ScriptDuration 增量      | 6.45ms                             |
| JSHeapUsed               | 16.4MB                             |

## 解读与限制

- 该场景整体平滑：p95 4.3ms 接近 240Hz 帧间隔，没有 50ms 以上长任务，没有布局偏移。
- 最大 33.3ms 的一次间隔值得后续关注，但单次样本不足以归因；可能是设置弹层首次挂载或路由切换。
- 只跑了一次，不满足性能方法的 ≥5 次样本要求；这份基线用于后续计划实施后的同条件对照，不作为最终结论。
- 计划 002/003 的布局属性动画风险，在当前“设置切换 + 主内容滚动”场景没有直接体现；需要在歌手/歌单页滚动、侧栏折叠场景单独补测。

## 复测方法

1. 生产构建后以临时 profile 启动：`pnpm exec electron . --remote-debugging-port=<port> "--remote-allow-origins=*" "--user-data-dir=<temp>"`。
2. 用同一 CDP 脚本执行相同交互（4 个设置分类 + 2 次主内容滚动）。
3. 至少重复 5 次，记录 p50/p95/max、LongTask、CLS、LayoutCount、RecalcStyleCount。
4. 计划 002/003 落地后，另录歌手页/歌单页滚动与侧栏折叠场景。

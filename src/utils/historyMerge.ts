import type { Track } from "@shared/types/player";

/** 历史条目来源 */
export type HistoryOrigin = "local" | "netease";

/** 单条播放历史 */
export interface HistoryEntry {
  track: Track;
  /** 最近一次播放时间（unix ms） */
  playedAt: number;
  /** 来源；旧存档没有该字段时按本地处理 */
  origin?: HistoryOrigin;
}

/** 同源同 id 视为同一首 */
export const historyKeyOf = (track: Track): string => `${track.source}:${track.id}`;

/**
 * 合并历史并按最近播放倒序裁剪
 * @param current - 现有历史
 * @param incoming - 新历史（官方或本地）
 * @param max - 最大条数
 * @returns 合并后的历史
 */
export const mergeHistoryEntries = (
  current: HistoryEntry[],
  incoming: HistoryEntry[],
  max = 500,
): HistoryEntry[] => {
  const merged = new Map<string, HistoryEntry>();
  for (const entry of current) {
    if (entry?.track?.id) merged.set(historyKeyOf(entry.track), entry);
  }
  for (const entry of incoming) {
    if (!entry?.track?.id) continue;
    const key = historyKeyOf(entry.track);
    const previous = merged.get(key);
    if (!previous || entry.playedAt > previous.playedAt) merged.set(key, entry);
  }
  return [...merged.values()].sort((a, b) => b.playedAt - a.playedAt).slice(0, max);
};

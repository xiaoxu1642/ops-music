import { neteaseCall } from "@/apis/netease";
import type { NeteaseSong } from "@/types/netease";
import { songToTrack } from "@/utils/format/netease";
import type { HistoryEntry } from "@/utils/historyMerge";

interface RecentSongItem {
  playTime?: number;
  resourceType?: string;
  data?: NeteaseSong;
}

interface RecentSongBody {
  code?: number;
  data?: {
    list?: RecentSongItem[];
    total?: number;
  };
}

/** playTime 兼容秒/毫秒；缺失时按返回顺序生成递减时间 */
const toPlayedAt = (value: number | undefined, index: number): number => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 1e12 ? value : value * 1000;
  }
  return Date.now() - index;
};

/**
 * 拉取官方最近播放歌曲
 * @param limit - 最多条数，默认 100
 * @returns 可直接合并进本地历史的条目
 */
export const fetchOfficialRecentSongs = async (limit = 100): Promise<HistoryEntry[]> => {
  const body = await neteaseCall<RecentSongBody>("record_recent_song", {
    limit: Math.max(1, Math.min(100, limit)),
  });
  const list = body?.data?.list ?? [];
  return list.flatMap((item, index) => {
    const song = item.data;
    if (!song?.id || !song.name) return [];
    return [
      {
        track: songToTrack(song),
        playedAt: toPlayedAt(item.playTime, index),
        origin: "netease" as const,
      },
    ];
  });
};

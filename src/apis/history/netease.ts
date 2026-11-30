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

/** playTime 兼容秒/毫秒；缺失时返回 0，交给稳定排序保留接口顺序 */
const toPlayedAt = (value: number | undefined): number => {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value > 1e12 ? value : value * 1000;
  }
  return 0;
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
  if (typeof body?.code === "number" && body.code !== 200) {
    throw new Error(`官方最近播放同步失败（${body.code}）`);
  }
  const list = body?.data?.list ?? [];
  return list.flatMap((item) => {
    const song = item.data;
    if (!song?.id || !song.name) return [];
    return [
      {
        track: songToTrack(song),
        playedAt: toPlayedAt(item.playTime),
        origin: "netease" as const,
      },
    ];
  });
};

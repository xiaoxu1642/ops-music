import localforage from "localforage";
import type { Track } from "@shared/types/player";
import { historyKeyOf, mergeHistoryEntries, type HistoryEntry } from "@/utils/historyMerge";

const db = localforage.createInstance({ name: "splayer", storeName: "history" });
const HISTORY_KEY = "entries";

/** 历史条数上限，超出按时间倒序裁掉尾部 */
const MAX_HISTORY = 500;

export const useHistoryStore = defineStore("history", () => {
  /** 倒序：最近播放在前 */
  const entries = shallowRef<HistoryEntry[]>([]);
  /** 首次读盘，并发调用复用同一个 */
  let loadPromise: Promise<void> | null = null;
  let historyRevision = 0;
  let syncedRevision = -1;
  let statsSyncPromise: Promise<void> | null = null;

  /** 持久化 */
  const persist = (): void => {
    void db.setItem(HISTORY_KEY, toRaw(entries.value)).catch(() => {});
  };

  /** 把历史页记录幂等回填到播放统计；已有播放事件的曲目不会重复计数 */
  const syncStats = async (): Promise<void> => {
    if (syncedRevision === historyRevision) return;
    if (statsSyncPromise) return statsSyncPromise;
    const targetRevision = historyRevision;
    const entriesToImport = entries.value
      .filter((entry) => entry.track?.id)
      .map((entry) => ({ track: entry.track, playedAt: entry.playedAt }));
    if (entriesToImport.length === 0) {
      syncedRevision = targetRevision;
      return;
    }
    let succeeded = false;
    statsSyncPromise = window.api.stats
      .importHistory(entriesToImport)
      .then(() => {
        syncedRevision = targetRevision;
        succeeded = true;
      })
      .catch(() => {})
      .finally(() => {
        statsSyncPromise = null;
        if (succeeded && syncedRevision !== historyRevision) void syncStats();
      });
    return statsSyncPromise;
  };

  /** 启动时读一次盘，之后内存为真值源 */
  const load = (): Promise<void> => {
    if (!loadPromise) {
      loadPromise = db
        .getItem<HistoryEntry[]>(HISTORY_KEY)
        .then((cached) => {
          if (Array.isArray(cached)) {
            entries.value = cached;
            historyRevision++;
            void syncStats();
          }
        })
        .catch(() => {});
    }
    return loadPromise;
  };

  /**
   * 记录一次播放：同源同 id 去重后置顶
   * @param track 当前播放曲目
   */
  const record = async (track: Track): Promise<void> => {
    if (!track?.id) return;
    await load();
    entries.value = mergeHistoryEntries(
      entries.value,
      [{ track, playedAt: Date.now(), origin: "local" }],
      MAX_HISTORY,
    );
    historyRevision++;
    persist();
  };

  /**
   * 合并外部历史（例如官方最近播放）
   * @param incoming - 待合并条目
   */
  const merge = async (incoming: HistoryEntry[]): Promise<void> => {
    if (incoming.length === 0) return;
    await load();
    entries.value = mergeHistoryEntries(entries.value, incoming, MAX_HISTORY);
    historyRevision++;
    persist();
    void syncStats();
  };

  /**
   * 移除单条历史
   * @param track 要删除的曲目
   */
  const remove = (track: Track): void => {
    const key = historyKeyOf(track);
    const next = entries.value.filter((entry) => historyKeyOf(entry.track) !== key);
    if (next.length === entries.value.length) return;
    entries.value = next;
    historyRevision++;
    persist();
  };

  /** 清空全部历史 */
  const clear = (): void => {
    entries.value = [];
    historyRevision++;
    syncedRevision = historyRevision;
    persist();
    void window.api.stats.clearImportedHistory().catch(() => {});
  };

  /** 按时间倒序的扁平曲目列表 */
  const tracks = computed<Track[]>(() => entries.value.map((entry) => entry.track));

  return {
    entries,
    tracks,
    load,
    record,
    merge,
    syncStats,
    remove,
    clear,
  };
});

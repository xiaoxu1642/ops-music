/**
 * 播放统计采集
 */

import { getDb, isDbOpen } from "./index";
import { libraryLog } from "@main/utils/logger";
import type { Artist, Track } from "@shared/types/player";
import type {
  PlayEventInput,
  FavoriteEventInput,
  HistoryPlayInput,
  PlayHistoryOverview,
  PlayStatsSummary,
  TopTrack,
  DailyPlayStats,
  HourlyPlayStats,
  TopAlbum,
  TopArtist,
} from "@shared/types/stats";

// 历史表只保留最近 N 条：播放可回溯更久，收藏变更语义上更短期
const PLAY_HISTORY_LIMIT = 20000;
const FAVORITE_HISTORY_LIMIT = 5000;

/** 写入一条播放记录 */
export const insertPlayEvent = (event: PlayEventInput): void => {
  if (!isDbOpen()) return;
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO play_history (track_id, source, started_at, listened_ms, track_json)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      event.track.id,
      event.track.source,
      event.startedAt,
      event.listenedMs,
      JSON.stringify(event.track),
    );
    // INSERT 后单次裁剪最旧记录，避免历史无界增长拖慢统计聚合
    db.prepare(
      `DELETE FROM play_history WHERE id IN (
         SELECT id FROM play_history ORDER BY started_at DESC, id DESC LIMIT -1 OFFSET ?
       )`,
    ).run(PLAY_HISTORY_LIMIT);
  } catch (error) {
    libraryLog.error("写入播放记录失败:", error);
  }
};

/** 写入一条收藏变更记录 */
export const insertFavoriteEvent = (event: FavoriteEventInput): void => {
  if (!isDbOpen()) return;
  try {
    const db = getDb();
    db.prepare(
      `INSERT INTO favorite_history (track_id, source, action, at, track_json)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(
      event.track.id,
      event.track.source,
      event.action,
      Date.now(),
      JSON.stringify(event.track),
    );
    // INSERT 后单次裁剪最旧记录，收藏变更记录无需长期保留
    db.prepare(
      `DELETE FROM favorite_history WHERE id IN (
         SELECT id FROM favorite_history ORDER BY at DESC, id DESC LIMIT -1 OFFSET ?
       )`,
    ).run(FAVORITE_HISTORY_LIMIT);
  } catch (error) {
    libraryLog.error("写入收藏记录失败:", error);
  }
};

/**
 * 将历史页记录幂等回填到播放统计
 * 只补当前统计里不存在的曲目，已有应用内播放的曲目不重复计数
 * @param entries - 历史页条目
 * @returns 实际新增的行数
 */
export const importPlayHistory = (entries: HistoryPlayInput[]): number => {
  if (!isDbOpen() || entries.length === 0) return 0;
  try {
    const db = getDb();
    const insert = db.prepare(
      `INSERT INTO play_history (track_id, source, started_at, listened_ms, track_json)
       SELECT ?, ?, ?, 0, ?
       WHERE NOT EXISTS (
         SELECT 1 FROM play_history WHERE source = ? AND track_id = ?
       )`,
    );
    const run = db.transaction((items: HistoryPlayInput[]) => {
      let imported = 0;
      for (const entry of items) {
        if (!entry?.track?.id) continue;
        const result = insert.run(
          entry.track.id,
          entry.track.source,
          Math.max(0, entry.playedAt),
          JSON.stringify(entry.track),
          entry.track.source,
          entry.track.id,
        );
        imported += result.changes;
      }
      return imported;
    });
    return run(entries);
  } catch (error) {
    libraryLog.error("回填播放历史失败:", error);
    return 0;
  }
};

/**
 * 清除历史页回填的记录
 * 应用内真实播放事件的收听时长必大于 0，不会被此处误删
 * @returns 删除的行数
 */
export const clearImportedHistory = (): number => {
  if (!isDbOpen()) return 0;
  try {
    return getDb().prepare("DELETE FROM play_history WHERE listened_ms = 0").run().changes;
  } catch (error) {
    libraryLog.error("清除历史回填失败:", error);
    return 0;
  }
};

/** 今日 00:00 的 unix ms（本地时区） */
const dayStartMs = (now: number): number => {
  const date = new Date(now);
  return new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
};

/** 本周一 00:00 的 unix ms（本地时区） */
const weekStartMs = (now: number): number => {
  const date = new Date(now);
  const daysFromMonday = (date.getDay() + 6) % 7;
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - daysFromMonday);
  return monday.getTime();
};

/** 本地日期 key：YYYY-MM-DD */
const dayKey = (date: Date): string => {
  const pad = (value: number): string => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
};

/** 从倒序的有播放日期列表算连续天数 */
const computeStreak = (descDays: string[]): number => {
  if (descDays.length === 0) return 0;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(today.getDate() - 1);
  if (descDays[0] !== dayKey(today) && descDays[0] !== dayKey(yesterday)) return 0;
  const present = new Set(descDays);
  const cursor = new Date(today);
  // 今天还没听则从昨天起算
  if (descDays[0] !== dayKey(today)) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (present.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
};

/** 读盘失败时的兜底空统计 */
const EMPTY_SUMMARY: PlayStatsSummary = {
  todayListenedMs: 0,
  weekListenedMs: 0,
  lastWeekListenedMs: 0,
  totalListenedMs: 0,
  weekPlayCount: 0,
  totalPlayCount: 0,
  weekFavoriteAdds: 0,
  streakDays: 0,
};

const EMPTY_OVERVIEW: PlayHistoryOverview = {
  trackCount: 0,
  albumCount: 0,
  artistCount: 0,
  totalListenedMs: 0,
};

/**
 * 取播放统计汇总
 * 读盘失败时返回全 0
 */
export const getStatsSummary = (): PlayStatsSummary => {
  try {
    const db = getDb();
    const now = Date.now();
    const dayStart = dayStartMs(now);
    const weekStart = weekStartMs(now);
    const lastWeekStart = weekStart - 7 * 24 * 60 * 60 * 1000;

    /** 取单值聚合结果 */
    const scalar = (sql: string, ...params: number[]): number =>
      (db.prepare(sql).get(...params) as { value: number }).value;

    const listenedSince =
      "SELECT COALESCE(SUM(listened_ms), 0) AS value FROM play_history WHERE started_at >= ?";
    const playCountSince = "SELECT COUNT(*) AS value FROM play_history WHERE started_at >= ?";

    const dayRows = db
      .prepare(
        "SELECT DISTINCT date(started_at / 1000, 'unixepoch', 'localtime') AS day FROM play_history ORDER BY day DESC",
      )
      .all() as { day: string }[];

    return {
      todayListenedMs: scalar(listenedSince, dayStart),
      weekListenedMs: scalar(listenedSince, weekStart),
      lastWeekListenedMs: scalar(
        "SELECT COALESCE(SUM(listened_ms), 0) AS value FROM play_history WHERE started_at >= ? AND started_at < ?",
        lastWeekStart,
        weekStart,
      ),
      totalListenedMs: scalar(listenedSince, 0),
      weekPlayCount: scalar(playCountSince, weekStart),
      totalPlayCount: scalar(playCountSince, 0),
      weekFavoriteAdds: scalar(
        "SELECT COUNT(*) AS value FROM favorite_history WHERE action = 'add' AND at >= ?",
        weekStart,
      ),
      streakDays: computeStreak(dayRows.map((row) => row.day)),
    };
  } catch (error) {
    libraryLog.error("读取播放统计失败:", error);
    return EMPTY_SUMMARY;
  }
};

/**
 * 取播放历史口径的去重概览
 * 历史回填行计入曲目/专辑/歌手数量，但不计入实际收听时长
 * @returns 播放概览
 */
export const getPlayHistoryOverview = (): PlayHistoryOverview => {
  try {
    const db = getDb();
    const trackRow = db
      .prepare(
        `SELECT COUNT(*) AS count FROM (
           SELECT 1 FROM play_history GROUP BY source, track_id
         )`,
      )
      .get() as { count: number };
    const albumRow = db
      .prepare(
        `SELECT COUNT(*) AS count FROM (
           SELECT 1
           FROM play_history
           WHERE TRIM(COALESCE(json_extract(track_json, '$.album.name'), '')) != ''
           GROUP BY source,
                    COALESCE(
                      json_extract(track_json, '$.album.id'),
                      json_extract(track_json, '$.album.name')
                    )
         )`,
      )
      .get() as { count: number };
    const artistRow = db
      .prepare(
        `SELECT COUNT(*) AS count FROM (
           SELECT 1
           FROM play_history, json_each(play_history.track_json, '$.artists') artist
           WHERE TRIM(COALESCE(json_extract(artist.value, '$.name'), '')) != ''
           GROUP BY play_history.source,
                    COALESCE(
                      json_extract(artist.value, '$.id'),
                      LOWER(json_extract(artist.value, '$.name'))
                    )
         )`,
      )
      .get() as { count: number };
    const listenedRow = db
      .prepare("SELECT COALESCE(SUM(listened_ms), 0) AS value FROM play_history")
      .get() as { value: number };
    return {
      trackCount: trackRow.count,
      albumCount: albumRow.count,
      artistCount: artistRow.count,
      totalListenedMs: listenedRow.value,
    };
  } catch (error) {
    libraryLog.error("读取播放概览失败:", error);
    return EMPTY_OVERVIEW;
  }
};

/** 取最常播放的曲目（含播放次数），按次数倒序；读盘失败返回空 */
export const getTopTracks = (limit: number): TopTrack[] => {
  try {
    const rows = getDb()
      .prepare(
        `SELECT track_json, COUNT(*) AS plays
         FROM play_history
         GROUP BY source, track_id
         ORDER BY plays DESC, MAX(started_at) DESC
         LIMIT ?`,
      )
      .all(limit) as { track_json: string; plays: number }[];
    return rows.map((row) => ({
      track: JSON.parse(row.track_json) as Track,
      playCount: row.plays,
    }));
  } catch (error) {
    libraryLog.error("读取最常播放失败:", error);
    return [];
  }
};

/**
 * 取最近 N 天（含今天）的每日播放统计
 * @param days - 最近 N 天（含今天）
 * @returns 每日播放统计数组
 */
export const getPlayHistoryDaily = (days: number): DailyPlayStats[] => {
  try {
    const startMs = dayStartMs(Date.now()) - (days - 1) * 24 * 60 * 60 * 1000;
    const rows = getDb()
      .prepare(
        `SELECT date(started_at / 1000, 'unixepoch', 'localtime') AS day,
                COUNT(*) AS playCount
         FROM play_history
         WHERE started_at >= ?
         GROUP BY day
         ORDER BY day ASC`,
      )
      .all(startMs) as { day: string; playCount: number }[];
    return rows.map((row) => ({ day: row.day, playCount: row.playCount }));
  } catch (error) {
    libraryLog.error("读取每日播放统计失败:", error);
    return [];
  }
};

/**
 * 取本地时区各小时的累计播放统计
 * @returns 0-23 点的播放次数
 */
export const getPlayHistoryHourly = (): HourlyPlayStats[] => {
  try {
    const rows = getDb()
      .prepare(
        `SELECT CAST(strftime('%H', started_at / 1000, 'unixepoch', 'localtime') AS INTEGER) AS hour,
                COUNT(*) AS playCount
         FROM play_history
         GROUP BY hour
         ORDER BY hour ASC`,
      )
      .all() as HourlyPlayStats[];
    const countByHour = new Map(rows.map((row) => [row.hour, row.playCount]));
    return Array.from({ length: 24 }, (_, hour) => ({
      hour,
      playCount: countByHour.get(hour) ?? 0,
    }));
  } catch (error) {
    libraryLog.error("读取分时播放统计失败:", error);
    return [];
  }
};

/**
 * 取本地与在线来源中最常播放的专辑
 * @param limit - 取前 N 条
 * @returns 专辑播放排行
 */
export const getTopAlbums = (limit: number): TopAlbum[] => {
  try {
    const rows = getDb()
      .prepare(
        `SELECT track_json, COUNT(*) AS plays
         FROM play_history
         WHERE TRIM(COALESCE(json_extract(track_json, '$.album.name'), '')) != ''
         GROUP BY source,
                  COALESCE(
                    json_extract(track_json, '$.album.id'),
                    json_extract(track_json, '$.album.name')
                  )
         ORDER BY plays DESC, MAX(started_at) DESC
         LIMIT ?`,
      )
      .all(limit) as {
      plays: number;
      track_json: string;
    }[];
    return rows.map((row) => ({
      track: JSON.parse(row.track_json) as Track,
      playCount: row.plays,
    }));
  } catch (error) {
    libraryLog.error("读取最常播放专辑失败:", error);
    return [];
  }
};

/**
 * 取本地与在线来源中最常播放的歌手
 * @param limit - 取前 N 条
 * @returns 歌手播放排行
 */
export const getTopArtists = (limit: number): TopArtist[] => {
  try {
    const rows = getDb()
      .prepare(
        `SELECT track_json, artist.value AS artist_json, COUNT(*) AS plays
         FROM play_history, json_each(play_history.track_json, '$.artists') artist
         WHERE TRIM(COALESCE(json_extract(artist.value, '$.name'), '')) != ''
         GROUP BY play_history.source,
                  COALESCE(
                    json_extract(artist.value, '$.id'),
                    LOWER(json_extract(artist.value, '$.name'))
                  )
         ORDER BY plays DESC, MAX(started_at) DESC
         LIMIT ?`,
      )
      .all(limit) as {
      plays: number;
      track_json: string;
      artist_json: string;
    }[];
    return rows.map((row) => ({
      artist: JSON.parse(row.artist_json) as Artist,
      track: JSON.parse(row.track_json) as Track,
      playCount: row.plays,
    }));
  } catch (error) {
    libraryLog.error("读取最常播放歌手失败:", error);
    return [];
  }
};

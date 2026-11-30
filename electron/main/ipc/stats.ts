import { ipcMain } from "electron";
import {
  clearImportedHistory,
  getPlayHistoryOverview,
  importPlayHistory,
  insertPlayEvent,
  insertFavoriteEvent,
  getStatsSummary,
  getTopTracks,
  getPlayHistoryDaily,
  getPlayHistoryHourly,
  getTopAlbums,
  getTopArtists,
} from "@main/database/playStats";
import { getLibraryStats } from "@main/database";
import type { PlayEventInput, FavoriteEventInput, HistoryPlayInput } from "@shared/types/stats";
import { systemLog } from "@main/utils/logger";

/** 播放统计 IPC */
export const registerStatsIpc = (): void => {
  ipcMain.handle("stats:importHistory", (_event, entries: HistoryPlayInput[]) =>
    importPlayHistory(entries),
  );
  ipcMain.handle("stats:clearImportedHistory", () => clearImportedHistory());
  ipcMain.on("stats:recordPlay", (_event, payload: PlayEventInput) => {
    try {
      insertPlayEvent(payload);
    } catch (error) {
      systemLog.warn("记录播放统计失败:", error);
    }
  });
  ipcMain.on("stats:recordFavorite", (_event, payload: FavoriteEventInput) => {
    insertFavoriteEvent(payload);
  });
  ipcMain.handle("stats:getStatsSummary", () => getStatsSummary());
  ipcMain.handle("stats:getPlayHistoryOverview", () => getPlayHistoryOverview());
  ipcMain.handle("stats:getTopTracks", (_event, limit: number) => getTopTracks(limit));
  ipcMain.handle("stats:getLibraryStats", () => getLibraryStats());
  ipcMain.handle("stats:getPlayHistoryDaily", (_event, days: number) => getPlayHistoryDaily(days));
  ipcMain.handle("stats:getPlayHistoryHourly", () => getPlayHistoryHourly());
  ipcMain.handle("stats:getTopAlbums", (_event, limit: number) => getTopAlbums(limit));
  ipcMain.handle("stats:getTopArtists", (_event, limit: number) => getTopArtists(limit));
};

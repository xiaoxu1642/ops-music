import fs from "node:fs/promises";
import { dialog, ipcMain } from "electron";
import { store } from "@main/store";
import type { ConfigPath } from "@main/store/types";
import { systemLog } from "@main/utils/logger";
import { enable as enableMedia, disable as disableMedia } from "@main/services/media";
import {
  setNormalizationEnabled,
  setEqualizerEnabled,
  setEqualizerBands,
  setPreampGain,
  setExclusiveMode,
} from "@main/services/engine";
import {
  setTaskbarProgress,
  applyTaskbarLyricLayout,
  applyDesktopLyricLock,
  applyDesktopLyricAlwaysOnTop,
  applyDesktopLyricLayout,
} from "@main/window";
import { broadcast } from "@main/utils/broadcast";
import { isWin } from "@main/utils/config";
import { setTaskbarThumbnailEnabled } from "@main/services/thumbnail";

/**
 * 应用配置写入后的副作用
 * @param keyPath - 配置路径
 * @param value - 新值
 */
const applyConfigChange = (keyPath: string, value: unknown): void => {
  switch (keyPath) {
    case "desktopLyric.locked":
      applyDesktopLyricLock(value as boolean);
      break;
    case "desktopLyric.alwaysOnTop":
      applyDesktopLyricAlwaysOnTop(value as boolean);
      break;
    case "desktopLyric.orientation":
    case "desktopLyric.fontSize":
      applyDesktopLyricLayout(
        store.get("desktopLyric.orientation"),
        store.get("desktopLyric.fontSize"),
      );
      break;
    case "media.systemMediaControls":
      value ? enableMedia() : disableMedia();
      break;
    case "player.loudnessNormalization":
      setNormalizationEnabled(value as boolean);
      break;
    case "player.equalizer.enabled":
      setEqualizerEnabled(value as boolean);
      break;
    case "player.equalizer.bands":
      setEqualizerBands(value as number[]);
      break;
    case "player.equalizer.preamp":
      setPreampGain(value as number);
      break;
    case "player.audioOutputMode":
      // 独占模式仅 Windows 引擎支持；切模式后重建输出立即生效
      if (isWin) {
        setExclusiveMode(value === "exclusive");
      }
      break;
    case "system.taskbarProgress":
      if (!value) setTaskbarProgress(-1);
      break;
    case "system.taskbarThumbnailCover":
      setTaskbarThumbnailEnabled(value as boolean);
      break;
    case "system.neteaseDailySign.enabled":
      void import("@main/services/neteaseDailySign").then(({ setDailySignEnabled }) => {
        setDailySignEnabled(Boolean(value));
      });
      break;
    case "weather.enabled":
    case "weather.city":
      // 城市变更丢弃旧城市快照；开关变更保留旧数据，取数失败时仍可显示
      void import("@main/services/weather").then(({ invalidate }) => {
        invalidate({ refetch: true, dropSnapshot: keyPath === "weather.city" });
      });
      break;
    case "taskbarLyric.position":
    case "taskbarLyric.autoMaxWidth":
    case "taskbarLyric.autoAdjustOccupiedSpace":
    case "taskbarLyric.maxWidth":
    case "taskbarLyric.leftMargin":
    case "taskbarLyric.rightMargin":
      if (isWin) applyTaskbarLyricLayout();
      break;
  }
  // 任务栏歌词配置变更广播到所有窗口（仅 Windows）
  if (isWin && keyPath.startsWith("taskbarLyric.")) {
    broadcast("taskbarLyric:configChange", store.get("taskbarLyric"));
  }
  if (keyPath.startsWith("desktopLyric.")) {
    broadcast("desktopLyric:configChange", store.get("desktopLyric"));
  }
};

/** 重置后需要按默认值重新应用运行态副作用的配置路径（与 applyConfigChange 覆盖面一致） */
const RESET_EFFECT_PATHS: ConfigPath[] = [
  "desktopLyric.locked",
  "desktopLyric.alwaysOnTop",
  "desktopLyric.orientation",
  "desktopLyric.fontSize",
  "media.systemMediaControls",
  "player.loudnessNormalization",
  "player.equalizer.enabled",
  "player.equalizer.bands",
  "player.equalizer.preamp",
  "player.audioOutputMode",
  "system.taskbarProgress",
  "system.taskbarThumbnailCover",
  "system.neteaseDailySign.enabled",
  "weather.enabled",
  "weather.city",
  "taskbarLyric.position",
  "taskbarLyric.autoMaxWidth",
  "taskbarLyric.autoAdjustOccupiedSpace",
  "taskbarLyric.maxWidth",
  "taskbarLyric.leftMargin",
  "taskbarLyric.rightMargin",
];

/** 注册配置相关 IPC */
export const registerConfigIpc = (): void => {
  ipcMain.handle("config:get", (_event, keyPath: string) => store.get(keyPath as ConfigPath));
  ipcMain.handle("config:set", (_event, keyPath: string, value: unknown) => {
    store.set(keyPath, value);
    applyConfigChange(keyPath, value);
  });
  ipcMain.handle("config:getAll", () => store.store);
  ipcMain.handle("config:reset", () => {
    store.clear();
    // 与导入路径（replaceAll + relaunch）对齐：重置后按默认值重新应用运行态副作用，
    // 避免 SMTC/均衡器/独占模式/任务栏布局与 UI 脱节
    for (const keyPath of RESET_EFFECT_PATHS) {
      applyConfigChange(keyPath, store.get(keyPath));
    }
  });

  /** 替换整盘配置 */
  ipcMain.handle("config:replaceAll", (_event, payload: unknown) => {
    store.replaceAll(payload);
  });

  /** 备份 */
  ipcMain.handle(
    "config:exportToFile",
    async (
      _event,
      payload: unknown,
    ): Promise<{ ok: boolean; reason?: "canceled" | "writeFailed" }> => {
      const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
      const result = await dialog.showSaveDialog({
        title: "导出设置备份",
        defaultPath: `splayer-settings-${stamp}.json`,
        filters: [{ name: "JSON", extensions: ["json"] }],
      });
      if (result.canceled || !result.filePath) return { ok: false, reason: "canceled" };
      try {
        await fs.writeFile(result.filePath, JSON.stringify(payload, null, 2), "utf-8");
        systemLog.info(`[config] settings exported to ${result.filePath}`);
        return { ok: true };
      } catch (err) {
        systemLog.error("[config] exportToFile failed", err);
        return { ok: false, reason: "writeFailed" };
      }
    },
  );

  /** 恢复 */
  ipcMain.handle(
    "config:importFromFile",
    async (): Promise<
      { ok: true; data: unknown } | { ok: false; reason: "canceled" | "readFailed" | "parseFailed" }
    > => {
      const result = await dialog.showOpenDialog({
        title: "选择设置备份文件",
        filters: [{ name: "JSON", extensions: ["json"] }],
        properties: ["openFile"],
      });
      if (result.canceled || result.filePaths.length === 0) {
        return { ok: false, reason: "canceled" };
      }
      try {
        const text = await fs.readFile(result.filePaths[0], "utf-8");
        try {
          return { ok: true, data: JSON.parse(text) };
        } catch (err) {
          systemLog.error("[config] importFromFile parse failed", err);
          return { ok: false, reason: "parseFailed" };
        }
      } catch (err) {
        systemLog.error("[config] importFromFile read failed", err);
        return { ok: false, reason: "readFailed" };
      }
    },
  );
};

import { app, ipcMain, shell } from "electron";
import { systemLog } from "@main/utils/logger";
import { getMainWindow, focusMainWindow } from "@main/window";
import { fetchBytes, FETCH_BYTES_TIMEOUT_MS } from "@main/utils/fetchBytes";
import { logsDir } from "@main/utils/paths";
import { store } from "@main/store";
import { consumePendingAudioFiles } from "@main/services/externalFile";

/**
 * 注册系统相关的 IPC 事件
 */
export const registerSystemIpc = (): void => {
  ipcMain.on("ping", () => systemLog.debug("pong"));

  // 在文件管理器中显示文件
  ipcMain.handle("system:showInExplorer", (_event, filePath: string) => {
    shell.showItemInFolder(filePath);
  });

  // 打开日志目录
  ipcMain.handle("system:openLogsDir", () => shell.openPath(logsDir));

  // 渲染层取走冷启动暂存的外部音频文件
  ipcMain.handle("system:consumePendingAudioFiles", () => consumePendingAudioFiles());

  // 显示并聚焦主窗口
  ipcMain.handle("system:focusMainWindow", () => focusMainWindow());

  // 在主窗口打开设置弹窗
  ipcMain.handle("system:openSettings", (_event, category?: string, highlight?: string) => {
    focusMainWindow();
    getMainWindow()?.webContents.send("system:openSettings", { category, highlight });
  });

  // 重启应用
  ipcMain.handle("system:relaunch", () => {
    store.flushImmediate();
    app.relaunch();
    app.exit(0);
  });

  // 把封面图 URL 拉成字节回渲染层
  // 用于 canvas 取色等需要绕过跨域 tainted 的场景；限定 image/* 响应
  ipcMain.handle("system:fetchRemoteBytes", async (_event, url: string) => {
    if (typeof url !== "string" || !/^https?:\/\//i.test(url)) {
      return { success: false, error: "无效的 URL" };
    }
    const buf = await fetchBytes(url, {
      requireImage: true,
      timeoutMs: FETCH_BYTES_TIMEOUT_MS,
    });
    if (!buf) {
      systemLog.warn(`fetchRemoteBytes 拉取失败: ${url}`);
      return { success: false, error: "拉取远端图片失败" };
    }
    return { success: true, data: buf };
  });
};

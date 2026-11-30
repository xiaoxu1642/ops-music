import { app, ipcMain, shell } from "electron";
import { isIP } from "node:net";
import { systemLog } from "@main/utils/logger";
import { getMainWindow, focusMainWindow } from "@main/window";
import { fetchBytes, FETCH_BYTES_TIMEOUT_MS } from "@main/utils/fetchBytes";
import { logsDir } from "@main/utils/paths";
import { store } from "@main/store";
import { consumePendingAudioFiles } from "@main/services/externalFile";

/**
 * 封面取色通道放行的 CDN 主域名
 *
 * 取色对网易云 / B站 / 咪咕的在线封面均生效，白名单覆盖三平台实际封面域名；
 * 其余任意 host（含环回、内网、IP 字面量）一律拒绝。
 */
const COVER_CDN_HOSTS: readonly string[] = [
  "music.126.net",
  "hdslb.com",
  "musicapp.migu.cn",
  "nf.migu.cn",
];

/**
 * 校验封面代理目标是否是允许的公网 CDN host
 *
 * @param url - 渲染层传入的原始 URL
 * @returns 合法时返回解析后的 URL，否则返回 null
 */
const parseCoverUrl = (url: unknown): URL | null => {
  if (typeof url !== "string" || !/^https?:\/\//i.test(url)) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  const host = parsed.hostname.toLowerCase();
  if (isIP(host)) return null;
  if (host === "localhost" || host.endsWith(".localhost")) return null;
  if (/\.(local|internal)$/.test(host) || /^\d+$/.test(host.split(".").pop() ?? "")) return null;
  const labels = host.split(".");
  if (labels.length < 2 || labels.some((label) => !label)) return null;
  return COVER_CDN_HOSTS.some((cdn) => host === cdn || host.endsWith(`.${cdn}`)) ? parsed : null;
};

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
    const parsed = parseCoverUrl(url);
    if (!parsed) {
      return { success: false, error: "无效的 URL" };
    }
    const target = parsed.toString();
    const buf = await fetchBytes(target, {
      requireImage: true,
      timeoutMs: FETCH_BYTES_TIMEOUT_MS,
    });
    if (!buf) {
      systemLog.warn(`fetchRemoteBytes 拉取失败: ${target}`);
      return { success: false, error: "拉取远端图片失败" };
    }
    return { success: true, data: buf };
  });
};

import { BrowserWindow, screen } from "electron";
import { join } from "path";
import { is } from "@electron-toolkit/utils";
import { createWindow } from "./create";
import { store } from "@main/store";
import { broadcast } from "@main/utils/broadcast";
import { isAppQuitting } from "@main/utils/lifecycle";
import { taskbarLog } from "@main/utils/logger";
import { setTrayDesktopLyric } from "@main/services/tray";
import { startTaskbarLyricAutoClose, stopTaskbarLyricAutoClose } from "./taskbarLyricAutoClose";
import type { DesktopLyricOrientation } from "@shared/types/settings";

const MIN_LONG_SIDE = 400;
const MAX_LONG_SIDE = 10000;
const FALLBACK_SHORT_SIDE = 200;
const FALLBACK_LONG_SIDE = 800;
const HOVER_POLL_MS = 120;

interface DesktopLyricControlRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

let desktopLyricWindow: BrowserWindow | null = null;
let hoverPollTimer: NodeJS.Timeout | null = null;
let lastHovered = false;
let locked = false;
let mouseIgnored = false;
let currentOrientation: DesktopLyricOrientation = "horizontal";
let controlRects: DesktopLyricControlRect[] = [];
const cachedSize = { width: FALLBACK_LONG_SIDE, height: FALLBACK_SHORT_SIDE };

/** 保存桌面歌词窗口几何 */
const saveWindowState = (): void => {
  if (!desktopLyricWindow || desktopLyricWindow.isDestroyed()) return;
  const { x, y } = desktopLyricWindow.getBounds();
  store.set("windowStates.desktopLyric", {
    ...store.get("windowStates.desktopLyric"),
    x,
    y,
    width: cachedSize.width,
    height: cachedSize.height,
  });
};

/** 判断光标是否位于桌面歌词窗口内 */
const isCursorInsideBounds = (): boolean => {
  if (!desktopLyricWindow || desktopLyricWindow.isDestroyed()) return false;
  const cursor = screen.getCursorScreenPoint();
  const b = desktopLyricWindow.getBounds();
  return (
    cursor.x >= b.x && cursor.x < b.x + b.width && cursor.y >= b.y && cursor.y < b.y + b.height
  );
};

/** 判断光标是否位于按钮区；横排在顶部，竖排在左侧 */
const isCursorInsideControls = (): boolean => {
  if (!desktopLyricWindow || desktopLyricWindow.isDestroyed()) return false;
  const cursor = screen.getCursorScreenPoint();
  const bounds = desktopLyricWindow.getBounds();
  const localX = cursor.x - bounds.x;
  const localY = cursor.y - bounds.y;
  return controlRects.some(
    (rect) =>
      localX >= rect.x &&
      localX < rect.x + rect.width &&
      localY >= rect.y &&
      localY < rect.y + rect.height,
  );
};

/** 接收桌面歌词渲染层上报的按钮矩形 */
export const setDesktopLyricControlRects = (rects: DesktopLyricControlRect[]): void => {
  controlRects = rects.slice(0, 16).map((rect) => ({
    x: Math.max(0, Math.round(rect.x)),
    y: Math.max(0, Math.round(rect.y)),
    width: Math.max(0, Math.round(rect.width)),
    height: Math.max(0, Math.round(rect.height)),
  }));
  syncLockedMouseEvents();
};

/** 锁定态下按光标位置切换鼠标穿透，保留顶部按钮可点 */
const syncLockedMouseEvents = (): void => {
  const win = desktopLyricWindow;
  if (!win || win.isDestroyed()) return;
  const shouldIgnore = locked && !isCursorInsideControls();
  if (shouldIgnore === mouseIgnored) return;
  mouseIgnored = shouldIgnore;
  win.setIgnoreMouseEvents(shouldIgnore, { forward: true });
};

/** 启动悬停轮询，透明窗口无法可靠使用 DOM hover */
const startHoverPoll = (): void => {
  if (hoverPollTimer) return;
  lastHovered = isCursorInsideBounds();
  desktopLyricWindow?.webContents.send("desktopLyric:hoverChange", lastHovered);
  hoverPollTimer = setInterval(() => {
    if (!desktopLyricWindow || desktopLyricWindow.isDestroyed()) {
      stopHoverPoll();
      return;
    }
    const hovered = isCursorInsideBounds();
    syncLockedMouseEvents();
    if (hovered !== lastHovered) {
      lastHovered = hovered;
      desktopLyricWindow.webContents.send("desktopLyric:hoverChange", hovered);
    }
  }, HOVER_POLL_MS);
};

/** 停止悬停轮询 */
const stopHoverPoll = (): void => {
  if (hoverPollTimer) clearInterval(hoverPollTimer);
  hoverPollTimer = null;
};

/**
 * 应用锁定状态
 * @param locked - 是否锁定窗口
 */
export const applyDesktopLyricLock = (nextLocked: boolean): void => {
  const win = getDesktopLyricWindow();
  if (!win) return;
  locked = nextLocked;
  win.setMovable(!nextLocked);
  win.setResizable(!nextLocked);
  mouseIgnored = false;
  syncLockedMouseEvents();
};

/**
 * 应用窗口置顶
 * @param alwaysOnTop - 是否置顶
 */
export const applyDesktopLyricAlwaysOnTop = (alwaysOnTop: boolean): void => {
  const win = getDesktopLyricWindow();
  if (!win) return;
  win.setAlwaysOnTop(alwaysOnTop, "screen-saver");
};

/**
 * 移动窗口到指定位置
 * @param x - 目标 x
 * @param y - 目标 y
 */
export const moveDesktopLyricWindow = (x: number, y: number): void => {
  const win = getDesktopLyricWindow();
  if (!win) return;
  win.setBounds({
    x: Math.round(x),
    y: Math.round(y),
    width: cachedSize.width,
    height: cachedSize.height,
  });
};

/** 拖拽结束后保存最终位置 */
export const saveDesktopLyricState = (): void => {
  saveWindowState();
};

/**
 * 根据排列方向更新窗口锁定边尺寸
 * @param orientation - 排列方向
 * @param fixedSize - 锁定边尺寸
 */
export const applyDesktopLyricLayout = (
  orientation: DesktopLyricOrientation,
  fixedSize: number,
): void => {
  const win = getDesktopLyricWindow();
  if (!win) return;
  const size = Math.round(fixedSize);
  const { x, y } = win.getBounds();
  const display = screen.getDisplayMatching({
    x,
    y,
    width: cachedSize.width,
    height: cachedSize.height,
  });
  const workArea = display.workArea;
  const flipped = currentOrientation !== orientation;
  let nextWidth: number;
  let nextHeight: number;
  let minWidth: number;
  let maxWidth: number;
  let minHeight: number;
  let maxHeight: number;
  if (orientation === "vertical") {
    nextWidth = size;
    nextHeight = Math.min(
      Math.max(MIN_LONG_SIDE, flipped ? cachedSize.width : cachedSize.height),
      Math.max(MIN_LONG_SIDE, workArea.height),
    );
    minWidth = nextWidth;
    maxWidth = nextWidth;
    minHeight = MIN_LONG_SIDE;
    maxHeight = MAX_LONG_SIDE;
  } else {
    nextHeight = size;
    nextWidth = Math.min(
      Math.max(MIN_LONG_SIDE, flipped ? cachedSize.height : cachedSize.width),
      Math.max(MIN_LONG_SIDE, workArea.width),
    );
    minWidth = MIN_LONG_SIDE;
    maxWidth = MAX_LONG_SIDE;
    minHeight = nextHeight;
    maxHeight = nextHeight;
  }

  currentOrientation = orientation;
  cachedSize.width = nextWidth;
  cachedSize.height = nextHeight;
  win.setMinimumSize(1, 1);
  win.setMaximumSize(MAX_LONG_SIDE, MAX_LONG_SIDE);
  win.setBounds({
    x: Math.max(workArea.x, Math.min(workArea.x + workArea.width - nextWidth, x)),
    y: Math.max(workArea.y, Math.min(workArea.y + workArea.height - nextHeight, y)),
    width: nextWidth,
    height: nextHeight,
  });
  win.setMinimumSize(minWidth, minHeight);
  win.setMaximumSize(maxWidth, maxHeight);
  saveWindowState();
};

/** 创建桌面歌词窗口；已存在时仅显示 */
export const createDesktopLyricWindow = (): BrowserWindow => {
  if (desktopLyricWindow && !desktopLyricWindow.isDestroyed()) {
    desktopLyricWindow.show();
    desktopLyricWindow.focus();
    return desktopLyricWindow;
  }

  const config = store.get("desktopLyric");
  const saved = store.get("windowStates.desktopLyric");
  currentOrientation = config.orientation ?? "horizontal";
  const vertical = currentOrientation === "vertical";
  const width = vertical
    ? FALLBACK_SHORT_SIDE
    : Math.max(MIN_LONG_SIDE, saved.width || FALLBACK_LONG_SIDE);
  const height = vertical
    ? Math.max(MIN_LONG_SIDE, saved.height || FALLBACK_LONG_SIDE)
    : FALLBACK_SHORT_SIDE;
  cachedSize.width = width;
  cachedSize.height = height;

  desktopLyricWindow = createWindow({
    width,
    height,
    ...(saved.x != null && saved.y != null ? { x: saved.x, y: saved.y } : {}),
    minWidth: vertical ? width : MIN_LONG_SIDE,
    maxWidth: vertical ? width : MAX_LONG_SIDE,
    minHeight: vertical ? MIN_LONG_SIDE : height,
    maxHeight: vertical ? MAX_LONG_SIDE : height,
    title: "Ops Music - Desktop Lyric",
    frame: false,
    transparent: true,
    hasShadow: false,
    resizable: !config.locked,
    movable: !config.locked,
    minimizable: false,
    maximizable: false,
    fullscreenable: false,
    alwaysOnTop: config.alwaysOnTop,
    skipTaskbar: true,
    backgroundColor: "#00000000",
    webPreferences: {
      images: false,
      disableDialogs: true,
      zoomFactor: 1.0,
    },
  });

  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    desktopLyricWindow.loadURL(
      `${process.env["ELECTRON_RENDERER_URL"]}/windows/desktop-lyric/index.html`,
    );
  } else {
    desktopLyricWindow.loadFile(join(__dirname, "../renderer/windows/desktop-lyric/index.html"));
  }

  desktopLyricWindow.webContents.on("did-finish-load", () => {
    desktopLyricWindow?.webContents.setZoomFactor(1.0);
  });

  desktopLyricWindow.once("ready-to-show", () => {
    desktopLyricWindow?.show();
    desktopLyricWindow?.setAlwaysOnTop(config.alwaysOnTop, "screen-saver");
    locked = config.locked ?? false;
    mouseIgnored = false;
    syncLockedMouseEvents();
    startHoverPoll();
    startTaskbarLyricAutoClose({
      sessionId: "desktop-lyric",
      onAutoClose: (reason) => {
        if (reason === "paused") closeDesktopLyricWindow();
      },
      pausedOnlyInTray: false,
      watchFullscreen: false,
    });
  });

  desktopLyricWindow.on("closed", () => {
    stopHoverPoll();
    stopTaskbarLyricAutoClose("desktop-lyric");
    desktopLyricWindow = null;
    locked = false;
    mouseIgnored = false;
    setTrayDesktopLyric(false);
    broadcast("desktopLyric:visibilityChange", false);
    broadcast("desktopLyric:hoverChange", false);
    if (!isAppQuitting()) store.set("windowStates.desktopLyric.visible", false);
  });

  store.set("windowStates.desktopLyric.visible", true);
  setTrayDesktopLyric(true);
  broadcast("desktopLyric:visibilityChange", true);
  taskbarLog.info("桌面歌词窗口已创建");
  return desktopLyricWindow;
};

/** 关闭桌面歌词窗口 */
export const closeDesktopLyricWindow = (): void => {
  if (desktopLyricWindow && !desktopLyricWindow.isDestroyed()) desktopLyricWindow.close();
};

/** 切换桌面歌词窗口 */
export const toggleDesktopLyricWindow = (): boolean => {
  if (desktopLyricWindow && !desktopLyricWindow.isDestroyed()) {
    closeDesktopLyricWindow();
    return false;
  }
  createDesktopLyricWindow();
  return true;
};

/** 获取桌面歌词窗口实例 */
export const getDesktopLyricWindow = (): BrowserWindow | null => {
  if (desktopLyricWindow && !desktopLyricWindow.isDestroyed()) return desktopLyricWindow;
  return null;
};

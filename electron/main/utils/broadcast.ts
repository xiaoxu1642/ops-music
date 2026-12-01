import { app, BrowserWindow } from "electron";

/** 主窗口缺失时仍需送达的控制事件，播放需要渲染层补记账与切歌链 */
const MAIN_CONTROL_EVENT_TYPES = new Set([
  "play",
  "pause",
  "next",
  "prev",
  "playTrack",
  "toggleLike",
  "setShuffle",
  "setRepeat",
  "addToQueue",
]);

/** 等待主窗口重建期间暂存的播放控制事件 */
const pendingMainEvents: Array<{ channel: string; data?: unknown }> = [];

let restoreListener: ((event: unknown, win: BrowserWindow) => void) | null = null;

/** 当前等待 did-finish-load 的窗口，避免窗口创建后又被换掉 */
let restoreTarget: BrowserWindow | null = null;

/** 主窗口已完成首屏加载，控制事件可直接送达渲染层 */
let mainContentsReady = false;

/** 主窗口访问器，由 window 模块注册，避免 broadcast 与 window 形成静态循环依赖 */
interface MainWindowAccess {
  getMainWindow: () => BrowserWindow | null;
  focusMainWindow: () => void;
}

let mainWindowAccess: MainWindowAccess | null = null;

/** 注册主窗口访问器 */
export const configureMainWindowAccess = (access: MainWindowAccess): void => {
  mainWindowAccess = access;
};

/** 标记主窗口内容已就绪，冷启动完成后的控制事件可直接送达 */
export const markMainWindowReady = (win: BrowserWindow): void => {
  if (resolveMainWindow() === win) {
    mainContentsReady = true;
    restoreTarget = null;
    removeRestoreListener();
  }
};

/** 获取主窗口 */
const resolveMainWindow = (): BrowserWindow | null => mainWindowAccess?.getMainWindow() ?? null;

/** 解除自己安装的窗口创建监听 */
const removeRestoreListener = (): void => {
  if (restoreListener) app.removeListener("browser-window-created", restoreListener);
  restoreListener = null;
};

/** 主窗口重建后补发暂存的播放控制事件 */
const flushPendingMainEvents = (win: BrowserWindow): void => {
  if (resolveMainWindow() !== win || win.isDestroyed() || !win.webContents) return;
  mainContentsReady = true;
  while (pendingMainEvents.length) {
    const event = pendingMainEvents.shift();
    if (event) win.webContents.send(event.channel, event.data);
  }
  restoreTarget = null;
  removeRestoreListener();
};

/** 订阅一次主窗口重建，避免控制事件因空闲销毁后的窗口空窗期丢失 */
const ensureRestoreListener = (): void => {
  if (restoreListener) return;
  restoreListener = (_event, win) => {
    if (win !== resolveMainWindow()) return;
    mainContentsReady = false;
    restoreTarget = win;
    win.webContents.once("did-finish-load", () => flushPendingMainEvents(win));
  };
  app.on("browser-window-created", restoreListener);
};

/** 判断是否为必须在主窗口恢复后补发的播放控制事件 */
const isPlayerControlEvent = (channel: string, data: unknown): boolean => {
  if (channel !== "player:event") return false;
  if (!data || typeof data !== "object") return false;
  const type = (data as { type?: unknown }).type;
  return typeof type === "string" && MAIN_CONTROL_EVENT_TYPES.has(type);
};

/**
 * 向所有窗口广播事件
 * @param channel 通道名称
 * @param data 发送的数据
 * @param visibleOnly 仅发给可见窗口
 */
export const broadcast = (channel: string, data: unknown, visibleOnly = false): void => {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed()) continue;
    if (visibleOnly && !isWindowPresentable(win)) continue;
    win.webContents.send(channel, data);
  }
};

/** 窗口是否真实可见：任务栏歌词窗口嵌在任务栏里，isVisible() 恒为真，需由专用门控另行判断 */
export const isWindowPresentable = (win: BrowserWindow): boolean =>
  !win.isDestroyed() && !win.isMinimized() && win.isVisible();

/**
 * 向主窗口推送事件
 * @param channel 通道名称
 * @param data 发送的数据
 */
export const sendToMain = (channel: string, data?: unknown): void => {
  const win = resolveMainWindow();
  if (win && !win.isDestroyed() && mainContentsReady) {
    win.webContents.send(channel, data);
    return;
  }
  if (!isPlayerControlEvent(channel, data)) return;
  ensureRestoreListener();
  pendingMainEvents.push({ channel, data });
  if (!win || win.isDestroyed()) {
    mainWindowAccess?.focusMainWindow();
  }
};

/** 丢弃尚未送达的控制事件，仅用于退出等明确终止场景 */
export const clearPendingMainEvents = (): void => {
  pendingMainEvents.length = 0;
  mainContentsReady = false;
  restoreTarget = null;
  removeRestoreListener();
};

/** 测试用：重置暂存状态与监听标记 */
export const resetPendingMainEventsForTests = (): void => {
  clearPendingMainEvents();
};

/** 测试用：暴露暂存的播放控制事件 */
export const getPendingMainEventsForTests = (): ReadonlyArray<{
  channel: string;
  data?: unknown;
}> => pendingMainEvents;

/** 测试用：模拟等待中的主窗口 did-finish-load */
export const notifyRestoreTargetLoadedForTests = (win: BrowserWindow): void => {
  if (win === restoreTarget) flushPendingMainEvents(win);
};

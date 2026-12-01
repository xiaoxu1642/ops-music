import { loadNativeModule } from "@main/utils/nativeLoader";
import { taskbarLog } from "@main/utils/logger";
import * as nowPlaying from "@main/services/nowPlaying";
import { getMainWindow } from "@main/window";
import { getCurrentLifecycleMode } from "@main/window/lifecycleMode";
import type { TaskbarLyricAutoCloseReason } from "@shared/types/window";

type TaskbarLyricNative = typeof import("@splayer/taskbar-lyric");

/** 全屏应用检测轮询间隔（毫秒） */
const FULLSCREEN_POLL_MS = 2_000;
/** 暂停持续多久后自动销毁（毫秒） */
const PAUSE_AUTO_CLOSE_MS = 5 * 60 * 1000;

/** 启动自动销毁监听的选项 */
export interface TaskbarLyricAutoCloseOptions {
  /** 会话标识；不同歌词窗口必须独立 */
  sessionId: string;
  /** 命中条件时回调（由调用方负责销毁窗口与提示用户） */
  onAutoClose: (reason: TaskbarLyricAutoCloseReason) => void;
  /** 是否只在托盘态启用暂停回收；桌面歌词传 false */
  pausedOnlyInTray?: boolean;
  /** 是否检测全屏占用；桌面歌词传 false */
  watchFullscreen?: boolean;
}

let nativeModule: TaskbarLyricNative | null = null;
interface AutoCloseSession {
  fullscreenTimer: NodeJS.Timeout | null;
  pauseTimer: NodeJS.Timeout | null;
  unsubscribeNowPlaying: (() => void) | null;
  lastFullscreen: boolean;
  paused: boolean;
  onAutoClose: ((reason: TaskbarLyricAutoCloseReason) => void) | null;
  pausedOnlyInTray: boolean;
  watchFullscreen: boolean;
}

const sessions = new Map<string, AutoCloseSession>();

/** 创建或重置独立会话，避免任务栏歌词与桌面歌词互相覆盖计时器 */
const createSession = (): AutoCloseSession => ({
  fullscreenTimer: null,
  pauseTimer: null,
  unsubscribeNowPlaying: null,
  lastFullscreen: false,
  paused: false,
  onAutoClose: null,
  pausedOnlyInTray: true,
  watchFullscreen: true,
});

/** 全屏占用包含其他独占全屏程序，以及本应用自身的全屏模式 */
const isFullscreenOccupied = (): boolean => {
  const mainWindow = getMainWindow();
  if (mainWindow && !mainWindow.isDestroyed() && mainWindow.isFullScreen()) return true;
  try {
    return nativeModule?.isFullscreenAppRunning() ?? false;
  } catch {
    return false;
  }
};

/** 只有托盘态才启用暂停 5 分钟回收；前台、后台、最小化都保活 */
const shouldArmPauseTimer = (): boolean => getCurrentLifecycleMode() === "tray";

/** 清除指定会话的暂停计时 */
const clearPauseTimer = (session: AutoCloseSession): void => {
  if (session.pauseTimer) {
    clearTimeout(session.pauseTimer);
    session.pauseTimer = null;
  }
};

/** （重新）启动 5 分钟暂停计时 */
const armPauseTimer = (session: AutoCloseSession): void => {
  clearPauseTimer(session);
  session.pauseTimer = setTimeout(() => {
    session.pauseTimer = null;
    session.onAutoClose?.("paused");
  }, PAUSE_AUTO_CLOSE_MS);
};

/**
 * 开始自动销毁监听：全屏占用检测轮询 + 暂停时长计时
 * @param options - 回调配置；任务栏歌词仅在托盘态计时，桌面歌词任意态计时
 */
export const startTaskbarLyricAutoClose = (options: TaskbarLyricAutoCloseOptions): void => {
  const key = options.sessionId;
  stopTaskbarLyricAutoClose(key);
  const session = createSession();
  sessions.set(key, session);
  session.onAutoClose = options.onAutoClose;
  session.pausedOnlyInTray = options.pausedOnlyInTray ?? true;
  session.watchFullscreen = options.watchFullscreen ?? true;
  session.paused = nowPlaying.snapshot().state === "paused";

  // 全屏轮询：首帧只记状态，之后按「非全屏 → 全屏」的上升沿触发
  if (session.watchFullscreen) {
    if (!nativeModule) {
      nativeModule = loadNativeModule<TaskbarLyricNative>("taskbar-lyric.node", "taskbar-lyric");
    }
  }
  if (session.watchFullscreen && nativeModule) {
    session.lastFullscreen = isFullscreenOccupied();
    session.fullscreenTimer = setInterval(() => {
      const current = isFullscreenOccupied();
      if (current && !session.lastFullscreen) session.onAutoClose?.("fullscreen");
      session.lastFullscreen = current;
    }, FULLSCREEN_POLL_MS);
  } else if (session.watchFullscreen) {
    taskbarLog.warn("全屏检测不可用：原生模块未加载");
  }

  session.unsubscribeNowPlaying = nowPlaying.onPositionSync((data) => {
    const isPaused = data.state === "paused";
    const shouldAutoClose = isPaused && (session.pausedOnlyInTray ? shouldArmPauseTimer() : true);
    if (isPaused === session.paused && shouldAutoClose === Boolean(session.pauseTimer)) return;
    session.paused = isPaused;
    if (shouldAutoClose) {
      if (!session.pauseTimer) armPauseTimer(session);
      return;
    }
    clearPauseTimer(session);
  });
};

/** 停止自动销毁监听并清理全部计时器与订阅 */
export const stopTaskbarLyricAutoClose = (sessionId = "taskbar-lyric"): void => {
  const session = sessions.get(sessionId);
  if (!session) return;
  if (session.fullscreenTimer) {
    clearInterval(session.fullscreenTimer);
    session.fullscreenTimer = null;
  }
  clearPauseTimer(session);
  session.unsubscribeNowPlaying?.();
  sessions.delete(sessionId);
};

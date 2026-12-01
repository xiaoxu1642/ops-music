import { BrowserWindow, shell } from "electron";
import { join } from "path";
import { is } from "@electron-toolkit/utils";
import { createWindow } from "./create";
import { shouldDestroyIdleMainWindow } from "./idleDestroy";
import {
  applyLifecycleEvent,
  configureLifecycleModeHooks,
  initializeLifecycleMode,
} from "./lifecycleMode";
import { initThumbar } from "@main/services/thumbar";
import { enableTaskbarThumbnail } from "@main/services/thumbnail";
import { initTray, refreshTray } from "@main/services/tray";
import { lightSnapshot } from "@main/services/nowPlaying";
import { store } from "@main/store";
import { MAIN_PARTITION } from "@main/utils/protocol";
import { isAppQuitting } from "@main/utils/lifecycle";
import { coreLog } from "@main/utils/logger";
import { broadcast, markMainWindowReady } from "@main/utils/broadcast";
import { isWin } from "@main/utils/config";
import { CURRENT_AGREEMENT_VERSION } from "@shared/constants/agreement";

/** 判断是否应用内部导航 */
const isInternalNavigation = (url: string): boolean => {
  if (url.startsWith("file://")) return true;
  const devBase = process.env["ELECTRON_RENDERER_URL"];
  return !!devBase && url.startsWith(devBase);
};

configureLifecycleModeHooks({
  onModeChanged: (state) => {
    broadcast("lifecycle:modeChanged", state);
    refreshTray();
  },
  onExitTray: () => {
    // 恢复完整态时不自动重开任务栏歌词
  },
  onEnterTray: () => {
    // 托盘态保活：播放中继续显示，暂停满 5 分钟由自动关闭模块回收
  },
});

let mainWindow: BrowserWindow | null = null;
let desktopLyricToggleBusy = false;

/** 隐藏空闲销毁检查间隔（毫秒）：短于总上限，便于播放停止后尽快回收 */
const IDLE_DESTROY_CHECK_INTERVAL_MS = 60 * 1000;

/** 隐藏空闲销毁计时器，只在窗口处于隐藏态期间存在 */
let idleDestroyTimer: NodeJS.Timeout | null = null;

/** 取消隐藏空闲销毁计时 */
const cancelIdleDestroy = (): void => {
  if (idleDestroyTimer) clearTimeout(idleDestroyTimer);
  idleDestroyTimer = null;
};

/**
 * 主窗口隐藏后起闲置计时：按短间隔复查，满足闲置条件（隐藏且未播放）即销毁窗口回收渲染进程。
 * 播放态永不销毁——自动切歌与系统媒体按键依赖渲染进程，销毁会中断后台播放。
 * 窗口显示、关闭或销毁时由 cancelIdleDestroy 清除
 * @param win - 起计时的窗口，回调只操作它自己
 */
const armIdleDestroy = (win: BrowserWindow): void => {
  cancelIdleDestroy();
  const check = (): void => {
    idleDestroyTimer = null;
    if (shouldDestroyIdleMainWindow(!win.isVisible(), lightSnapshot().playing)) {
      coreLog.info("主窗口闲置，销毁窗口以释放常驻内存");
      win.destroy();
      return;
    }
    idleDestroyTimer = setTimeout(check, IDLE_DESTROY_CHECK_INTERVAL_MS);
  };
  idleDestroyTimer = setTimeout(check, IDLE_DESTROY_CHECK_INTERVAL_MS);
};

/**
 * 创建主窗口
 */
export const createMainWindow = (): BrowserWindow => {
  initializeLifecycleMode(store.get("windowStates.taskbarLyric.visible") === true);
  const remember = store.get("system.rememberWindowState") ?? true;
  const saved = remember ? store.get("windowStates.main") : undefined;

  const borderlessWindow = store.get("system.borderlessWindow") ?? true;

  mainWindow = createWindow({
    width: saved?.width ?? 1280,
    height: saved?.height ?? 800,
    ...(saved?.x != null && saved?.y != null ? { x: saved.x, y: saved.y } : {}),
    frame: !borderlessWindow,
    webPreferences: {
      partition: MAIN_PARTITION,
      webgl: true,
    },
  });

  // Electron 43 在混合 DPI 下会先按主屏缩放创建窗口，定位到目标屏幕后需重新应用边界
  if (isWin && saved?.x != null && saved?.y != null) {
    mainWindow.setBounds({
      width: saved.width,
      height: saved.height,
      x: saved.x,
      y: saved.y,
    });
  }

  // 恢复最大化状态
  if (remember && saved?.maximized) {
    mainWindow.maximize();
  }

  // 窗口内容就绪
  mainWindow.once("ready-to-show", () => {
    coreLog.info(`启动耗时｜主窗口首次显示 ${Math.round(process.uptime() * 1000)}ms`);
    mainWindow?.show();
    if (mainWindow) markMainWindowReady(mainWindow);
    // 显示后再接管任务栏缩略图：此时 HWND 已稳定，DWM 属性能正确设置
    if (mainWindow) enableTaskbarThumbnail(mainWindow);
  });

  // 初始化托盘
  initTray();

  // 缩略图工具栏
  mainWindow.once("show", () => {
    initThumbar(mainWindow!);
  });

  // F12 切换开发者工具：只留快捷键，不提供菜单入口
  mainWindow.webContents.on("before-input-event", (_event, input) => {
    if (input.type === "keyDown" && input.key === "F12") {
      mainWindow?.webContents.toggleDevTools();
    }
  });

  // 保存窗口状态
  const saveWindowState = (): void => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    if (!(store.get("system.rememberWindowState") ?? true)) return;
    const maximized = mainWindow.isMaximized();
    const bounds = maximized
      ? (mainWindow.getNormalBounds?.() ?? mainWindow.getBounds())
      : mainWindow.getBounds();
    store.set("windowStates.main", {
      width: bounds.width,
      height: bounds.height,
      x: bounds.x,
      y: bounds.y,
      maximized,
    });
  };

  // 防抖记录移动位置
  let saveStateTimer: NodeJS.Timeout | null = null;
  const scheduleSaveWindowState = (): void => {
    if (saveStateTimer) clearTimeout(saveStateTimer);
    saveStateTimer = setTimeout(() => {
      saveStateTimer = null;
      saveWindowState();
    }, 400);
  };

  // 系统级关闭（alt+F4 / 任务栏右键"关闭窗口"）统一隐藏到托盘；
  // 退出由渲染端自定义按钮或托盘"退出"菜单走 app.quit() 触发 isAppQuitting=true 放行
  mainWindow.on("close", (event) => {
    if (isAppQuitting()) {
      saveWindowState();
      return;
    }
    event.preventDefault();
    applyLifecycleEvent("closeToTray");
    mainWindow?.hide();
  });
  // 隐藏期间才允许闲置销毁；重新显示立即取消计时
  mainWindow.on("hide", () => armIdleDestroy(mainWindow!));
  mainWindow.on("show", cancelIdleDestroy);
  // 最小化只是窗口形态，不切生命周期，也不卸载渲染层 UI
  mainWindow.on("minimize", () => {});
  mainWindow.on("restore", () => {});
  // 最大化
  mainWindow.on("maximize", () => {
    saveWindowState();
    broadcast("window:maximizeChange", true);
  });
  // 取消最大化
  mainWindow.on("unmaximize", () => {
    saveWindowState();
    broadcast("window:maximizeChange", false);
  });
  // 持久化窗口位置与尺寸
  mainWindow.on("moved", scheduleSaveWindowState);
  mainWindow.on("resized", scheduleSaveWindowState);
  // 全屏
  mainWindow.on("enter-full-screen", () => {
    broadcast("window:fullscreenChange", true);
  });
  // 退出全屏
  mainWindow.on("leave-full-screen", () => {
    broadcast("window:fullscreenChange", false);
  });
  // 外链协议白名单；畸形 URL 直接忽略，不能中断调用方的控制流
  const openExternalSafe = (url: string): void => {
    let parsed: URL;
    try {
      parsed = new URL(url);
    } catch {
      return;
    }
    if (/^https?:$/i.test(parsed.protocol)) {
      void shell.openExternal(url);
    }
  };
  // 设置窗口打开处理程序
  mainWindow.webContents.setWindowOpenHandler((details) => {
    openExternalSafe(details.url);
    return { action: "deny" };
  });
  // 拦截外站顶层导航（如 v-html 内的外链），交系统浏览器打开，防止主窗口被导航走
  mainWindow.webContents.on("will-navigate", (event, url) => {
    if (isInternalNavigation(url)) return;
    event.preventDefault();
    openExternalSafe(url);
  });

  // 首启引导路径:未完成向导 → 向导;协议版本落后 → 仅协议更新页
  let initialHash = "";
  if (!store.get("system.onboardingCompleted")) {
    initialHash = "/onboarding";
  } else if ((store.get("system.agreedAgreementVersion") as number) < CURRENT_AGREEMENT_VERSION) {
    initialHash = "/agreement-update";
  }

  // 基于 electron-vite cli 的 HMR
  if (is.dev && process.env["ELECTRON_RENDERER_URL"]) {
    const base = process.env["ELECTRON_RENDERER_URL"];
    mainWindow.loadURL(initialHash ? `${base}#${initialHash}` : base);
  } else {
    mainWindow.loadFile(
      join(__dirname, "../renderer/index.html"),
      initialHash ? { hash: initialHash } : undefined,
    );
  }

  mainWindow.on("closed", () => {
    if (saveStateTimer) clearTimeout(saveStateTimer);
    cancelIdleDestroy();
    mainWindow = null;
    taskbarProgressMode = "none";
    taskbarProgressSentAt = 0;
  });

  return mainWindow;
};

/**
 * 获取主窗口实例，窗口不存在时返回 null
 */
export const getMainWindow = (): BrowserWindow | null => {
  if (mainWindow && !mainWindow.isDestroyed()) {
    return mainWindow;
  }
  return null;
};

/** 显示并聚焦主窗口（最小化时自动恢复，被闲置销毁后按创建流程重建） */
export const focusMainWindow = (): void => {
  const win = getMainWindow();
  if (win) {
    applyLifecycleEvent("restore");
    if (win.isMinimized()) win.restore();
    win.show();
    win.focus();
    return;
  }
  applyLifecycleEvent("restore");
  // 重建时不提前 show()：交给 ready-to-show 显示，避免空白窗口闪烁
  const created = createMainWindow();
  created.once("ready-to-show", () => created.focus());
};

/** 桌面歌词专用：主界面可见时最小化到任务栏，否则恢复/重建主界面 */
export const toggleMainWindowFromDesktopLyric = (): void => {
  if (desktopLyricToggleBusy) return;
  const win = getMainWindow();
  if (win && !win.isDestroyed() && !win.isMinimized() && win.isVisible()) {
    desktopLyricToggleBusy = true;
    win.minimize();
    setTimeout(() => {
      desktopLyricToggleBusy = false;
    }, 400);
    return;
  }
  focusMainWindow();
};

/** 最小化主窗口 */
export const minimizeMainWindow = (): void => {
  const win = getMainWindow();
  if (!win) return;
  win.minimize();
};

/** 切换最大化 */
export const toggleMaximizeMainWindow = (): void => {
  const win = getMainWindow();
  if (!win) return;
  if (win.isFullScreen()) {
    win.setFullScreen(false);
    if (!win.isMaximized()) win.maximize();
    return;
  }
  if (win.isMaximized()) win.unmaximize();
  else win.maximize();
};

/** 查询是否最大化 */
export const isMainWindowMaximized = (): boolean => !!getMainWindow()?.isMaximized();

/** 切换全屏 */
export const toggleFullscreenMainWindow = (): void => {
  const win = getMainWindow();
  if (!win) return;
  win.setFullScreen(!win.isFullScreen());
};

/** 查询是否全屏 */
export const isMainWindowFullscreen = (): boolean => !!getMainWindow()?.isFullScreen();

/** 隐藏主窗口 */
export const hideMainWindow = (): void => {
  const win = getMainWindow();
  if (!win) return;
  applyLifecycleEvent("closeToTray");
  win.hide();
};

/** 任务栏进度刷新间隔（毫秒）：系统任务栏的视觉刷新需求远低于播放位置推送率（5Hz） */
const TASKBAR_PROGRESS_MIN_INTERVAL_MS = 1000;

/** 上次下发任务栏进度的时间，0 表示尚未下发或已清除 */
let taskbarProgressSentAt = 0;

/** 上次下发的任务栏进度样式，用于识别 paused ⇄ normal 变化 */
let taskbarProgressMode: "normal" | "paused" | "none" = "none";

/** 实际下发任务栏进度并记录状态 */
const sendTaskbarProgress = (
  win: BrowserWindow,
  progress: number,
  mode: "normal" | "paused",
): void => {
  win.setProgressBar(progress, { mode });
  taskbarProgressMode = mode;
  taskbarProgressSentAt = Date.now();
};

/**
 * 更新任务栏播放进度
 * 播放位置每 200ms 推一次，逐 tick 下发会让主进程每分钟做约 300 次跨进程调用，
 * 因此按 TASKBAR_PROGRESS_MIN_INTERVAL_MS 节流；清除、样式变化和首次下发必须直通，不能被节流吞掉
 * @param progress - 进度 0~1，或 -1 清除
 * @param paused - 是否暂停状态（显示暂停样式）
 */
export const setTaskbarProgress = (progress: number, paused = false): void => {
  const win = getMainWindow();
  if (!win) return;

  if (progress < 0) {
    if (taskbarProgressMode === "none") return;
    win.setProgressBar(-1);
    taskbarProgressMode = "none";
    taskbarProgressSentAt = 0;
    return;
  }

  const mode: "normal" | "paused" = paused ? "paused" : "normal";
  const modeChanged = mode !== taskbarProgressMode;
  if (!modeChanged && Date.now() - taskbarProgressSentAt < TASKBAR_PROGRESS_MIN_INTERVAL_MS) return;
  sendTaskbarProgress(win, progress, mode);
};

import { app, BrowserWindow, screen } from "electron";
import { electronApp, is } from "@electron-toolkit/utils";
import {
  createMainWindow,
  restoreLyricWindows,
  getMainWindow,
  focusMainWindow,
  getDesktopLyricWindow,
  getTaskbarLyricWindow,
} from "@main/window";
import { registerIpcHandlers } from "@main/ipc";
import { initNeteaseDailySign } from "@main/services/neteaseDailySign";
import { shutdown as shutdownMedia } from "@main/services/media";
import { initGlobalHotkey } from "@main/services/globalHotkey";
import { initDatabase, closeDatabase } from "@main/database";
import { stopStreamProxy } from "@main/services/streamProxy";
import { init as initSongCache } from "@main/services/songCache";
import { init as initDownload } from "@main/services/downloadManager";
import { captureAudioFiles, extractAudioFiles } from "@main/services/externalFile";
import { registerCacheScheme, handleCacheProtocol } from "@main/utils/protocol";
import { initTray } from "@main/services/tray";
import { coreLog, initLogger } from "@main/utils/logger";
import { markStartupMilestone } from "@main/utils/startupMetrics";

/**
 * 配置 Chromium 启动参数以优化内存占用
 */
const configureMemoryOptimizations = (): void => {
  // CDP 自动化验证用：禁用 Windows 原生窗口遮挡计算并放开后台节流，
  // 遮挡/最小化窗口不停 rAF 与定时器，验证脚本无需把窗口置顶抢前台。
  // disable-features 同名 switch 后次调用会覆盖前次，必须合并进同一次 append。
  const cdpMode = !!process.env.OPSMUSIC_CDP;
  const disabledFeatures = ["SpareRendererForSitePerProcess"];
  if (cdpMode) disabledFeatures.push("CalculateNativeWinOcclusion");
  app.commandLine.appendSwitch("disable-features", disabledFeatures.join(","));
  if (cdpMode) {
    app.commandLine.appendSwitch("disable-backgrounding-occluded-windows");
    app.commandLine.appendSwitch("disable-background-timer-throttling");
    app.commandLine.appendSwitch("disable-renderer-backgrounding");
  }
};

/** 内存指标采样间隔 */
const MEMORY_LOG_INTERVAL_MS = 10 * 60 * 1000;
/** 启动后首次采样延迟，避开启动期波动 */
const MEMORY_LOG_FIRST_DELAY_MS = 60 * 1000;

/**
 * 记录启动阶段耗时（相对进程启动）
 * 格式与既有打点一致，便于多次冷启动取中位数定位阻塞段
 * @param stage - 阶段名
 */
const logStartupStage = (stage: string): void => {
  coreLog.info(`启动耗时｜${stage} ${Math.round(process.uptime() * 1000)}ms`);
};

/** 记录各进程内存工作集，用于量化内存表现与防劣化对比 */
const logProcessMemory = (): void => {
  // pid → 窗口名，让 Tab 进程能区分主窗口与各歌词窗口
  const windowPids = new Map<number, string>();
  const namedWindows: Array<[string, Electron.BrowserWindow | null]> = [
    ["main", getMainWindow()],
    ["desktop-lyric", getDesktopLyricWindow()],
    ["taskbar-lyric", getTaskbarLyricWindow()],
  ];
  for (const [name, win] of namedWindows) {
    if (win && !win.isDestroyed()) windowPids.set(win.webContents.getOSProcessId(), name);
  }
  const parts = app.getAppMetrics().map((metric) => {
    const mb = Math.round(metric.memory.workingSetSize / 1024);
    const detail = windowPids.get(metric.pid) ?? metric.name ?? metric.serviceName;
    const label = detail ? `${metric.type}(${detail})` : metric.type;
    return `${label} ${mb}MB`;
  });
  coreLog.info(`内存占用: ${parts.join(" | ")}`);
};

/**
 * 拦截已退役功能的系统快捷键（替代 electron-toolkit 的 watchWindowShortcuts）：
 * 界面缩放已退役，锁定 100%，拦截缩放快捷键；生产环境拦截页面重载与工具调出组合键，
 * 开发者工具统一走 F12（见 createMainWindow）
 */
const guardRetiredShortcuts = (): void => {
  app.on("browser-window-created", (_event, window) => {
    window.webContents.on("before-input-event", (event, input) => {
      if (input.type !== "keyDown") return;
      const withControl = input.control || input.meta;
      if (input.code === "Minus" && withControl) event.preventDefault();
      if (input.code === "Equal" && input.shift && withControl) event.preventDefault();
      if (!is.dev) {
        if (input.code === "KeyR" && withControl) event.preventDefault();
        if (
          input.code === "KeyI" &&
          ((input.alt && input.meta) || (input.control && input.shift))
        ) {
          event.preventDefault();
        }
      }
    });
  });
};

/**
 * 初始化应用
 */
export const initApp = (): void => {
  configureMemoryOptimizations();
  // 初始化日志
  initLogger();
  logStartupStage("日志就绪");
  // 单例锁
  const gotLock = app.requestSingleInstanceLock();
  if (!gotLock) {
    app.quit();
    return;
  }
  // 拦截已退役快捷键
  guardRetiredShortcuts();
  captureAudioFiles(extractAudioFiles(process.argv));
  // 已有实例运行时再次启动：聚焦主窗口并接收外部音频文件
  app.on("second-instance", (_event, commandLine) => {
    focusMainWindow();
    captureAudioFiles(extractAudioFiles(commandLine));
  });
  app.on("open-file", (event, filePath) => {
    event.preventDefault();
    captureAudioFiles([filePath]);
  });
  // 注册缓存协议方案
  registerCacheScheme();
  // 其他初始化
  const initPromise = app.whenReady().then(() => {
    electronApp.setAppUserModelId("com.ops.music");
    // 托盘不依赖主窗口，尽早创建以满足“可播放 + 托盘就绪”的启动上限
    initTray();
    markStartupMilestone("trayReady");
    // 注册 cache:// 协议处理
    handleCacheProtocol();
    // 注册 IPC
    registerIpcHandlers();
    logStartupStage("IPC 注册完成");
    // 初始化数据库
    initDatabase();
    logStartupStage("数据库初始化");
    // 网易云每日签到：跟随应用启动，不依赖浏览器或系统计划任务
    initNeteaseDailySign();
    // 启动歌曲缓存
    void initSongCache();
    // 启动下载服务
    void initDownload();
    // 主窗口和歌词窗口不阻塞播放里程碑，安排到当前任务结束后创建
    setTimeout(() => {
      createMainWindow();
      logStartupStage("主窗口创建");
      restoreLyricWindows();
      logStartupStage("歌词窗口恢复");
    }, 0);
    // 注册全局快捷键
    initGlobalHotkey();
    // 周期记录各进程内存
    setTimeout(logProcessMemory, MEMORY_LOG_FIRST_DELAY_MS);
    setInterval(logProcessMemory, MEMORY_LOG_INTERVAL_MS);
    // 最后一个窗口消失（含主窗口被闲置销毁）不触发退出：Electron 在没有监听者时会默认结束进程，
    // 这里用空监听保住常驻托盘，退出只由托盘菜单与渲染端的 app.quit() 发起
    app.on("window-all-closed", () => {});
    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) createMainWindow();
    });
    coreLog.info("应用初始化完成");
    logStartupStage("应用初始化完成");
    // 主界面帧率跟随显示器刷新率（Windows 下 Electron 无普通窗口限帧 API，setFrameRate 仅离屏渲染可用）
    // 这里只如实记录刷新率，便于排查"实际跑 60"的疑问
    const { displayFrequency } = screen.getPrimaryDisplay();
    coreLog.info(`显示器刷新率 ${displayFrequency}Hz，主界面按此刷新率渲染`);
  });
  initPromise.catch((error) => coreLog.error("应用初始化失败", error));
  // 退出前清理
  app.on("before-quit", () => {
    coreLog.info("应用即将退出，清理资源");
    stopStreamProxy();
    shutdownMedia();
    closeDatabase();
  });
};

import { app, ipcMain } from "electron";
import { isWin } from "@main/utils/config";
import {
  createDesktopLyricWindow,
  toggleDesktopLyricWindow,
  closeDesktopLyricWindow,
  getDesktopLyricWindow,
  applyDesktopLyricLayout,
  moveDesktopLyricWindow,
  saveDesktopLyricState,
  setDesktopLyricControlRects,
  toggleTaskbarLyricWindow,
  closeTaskbarLyricWindow,
  getTaskbarLyricWindow,
  consumeTaskbarLyricAutoCloseNotice,
  updateTaskbarLyricContentWidth,
  minimizeMainWindow,
  toggleMaximizeMainWindow,
  isMainWindowMaximized,
  toggleFullscreenMainWindow,
  isMainWindowFullscreen,
  hideMainWindow,
  toggleMainWindowFromDesktopLyric,
} from "@main/window";
import { playerControl } from "@main/services/playerControl";
import {
  applyLifecycleEvent,
  getCurrentLifecycleMode,
  getLifecycleState,
} from "@main/window/lifecycleMode";

/** 窗口管理 IPC */
export const registerWindowIpc = (): void => {
  ipcMain.handle("window:toggleDesktopLyric", () => toggleDesktopLyricWindow());
  ipcMain.handle("window:openDesktopLyric", () => {
    createDesktopLyricWindow();
  });
  ipcMain.handle("window:closeDesktopLyric", () => closeDesktopLyricWindow());
  ipcMain.handle("window:isDesktopLyricOpen", () => !!getDesktopLyricWindow());
  ipcMain.handle("desktopLyric:setLayout", (_event, orientation, fixedSize: number) => {
    applyDesktopLyricLayout(orientation, fixedSize);
  });
  ipcMain.on("desktopLyric:move", (_event, x: number, y: number) => {
    moveDesktopLyricWindow(x, y);
  });
  ipcMain.on("desktopLyric:saveState", () => saveDesktopLyricState());
  ipcMain.on(
    "desktopLyric:reportControls",
    (_event, rects: Array<{ x: number; y: number; width: number; height: number }>) => {
      setDesktopLyricControlRects(rects);
    },
  );
  ipcMain.handle("desktopLyric:toggleMainWindow", () => toggleMainWindowFromDesktopLyric());
  ipcMain.on("desktopLyric:playerAction", (_event, action: "play" | "pause" | "next" | "prev") => {
    if (action === "play") playerControl.play();
    else if (action === "pause") playerControl.pause();
    else if (action === "next") playerControl.next();
    else if (action === "prev") playerControl.prev();
  });

  // 任务栏歌词仅在 Windows 注册
  if (isWin) {
    // 切换任务栏歌词窗口
    ipcMain.handle("window:toggleTaskbarLyric", () => {
      if (
        getCurrentLifecycleMode() === "tray" ||
        getCurrentLifecycleMode() === "minimizedWithoutLyric"
      )
        return false;
      const open = toggleTaskbarLyricWindow();
      applyLifecycleEvent("taskbarLyricChanged", open);
      return open;
    });
    // 关闭任务栏歌词窗口
    ipcMain.handle("window:closeTaskbarLyric", () => {
      if (getCurrentLifecycleMode() === "tray") return;
      closeTaskbarLyricWindow();
      applyLifecycleEvent("taskbarLyricChanged", false);
    });
    // 查询任务栏歌词窗口是否打开
    ipcMain.handle("window:isTaskbarLyricOpen", () => !!getTaskbarLyricWindow());
    // 取回自动关闭提示（主窗口缺失期间暂存）
    ipcMain.handle("window:consumeTaskbarLyricAutoClose", () =>
      consumeTaskbarLyricAutoCloseNotice(),
    );
    ipcMain.on("taskbarLyric:setContentWidth", (_event, width: number) => {
      updateTaskbarLyricContentWidth(width);
    });
  } else {
    ipcMain.handle("window:toggleTaskbarLyric", () => false);
    ipcMain.handle("window:closeTaskbarLyric", () => undefined);
    ipcMain.handle("window:isTaskbarLyricOpen", () => false);
    ipcMain.handle("window:consumeTaskbarLyricAutoClose", () => null);
  }

  // 主窗口控制
  ipcMain.on("window:minimize", () => minimizeMainWindow());
  ipcMain.on("window:toggleMaximize", () => toggleMaximizeMainWindow());
  ipcMain.handle("window:isMaximized", () => isMainWindowMaximized());
  ipcMain.on("window:toggleFullscreen", () => toggleFullscreenMainWindow());
  ipcMain.handle("window:isFullscreen", () => isMainWindowFullscreen());
  ipcMain.on("window:hide", () => hideMainWindow());
  ipcMain.on("window:quit", () => app.quit());
  // 渲染端启动时读取当前生命周期，避免错过启动前广播
  ipcMain.handle("lifecycle:getState", () => getLifecycleState());
};

import { store } from "@main/store";
import { isWin } from "@main/utils/config";
import { getCurrentLifecycleMode } from "@main/window/lifecycleMode";
import { configureMainWindowAccess } from "@main/utils/broadcast";
import { createDesktopLyricWindow } from "./desktopLyric";
import { createTaskbarLyricWindow } from "./taskbarLyric";

export { createWindow } from "./create";
export {
  createMainWindow,
  getMainWindow,
  focusMainWindow,
  toggleMainWindowFromDesktopLyric,
  setTaskbarProgress,
  minimizeMainWindow,
  toggleMaximizeMainWindow,
  isMainWindowMaximized,
  toggleFullscreenMainWindow,
  isMainWindowFullscreen,
  hideMainWindow,
} from "./main";

import { getMainWindow, focusMainWindow } from "./main";

configureMainWindowAccess({
  getMainWindow,
  focusMainWindow,
});
export {
  createTaskbarLyricWindow,
  closeTaskbarLyricWindow,
  toggleTaskbarLyricWindow,
  getTaskbarLyricWindow,
  isTaskbarLyricPresented,
  applyTaskbarLyricLayout,
  updateTaskbarLyricContentWidth,
  consumeTaskbarLyricAutoCloseNotice,
} from "./taskbarLyric";
export {
  createDesktopLyricWindow,
  closeDesktopLyricWindow,
  toggleDesktopLyricWindow,
  getDesktopLyricWindow,
  applyDesktopLyricLock,
  applyDesktopLyricAlwaysOnTop,
  applyDesktopLyricLayout,
  moveDesktopLyricWindow,
  saveDesktopLyricState,
  setDesktopLyricControlRects,
} from "./desktopLyric";

/** 恢复歌词相关窗口 */
export const restoreLyricWindows = (): void => {
  if (store.get("windowStates.desktopLyric.visible")) createDesktopLyricWindow();
  if (
    isWin &&
    getCurrentLifecycleMode() !== "tray" &&
    getCurrentLifecycleMode() !== "minimizedWithoutLyric" &&
    store.get("windowStates.taskbarLyric.visible")
  ) {
    createTaskbarLyricWindow();
  }
};

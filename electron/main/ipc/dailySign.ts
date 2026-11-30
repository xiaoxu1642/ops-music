import { ipcMain } from "electron";
import { getDailySignState, runDailySignNow } from "@main/services/neteaseDailySign";

/** 注册网易云每日签到 IPC */
export const registerDailySignIpc = (): void => {
  ipcMain.handle("dailySign:getState", () => getDailySignState());
  ipcMain.handle("dailySign:runNow", () => runDailySignNow());
};

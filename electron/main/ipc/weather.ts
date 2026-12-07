import { ipcMain } from "electron";
import { weatherApi } from "@main/services/weather";
import type {
  WeatherErrorCode,
  WeatherFetchOptions,
  WeatherKeyResult,
  WeatherResult,
} from "@shared/types/weather";

/** 业务异常统一映射，IPC handler 不 reject */
const fail = (error: unknown): { ok: false; error: WeatherErrorCode } => ({
  ok: false,
  error: (error as { error?: WeatherErrorCode })?.error ?? "unknown",
});

/** 注册天气 IPC */
export const registerWeatherIpc = (): void => {
  ipcMain.handle(
    "weather:get",
    async (_event, options?: WeatherFetchOptions): Promise<WeatherResult> => {
      try {
        return await weatherApi.get(options);
      } catch (error) {
        return fail(error);
      }
    },
  );
  ipcMain.handle("weather:hasKey", async (): Promise<boolean> => {
    try {
      return await weatherApi.hasKey();
    } catch {
      return false;
    }
  });
  ipcMain.handle("weather:setKey", async (_event, key: string): Promise<WeatherKeyResult> => {
    try {
      return await weatherApi.setKey(key);
    } catch (error) {
      const result = fail(error);
      return { success: false, error: result.error };
    }
  });
  ipcMain.handle("weather:clearKey", async (): Promise<void> => {
    try {
      await weatherApi.clearKey();
    } catch {
      // 清理失败不影响渲染层
    }
  });
  ipcMain.handle("weather:testKey", async (): Promise<WeatherKeyResult> => {
    try {
      return await weatherApi.testKey();
    } catch (error) {
      const result = fail(error);
      return { success: false, error: result.error };
    }
  });
};

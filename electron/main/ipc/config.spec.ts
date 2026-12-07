import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  get: vi.fn(),
  set: vi.fn(),
  clear: vi.fn(),
  replaceAll: vi.fn(),
  broadcast: vi.fn(),
  applyTaskbarLyricLayout: vi.fn(),
  applyDesktopLyricLock: vi.fn(),
  applyDesktopLyricAlwaysOnTop: vi.fn(),
  applyDesktopLyricLayout: vi.fn(),
  setTaskbarProgress: vi.fn(),
  enableMedia: vi.fn(),
  disableMedia: vi.fn(),
  setNormalizationEnabled: vi.fn(),
  setEqualizerEnabled: vi.fn(),
  setEqualizerBands: vi.fn(),
  setPreampGain: vi.fn(),
  setExclusiveMode: vi.fn(),
  setTaskbarThumbnailEnabled: vi.fn(),
}));
vi.mock("electron", () => ({
  app: { getPath: () => "userData" },
  dialog: {},
  ipcMain: {
    handle: (name: string, handler: (...args: unknown[]) => unknown) =>
      mocks.handlers.set(name, handler),
  },
}));
vi.mock("@main/store", () => ({
  store: {
    get: mocks.get,
    set: mocks.set,
    clear: mocks.clear,
    replaceAll: mocks.replaceAll,
  },
}));
vi.mock("@main/utils/logger", () => ({
  systemLog: {},
  weatherLog: { info: vi.fn(), warn: vi.fn(), debug: vi.fn(), error: vi.fn() },
}));
vi.mock("@main/utils/config", () => ({ isWin: true }));
vi.mock("@main/utils/broadcast", () => ({ broadcast: mocks.broadcast }));
vi.mock("@main/services/media", () => ({ enable: mocks.enableMedia, disable: mocks.disableMedia }));
vi.mock("@main/services/engine", () => ({
  setNormalizationEnabled: mocks.setNormalizationEnabled,
  setEqualizerEnabled: mocks.setEqualizerEnabled,
  setEqualizerBands: mocks.setEqualizerBands,
  setPreampGain: mocks.setPreampGain,
  setExclusiveMode: mocks.setExclusiveMode,
}));
vi.mock("@main/window", () => ({
  applyTaskbarLyricLayout: mocks.applyTaskbarLyricLayout,
  applyDesktopLyricLock: mocks.applyDesktopLyricLock,
  applyDesktopLyricAlwaysOnTop: mocks.applyDesktopLyricAlwaysOnTop,
  applyDesktopLyricLayout: mocks.applyDesktopLyricLayout,
  setTaskbarProgress: mocks.setTaskbarProgress,
}));
vi.mock("@main/services/thumbnail", () => ({
  setTaskbarThumbnailEnabled: mocks.setTaskbarThumbnailEnabled,
}));

import { registerConfigIpc } from "./config";

describe("配置 IPC 入口", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.handlers.clear();
    registerConfigIpc();
  });

  it("读写配置转发到主进程 store", () => {
    mocks.handlers.get("config:set")!(null, "player.volume", 0.5);
    expect(mocks.set).toHaveBeenCalledWith("player.volume", 0.5);

    mocks.get.mockReturnValue(0.5);
    expect(mocks.handlers.get("config:get")!(null, "player.volume")).toBe(0.5);
  });

  it("重置配置写入 store 并按默认值重新应用运行态副作用", () => {
    // 模拟 store.clear() 后各路径取到默认值（默认值均为真值/非独占）
    mocks.get.mockReturnValue(true);
    mocks.handlers.get("config:reset")!();
    expect(mocks.clear).toHaveBeenCalledOnce();
    expect(mocks.enableMedia).toHaveBeenCalled();
    expect(mocks.setNormalizationEnabled).toHaveBeenCalledWith(true);
    expect(mocks.setExclusiveMode).toHaveBeenCalledWith(false);
    expect(mocks.setTaskbarThumbnailEnabled).toHaveBeenCalledWith(true);
    expect(mocks.applyTaskbarLyricLayout).toHaveBeenCalled();

    const payload = { player: { volume: 0.8 } };
    mocks.handlers.get("config:replaceAll")!(null, payload);
    expect(mocks.replaceAll).toHaveBeenCalledWith(payload);
  });

  it("任务栏歌词配置变更重算布局并广播", () => {
    const config = { position: "left" };
    mocks.get.mockReturnValue(config);
    mocks.handlers.get("config:set")!(null, "taskbarLyric.position", "left");
    expect(mocks.applyTaskbarLyricLayout).toHaveBeenCalledOnce();
    expect(mocks.broadcast).toHaveBeenCalledWith("taskbarLyric:configChange", config);
  });
});

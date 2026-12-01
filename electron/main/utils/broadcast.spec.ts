import { beforeEach, describe, expect, it, vi } from "vitest";
import type { BrowserWindow } from "electron";

const mocks = vi.hoisted(() => ({
  appListeners: new Set<(event: unknown, win: unknown) => void>(),
  mainWindow: null as BrowserWindow | null,
  focusMainWindow: vi.fn(),
}));

vi.mock("electron", () => ({
  app: {
    on: (_name: string, callback: (event: unknown, win: unknown) => void) =>
      mocks.appListeners.add(callback),
    removeListener: (_name: string, callback: (event: unknown, win: unknown) => void) =>
      mocks.appListeners.delete(callback),
  },
  BrowserWindow: { getAllWindows: () => [] },
}));
vi.mock("@main/window", () => ({
  getMainWindow: () => mocks.mainWindow,
  focusMainWindow: mocks.focusMainWindow,
}));

import {
  configureMainWindowAccess,
  getPendingMainEventsForTests,
  markMainWindowReady,
  notifyRestoreTargetLoadedForTests,
  resetPendingMainEventsForTests,
  sendToMain,
} from "./broadcast";

type MockWindow = BrowserWindow & {
  webContents: BrowserWindow["webContents"] & {
    send: ReturnType<typeof vi.fn>;
    once: ReturnType<typeof vi.fn>;
  };
};

const createWindow = () =>
  ({
    isDestroyed: vi.fn(() => false),
    webContents: { send: vi.fn(), once: vi.fn() },
  }) as unknown as MockWindow;

describe("主窗口缺失时的播放控制事件", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.appListeners.clear();
    resetPendingMainEventsForTests();
    mocks.mainWindow = null;
    configureMainWindowAccess({
      getMainWindow: () => mocks.mainWindow,
      focusMainWindow: mocks.focusMainWindow,
    });
  });

  it("暂存播放并重建主窗口，加载后补发", () => {
    sendToMain("player:event", { type: "play" });
    expect(mocks.focusMainWindow).toHaveBeenCalledOnce();
    expect(getPendingMainEventsForTests()).toEqual([
      { channel: "player:event", data: { type: "play" } },
    ]);

    const win = createWindow();
    mocks.mainWindow = win;
    for (const listener of mocks.appListeners) listener({}, win);
    const loaded = win.webContents.once.mock.calls.find(
      ([name]) => name === "did-finish-load",
    )?.[1];
    (loaded as () => void)();

    expect(win.webContents.send).toHaveBeenCalledWith("player:event", { type: "play" });
    expect(getPendingMainEventsForTests()).toEqual([]);
  });

  it("不暂存高频状态事件，也不重建窗口", () => {
    sendToMain("player:event", { type: "status", data: { state: "playing" } });
    sendToMain("player:spectrum", { bars: [] });
    expect(getPendingMainEventsForTests()).toEqual([]);
    expect(mocks.focusMainWindow).not.toHaveBeenCalled();
  });

  it("主窗口存在时直接发送，不暂存", () => {
    const win = createWindow();
    mocks.mainWindow = win;
    markMainWindowReady(win);
    sendToMain("player:event", { type: "next" });
    expect(win.webContents.send).toHaveBeenCalledWith("player:event", { type: "next" });
    expect(getPendingMainEventsForTests()).toEqual([]);
  });

  it("主窗口已创建但未加载完成时暂存，不提前发送", () => {
    const win = createWindow();
    mocks.mainWindow = win;
    sendToMain("player:event", { type: "play" });
    expect(win.webContents.send).not.toHaveBeenCalled();
    expect(getPendingMainEventsForTests()).toHaveLength(1);

    const appListener = [...mocks.appListeners][0];
    appListener({}, win);
    const loaded = win.webContents.once.mock.calls.find(
      ([name]) => name === "did-finish-load",
    )?.[1];
    (loaded as () => void)();
    expect(win.webContents.send).toHaveBeenCalledWith("player:event", { type: "play" });
    expect(getPendingMainEventsForTests()).toEqual([]);
  });

  it("测试辅助函数只补发目标窗口", () => {
    sendToMain("player:event", { type: "prev" });
    const other = createWindow();
    notifyRestoreTargetLoadedForTests(other);
    expect(getPendingMainEventsForTests()).toHaveLength(1);
  });
});

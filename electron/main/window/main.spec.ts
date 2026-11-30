import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  windowEvents: new Map<string, (...args: unknown[]) => void>(),
  webEvents: new Map<string, (...args: unknown[]) => void>(),
  openExternal: vi.fn(),
  setWindowOpenHandler: vi.fn(),
  destroy: vi.fn(),
  hide: vi.fn(),
  show: vi.fn(),
  isVisible: vi.fn(() => false),
  isDestroyed: vi.fn(() => false),
  isMinimized: vi.fn(() => false),
  isMaximized: vi.fn(() => false),
  isFullScreen: vi.fn(() => false),
  getBounds: vi.fn(() => ({ x: 0, y: 0, width: 800, height: 600 })),
  setBounds: vi.fn(),
  maximize: vi.fn(),
  loadURL: vi.fn(),
  loadFile: vi.fn(),
  focus: vi.fn(),
  toggleDevTools: vi.fn(),
  setProgressBar: vi.fn(),
  lightSnapshot: vi.fn(() => ({ playing: false })),
  fakeSetTimeout: vi.fn((_callback: () => void, _delay: number) => ({ id: "timer" })),
  fakeClearTimeout: vi.fn(),
}));

vi.mock("electron", () => ({
  BrowserWindow: class {},
  shell: { openExternal: mocks.openExternal },
}));
vi.mock("@electron-toolkit/utils", () => ({ is: { dev: false } }));
vi.mock("path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("path")>()),
  join: () => "index.html",
}));
vi.mock("./create", () => ({
  createWindow: () => ({
    events: mocks.windowEvents,
    once(name: string, callback: (...args: unknown[]) => void): void {
      this.events.set(`once:${name}`, callback);
    },
    on(name: string, callback: (...args: unknown[]) => void): void {
      this.events.set(name, callback);
    },
    webContents: {
      on: (name: string, callback: (...args: unknown[]) => void) =>
        mocks.webEvents.set(name, callback),
      setWindowOpenHandler: mocks.setWindowOpenHandler,
      toggleDevTools: mocks.toggleDevTools,
    },
    isVisible: mocks.isVisible,
    isDestroyed: mocks.isDestroyed,
    isMinimized: mocks.isMinimized,
    isMaximized: mocks.isMaximized,
    isFullScreen: mocks.isFullScreen,
    getBounds: mocks.getBounds,
    setBounds: mocks.setBounds,
    maximize: mocks.maximize,
    loadURL: mocks.loadURL,
    loadFile: mocks.loadFile,
    hide: mocks.hide,
    show: mocks.show,
    destroy: mocks.destroy,
    focus: mocks.focus,
    setProgressBar: mocks.setProgressBar,
  }),
}));
vi.mock("./lifecycleMode", () => ({
  configureLifecycleModeHooks: vi.fn(),
  initializeLifecycleMode: vi.fn(),
  applyLifecycleEvent: vi.fn(),
}));
vi.mock("@main/services/thumbar", () => ({ initThumbar: vi.fn() }));
vi.mock("@main/services/thumbnail", () => ({ enableTaskbarThumbnail: vi.fn() }));
vi.mock("@main/services/tray", () => ({ initTray: vi.fn(), refreshTray: vi.fn() }));
vi.mock("@main/services/nowPlaying", () => ({ lightSnapshot: mocks.lightSnapshot }));
vi.mock("@main/store", () => ({ store: { get: () => false, set: vi.fn() } }));
vi.mock("@main/utils/protocol", () => ({ MAIN_PARTITION: "main" }));
vi.mock("@main/utils/lifecycle", () => ({ isAppQuitting: () => false }));
vi.mock("@main/utils/logger", () => ({ coreLog: { info: vi.fn(), error: vi.fn() } }));
vi.mock("@main/utils/broadcast", () => ({ broadcast: vi.fn() }));
vi.mock("@main/utils/config", () => ({ isWin: false }));
vi.mock("@shared/constants/agreement", () => ({ CURRENT_AGREEMENT_VERSION: 1 }));

import { createMainWindow, setTaskbarProgress } from "./main";

/** 触发已注册的窗口事件 */
const fireWindow = (name: string, ...args: unknown[]): void =>
  mocks.windowEvents.get(name)?.(...args);

const fireWeb = (name: string, ...args: unknown[]): void => mocks.webEvents.get(name)?.(...args);

describe("主窗口隐藏闲置销毁接线", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.windowEvents.clear();
    mocks.webEvents.clear();
    mocks.isVisible.mockReturnValue(false);
    mocks.lightSnapshot.mockReturnValue({ playing: false });
    vi.stubGlobal("setTimeout", mocks.fakeSetTimeout);
    vi.stubGlobal("clearTimeout", mocks.fakeClearTimeout);
    createMainWindow();
  });

  it("托盘态隐藏后仍武装计时器，到期在隐藏且未播放时销毁窗口", () => {
    fireWindow("hide");
    expect(mocks.fakeSetTimeout).toHaveBeenCalledTimes(1);

    const check = mocks.fakeSetTimeout.mock.calls[0]![0] as () => void;
    check();
    expect(mocks.destroy).toHaveBeenCalledOnce();
  });

  it("重新显示后取消计时器", () => {
    fireWindow("hide");
    expect(mocks.fakeSetTimeout).toHaveBeenCalledTimes(1);
    fireWindow("show");
    expect(mocks.fakeClearTimeout).toHaveBeenCalledWith({ id: "timer" });
  });

  it("播放中或窗口可见时重新计时而不销毁", () => {
    mocks.lightSnapshot.mockReturnValue({ playing: true });
    fireWindow("hide");
    (mocks.fakeSetTimeout.mock.calls[0]![0] as () => void)();
    expect(mocks.destroy).not.toHaveBeenCalled();
    expect(mocks.fakeSetTimeout).toHaveBeenCalledTimes(2);

    mocks.lightSnapshot.mockReturnValue({ playing: false });
    mocks.isVisible.mockReturnValue(true);
    (mocks.fakeSetTimeout.mock.calls[1]![0] as () => void)();
    expect(mocks.destroy).not.toHaveBeenCalled();
    expect(mocks.fakeSetTimeout).toHaveBeenCalledTimes(3);
  });
});

describe("主窗口重建后的任务栏进度节流状态", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.windowEvents.clear();
    mocks.webEvents.clear();
    vi.stubGlobal("setTimeout", mocks.fakeSetTimeout);
    vi.stubGlobal("clearTimeout", mocks.fakeClearTimeout);
  });

  it("销毁重建后首帧进度不被旧节流窗口吞掉", () => {
    vi.spyOn(Date, "now").mockReturnValue(1000);
    createMainWindow();
    setTaskbarProgress(0.5);
    expect(mocks.setProgressBar).toHaveBeenCalledTimes(1);

    fireWindow("closed");
    createMainWindow();
    setTaskbarProgress(0.5);
    expect(mocks.setProgressBar).toHaveBeenCalledTimes(2);
  });
});

describe("主窗口外链处理", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.windowEvents.clear();
    mocks.webEvents.clear();
    vi.stubGlobal("setTimeout", mocks.fakeSetTimeout);
    vi.stubGlobal("clearTimeout", mocks.fakeClearTimeout);
    createMainWindow();
  });

  it.each(["%%%", "http://[", "not a url"])("畸形 URL %s 不抛异常，不打开外链", (url) => {
    expect(() => fireWeb("will-navigate", { preventDefault: vi.fn() }, url)).not.toThrow();
    expect(mocks.openExternal).not.toHaveBeenCalled();

    const openHandler = mocks.setWindowOpenHandler.mock.calls[0]![0] as (details: {
      url: string;
    }) => { action: string };
    expect(openHandler({ url })).toEqual({ action: "deny" });
    expect(mocks.openExternal).not.toHaveBeenCalled();
  });

  it("正常 http(s) 外链仍交系统浏览器打开，setWindowOpenHandler 返回 deny", () => {
    const preventDefault = vi.fn();
    fireWeb("will-navigate", { preventDefault }, "https://example.com/song");
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(mocks.openExternal).toHaveBeenCalledWith("https://example.com/song");

    const openHandler = mocks.setWindowOpenHandler.mock.calls[0]![0] as (details: {
      url: string;
    }) => { action: string };
    expect(openHandler({ url: "http://example.com" })).toEqual({ action: "deny" });
    expect(mocks.openExternal).toHaveBeenCalledTimes(2);
  });
});

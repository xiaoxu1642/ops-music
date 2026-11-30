import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

const CALLBACK_KEY = "layoutCallback";

const mocks = vi.hoisted(() => ({
  setShape: vi.fn(),
  once: vi.fn(),
  on: vi.fn(),
  show: vi.fn(),
  showInactive: vi.fn(),
  isVisible: vi.fn(() => true),
  isMinimized: vi.fn(() => false),
  isDestroyed: vi.fn(() => false),
  getBounds: vi.fn(() => ({ x: 0, y: 0, width: 400, height: 40 })),
  getNativeWindowHandle: vi.fn(() => Buffer.alloc(8)),
  webContents: { send: vi.fn() },
  storeGet: vi.fn((key: string) => {
    const values: Record<string, unknown> = {
      "taskbarLyric.position": "left",
      "taskbarLyric.autoMaxWidth": true,
      "taskbarLyric.autoAdjustOccupiedSpace": true,
      "taskbarLyric.maxWidth": 400,
      "taskbarLyric.leftMargin": 0,
      "taskbarLyric.rightMargin": 0,
      "windowStates.taskbarLyric.visible": true,
    };
    return values[key];
  }),
}));

vi.mock("electron", () => ({
  BrowserWindow: class {},
  screen: {
    getCursorScreenPoint: () => ({ x: 0, y: 0 }),
    getPrimaryDisplay: () => ({ scaleFactor: 1 }),
  },
}));
vi.mock("@electron-toolkit/utils", () => ({ is: { dev: false } }));
vi.mock("path", async (importOriginal) => ({
  ...(await importOriginal<typeof import("path")>()),
  join: () => "index.html",
}));
vi.mock("./create", () => ({
  createWindow: () => ({
    once: mocks.once,
    on: mocks.on,
    show: mocks.show,
    showInactive: mocks.showInactive,
    isVisible: mocks.isVisible,
    isMinimized: mocks.isMinimized,
    isDestroyed: mocks.isDestroyed,
    getBounds: mocks.getBounds,
    getNativeWindowHandle: mocks.getNativeWindowHandle,
    setShape: mocks.setShape,
    setBounds: vi.fn(),
    loadURL: vi.fn(),
    loadFile: vi.fn(),
    webContents: mocks.webContents,
  }),
}));
vi.mock("./main", () => ({ getMainWindow: () => null }));
vi.mock("@main/utils/nativeLoader", () => ({
  loadNativeModule: () => ({
    TaskbarService: class {
      constructor(callback: (layout: unknown) => void) {
        (globalThis as Record<string, unknown>)[CALLBACK_KEY] = callback;
      }
      update = vi.fn();
      reinit = vi.fn();
      stop = vi.fn();
    },
  }),
}));
vi.mock("@main/utils/broadcast", () => ({ broadcast: vi.fn() }));
vi.mock("@main/services/tray", () => ({ setTrayTaskbarLyric: vi.fn() }));
vi.mock("@main/store", () => ({ store: { get: mocks.storeGet, set: vi.fn() } }));
vi.mock("@main/utils/lifecycle", () => ({ isAppQuitting: () => false }));
vi.mock("@main/window/lifecycleMode", () => ({
  applyLifecycleEvent: vi.fn(),
  getCurrentLifecycleMode: vi.fn(() => "full"),
}));
vi.mock("@main/utils/logger", () => ({
  taskbarLog: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));
vi.mock("./taskbarLyricAutoClose", () => ({
  startTaskbarLyricAutoClose: vi.fn(),
  stopTaskbarLyricAutoClose: vi.fn(),
}));

const originalPlatform = Object.getOwnPropertyDescriptor(process, "platform");
Object.defineProperty(process, "platform", { value: "win32" });

const { createTaskbarLyricWindow, updateTaskbarLyricContentWidth } = await import("./taskbarLyric");

describe("任务栏歌词内容裁切账本", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.storeGet.mockImplementation((key: string) => {
      const values: Record<string, unknown> = {
        "taskbarLyric.position": "left",
        "taskbarLyric.autoMaxWidth": true,
        "taskbarLyric.autoAdjustOccupiedSpace": true,
        "taskbarLyric.maxWidth": 400,
        "taskbarLyric.leftMargin": 0,
        "taskbarLyric.rightMargin": 0,
        "windowStates.taskbarLyric.visible": true,
      };
      return values[key];
    });
    createTaskbarLyricWindow();
    const applyLayout = (globalThis as Record<string, unknown>)[CALLBACK_KEY] as (
      layout: unknown,
    ) => void;
    applyLayout({
      space: {
        left: { x: 0, y: 0, width: 400, height: 40 },
        right: { x: 0, y: 0, width: 0, height: 0 },
      },
      extra: { isCentered: false, systemType: 0, isLight: false },
    });
    mocks.setShape.mockClear();
  });

  it("收缩→展开→同宽再收缩会第三次调用 setShape", () => {
    updateTaskbarLyricContentWidth(300);
    expect(mocks.setShape).toHaveBeenCalledTimes(1);
    expect(mocks.setShape).toHaveBeenLastCalledWith([{ x: 0, y: 0, width: 300, height: 40 }]);

    updateTaskbarLyricContentWidth(400);
    expect(mocks.setShape).toHaveBeenCalledTimes(2);
    expect(mocks.setShape).toHaveBeenLastCalledWith([]);

    updateTaskbarLyricContentWidth(300);
    expect(mocks.setShape).toHaveBeenCalledTimes(3);
    expect(mocks.setShape).toHaveBeenLastCalledWith([{ x: 0, y: 0, width: 300, height: 40 }]);
  });
});

afterAll(() => {
  if (originalPlatform) Object.defineProperty(process, "platform", originalPlatform);
});

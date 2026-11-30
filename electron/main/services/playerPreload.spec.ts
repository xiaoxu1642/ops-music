import { beforeEach, describe, expect, it, vi } from "vitest";
import { flushPromises } from "@vue/test-utils";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  nativeLoader: vi.fn(),
  prepare: vi.fn(),
  cancel: vi.fn(),
  analyze: vi.fn(),
}));
vi.mock("@main/utils/logger", () => ({
  playerLog: { info: vi.fn(), warn: vi.fn() },
}));
vi.mock("@main/services/engine", () => ({
  onPlayerReset: vi.fn(),
  getPlayer: () => ({
    prepareNext: mocks.prepare,
    cancelPrepared: mocks.cancel,
    analyzeTail: mocks.analyze,
  }),
}));
vi.mock("@main/services/songCache", () => ({
  pinPreload: vi.fn(),
  cancelPreload: vi.fn(),
  invalidate: vi.fn(),
}));
describe("后台曲尾交接通知", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    mocks.prepare.mockResolvedValue(true);
    mocks.analyze.mockResolvedValue(25.25);
  });

  it.each([
    ["conservative", 1, 5500, false],
    ["conservative", 1, 4500, true],
    ["standard", 1, 8500, false],
    ["eager", 1, 8500, true],
    ["eager", 2, 17000, true],
    ["eager", 0.5, 4500, true],
  ] as const)("%s 档以 %sx 的墙钟时间通知交接", async (preference, speed, remaining, expected) => {
    const service = await import("./playerPreload");
    await service.prepareNextTrack("next", "next.wav", 0, preference);
    expect(service.takeTransitionReady(remaining, speed)).toBe(expected ? "next" : null);
  });

  it("以有效结尾通知交接，同一首只分析一次", async () => {
    const service = await import("./playerPreload");
    service.setCurrentTransitionRange(0, 40000);
    await service.prepareNextTrack("next", "next.wav", 0, "standard");
    await flushPromises();
    expect(mocks.analyze).toHaveBeenCalledWith(0, 40);
    expect(service.getTransitionEndMs(40000)).toBe(25250);
    expect(service.takeTransitionReady(service.getTransitionEndMs(40000) - 20000)).toBe("next");
    await service.prepareNextTrack("another", "another.wav", 0, "standard");
    expect(mocks.analyze).toHaveBeenCalledTimes(1);
    expect(service.getTransitionEndMs(40000, 30000)).toBe(31500);
    expect(service.getTransitionEndMs(40000, 30000, 2)).toBe(33000);
    expect(service.getTransitionEndMs(40000, 30000, 0.5)).toBe(31500);
  });

  it("切歌后丢弃尚未完成的尾部判定", async () => {
    let finish!: (end: number) => void;
    mocks.analyze.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const service = await import("./playerPreload");
    service.setCurrentTransitionRange(0, 40000);
    await service.prepareNextTrack("next", "next.wav", 0, "standard");
    service.setCurrentTransitionRange(50000, 90000);
    finish(25.25);
    await flushPromises();
    expect(service.getTransitionEndMs(90000)).toBe(90000);
  });

  it("取消预载后，迟到的尾部判定必须被丢弃", async () => {
    let finish!: (end: number) => void;
    mocks.analyze.mockImplementation(
      () =>
        new Promise<number>((resolve) => {
          finish = resolve;
        }),
    );
    const service = await import("./playerPreload");
    service.setCurrentTransitionRange(0, 40000);
    await service.prepareNextTrack("next", "next.wav", 0, "standard");
    service.cancelPreparedTrack("next");
    finish(25.25);
    await flushPromises();
    expect(service.getTransitionEndMs(40000)).toBe(40000);
  });

  it("未启用交叉或分析失败时使用原始结尾", async () => {
    const service = await import("./playerPreload");
    service.setCurrentTransitionRange(0, 40000);
    await service.prepareNextTrack("next", "next.wav");
    expect(mocks.analyze).not.toHaveBeenCalled();
    mocks.analyze.mockRejectedValue(new Error("decode failed"));
    await service.prepareNextTrack("another", "another.wav", 0, "standard");
    await flushPromises();
    expect(service.getTransitionEndMs(40000)).toBe(40000);
  });

  it("关闭歌曲缓存也允许本地文件进入备用槽位", async () => {
    const service = await import("./playerPreload");
    expect(await service.prepareNextTrack("local", "C:/music/album.flac", 120000)).toBe(true);
    expect(mocks.prepare).toHaveBeenCalledWith("local", "C:/music/album.flac", 120);
    expect(service.takeTransitionReady(5000)).toBe("local");
  });

  it("就绪槽位在曲尾只通知一次，回退进度后可再次通知", async () => {
    const service = await import("./playerPreload");
    await service.prepareNextTrack("next", "next.wav");
    expect(service.takeTransitionReady(8000)).toBeNull();
    expect(service.takeTransitionReady(5900)).toBe("next");
    expect(service.takeTransitionReady(5700)).toBeNull();
    expect(service.takeTransitionReady(5600)).toBeNull();
    service.takeTransitionReady(9000);
    expect(service.takeTransitionReady(4000)).toBe("next");
    service.cancelPreparedTrack();
    expect(service.takeTransitionReady(3000)).toBeNull();
  });

  it("预载晚于曲尾到达时仍会通知，新槽位不受旧通知影响", async () => {
    const service = await import("./playerPreload");
    expect(service.takeTransitionReady(5500)).toBeNull();
    await service.prepareNextTrack("first", "first.wav");
    expect(service.takeTransitionReady(5000)).toBe("first");
    await service.prepareNextTrack("second", "second.wav");
    expect(service.takeTransitionReady(4500)).toBe("second");
    expect(service.takeTransitionReady(900)).toBeNull();
  });

  it("普通交叉过渡预载不读取全屏态，也不补充分析上下文", async () => {
    const { handlers, nativeLoader } = mocks;
    nativeLoader.mockClear();
    vi.resetModules();
    vi.doMock("electron", () => ({
      ipcMain: {
        handle: (name: string, callback: (...args: unknown[]) => unknown) =>
          handlers.set(name, callback),
        on: vi.fn(),
      },
      powerMonitor: { on: vi.fn() },
      app: { on: vi.fn(), isPackaged: false },
    }));
    vi.doMock("@main/services/engine", () => ({
      getPlayer: () => ({ getPosition: () => 5, getDuration: () => 10, getSpeed: () => 1 }),
      resetPlayer: vi.fn(),
      onPlayerCreated: vi.fn(),
      onPlayerReset: vi.fn(),
    }));
    vi.doMock("@main/services/playerPreload", () => ({
      prepareNextTrack: mocks.prepare,
      cancelPreparedTrack: vi.fn(),
      takeTransitionReady: vi.fn(),
      setCurrentTransitionRange: vi.fn(),
      getTransitionEndMs: (end: number) => end,
    }));
    vi.doMock("@main/utils/logger", () => ({
      playerLog: { info: vi.fn(), debug: vi.fn(), error: vi.fn(), warn: vi.fn() },
      coreLog: { debug: vi.fn(), error: vi.fn() },
      mediaLog: vi.fn(),
      nativeLog: { debug: vi.fn(), error: vi.fn() },
    }));
    vi.doMock("@main/utils/nativeLoader", () => ({ loadNativeModule: nativeLoader }));
    vi.doMock("@main/utils/metadata", () => ({
      parseArtists: () => [],
      parseAlbum: () => undefined,
      formatArtists: () => "",
      artistNames: () => [],
    }));
    vi.doMock("@main/services/media", () => ({
      setMetadata: vi.fn(),
      setPlayState: vi.fn(),
      setTimeline: vi.fn(),
      onEvent: vi.fn(),
    }));
    vi.doMock("@main/services/nowPlaying", () => ({ prepareTransition: vi.fn() }));
    vi.doMock("@main/services/device", () => ({
      cancelPendingReinit: vi.fn(),
      startDeviceMonitoring: vi.fn(),
      stopDeviceMonitoring: vi.fn(),
    }));
    vi.doMock("@main/utils/broadcast", () => ({ sendToMain: vi.fn() }));
    vi.doMock("@main/utils/encoding", () => ({}));
    vi.doMock("@main/utils/protocol", () => ({ toCacheUrl: vi.fn() }));
    vi.doMock("@main/utils/config", () => ({
      appName: "SPlayer",
      getSongCacheDir: () => "cache",
    }));
    vi.doMock("@main/utils/fetchBytes", () => ({}));
    vi.doMock("@main/utils/powerBlocker", () => ({}));
    vi.doMock("@main/services/neteaseScrobble", () => ({ onTrackLoaded: vi.fn() }));
    vi.doMock("@main/services/songCache", () => ({}));
    vi.doMock("@main/services/thumbar", () => ({ getThumbar: () => null }));
    vi.doMock("@main/services/tray", () => ({
      setTraySongName: vi.fn(),
      setTrayPlayState: vi.fn(),
    }));
    vi.doMock("@main/services/thumbnail", () => ({ setTaskbarThumbnailCover: vi.fn() }));
    vi.doMock("@main/window", () => ({ getMainWindow: () => null }));
    vi.doMock("@main/store", () => ({ store: { get: () => false } }));
    vi.doMock("@splayer/audio-engine", () => ({ JsPlayerEvent: class {} }));
    const { registerPlayerIpc } = await import("@main/ipc/player");
    registerPlayerIpc();
    mocks.prepare.mockResolvedValue(true);
    const handler = handlers.get("player:prepareNext")!;
    await handler(null, "next", "next.wav", 0, "standard");
    expect(nativeLoader).not.toHaveBeenCalled();
    expect(mocks.prepare).toHaveBeenCalledWith("next", "next.wav", 0, "standard");
  });
});

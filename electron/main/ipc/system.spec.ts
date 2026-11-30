import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  handlers: new Map<string, (...args: unknown[]) => unknown>(),
  fetchBytes: vi.fn(),
}));

vi.mock("electron", () => ({
  app: {},
  ipcMain: {
    on: vi.fn(),
    handle: (name: string, handler: (...args: unknown[]) => unknown) =>
      mocks.handlers.set(name, handler),
  },
  shell: { showItemInFolder: vi.fn(), openPath: vi.fn() },
}));
vi.mock("@main/utils/logger", () => ({ systemLog: { warn: vi.fn() } }));
vi.mock("@main/window", () => ({ getMainWindow: vi.fn(), focusMainWindow: vi.fn() }));
vi.mock("@main/utils/paths", () => ({ logsDir: "logs" }));
vi.mock("@main/store", () => ({ store: { flushImmediate: vi.fn() } }));
vi.mock("@main/services/externalFile", () => ({ consumePendingAudioFiles: vi.fn() }));
vi.mock("@main/utils/fetchBytes", () => ({
  fetchBytes: mocks.fetchBytes,
  FETCH_BYTES_TIMEOUT_MS: 15_000,
  FETCH_BYTES_MAX_BYTES: 5 * 1024 * 1024,
}));

import { registerSystemIpc } from "./system";
import { FETCH_BYTES_MAX_BYTES, FETCH_BYTES_TIMEOUT_MS } from "@main/utils/fetchBytes";

/** 取已注册的 fetchRemoteBytes handler */
const handler = () => mocks.handlers.get("system:fetchRemoteBytes")!;

describe("system:fetchRemoteBytes 响应约束", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.handlers.clear();
    registerSystemIpc();
  });

  it("拒绝非 http(s) 与畸形 URL，不调用 fetchBytes", async () => {
    await expect(handler()(null, "file:///etc/passwd")).resolves.toEqual({
      success: false,
      error: "无效的 URL",
    });
    await expect(handler()(null, "not a url")).resolves.toEqual({
      success: false,
      error: "无效的 URL",
    });
    expect(mocks.fetchBytes).not.toHaveBeenCalled();
  });

  it("透传合法 URL 并沿用 fetchBytes 的超时与大小上限", async () => {
    mocks.fetchBytes.mockResolvedValue(Buffer.from([1, 2, 3]));
    for (const url of [
      "https://p1.music.126.net/abc.jpg?param=300y300",
      "https://i0.hdslb.com/bfs/archive/cover.jpg",
      "https://c.musicapp.migu.cn/cover.jpg",
    ]) {
      await expect(handler()(null, url)).resolves.toEqual({
        success: true,
        data: Buffer.from([1, 2, 3]),
      });
    }
    expect(mocks.fetchBytes).toHaveBeenCalledTimes(3);
    expect(mocks.fetchBytes).toHaveBeenCalledWith(
      "https://p1.music.126.net/abc.jpg?param=300y300",
      {
        requireImage: true,
        timeoutMs: FETCH_BYTES_TIMEOUT_MS,
      },
    );
    expect(FETCH_BYTES_TIMEOUT_MS).toBe(15_000);
    expect(FETCH_BYTES_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it("fetchBytes 拒绝的响应返回失败（非图片、超限）", async () => {
    mocks.fetchBytes.mockResolvedValue(null);
    for (const url of ["https://p1.music.126.net/api.json", "https://p1.music.126.net/huge.jpg"]) {
      await expect(handler()(null, url)).resolves.toEqual({
        success: false,
        error: "拉取远端图片失败",
      });
    }
    expect(mocks.fetchBytes).toHaveBeenCalledTimes(2);
  });

  it("拒绝环回地址与非白名单 host，不调用 fetchBytes", async () => {
    for (const url of ["http://127.0.0.1:8080/no-mime", "https://evil.example.com/abc.jpg"]) {
      await expect(handler()(null, url)).resolves.toEqual({
        success: false,
        error: "无效的 URL",
      });
    }
    expect(mocks.fetchBytes).not.toHaveBeenCalled();
  });
});

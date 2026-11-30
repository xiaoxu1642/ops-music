import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const loadStorage = async (): Promise<typeof import("./persistStorage")> => {
  vi.resetModules();
  return import("./persistStorage");
};

describe("persistStorage", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.spyOn(console, "warn").mockImplementation(() => {});
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("flush 部分失败时保留失败项，下次 flush 只重试失败项", async () => {
    const { throttledLocalStorage, flushPendingPersist } = await loadStorage();
    const setItem = vi.spyOn(localStorage, "setItem");
    throttledLocalStorage.setItem("ok", "1");
    throttledLocalStorage.setItem("failed", "2");

    setItem.mockClear();
    setItem.mockImplementation((key, value) => {
      if (key === "failed") throw new DOMException("quota", "QuotaExceededError");
      Storage.prototype.setItem.call(localStorage, key, value);
    });

    expect(() => flushPendingPersist()).not.toThrow();
    expect(throttledLocalStorage.getItem("ok")).toBe("1");
    expect(throttledLocalStorage.getItem("failed")).toBe("2");
    expect(setItem).toHaveBeenCalledTimes(2);

    setItem.mockImplementation(Storage.prototype.setItem);
    setItem.mockClear();
    flushPendingPersist();
    expect(localStorage.getItem("ok")).toBe("1");
    expect(localStorage.getItem("failed")).toBe("2");
    expect(setItem).toHaveBeenCalledTimes(1);
    expect(setItem).toHaveBeenCalledWith("failed", "2");

    setItem.mockClear();
    flushPendingPersist();
    expect(setItem).not.toHaveBeenCalled();
  });

  it("pagehide 失败不丢待写内容，visibilitychange 隐藏时重试成功", async () => {
    const { throttledLocalStorage } = await loadStorage();
    const setItem = vi.spyOn(localStorage, "setItem");
    throttledLocalStorage.setItem("progress", "42");

    setItem.mockImplementation(() => {
      throw new DOMException("quota", "QuotaExceededError");
    });
    expect(() => window.dispatchEvent(new Event("pagehide"))).not.toThrow();
    expect(throttledLocalStorage.getItem("progress")).toBe("42");

    setItem.mockImplementation(Storage.prototype.setItem);
    setItem.mockClear();
    vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden");
    window.dispatchEvent(new Event("visibilitychange"));

    expect(localStorage.getItem("progress")).toBe("42");
    expect(setItem).toHaveBeenCalledTimes(1);
  });

  it("待写键超过 32 个时提前 flush，最终全部落盘", async () => {
    const { throttledLocalStorage, flushPendingPersist } = await loadStorage();
    const setItem = vi.spyOn(localStorage, "setItem");
    setItem.mockClear();

    for (let i = 1; i <= 40; i++) {
      throttledLocalStorage.setItem(`key-${i}`, String(i));
      expect(setItem).toHaveBeenCalledTimes(i > 32 ? 32 : 0);
    }

    flushPendingPersist();
    expect(setItem).toHaveBeenCalledTimes(40);
    for (let i = 1; i <= 40; i++) {
      expect(localStorage.getItem(`key-${i}`)).toBe(String(i));
    }
  });
});

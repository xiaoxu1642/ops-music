import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  fetch: vi.fn(),
}));

vi.mock("electron", () => ({ net: { fetch: mocks.fetch } }));

import { fetchBytes, FETCH_BYTES_MAX_BYTES, FETCH_BYTES_TIMEOUT_MS } from "./fetchBytes";

/** 构造带 headers 的最小 Response 替身 */
const response = (contentType: string | null, bytes: Uint8Array, contentLength?: number) => ({
  ok: true,
  body: {
    getReader: () => {
      let done = false;
      return {
        read: async () => {
          if (done) return { done: true, value: undefined };
          done = true;
          return { done: false, value: bytes };
        },
      };
    },
  },
  headers: {
    get: (name: string) =>
      name === "content-type"
        ? contentType
        : name === "content-length" && contentLength != null
          ? String(contentLength)
          : null,
  },
});

describe("fetchBytes 响应约束", () => {
  beforeEach(() => vi.clearAllMocks());

  it("超时与大小上限沿用模块常量", () => {
    expect(FETCH_BYTES_TIMEOUT_MS).toBe(15_000);
    expect(FETCH_BYTES_MAX_BYTES).toBe(5 * 1024 * 1024);
  });

  it("requireImage 只放行明确声明 image/* 的响应", async () => {
    const bytes = new Uint8Array([0xff, 0xd8, 0xff]);
    mocks.fetch.mockResolvedValueOnce(response("image/jpeg", bytes));
    expect(await fetchBytes("https://p1.music.126.net/a.jpg", { requireImage: true })).toEqual(
      Buffer.from(bytes),
    );

    for (const type of [null, "", "application/octet-stream", "text/html"]) {
      mocks.fetch.mockResolvedValueOnce(response(type, bytes));
      expect(await fetchBytes("https://p1.music.126.net/a.jpg", { requireImage: true })).toBeNull();
    }
  });

  it("非 requireImage 场景不检查 MIME", async () => {
    const bytes = new Uint8Array([1, 2]);
    mocks.fetch.mockResolvedValueOnce(response("application/json", bytes));
    expect(await fetchBytes("https://example.com/data")).toEqual(Buffer.from(bytes));
  });

  it("响应体超过大小上限直接拒绝", async () => {
    const oversized = new Uint8Array(FETCH_BYTES_MAX_BYTES + 1);
    mocks.fetch.mockResolvedValueOnce(response("image/jpeg", oversized));
    expect(await fetchBytes("https://p1.music.126.net/a.jpg", { requireImage: true })).toBeNull();
  });
});

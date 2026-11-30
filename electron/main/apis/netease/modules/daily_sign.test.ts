import assert from "node:assert/strict";
import { describe, it } from "node:test";
import dailySign from "./daily_sign";
import type { RequestFn } from "../core/types";

interface Captured {
  uri: string;
  data: Record<string, unknown>;
  domain: string | undefined;
}

const makeRequest = (captured: Captured[]): RequestFn =>
  (async (uri: string, data: Record<string, unknown>, options: { domain?: string }) => {
    captured.push({ uri, data, domain: options.domain });
    return { status: 200, body: { code: 200 }, cookie: [] };
  }) as unknown as RequestFn;

describe("网易云每日签到接口路由", () => {
  it("每日签到走 weapi 并带 type=1", async () => {
    const captured: Captured[] = [];
    await dailySign({ action: "dailyTask", cookie: {} }, makeRequest(captured));
    assert.equal(captured[0].uri, "/api/point/dailyTask");
    assert.equal(captured[0].data.type, "1");
    assert.equal(captured[0].domain, "");
  });

  it("云贝连签奖励走 interface 域名", async () => {
    const captured: Captured[] = [];
    await dailySign(
      { action: "yunbeiStageClaim", userLotteryId: 123, cookie: {} },
      makeRequest(captured),
    );
    assert.equal(captured[0].uri, "/api/pointmall/user/sign/lottery/get");
    assert.equal(captured[0].data.userLotteryId, "123");
    assert.equal(captured[0].domain, "https://interface.music.163.com");
  });

  it("乐签与成长流水走 interface3 域名", async () => {
    const captured: Captured[] = [];
    const request = makeRequest(captured);
    await dailySign({ action: "vipSign", cookie: {} }, request);
    await dailySign({ action: "growthDetails", limit: 40, offset: 0, cookie: {} }, request);
    assert.equal(captured[0].uri, "/api/vip-center-bff/task/sign");
    assert.equal(captured[1].data.limit, "40");
    assert.equal(captured[1].data.offset, "0");
    assert.equal(captured[0].domain, "https://interface3.music.163.com");
    assert.equal(captured[1].domain, "https://interface3.music.163.com");
  });

  it("未知 action 显式失败", async () => {
    assert.throws(() => dailySign({ action: "unknown", cookie: {} }, makeRequest([])));
  });
});

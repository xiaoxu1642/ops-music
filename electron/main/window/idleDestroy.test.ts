import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { shouldDestroyIdleMainWindow } from "./idleDestroy";

describe("主窗口隐藏后的闲置销毁判定", () => {
  it("仍隐藏且没在播放才销毁", () => {
    assert.equal(shouldDestroyIdleMainWindow(true, false), true);
  });

  it("恢复显示或仍在播放都重新计时", () => {
    assert.equal(shouldDestroyIdleMainWindow(true, true), false);
    assert.equal(shouldDestroyIdleMainWindow(false, false), false);
    assert.equal(shouldDestroyIdleMainWindow(false, true), false);
  });

  it("隐藏态不依赖生命周期模式，仅由窗口可见性与播放态判定", () => {
    // 拍板已删除 armIdleDestroy/check 中的 full 模式门；托盘态隐藏且未播放同样可销毁
    assert.equal(shouldDestroyIdleMainWindow(true, false), true);
    assert.equal(shouldDestroyIdleMainWindow(true, true), false);
  });
});

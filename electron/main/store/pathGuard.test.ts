import { describe, it } from "node:test";
import assert from "node:assert/strict";

import { setByPath } from "@shared/utils/path";

/** setByPath 必须拒绝保留段路径，且拒绝时不得在目标上创建任何中间对象 */
describe("setByPath 保留段防护", () => {
  it("拒绝 __proto__、constructor、prototype 路径且不污染原型", () => {
    for (const dotPath of [
      "player.__proto__.polluted",
      "player.constructor.prototype.polluted",
      "player.prototype.polluted",
    ]) {
      const target = {};
      setByPath(target, dotPath, true);

      assert.deepEqual(Object.keys(target), [], "拒绝后目标不应有任何键");
      assert.equal(Object.getPrototypeOf(target), Object.prototype, "目标原型保持原样");
      assert.equal(({} as Record<string, unknown>).polluted, undefined, "全局对象原型不应被污染");
    }
  });

  it("拒绝不触碰已有数据结构", () => {
    const target = { player: { equalizer: { bands: [1] } } };
    setByPath(target, "player.__proto__.polluted", true);

    assert.deepEqual(target, { player: { equalizer: { bands: [1] } } });
    assert.deepEqual(Object.keys(target.player), ["equalizer"], "player 下不应新增键");
    assert.equal(Object.getPrototypeOf(target.player), Object.prototype);
  });

  it("合法路径可补齐缺失的中间对象并写入", () => {
    const target = {};
    setByPath(target, "player.equalizer.bands", [3, 5]);

    assert.deepEqual(target, { player: { equalizer: { bands: [3, 5] } } });
  });
});

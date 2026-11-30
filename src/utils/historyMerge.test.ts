import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { Track } from "@shared/types/player";
import { mergeHistoryEntries, type HistoryEntry } from "./historyMerge";

const track = (id: string): Track =>
  ({
    id,
    source: "netease",
    title: id,
    artists: [],
    duration: 0,
  }) as Track;

const entry = (id: string, playedAt: number, origin: HistoryEntry["origin"]): HistoryEntry => ({
  track: track(id),
  playedAt,
  origin,
});

describe("播放历史合并", () => {
  it("按最近播放倒序排列", () => {
    const merged = mergeHistoryEntries([entry("a", 100, "local")], [entry("b", 200, "netease")]);
    assert.deepEqual(
      merged.map((item) => item.track.id),
      ["b", "a"],
    );
  });

  it("同源同 id 保留更新时间较晚的一条", () => {
    const merged = mergeHistoryEntries([entry("a", 100, "local")], [entry("a", 200, "netease")]);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].origin, "netease");
  });

  it("时间相同时保留本地记录", () => {
    const merged = mergeHistoryEntries([entry("a", 200, "local")], [entry("a", 200, "netease")]);
    assert.equal(merged[0].origin, "local");
  });

  it("官方记录缺失时间时不会覆盖本地时间", () => {
    const merged = mergeHistoryEntries([entry("a", 200, "local")], [entry("a", 0, "netease")]);
    assert.equal(merged[0].playedAt, 200);
    assert.equal(merged[0].origin, "local");
  });

  it("按上限裁剪尾部", () => {
    const merged = mergeHistoryEntries([], [entry("a", 100, "local"), entry("b", 200, "local")], 1);
    assert.deepEqual(
      merged.map((item) => item.track.id),
      ["b"],
    );
  });
});

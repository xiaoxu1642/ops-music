import { describe, expect, it } from "vitest";
import { isSvipType, svipLevelLabel } from "./userBadge";

describe("isSvipType", () => {
  it("按 profile.vipType 区分普通、VIP 与 SVIP", () => {
    expect(isSvipType(0)).toBe(false);
    expect(isSvipType(undefined)).toBe(false);
    expect(isSvipType(11)).toBe(false);
    expect(isSvipType(110)).toBe(true);
    expect(isSvipType(300)).toBe(true);
  });
});

describe("svipLevelLabel", () => {
  it("把等级转成官方中文徽标文案", () => {
    expect(svipLevelLabel(1)).toBe("SVIP·壹");
    expect(svipLevelLabel(7)).toBe("SVIP·柒");
    expect(svipLevelLabel(10)).toBe("SVIP·拾");
  });

  it("等级缺失或越界时退化为纯 SVIP", () => {
    expect(svipLevelLabel()).toBe("SVIP");
    expect(svipLevelLabel(0)).toBe("SVIP");
    expect(svipLevelLabel(11)).toBe("SVIP·11");
  });
});

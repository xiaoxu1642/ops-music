import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it } from "vitest";
import type { HotkeyBindingsMap } from "@shared/types/hotkey";
import { useHotkeyStore } from "@/stores/hotkey";

/** 建 store 并直接注入绑定表与全局开关 */
const setupStore = (bindings: Partial<HotkeyBindingsMap>, globalEnabled = true) => {
  const store = useHotkeyStore();
  store.bindings = bindings as HotkeyBindingsMap;
  store.globalEnabled = globalEnabled;
  return store;
};

beforeEach(() => {
  setActivePinia(createPinia());
});

describe("findInAppDuplicate 同 scope 查重", () => {
  it("darwin 上平台别名与显式 Cmd 视为同一组合", () => {
    const store = setupStore({
      "player.next": { inApp: "Cmd+Shift+X", global: null },
    });
    expect(store.findInAppDuplicate("CommandOrControl+Shift+X", "player.prev", "darwin")).toBe(
      "player.next",
    );
  });

  it("darwin 上平台别名与物理 Ctrl 不等价", () => {
    const store = setupStore({
      "player.next": { inApp: "Ctrl+Shift+X", global: null },
    });
    expect(
      store.findInAppDuplicate("CommandOrControl+Shift+X", "player.prev", "darwin"),
    ).toBeNull();
  });

  it("darwin 上额外修饰键会改变等价关系", () => {
    const store = setupStore({
      "player.next": { inApp: "Cmd+Alt+Shift+X", global: null },
    });
    expect(
      store.findInAppDuplicate("CommandOrControl+Shift+X", "player.prev", "darwin"),
    ).toBeNull();
  });

  it("win32 与 linux 维持字符串完全相等比较", () => {
    const store = setupStore({
      "player.next": { inApp: "Ctrl+Shift+X", global: null },
    });
    expect(store.findInAppDuplicate("CommandOrControl+Shift+X", "player.prev", "win32")).toBeNull();
    expect(store.findInAppDuplicate("CommandOrControl+Shift+X", "player.prev", "linux")).toBeNull();
  });

  it("排除自身后不再报重复", () => {
    const store = setupStore({
      "player.next": { inApp: "Cmd+Shift+X", global: null },
    });
    expect(store.findInAppDuplicate("Cmd+Shift+X", "player.next", "darwin")).toBeNull();
  });
});

describe("findGlobalConflict 新录 global 查重", () => {
  it("darwin 上与另一动作的显式 Cmd global 视为同一组合", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "Cmd+Shift+Y" },
    });
    expect(store.findGlobalConflict("CommandOrControl+Shift+Y", "player.prev", "darwin")).toEqual({
      id: "player.next",
      scope: "global",
    });
  });

  it("darwin 上与另一动作的有效 inApp 视为同一组合", () => {
    const store = setupStore({
      "player.seekBack": { inApp: "Cmd+Shift+Y", global: null },
    });
    expect(store.findGlobalConflict("CommandOrControl+Shift+Y", "player.prev", "darwin")).toEqual({
      id: "player.seekBack",
      scope: "inApp",
    });
  });

  it("跳过 FORCE_OFF_INAPP_ACTIONS 的 inApp（不生效）", () => {
    const store = setupStore({
      "player.togglePlay": { inApp: "Cmd+Shift+Y", global: null },
    });
    expect(store.findGlobalConflict("Cmd+Shift+Y", "player.prev", "darwin")).toBeNull();
    expect(store.findGlobalConflict("Cmd+Shift+Y", "player.prev", "win32")).toBeNull();
  });

  it("同动作自身 inApp 与 global 同键豁免", () => {
    const store = setupStore({
      "player.next": { inApp: "Cmd+Shift+Y", global: null },
    });
    expect(store.findGlobalConflict("Cmd+Shift+Y", "player.next", "darwin")).toBeNull();
  });

  it("win32 维持字符串完全相等比较", () => {
    const store = setupStore({
      "player.seekBack": { inApp: "Ctrl+Shift+Y", global: null },
    });
    expect(store.findGlobalConflict("CommandOrControl+Shift+Y", "player.prev", "win32")).toBeNull();
    expect(store.findGlobalConflict("Ctrl+Shift+Y", "player.prev", "win32")).toEqual({
      id: "player.seekBack",
      scope: "inApp",
    });
  });
});

describe("findInAppGlobalConflict 新录 inApp 跨 scope 查重", () => {
  it("darwin 上命中另一动作的显式 Cmd global", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "Cmd+Shift+Y" },
    });
    expect(store.findInAppGlobalConflict("CommandOrControl+Shift+Y", "player.prev", "darwin")).toBe(
      "player.next",
    );
  });

  it("darwin 上反向录入同样命中", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "CommandOrControl+Shift+Y" },
    });
    expect(store.findInAppGlobalConflict("Cmd+Shift+Y", "player.prev", "darwin")).toBe(
      "player.next",
    );
  });

  it("darwin 上物理 Ctrl 与额外修饰键不构成冲突", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "Ctrl+Shift+Y" },
      "player.prev": { inApp: null, global: "Cmd+Alt+Shift+Y" },
    });
    expect(
      store.findInAppGlobalConflict("CommandOrControl+Shift+Y", "player.seekBack", "darwin"),
    ).toBeNull();
  });

  it("win32 不补纯字符串跨 scope 检查", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "Ctrl+Shift+Y" },
    });
    expect(store.findInAppGlobalConflict("Ctrl+Shift+Y", "player.prev", "win32")).toBeNull();
  });

  it("全局快捷键关闭时不检查", () => {
    const store = setupStore(
      {
        "player.next": { inApp: null, global: "Cmd+Shift+Y" },
      },
      false,
    );
    expect(store.findInAppGlobalConflict("Cmd+Shift+Y", "player.prev", "darwin")).toBeNull();
  });

  it("同动作自身 global 豁免", () => {
    const store = setupStore({
      "player.next": { inApp: null, global: "Cmd+Shift+Y" },
    });
    expect(store.findInAppGlobalConflict("Cmd+Shift+Y", "player.next", "darwin")).toBeNull();
  });
});

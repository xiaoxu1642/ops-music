import { describe, expect, it } from "vitest";
import {
  eventToAccelerator,
  formatAccelerator,
  matchParsed,
  parseAccelerator,
} from "@shared/utils/accelerator";
import { useHotkeyRecorder } from "./recorder";

type Mods = Partial<Pick<KeyboardEvent, "ctrlKey" | "metaKey" | "altKey" | "shiftKey">>;

/** 构造指定 code 与修饰键的键盘事件 */
const keyEvent = (code: string, mods: Mods = {}): KeyboardEvent =>
  new KeyboardEvent("keydown", {
    code,
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    ...mods,
  });

/** 解析后与事件比较，解析失败直接抛错 */
const matches = (accel: string, platform: NodeJS.Platform, event: KeyboardEvent): boolean => {
  const parsed = parseAccelerator(accel, platform);
  if (!parsed) throw new Error(`无法解析 ${accel}`);
  return matchParsed(event, parsed);
};

describe("parseAccelerator 平台语义", () => {
  it("darwin 把 CommandOrControl 与 CmdOrCtrl 解析为 Meta", () => {
    expect(parseAccelerator("CommandOrControl+Shift+X", "darwin")).toEqual({
      ctrl: false,
      meta: true,
      alt: false,
      shift: true,
      code: "KeyX",
    });
    expect(parseAccelerator("CmdOrCtrl+Shift+X", "darwin")).toEqual({
      ctrl: false,
      meta: true,
      alt: false,
      shift: true,
      code: "KeyX",
    });
  });

  it("win32 与 linux 把 CommandOrControl 解析为 Ctrl", () => {
    for (const platform of ["win32", "linux"] as const) {
      expect(parseAccelerator("CommandOrControl+Shift+X", platform)).toEqual({
        ctrl: true,
        meta: false,
        alt: false,
        shift: true,
        code: "KeyX",
      });
    }
  });

  it("显式 Ctrl 与 Cmd 在所有平台保持各自标志", () => {
    expect(parseAccelerator("Ctrl+Shift+X", "darwin")).toMatchObject({ ctrl: true, meta: false });
    expect(parseAccelerator("Cmd+Shift+X", "darwin")).toMatchObject({ ctrl: false, meta: true });
    expect(parseAccelerator("Ctrl+Shift+X", "win32")).toMatchObject({ ctrl: true, meta: false });
    expect(parseAccelerator("Cmd+Shift+X", "win32")).toMatchObject({ ctrl: false, meta: true });
  });

  it("显式双主修饰键同时置位", () => {
    expect(parseAccelerator("Ctrl+Cmd+Shift+X", "darwin")).toMatchObject({
      ctrl: true,
      meta: true,
    });
    expect(parseAccelerator("CommandOrControl+Cmd+X", "win32")).toMatchObject({
      ctrl: true,
      meta: true,
    });
  });
});

describe("matchParsed 严格比较", () => {
  it("darwin 的 CommandOrControl 只命中 Cmd+Shift", () => {
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("darwin 的 CommandOrControl 拒绝双主修饰键、额外 Alt、缺 Shift 与不同键码", () => {
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
          altKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "darwin",
        keyEvent("KeyY", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("darwin 显式 Ctrl 只命中物理 Control", () => {
    expect(
      matches(
        "Ctrl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "Ctrl+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("darwin 显式 Cmd 只命中 Meta", () => {
    expect(
      matches(
        "Cmd+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "Cmd+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("darwin 显式 Ctrl+Cmd 要求两个主修饰键同时按下", () => {
    expect(
      matches(
        "Ctrl+Cmd+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "Ctrl+Cmd+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "Ctrl+Cmd+Shift+X",
        "darwin",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("win32 的 CommandOrControl 只命中 Ctrl+Shift", () => {
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "win32",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "win32",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "win32",
        keyEvent("KeyX", {
          ctrlKey: true,
          altKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("win32 显式 Cmd 只命中 Meta", () => {
    expect(
      matches(
        "Cmd+Shift+X",
        "win32",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "Cmd+Shift+X",
        "win32",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("win32 的 CommandOrControl+Cmd 要求两个主修饰键同时按下", () => {
    expect(
      matches(
        "CommandOrControl+Cmd+X",
        "win32",
        keyEvent("KeyX", {
          ctrlKey: true,
          metaKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "CommandOrControl+Cmd+X",
        "win32",
        keyEvent("KeyX", {
          ctrlKey: true,
        }),
      ),
    ).toBe(false);
    expect(
      matches(
        "CommandOrControl+Cmd+X",
        "win32",
        keyEvent("KeyX", {
          metaKey: true,
        }),
      ),
    ).toBe(false);
  });

  it("linux 的 CommandOrControl 映射 Control，与 win32 一致", () => {
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "linux",
        keyEvent("KeyX", {
          ctrlKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(true);
    expect(
      matches(
        "CommandOrControl+Shift+X",
        "linux",
        keyEvent("KeyX", {
          metaKey: true,
          shiftKey: true,
        }),
      ),
    ).toBe(false);
  });
});

describe("eventToAccelerator 录制口径", () => {
  it("darwin 物理 Control 写 Ctrl、Cmd 写 Cmd", () => {
    expect(eventToAccelerator(keyEvent("KeyX", { ctrlKey: true }), "darwin")).toBe("Ctrl+X");
    expect(eventToAccelerator(keyEvent("KeyX", { metaKey: true }), "darwin")).toBe("Cmd+X");
  });

  it("darwin 双主修饰键保留两个显式 token", () => {
    expect(eventToAccelerator(keyEvent("KeyX", { ctrlKey: true, metaKey: true }), "darwin")).toBe(
      "Cmd+Ctrl+X",
    );
  });

  it("win32 物理 Control 写 CommandOrControl、Win 写 Cmd", () => {
    expect(eventToAccelerator(keyEvent("KeyX", { ctrlKey: true }), "win32")).toBe(
      "CommandOrControl+X",
    );
    expect(eventToAccelerator(keyEvent("KeyX", { metaKey: true }), "win32")).toBe("Cmd+X");
    expect(eventToAccelerator(keyEvent("KeyX", { ctrlKey: true, metaKey: true }), "win32")).toBe(
      "CommandOrControl+Cmd+X",
    );
  });

  it("linux 物理 Control 写 CommandOrControl", () => {
    expect(eventToAccelerator(keyEvent("KeyX", { ctrlKey: true }), "linux")).toBe(
      "CommandOrControl+X",
    );
  });

  it("仅按 modifier 键返回 null", () => {
    expect(eventToAccelerator(keyEvent("MetaLeft", { metaKey: true }), "darwin")).toBeNull();
    expect(eventToAccelerator(keyEvent("ControlLeft", { ctrlKey: true }), "win32")).toBeNull();
  });
});

describe("formatAccelerator 展示口径", () => {
  it("平台别名在所有平台显示 Ctrl", () => {
    for (const platform of ["win32", "darwin", "linux"] as const) {
      expect(formatAccelerator("CommandOrControl+Shift+X", platform)).toBe("Ctrl + Shift + X");
      expect(formatAccelerator("CmdOrCtrl+Left", platform)).toBe("Ctrl + ←");
    }
  });

  it("显式 Meta 系按平台显示", () => {
    expect(formatAccelerator("Cmd+Shift+X", "darwin")).toBe("Cmd + Shift + X");
    expect(formatAccelerator("Cmd+Shift+X", "win32")).toBe("Win + Shift + X");
    expect(formatAccelerator("Cmd+Shift+X", "linux")).toBe("Win + Shift + X");
  });

  it("空值返回空串", () => {
    expect(formatAccelerator(null, "darwin")).toBe("");
  });
});

describe("录制实时预览", () => {
  /** 进入录入态并按下一个键，返回预览文案 */
  const previewWith = (platform: NodeJS.Platform, code: string, mods: Mods): string => {
    const recorder = useHotkeyRecorder({ platform, onConfirm: () => {} });
    recorder.start();
    window.dispatchEvent(keyEvent(code, mods));
    const text = recorder.current.value;
    recorder.cancel();
    return text;
  };

  it("darwin 的 Ctrl 预览为 Ctrl，Meta 预览为 Cmd", () => {
    expect(previewWith("darwin", "ControlLeft", { ctrlKey: true })).toBe("Ctrl");
    expect(previewWith("darwin", "MetaLeft", { metaKey: true })).toBe("Cmd");
    expect(previewWith("darwin", "MetaLeft", { ctrlKey: true, metaKey: true })).toBe("Ctrl + Cmd");
  });

  it("win32 的 Ctrl 预览为 Ctrl，Meta 预览为 Win", () => {
    expect(previewWith("win32", "ControlLeft", { ctrlKey: true })).toBe("Ctrl");
    expect(previewWith("win32", "MetaLeft", { metaKey: true })).toBe("Win");
  });

  it("darwin 按 Ctrl+X 结束录入并回传 Ctrl+X", () => {
    const confirmed: string[] = [];
    const recorder = useHotkeyRecorder({
      platform: "darwin",
      onConfirm: (accel) => confirmed.push(accel),
    });
    recorder.start();
    window.dispatchEvent(keyEvent("KeyX", { ctrlKey: true }));
    expect(confirmed).toEqual(["Ctrl+X"]);
    expect(recorder.isRecording.value).toBe(false);
  });

  it("win32 按 Ctrl+X 结束录入并回传 CommandOrControl+X", () => {
    const confirmed: string[] = [];
    const recorder = useHotkeyRecorder({
      platform: "win32",
      onConfirm: (accel) => confirmed.push(accel),
    });
    recorder.start();
    window.dispatchEvent(keyEvent("KeyX", { ctrlKey: true }));
    expect(confirmed).toEqual(["CommandOrControl+X"]);
  });
});

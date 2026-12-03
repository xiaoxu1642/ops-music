/**
 * Electron Accelerator 字符串解析、规范化、匹配、显示工具
 */

/** 解析后的加速键结构 */
export interface ParsedAccelerator {
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
  /** event.code 形式的物理键码（如 "KeyA"、"Space"、"ArrowLeft"） */
  code: string;
}

/** Modifier token 集合（不区分大小写） */
const MODIFIER_TOKENS = new Set([
  "ctrl",
  "control",
  "cmd",
  "command",
  "meta",
  "super",
  "alt",
  "option",
  "shift",
  "commandorcontrol",
  "cmdorctrl",
]);

/**
 * 把 Accelerator 中的 key token（最后一段非 modifier）规范成 KeyboardEvent.code 形式
 * Electron Accelerator 用的是 key 字符（如 "A"、"Right"），需要映射到 code
 */
const keyToCode = (token: string): string => {
  const t = token.trim();
  if (!t) return "";
  // 字母
  if (/^[A-Za-z]$/.test(t)) return `Key${t.toUpperCase()}`;
  // 数字
  if (/^[0-9]$/.test(t)) return `Digit${t}`;
  // 方向键
  const arrow: Record<string, string> = {
    left: "ArrowLeft",
    right: "ArrowRight",
    up: "ArrowUp",
    down: "ArrowDown",
  };
  const lower = t.toLowerCase();
  if (lower in arrow) return arrow[lower];
  // 功能键 F1-F24
  if (/^f([1-9]|1[0-9]|2[0-4])$/i.test(t)) return `F${t.slice(1)}`;
  // 常见键
  const map: Record<string, string> = {
    space: "Space",
    spacebar: "Space",
    enter: "Enter",
    return: "Enter",
    esc: "Escape",
    escape: "Escape",
    backspace: "Backspace",
    delete: "Delete",
    del: "Delete",
    tab: "Tab",
    home: "Home",
    end: "End",
    pageup: "PageUp",
    pagedown: "PageDown",
    insert: "Insert",
    plus: "Equal",
    "=": "Equal",
    "-": "Minus",
    minus: "Minus",
    "[": "BracketLeft",
    "]": "BracketRight",
    "\\": "Backslash",
    ";": "Semicolon",
    "'": "Quote",
    ",": "Comma",
    ".": "Period",
    "/": "Slash",
    "`": "Backquote",
  };
  if (lower in map) return map[lower];
  // 兜底：原样返回
  return t;
};

/**
 * 解析 Accelerator 字符串
 * @param accel 加速键字符串，如 "CommandOrControl+Shift+R"
 * @param platform 运行平台，决定 CommandOrControl 映射到 Meta（darwin）还是 Ctrl
 */
export const parseAccelerator = (
  accel: string,
  platform: NodeJS.Platform,
): ParsedAccelerator | null => {
  if (!accel) return null;
  const tokens = accel
    .split("+")
    .map((t) => t.trim())
    .filter(Boolean);
  if (tokens.length === 0) return null;

  const result: ParsedAccelerator = {
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
    code: "",
  };

  for (let i = 0; i < tokens.length; i++) {
    const token = tokens[i];
    const lower = token.toLowerCase();
    if (MODIFIER_TOKENS.has(lower)) {
      switch (lower) {
        case "ctrl":
        case "control":
          result.ctrl = true;
          break;
        case "cmd":
        case "command":
        case "meta":
        case "super":
          result.meta = true;
          break;
        case "alt":
        case "option":
          result.alt = true;
          break;
        case "shift":
          result.shift = true;
          break;
        case "commandorcontrol":
        case "cmdorctrl":
          // 平台别名：macOS 指向 Cmd，其余平台指向 Ctrl
          if (platform === "darwin") result.meta = true;
          else result.ctrl = true;
          break;
      }
    } else {
      // 非 modifier 视为最终键（理论上只应有一个）
      result.code = keyToCode(token);
    }
  }

  if (!result.code) return null;
  return result;
};

/**
 * 规范化 Accelerator：固定 modifier 顺序、统一大小写
 * 顺序：CommandOrControl > Cmd > Ctrl > Alt > Shift > Key
 */
export const normalizeAccelerator = (accel: string): string => {
  if (!accel) return "";
  const tokens = accel
    .split("+")
    .map((t) => t.trim())
    .filter(Boolean);
  const mods = { cmdOrCtrl: false, cmd: false, ctrl: false, alt: false, shift: false };
  let key = "";
  for (const t of tokens) {
    const lower = t.toLowerCase();
    if (lower === "commandorcontrol" || lower === "cmdorctrl") mods.cmdOrCtrl = true;
    else if (lower === "cmd" || lower === "command" || lower === "meta" || lower === "super")
      mods.cmd = true;
    else if (lower === "ctrl" || lower === "control") mods.ctrl = true;
    else if (lower === "alt" || lower === "option") mods.alt = true;
    else if (lower === "shift") mods.shift = true;
    else key = t;
  }
  if (!key) return "";
  // 字母统一大写
  if (/^[a-z]$/.test(key)) key = key.toUpperCase();
  const parts: string[] = [];
  if (mods.cmdOrCtrl) parts.push("CommandOrControl");
  if (mods.cmd) parts.push("Cmd");
  if (mods.ctrl) parts.push("Ctrl");
  if (mods.alt) parts.push("Alt");
  if (mods.shift) parts.push("Shift");
  parts.push(key);
  return parts.join("+");
};

/** 直接对已解析结构与事件比较，避免热路径重复解析字符串 */
export const matchParsed = (event: KeyboardEvent, parsed: ParsedAccelerator): boolean => {
  if (event.ctrlKey !== parsed.ctrl) return false;
  if (event.metaKey !== parsed.meta) return false;
  if (event.altKey !== parsed.alt) return false;
  if (event.shiftKey !== parsed.shift) return false;
  return event.code === parsed.code;
};

/** 比较两个已解析结构是否指向同一物理组合 */
export const parsedEqual = (a: ParsedAccelerator, b: ParsedAccelerator): boolean =>
  a.ctrl === b.ctrl &&
  a.meta === b.meta &&
  a.alt === b.alt &&
  a.shift === b.shift &&
  a.code === b.code;

/**
 * 把 Accelerator 渲染为人类可读字符串
 * @param accel Accelerator 字符串
 * @param platform 运行平台，决定显式 Meta 系修饰键的显示文案
 */
export const formatAccelerator = (accel: string | null, platform: NodeJS.Platform): string => {
  if (!accel) return "";
  const tokens = accel
    .split("+")
    .map((t) => t.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const t of tokens) {
    const lower = t.toLowerCase();
    if (lower === "commandorcontrol" || lower === "cmdorctrl") {
      // 平台别名在所有平台统一显示为 Ctrl
      out.push("Ctrl");
    } else if (lower === "cmd" || lower === "command" || lower === "meta" || lower === "super") {
      out.push(platform === "darwin" ? "Cmd" : "Win");
    } else if (lower === "ctrl" || lower === "control") {
      out.push("Ctrl");
    } else if (lower === "alt" || lower === "option") {
      out.push("Alt");
    } else if (lower === "shift") {
      out.push("Shift");
    } else if (lower === "left" || lower === "right" || lower === "up" || lower === "down") {
      const arrow: Record<string, string> = { left: "←", right: "→", up: "↑", down: "↓" };
      out.push(arrow[lower]);
    } else if (lower === "enter" || lower === "return") {
      out.push("Enter");
    } else if (lower === "space" || lower === "spacebar") {
      out.push("Space");
    } else if (/^[a-z]$/.test(lower)) {
      out.push(lower.toUpperCase());
    } else {
      out.push(t);
    }
  }
  return out.join(" + ");
};

/**
 * 从 KeyboardEvent 反推为 Accelerator 字符串
 * @param event 键盘事件
 * @param platform 运行平台，决定主修饰键写成的 token
 * @returns null 表示当前事件不构成有效组合（如只按了 modifier 单键）
 */
export const eventToAccelerator = (
  event: KeyboardEvent,
  platform: NodeJS.Platform,
): string | null => {
  // modifier 单按视为未完成
  const isModifierKey =
    event.code === "ControlLeft" ||
    event.code === "ControlRight" ||
    event.code === "ShiftLeft" ||
    event.code === "ShiftRight" ||
    event.code === "AltLeft" ||
    event.code === "AltRight" ||
    event.code === "MetaLeft" ||
    event.code === "MetaRight" ||
    event.code === "OSLeft" ||
    event.code === "OSRight";
  if (isModifierKey) return null;

  // 按 code 反向算 token
  const codeToToken = (code: string): string => {
    if (code.startsWith("Key")) return code.slice(3); // KeyA → A
    if (code.startsWith("Digit")) return code.slice(5);
    if (code.startsWith("Arrow")) return code.slice(5); // ArrowLeft → Left
    if (code.startsWith("F") && /^F[0-9]+$/.test(code)) return code; // F1
    const map: Record<string, string> = {
      Space: "Space",
      Enter: "Return",
      Escape: "Escape",
      Backspace: "Backspace",
      Delete: "Delete",
      Tab: "Tab",
      Home: "Home",
      End: "End",
      PageUp: "PageUp",
      PageDown: "PageDown",
      Insert: "Insert",
      Equal: "=",
      Minus: "-",
      BracketLeft: "[",
      BracketRight: "]",
      Backslash: "\\",
      Semicolon: ";",
      Quote: "'",
      Comma: ",",
      Period: ".",
      Slash: "/",
      Backquote: "`",
    };
    return map[code] ?? code;
  };

  const parts: string[] = [];
  // macOS 的物理 Control 保留显式 Ctrl，避免与 CommandOrControl 的 Cmd 语义混淆；
  // 其余平台 Ctrl 继续写平台别名，Win 键（meta）独立保留，避免共按时丢 modifier
  if (platform === "darwin") {
    if (event.ctrlKey) parts.push("Ctrl");
  } else if (event.ctrlKey) {
    parts.push("CommandOrControl");
  }
  if (event.metaKey) parts.push("Cmd");
  if (event.altKey) parts.push("Alt");
  if (event.shiftKey) parts.push("Shift");
  parts.push(codeToToken(event.code));
  return normalizeAccelerator(parts.join("+"));
};

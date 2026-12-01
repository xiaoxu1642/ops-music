import { app, Menu, nativeTheme, Tray } from "electron";
import type { MenuItemConstructorOptions } from "electron";
import type { RepeatMode, ShuffleMode } from "@shared/types/player";
import { sendToMain } from "@main/utils/broadcast";
import { appName, isWin } from "@main/utils/config";
import { loadIcon, loadThemedIcon } from "@main/utils/icon";
import { t } from "@main/utils/i18n";
import { trayLog } from "@main/utils/logger";
import { applyLifecycleEvent, getCurrentLifecycleMode } from "@main/window/lifecycleMode";
import { toggleTaskbarLyricWindow, toggleDesktopLyricWindow, focusMainWindow } from "@main/window";

type PlayState = "playing" | "paused";

let tray: Tray | null = null;
let playState: PlayState = "paused";
let songName = "";
let liked = false;
let repeatMode: RepeatMode = "list";
let shuffleMode: ShuffleMode = "off";
let taskbarLyricOpen = false;
let desktopLyricOpen = false;

/** 上次构建菜单时的状态签名，null 表示尚未构建 */
let traySignature: string | null = null;

/** 托盘是否应提供任务栏歌词入口 */
const canToggleTaskbarLyric = (): boolean => {
  const mode = getCurrentLifecycleMode();
  return isWin && (mode === "full" || mode === "minimizedWithLyric");
};

const repeatLabel = (mode: RepeatMode): string =>
  ({ list: t("repeatList"), one: t("repeatOne") })[mode];

/** 获取菜单图标 */
const menuIcon = (name: string) => {
  try {
    return loadThemedIcon("tray", name, { width: 16, height: 16 });
  } catch {
    return undefined;
  }
};

/** 构建右键菜单 */
const buildMenu = (): Menu => {
  const items: MenuItemConstructorOptions[] = [
    {
      label: songName || appName,
      icon: menuIcon("music"),
      enabled: !!songName,
      click: () => {
        applyLifecycleEvent("restore");
        focusMainWindow();
      },
    },
    {
      label: liked ? t("removeFromLiked") : t("addToLiked"),
      icon: menuIcon(liked ? "like" : "unlike"),
      enabled: !!songName,
      click: () => sendToMain("player:event", { type: "toggleLike" }),
    },
    { type: "separator" },
    {
      label: t("prev"),
      icon: menuIcon("prev"),
      click: () => sendToMain("player:event", { type: "prev" }),
    },
    {
      label: playState === "paused" ? t("play") : t("pause"),
      icon: menuIcon(playState === "paused" ? "play" : "pause"),
      click: () => sendToMain("player:event", { type: playState === "paused" ? "play" : "pause" }),
    },
    {
      label: t("next"),
      icon: menuIcon("next"),
      click: () => sendToMain("player:event", { type: "next" }),
    },
    { type: "separator" },
    {
      label: shuffleMode === "on" ? t("shuffle") : t("sequential"),
      icon: menuIcon(shuffleMode === "on" ? "shuffle" : "sequential"),
      submenu: [
        {
          label: t("shuffle"),
          icon: menuIcon("shuffle"),
          type: "radio",
          checked: shuffleMode === "on",
          click: () => sendToMain("player:event", { type: "setShuffle", data: { mode: "on" } }),
        },
        {
          label: t("sequential"),
          icon: menuIcon("sequential"),
          type: "radio",
          checked: shuffleMode === "off",
          click: () => sendToMain("player:event", { type: "setShuffle", data: { mode: "off" } }),
        },
      ],
    },
    {
      label: repeatLabel(repeatMode),
      icon: menuIcon(repeatMode === "one" ? "repeat-once" : "repeat"),
      submenu: [
        {
          label: t("repeatList"),
          icon: menuIcon("repeat"),
          type: "radio",
          checked: repeatMode === "list",
          click: () => sendToMain("player:event", { type: "setRepeat", data: { mode: "list" } }),
        },
        {
          label: t("repeatOne"),
          icon: menuIcon("repeat-once"),
          type: "radio",
          checked: repeatMode === "one",
          click: () => sendToMain("player:event", { type: "setRepeat", data: { mode: "one" } }),
        },
      ],
    },
    { type: "separator" },
    // 任务栏歌词
    ...(canToggleTaskbarLyric()
      ? [
          {
            label: taskbarLyricOpen ? t("closeTaskbarLyric") : t("openTaskbarLyric"),
            icon: menuIcon("lyric"),
            click: () => {
              if (!canToggleTaskbarLyric()) return;
              const open = toggleTaskbarLyricWindow();
              applyLifecycleEvent("taskbarLyricChanged", open);
            },
          },
        ]
      : []),
    {
      label: desktopLyricOpen ? t("closeDesktopLyric") : t("openDesktopLyric"),
      icon: menuIcon("lyric"),
      click: () => {
        desktopLyricOpen = toggleDesktopLyricWindow();
        refreshTray();
      },
    },
    { type: "separator" },
    {
      label: t("quit"),
      icon: menuIcon("power"),
      click: () => app.quit(),
    },
  ];
  return Menu.buildFromTemplate(items);
};

/** 计算菜单状态签名，涵盖所有影响菜单结构与图标的状态（含主题：主题变化需重建图标） */
const menuSignature = (): string =>
  [
    playState,
    songName,
    liked ? "1" : "0",
    repeatMode,
    shuffleMode,
    taskbarLyricOpen ? "1" : "0",
    desktopLyricOpen ? "1" : "0",
    getCurrentLifecycleMode(),
    nativeTheme.shouldUseDarkColors ? "dark" : "light",
  ].join("|");

/** 刷新菜单和 tooltip */
export const refreshTray = (): void => {
  if (!tray) return;
  const signature = menuSignature();
  if (signature === traySignature) return;
  tray.setContextMenu(buildMenu());
  tray.setToolTip(songName || appName);
  traySignature = signature;
};

/** 初始化系统托盘（主窗口被闲置销毁后重建时复用同一个托盘，不重复注册监听） */
export const initTray = (): void => {
  if (tray) return;
  const icon = loadIcon("tray/tray.ico");
  tray = new Tray(icon);
  traySignature = null;
  refreshTray();
  // 单击托盘图标显示窗口
  tray.on("click", () => {
    applyLifecycleEvent("restore");
    focusMainWindow();
  });
  // 系统主题变化时刷新菜单图标
  nativeTheme.on("updated", refreshTray);
  trayLog.info("初始化系统托盘");
};

/**
 * 更新托盘歌曲名称
 * @param name - 歌曲显示名称
 */
export const setTraySongName = (name: string): void => {
  // 限制显示长度，避免菜单过宽
  songName = name.length > 20 ? name.slice(0, 20) + "..." : name;
  refreshTray();
};

/**
 * 更新托盘播放状态
 * @param state - 播放状态
 */
export const setTrayPlayState = (state: PlayState): void => {
  if (playState === state) return;
  playState = state;
  refreshTray();
};

/**
 * 同步播放模式到托盘（由渲染进程调用）
 * @param repeat - 循环模式
 * @param shuffle - 随机模式
 */
export const setTrayPlayMode = (repeat: RepeatMode, shuffle: ShuffleMode): void => {
  if (repeatMode === repeat && shuffleMode === shuffle) return;
  repeatMode = repeat;
  shuffleMode = shuffle;
  refreshTray();
};

/** 获取当前播放模式 */
export const getTrayPlayMode = (): { repeat: RepeatMode; shuffle: ShuffleMode } => ({
  repeat: repeatMode,
  shuffle: shuffleMode,
});

/**
 * 同步当前歌曲喜欢状态到托盘（由渲染进程调用）
 * @param value - 是否已喜欢
 */
export const setTrayLikeState = (value: boolean): void => {
  if (liked === value) return;
  liked = value;
  refreshTray();
};

/** 同步任务栏歌词窗口开关状态到托盘 */
export const setTrayTaskbarLyric = (open: boolean): void => {
  if (!isWin) return;
  if (taskbarLyricOpen === open) return;
  taskbarLyricOpen = open;
  refreshTray();
};

/** 同步桌面歌词窗口开关状态到托盘 */
export const setTrayDesktopLyric = (open: boolean): void => {
  if (desktopLyricOpen === open) return;
  desktopLyricOpen = open;
  refreshTray();
};

/** 销毁托盘 */
export const destroyTray = (): void => {
  tray?.destroy();
  tray = null;
};

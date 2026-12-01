import type { DesktopLyricSettings, TaskbarLyricSettings } from "./settings";

/** 主窗口生命周期运行模式 */
export type LifecycleMode = "full" | "minimizedWithLyric" | "minimizedWithoutLyric" | "tray";

/** 主窗口生命周期模式变化负载 */
export interface LifecycleState {
  /** 当前生命周期模式 */
  mode: LifecycleMode;
  /** 任务栏歌词用户开关当前是否开启 */
  taskbarLyricEnabled: boolean;
}

/** 任务栏歌词自动关闭原因 */
export type TaskbarLyricAutoCloseReason = "fullscreen" | "paused" | "desktopLyricPaused";

/** 任务栏歌词自动关闭推送负载 */
export interface TaskbarLyricAutoClosePayload {
  reason: TaskbarLyricAutoCloseReason;
}

/** 窗口管理 API */
export interface WindowApi {
  /** 切换桌面歌词窗口 */
  toggleDesktopLyric: () => Promise<boolean>;
  /** 打开桌面歌词窗口 */
  openDesktopLyric: () => Promise<void>;
  /** 关闭桌面歌词窗口 */
  closeDesktopLyric: () => Promise<void>;
  /** 查询桌面歌词窗口是否打开 */
  isDesktopLyricOpen: () => Promise<boolean>;
  /** 订阅桌面歌词窗口开关状态 */
  onDesktopLyricVisibilityChange: (callback: (open: boolean) => void) => () => void;
  /** 切换任务栏歌词窗口 */
  toggleTaskbarLyric: () => Promise<boolean>;
  /** 关闭任务栏歌词窗口 */
  closeTaskbarLyric: () => Promise<void>;
  /** 查询任务栏歌词窗口是否处于打开状态 */
  isTaskbarLyricOpen: () => Promise<boolean>;
  /** 取回自动关闭提示（主窗口缺失期间暂存，取后即清） */
  consumeTaskbarLyricAutoClose: () => Promise<TaskbarLyricAutoCloseReason | null>;
  /** 订阅任务栏歌词窗口开关状态变化 */
  onTaskbarLyricVisibilityChange: (callback: (open: boolean) => void) => () => void;
  /** 订阅任务栏歌词自动关闭推送 */
  onTaskbarLyricAutoClosed: (
    callback: (payload: TaskbarLyricAutoClosePayload) => void,
  ) => () => void;
  /** 最小化主窗口 */
  minimize: () => void;
  /** 切换最大化 / 还原 */
  toggleMaximize: () => void;
  /** 查询主窗口是否最大化 */
  isMaximized: () => Promise<boolean>;
  /** 订阅主窗口最大化状态变化 */
  onMaximizeChange: (callback: (maximized: boolean) => void) => () => void;
  /** 切换全屏 */
  toggleFullscreen: () => void;
  /** 查询主窗口是否全屏 */
  isFullscreen: () => Promise<boolean>;
  /** 订阅主窗口全屏状态变化 */
  onFullscreenChange: (callback: (fullscreen: boolean) => void) => () => void;
  /** 隐藏主窗口到托盘 */
  hide: () => void;
  /** 订阅主窗口生命周期模式变化，并清理 HMR 遗留监听器 */
  onLifecycleModeChange: (callback: (payload: LifecycleState) => void) => () => void;
  /** 查询当前生命周期状态，避免错过启动前广播 */
  getLifecycleState: () => Promise<LifecycleState>;
  /** 退出应用 */
  quit: () => void;
}

/** 启动里程碑 API */
export interface StartupApi {
  /** 上报渲染进程达成的启动里程碑，时间由主进程记录 */
  reportMilestone: (milestone: "playbackRuntimeReady" | "playbackReady" | "fullUiReady") => void;
}

/** 任务栏歌词布局事件 */
export interface TaskbarLyricLayoutEvent {
  isCentered: boolean;
  systemType: string;
  /** 任务栏是否浅色主题 */
  isLight: boolean;
  anchor: "left" | "right";
  /** 当前任务栏区域允许的最大窗口宽度 */
  maxWidth: number;
}

/** 任务栏歌词 API */
export interface TaskbarLyricApi {
  /** 订阅布局变化（锚定方向、居中与否、系统类型、任务栏主题） */
  onLayout: (callback: (data: TaskbarLyricLayoutEvent) => void) => () => void;
  /** 订阅配置变化 */
  onConfigChange: (callback: (config: TaskbarLyricSettings) => void) => () => void;
  /** 订阅悬停态变化（主进程按光标位置轮询判定，渲染端据此展开/收起） */
  onHoverChange: (callback: (hovered: boolean) => void) => () => void;
  /** 订阅暂停 30s 折叠态变化（true = 仅封面，渲染端据此隐藏/恢复歌词区） */
  onCollapseChange: (callback: (collapsed: boolean) => void) => () => void;
  /** 上报内容需要的实际窗口宽度 */
  setContentWidth: (width: number) => void;
}

/** 桌面歌词 API */
export interface DesktopLyricApi {
  /** 切换主界面显示/最小化到任务栏 */
  toggleMainWindow: () => Promise<void>;
  /** 直接控制播放，不依赖主界面渲染层 */
  playerAction: (action: "play" | "pause" | "next" | "prev") => void;
  /** 订阅配置变化 */
  onConfigChange: (callback: (config: DesktopLyricSettings) => void) => () => void;
  /** 根据排列方向更新窗口锁定边尺寸 */
  setLayout: (orientation: DesktopLyricOrientation, fixedSize: number) => Promise<void>;
  /** 拖拽移动窗口 */
  move: (x: number, y: number) => void;
  /** 拖拽结束后保存窗口状态 */
  saveState: () => void;
  /** 订阅悬停态变化 */
  onHoverChange: (callback: (hovered: boolean) => void) => () => void;
  /** 上报锁定态需要接收鼠标的按钮矩形 */
  reportControls: (rects: Array<{ x: number; y: number; width: number; height: number }>) => void;
}

/** 桌面歌词排列方向 */
export type DesktopLyricOrientation = "horizontal" | "vertical";

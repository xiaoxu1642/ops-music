/** 网易云每日签到的任务键 */
export type DailySignTaskKey =
  | "dailyTask"
  | "yunbeiSign"
  | "yunbeiStage"
  | "vipSignFinal"
  | "vipSign"
  | "vipSignCheck"
  | "yunbeiTask"
  | "vipGrowth";

/** 任务执行顺序；晨批在前，晚批在后 */
export const DAILY_SIGN_TASK_KEYS: readonly DailySignTaskKey[] = [
  "dailyTask",
  "yunbeiSign",
  "yunbeiStage",
  "vipSignFinal",
  "vipSign",
  "vipSignCheck",
  "yunbeiTask",
  "vipGrowth",
];

/** 单个任务的最近一次结果 */
export interface DailySignTaskLast {
  at: number;
  ok: boolean;
  message: string;
}

/** 单个任务在 UI 中的状态 */
export interface DailySignTaskView {
  doneOn: string | null;
  last: DailySignTaskLast | null;
}

/** 运行日志 */
export interface DailySignLogEntry {
  at: number;
  level: "info" | "warn" | "error";
  message: string;
}

/** 主进程返回给渲染层的签到状态 */
export interface DailySignState {
  enabled: boolean;
  running: boolean;
  loggedIn: boolean;
  lastRunAt: number | null;
  nextMorningAt: number | null;
  nextEveningAt: number | null;
  tasks: Record<DailySignTaskKey, DailySignTaskView>;
  logs: DailySignLogEntry[];
}

/** 主进程推送的提示 */
export interface DailySignNotice {
  level: "info" | "warn" | "error";
  message: string;
}

/** 渲染层签到 API */
export interface DailySignApi {
  getState: () => Promise<DailySignState>;
  runNow: () => Promise<{ ok: boolean; state: DailySignState; summary: string }>;
  onState: (callback: (state: DailySignState) => void) => () => void;
  onNotice: (callback: (notice: DailySignNotice) => void) => () => void;
}

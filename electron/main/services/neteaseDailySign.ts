/**
 * 网易云每日签到任务编排
 *
 * 任务协议参考 NetEaseMusicActivator（GPL-3.0）。
 */
import fs from "node:fs";
import path from "node:path";
import { app, Notification } from "electron";
import { writeFileSync as atomicWriteSync } from "atomically";
import type {
  DailySignLogEntry,
  DailySignState,
  DailySignTaskKey,
  DailySignTaskLast,
} from "@shared/types/dailySign";
import { DAILY_SIGN_TASK_KEYS } from "@shared/types/dailySign";
import { store } from "@main/store";
import { callNetease, getNeteaseCookies } from "@main/apis/netease";
import { NeteaseRequestError } from "@main/apis/netease/core/request";
import { configDir } from "@main/utils/paths";
import { neteaseLog } from "@main/utils/logger";
import { broadcast } from "@main/utils/broadcast";
import { getMainWindow } from "@main/window";

const EVENING_HOUR = 21;
const EVENING_MINUTE = 30;
const MORNING_SECOND = 5;
const RETRY_MINUTES = 20;
const RETRY_MAX = 3;
const LEDGER_PAGE_SIZE = 40;
const LEDGER_MAX_PAGES = 5;
const PUNCH_SETTLE_MS = 10 * 60 * 1000;
const LOG_RETENTION_MS = 7 * 24 * 60 * 60 * 1000;
const LOG_MAX = 200;
const SIGN_ENTRY_PREFIX = "黑胶乐签每日打卡";
const SIGN_GROWTH_POINT = 3;

const statePath = path.join(configDir, "netease-daily-sign.json");

const TASK_LABELS: Record<DailySignTaskKey, string> = {
  dailyTask: "每日签到",
  yunbeiSign: "云贝签到",
  yunbeiStage: "云贝连签奖励",
  vipSignFinal: "乐签终态",
  vipSign: "乐签打卡",
  vipSignCheck: "乐签复核",
  yunbeiTask: "云贝任务",
  vipGrowth: "VIP 成长值",
};

const MORNING_TASKS: DailySignTaskKey[] = [
  "dailyTask",
  "yunbeiSign",
  "yunbeiStage",
  "vipSignFinal",
  "vipSign",
];
const NIGHT_TASKS: DailySignTaskKey[] = ["vipSignCheck", "yunbeiTask", "vipGrowth"];
const CLAIM_TASKS: DailySignTaskKey[] = ["yunbeiTask", "vipGrowth"];

interface TaskResult {
  done: boolean;
  needLogin?: boolean;
  message: string;
}

interface StoredState {
  doneOn: Partial<Record<DailySignTaskKey, string>>;
  last: Partial<Record<DailySignTaskKey, DailySignTaskLast>>;
  logs: DailySignLogEntry[];
  lastRunAt: number | null;
  lastPunchAt: number | null;
  punchedOn: Array<string>;
}

type LedgerResult = { counted: boolean | null; pages: number } | { code: number; message: string };

const emptyState = (): StoredState => ({
  doneOn: {},
  last: {},
  logs: [],
  lastRunAt: null,
  lastPunchAt: null,
  punchedOn: [],
});

const readStored = (): StoredState => {
  try {
    const raw = JSON.parse(fs.readFileSync(statePath, "utf-8")) as Partial<StoredState>;
    const cutoff = Date.now() - LOG_RETENTION_MS;
    return {
      doneOn: raw.doneOn && typeof raw.doneOn === "object" ? raw.doneOn : {},
      last: raw.last && typeof raw.last === "object" ? raw.last : {},
      logs: Array.isArray(raw.logs)
        ? raw.logs.filter((item) => item && item.at >= cutoff).slice(-LOG_MAX)
        : [],
      lastRunAt: typeof raw.lastRunAt === "number" ? raw.lastRunAt : null,
      lastPunchAt: typeof raw.lastPunchAt === "number" ? raw.lastPunchAt : null,
      punchedOn: Array.isArray(raw.punchedOn)
        ? raw.punchedOn.filter((item): item is string => typeof item === "string").slice(-14)
        : [],
    };
  } catch {
    return emptyState();
  }
};

const stored = readStored();

const save = (): void => {
  try {
    fs.mkdirSync(configDir, { recursive: true });
    atomicWriteSync(statePath, JSON.stringify(stored, null, 2));
  } catch (error) {
    neteaseLog.warn("签到状态写盘失败", error);
  }
};

const addLog = (level: DailySignLogEntry["level"], message: string): void => {
  stored.logs.push({
    at: Date.now(),
    level,
    message: message.length > 512 ? `${message.slice(0, 512)}…` : message,
  });
  const cutoff = Date.now() - LOG_RETENTION_MS;
  stored.logs = stored.logs.filter((item) => item.at >= cutoff).slice(-LOG_MAX);
};

const dayKey = (date: Date): string => {
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
};

const shiftDays = (date: Date, days: number): Date => {
  const next = new Date(date.getTime());
  next.setDate(next.getDate() + days);
  return next;
};

const dayBounds = (day: string): [number, number] => {
  const [year, month, date] = day.split("-").map(Number);
  return [new Date(year, month - 1, date).getTime(), new Date(year, month - 1, date + 1).getTime()];
};

const isBeforeEvening = (now: Date): boolean =>
  now.getHours() < EVENING_HOUR ||
  (now.getHours() === EVENING_HOUR && now.getMinutes() < EVENING_MINUTE);

const nextMorningAtMs = (): number => {
  const now = new Date();
  const target = new Date(now.getTime());
  target.setHours(0, 0, MORNING_SECOND, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target.getTime();
};

const nextEveningAtMs = (): number => {
  const now = new Date();
  const target = new Date(now.getTime());
  target.setHours(EVENING_HOUR, EVENING_MINUTE, 0, 0);
  if (target.getTime() <= now.getTime()) target.setDate(target.getDate() + 1);
  return target.getTime();
};

let morningTimer: ReturnType<typeof setTimeout> | null = null;
let eveningTimer: ReturnType<typeof setTimeout> | null = null;
let retryTimer: ReturnType<typeof setTimeout> | null = null;
let nextMorningAt: number | null = null;
let nextEveningAt: number | null = null;
let retryEvening = "";
let retryCount = 0;
let initialized = false;
let inFlight: Promise<void> | null = null;

const isEnabled = (): boolean => Boolean(store.get("system.neteaseDailySign.enabled"));
const isCatchUpEnabled = (): boolean =>
  Boolean(store.get("system.neteaseDailySign.catchUpOnLaunch"));
const isRetryEnabled = (): boolean => Boolean(store.get("system.neteaseDailySign.retryInWindow"));

const hasLogin = (): boolean => {
  const cookies = getNeteaseCookies();
  return Boolean(cookies.MUSIC_U && cookies.__csrf);
};

const notify = (level: "info" | "warn" | "error", message: string): void => {
  const mode = store.get("system.neteaseDailySign.notifyMode");
  if (mode === "off") return;
  const mainWindow = getMainWindow();
  const hasVisibleWindow = Boolean(
    mainWindow && !mainWindow.isDestroyed() && mainWindow.isVisible(),
  );
  if (mode === "toast" && hasVisibleWindow) {
    broadcast("dailySign:notice", { level, message });
    return;
  }
  if (Notification.isSupported()) {
    new Notification({ title: "网易云签到", body: message }).show();
  }
};

const notifyLogin = (): void => {
  const message = "网易云签到：请先登录网易云账号";
  addLog("warn", message);
  save();
  notify("warn", message);
};

const getState = (): DailySignState => {
  const tasks = {} as DailySignState["tasks"];
  for (const key of DAILY_SIGN_TASK_KEYS) {
    tasks[key] = {
      doneOn: stored.doneOn[key] ?? null,
      last: stored.last[key] ?? null,
    };
  }
  return {
    enabled: isEnabled(),
    running: Boolean(inFlight),
    loggedIn: hasLogin(),
    lastRunAt: stored.lastRunAt,
    nextMorningAt,
    nextEveningAt,
    tasks,
    logs: stored.logs.slice(-50),
  };
};

const broadcastState = (): void => {
  broadcast("dailySign:state", getState());
};

const call = async (
  action: string,
  params: Record<string, unknown> = {},
): Promise<Record<string, any>> => {
  try {
    const res = await callNetease("daily_sign", { action, ...params });
    return (res.body ?? {}) as Record<string, any>;
  } catch (error) {
    if (error instanceof NeteaseRequestError) {
      return (error.response.body ?? {}) as Record<string, any>;
    }
    throw error;
  }
};

const codeOf = (body: Record<string, any>): number => Number(body.code);

const loginBlocked = (code: number, label: string): TaskResult | null =>
  code === 301 ? { done: false, needLogin: true, message: `${label}：未登录` } : null;

const rejected = (code: number, label: string, body: Record<string, any>): TaskResult => ({
  done: false,
  message: `${label}：接口拒绝（${String(body.message || body.msg || code).slice(0, 200)}），等下次重试`,
});

const isSignEntry = (item: any, from: number, to: number): boolean =>
  Boolean(item) &&
  typeof item.time === "number" &&
  item.time >= from &&
  item.time < to &&
  typeof item.descript === "string" &&
  item.descript.startsWith(SIGN_ENTRY_PREFIX) &&
  item.growthPoint === SIGN_GROWTH_POINT;

const readLedger = async (day: string): Promise<LedgerResult> => {
  const [from, to] = dayBounds(day);
  const scanned: any[] = [];
  let pages = 0;
  let reachedEnd = false;

  for (let page = 0; page < LEDGER_MAX_PAGES; page++) {
    const body = await call("growthDetails", {
      limit: LEDGER_PAGE_SIZE,
      offset: page * LEDGER_PAGE_SIZE,
    });
    pages++;
    const code = codeOf(body);
    if (code !== 200) {
      return { code, message: String(body.message || body.msg || "").slice(0, 200) };
    }

    const details =
      body.data && Array.isArray(body.data.details) ? (body.data.details as any[]) : [];
    if (details.some((item) => isSignEntry(item, from, to))) {
      return { counted: true, pages };
    }
    scanned.push(...details);
    if (!body.data || body.data.hasMore !== true) {
      reachedEnd = true;
      break;
    }
  }

  const bracketed =
    scanned.some((item) => item && typeof item.time === "number" && item.time >= to) &&
    scanned.some((item) => item && typeof item.time === "number" && item.time < from);
  if (reachedEnd || bracketed) return { counted: false, pages };
  return { counted: null, pages };
};

const signDailyTask = async (): Promise<TaskResult> => {
  const body = await call("dailyTask");
  const code = codeOf(body);
  if (code === 200) return { done: true, message: "每日签到成功" };
  if (code === -2) return { done: true, message: "每日签到：今日已签" };
  return loginBlocked(code, "每日签到") ?? rejected(code, "每日签到", body);
};

const signYunbei = async (): Promise<TaskResult> => {
  const body = await call("yunbeiSign");
  const code = codeOf(body);
  if (code !== 200) return loginBlocked(code, "云贝签到") ?? rejected(code, "云贝签到", body);
  const sign = body.data && typeof body.data === "object" ? body.data.sign : undefined;
  if (sign === true) return { done: true, message: "云贝签到成功" };
  return { done: false, message: "云贝签到：sign 不为 true，等下次重试" };
};

const claimYunbeiStages = async (): Promise<TaskResult> => {
  const config = await call("yunbeiStageConfig");
  const code = codeOf(config);
  if (code !== 200) {
    return loginBlocked(code, "云贝连签奖励") ?? rejected(code, "云贝连签奖励", config);
  }
  const stages =
    config.data && Array.isArray(config.data.lotteryConfig) ? config.data.lotteryConfig : [];
  const pending = stages.filter(
    (stage: any) => stage && stage.baseLotteryId > 0 && stage.baseLotteryStatus === 0,
  );
  if (pending.length === 0) return { done: true, message: "云贝连签奖励：无待领" };

  let claimed = 0;
  for (const stage of pending) {
    const reply = await call("yunbeiStageClaim", { userLotteryId: stage.baseLotteryId });
    if (reply.data === true) claimed++;
  }
  return { done: true, message: `云贝连签奖励：已领取 ${claimed}/${pending.length}` };
};

const finalizeVipSign = async (): Promise<TaskResult> => {
  const target = dayKey(shiftDays(new Date(), -1));
  const ledger = await readLedger(target);
  if ("code" in ledger) {
    return (
      loginBlocked(ledger.code, "乐签终态") ?? {
        done: false,
        message: `乐签终态：接口拒绝（${ledger.message || ledger.code}）`,
      }
    );
  }
  if (ledger.counted === null) {
    return { done: false, message: `乐签 ${target} 无法判定：流水未覆盖当天` };
  }
  if (ledger.counted) return { done: true, message: `乐签 ${target} 已计入` };
  if (!stored.punchedOn.includes(target)) {
    return { done: true, message: `乐签 ${target} 无条目，但本机当天未参与打卡` };
  }
  return { done: true, message: `乐签 ${target} 未计入，已过当天无法补` };
};

const signVipMusic = async (): Promise<TaskResult> => {
  stored.lastPunchAt = Date.now();
  const body = await call("vipSign");
  const code = codeOf(body);
  if (code !== 200) {
    return loginBlocked(code, "乐签") ?? rejected(code, "乐签", body);
  }
  const today = dayKey(new Date());
  stored.punchedOn = [...new Set([...stored.punchedOn, today])].slice(-14);
  if (body.data !== true) {
    return { done: true, message: "乐签：本次未完成" };
  }
  return { done: true, message: "乐签：打卡已受理，晚间复核确认" };
};

const verifyVipSign = async (): Promise<TaskResult> => {
  const today = dayKey(new Date());
  const ledger = await readLedger(today);
  if ("code" in ledger) {
    return (
      loginBlocked(ledger.code, "乐签复核") ?? {
        done: false,
        message: `乐签复核：接口拒绝（${ledger.message || ledger.code}）`,
      }
    );
  }
  if (ledger.counted === true) return { done: true, message: "乐签复核：今日已计入" };
  if (ledger.counted === null) {
    return { done: false, message: "乐签复核：流水未覆盖当天，暂不补打" };
  }
  if (stored.lastPunchAt && Date.now() - stored.lastPunchAt < PUNCH_SETTLE_MS) {
    return { done: false, message: "乐签复核：打卡刚发出，流水尚未落地" };
  }

  const body = await call("vipSign");
  stored.lastPunchAt = Date.now();
  const code = codeOf(body);
  if (code !== 200) {
    return loginBlocked(code, "乐签补打") ?? rejected(code, "乐签补打", body);
  }
  return {
    done: true,
    message:
      body.data === true ? "乐签复核：今日无条目，补打已受理" : "乐签复核：今日无条目，补打未完成",
  };
};

const claimYunbeiTasks = async (): Promise<TaskResult> => {
  const body = await call("yunbeiTodo");
  const code = codeOf(body);
  if (code !== 200) return loginBlocked(code, "云贝任务") ?? rejected(code, "云贝任务", body);
  const tasks = Array.isArray(body.data) ? (body.data as any[]) : [];
  const completed = tasks.filter((task) => task && task.completed === true);
  if (completed.length === 0) return { done: true, message: "云贝任务：无待领" };

  let claimed = 0;
  for (const task of completed) {
    const reply = await call("yunbeiReceive", {
      period: task.period,
      userTaskId: task.userTaskId,
      depositCode: task.depositCode,
    });
    if (Number(reply.code) === 200 && reply.data === true) claimed++;
  }
  return { done: true, message: `云贝任务：已领取 ${claimed}/${completed.length} 项` };
};

const claimVipGrowth = async (): Promise<TaskResult> => {
  const body = await call("vipGrowth");
  const code = codeOf(body);
  if (code === 200 && body.data && body.data.result === true) {
    return { done: true, message: "VIP 成长值：领取成功" };
  }
  if (code === 200) return { done: true, message: "VIP 成长值：无待领" };
  return (
    loginBlocked(code, "VIP 成长值") ?? {
      done: false,
      message: "VIP 成长值：接口拒绝，等下次重试",
    }
  );
};

const TASKS: Record<DailySignTaskKey, () => Promise<TaskResult>> = {
  dailyTask: signDailyTask,
  yunbeiSign: signYunbei,
  yunbeiStage: claimYunbeiStages,
  vipSignFinal: finalizeVipSign,
  vipSign: signVipMusic,
  vipSignCheck: verifyVipSign,
  yunbeiTask: claimYunbeiTasks,
  vipGrowth: claimVipGrowth,
};

const executeTask = async (
  key: DailySignTaskKey,
  day: string,
): Promise<{ loginRequired: boolean }> => {
  if (stored.doneOn[key] === day) return { loginRequired: false };

  try {
    const result = await TASKS[key]();
    if (result.needLogin) {
      addLog("warn", result.message);
      save();
      notify("warn", result.message);
      return { loginRequired: true };
    }
    if (result.done) stored.doneOn[key] = day;
    stored.last[key] = { at: Date.now(), ok: result.done, message: result.message };
    addLog(result.done ? "info" : "warn", result.message);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    stored.last[key] = {
      at: Date.now(),
      ok: false,
      message: `本轮失败（按瞬态重试）：${message}`,
    };
    addLog("error", `${TASK_LABELS[key]}：本轮失败（按瞬态重试）：${message}`);
    neteaseLog.warn(`签到任务 ${key} 失败`, error);
  }
  save();
  return { loginRequired: false };
};

const runBatch = async (keys: DailySignTaskKey[], day: string): Promise<boolean> => {
  for (const key of keys) {
    const { loginRequired } = await executeTask(key, day);
    if (loginRequired) return true;
  }
  return false;
};

const runMorning = async (): Promise<boolean> => {
  if (!isEnabled()) return false;
  if (!hasLogin()) {
    notifyLogin();
    return false;
  }
  const loginRequired = await runBatch(MORNING_TASKS, dayKey(new Date()));
  stored.lastRunAt = Date.now();
  save();
  broadcastState();
  return loginRequired;
};

const runEvening = async (day: string): Promise<boolean> => {
  if (!isEnabled()) return false;
  if (!hasLogin()) {
    notifyLogin();
    return false;
  }
  const loginRequired = await runBatch([...MORNING_TASKS, ...NIGHT_TASKS], day);
  stored.lastRunAt = Date.now();
  save();
  broadcastState();
  return loginRequired;
};

const runMorningWithCatchUp = async (): Promise<void> => {
  const now = new Date();
  const yesterday = dayKey(shiftDays(now, -1));
  const punchedYesterday = stored.doneOn.vipSign === yesterday;

  await runMorning();

  if (!isCatchUpEnabled() || !punchedYesterday || !isBeforeEvening(now)) return;
  if (!hasLogin()) return;
  await runBatch(CLAIM_TASKS, yesterday);
  broadcastState();
};

const clearTimer = (timer: ReturnType<typeof setTimeout> | null): void => {
  if (timer) clearTimeout(timer);
};

const clearTimers = (): void => {
  clearTimer(morningTimer);
  clearTimer(eveningTimer);
  clearTimer(retryTimer);
  morningTimer = null;
  eveningTimer = null;
  retryTimer = null;
  nextMorningAt = null;
  nextEveningAt = null;
};

const scheduleRetry = (day: string): void => {
  if (!isEnabled() || !isRetryEnabled()) return;
  const missing = [...MORNING_TASKS, ...NIGHT_TASKS].some((key) => stored.doneOn[key] !== day);
  if (!missing) {
    retryCount = 0;
    return;
  }
  if (retryEvening !== day) {
    retryEvening = day;
    retryCount = 0;
  }
  if (retryCount >= RETRY_MAX) return;

  const delay = RETRY_MINUTES * 2 ** retryCount * 60 * 1000;
  if (dayKey(new Date(Date.now() + delay)) !== day) return;
  retryCount++;

  clearTimer(retryTimer);
  retryTimer = setTimeout(() => {
    retryTimer = null;
    void runEvening(day).then((loginRequired) => {
      if (!loginRequired) scheduleRetry(day);
    });
  }, delay);
};

const scheduleMorning = (): void => {
  clearTimer(morningTimer);
  if (!isEnabled()) {
    morningTimer = null;
    nextMorningAt = null;
    return;
  }
  nextMorningAt = nextMorningAtMs();
  morningTimer = setTimeout(
    () => {
      morningTimer = null;
      nextMorningAt = null;
      void runMorningWithCatchUp().then(() => {
        scheduleMorning();
        scheduleEvening();
      });
    },
    Math.max(0, nextMorningAt - Date.now()),
  );
};

const scheduleEvening = (): void => {
  clearTimer(eveningTimer);
  if (!isEnabled()) {
    eveningTimer = null;
    nextEveningAt = null;
    return;
  }
  nextEveningAt = nextEveningAtMs();
  eveningTimer = setTimeout(
    () => {
      eveningTimer = null;
      nextEveningAt = null;
      const day = dayKey(new Date());
      retryEvening = day;
      retryCount = 0;
      void runEvening(day).then((loginRequired) => {
        scheduleEvening();
        if (!loginRequired) scheduleRetry(day);
      });
    },
    Math.max(0, nextEveningAt - Date.now()),
  );
};

const scheduleAll = (): void => {
  clearTimers();
  if (!isEnabled()) return;
  scheduleMorning();
  scheduleEvening();
};

const runExclusive = (task: () => Promise<void>): Promise<void> => {
  if (inFlight) return inFlight;
  inFlight = task().finally(() => {
    inFlight = null;
    broadcastState();
  });
  return inFlight;
};

const runStartupFlow = async (): Promise<void> => {
  await runMorningWithCatchUp();
  scheduleAll();
  const now = new Date();
  if (!isBeforeEvening(now)) {
    const day = dayKey(now);
    retryEvening = day;
    retryCount = 0;
    const loginRequired = await runEvening(day);
    if (!loginRequired) scheduleRetry(day);
  }
};

/** 启动签到服务；应用启动后调用一次 */
export const initNeteaseDailySign = (): void => {
  if (initialized) return;
  initialized = true;
  app.on("before-quit", clearTimers);
  if (isEnabled()) void runExclusive(runStartupFlow);
};

/** 开关变化时同步调度 */
export const setDailySignEnabled = (enabled: boolean): void => {
  if (!enabled) {
    clearTimers();
    broadcastState();
    return;
  }
  if (!initialized) return;
  if (inFlight) {
    void inFlight.then(() => {
      if (isEnabled() && !morningTimer && !eveningTimer) scheduleAll();
    });
    return;
  }
  void runExclusive(runStartupFlow);
};

/** 供设置页读取状态 */
export const getDailySignState = (): DailySignState => getState();

/** 手动执行一次完整签到 */
export const runDailySignNow = async (): Promise<{
  ok: boolean;
  state: DailySignState;
  summary: string;
}> => {
  let ranEvening = false;
  let loggedIn = true;
  await runExclusive(async () => {
    if (!hasLogin()) {
      loggedIn = false;
      notifyLogin();
      return;
    }
    const now = new Date();
    await runMorning();
    if (!isBeforeEvening(now)) {
      ranEvening = true;
      await runEvening(dayKey(now));
    }
  });
  return {
    ok: loggedIn,
    state: getState(),
    summary: !loggedIn
      ? "未登录，请先在网易云登录"
      : ranEvening
        ? "已执行晨批与晚批"
        : "已执行晨批，晚批 21:30 后执行",
  };
};

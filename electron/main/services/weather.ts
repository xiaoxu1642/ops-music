import fs from "node:fs";
import path from "node:path";
import { net, safeStorage } from "electron";
import { writeFileSync as atomicWriteSync } from "atomically";
import type {
  WeatherAdvice,
  WeatherAlert,
  WeatherApi,
  WeatherErrorCode,
  WeatherHour,
  WeatherIconKey,
  WeatherKeyResult,
  WeatherResult,
  WeatherFetchOptions,
  WeatherSnapshot,
} from "@shared/types/weather";
import { store } from "@main/store";
import { getAppCacheDir } from "@main/utils/config";
import { configDir } from "@main/utils/paths";
import { weatherLog } from "@main/utils/logger";

const API_URL = "https://uapis.cn/api/v1/misc/weather";
const REQUEST_TIMEOUT_MS = 8000;
const FORCE_INTERVAL_MS = 60_000;
const FORCE_COOLDOWN_MS = 5 * 60_000;
const DAILY_FORCE_LIMIT = 20;
const STALE_THRESHOLD_MS = 6 * 60 * 60_000;
/** 自动取数的磁盘快照新鲜度阈值：新鲜则跳过网络请求 */
const AUTO_FRESH_MS = 30 * 60_000;
const QUOTA_MIN_REMAINING = 60;
const QUOTA_UNKNOWN = -1;
const MINUTELY_LIMIT = 60;
const FILE_MODE = 0o600;

interface QuotaState {
  remaining: number;
  updatedAt: number | null;
}

interface StoredSnapshot {
  snapshot: WeatherSnapshot;
  quota: QuotaState;
  forceCount: number;
  forceDay: string;
}

type ProviderJson = Record<string, unknown>;

/** 取数流程内部结果，携带配额状态供成功路径落盘 */
type FetchOutcome =
  | { ok: true; snapshot: WeatherSnapshot; quota: QuotaState }
  | { ok: false; error: WeatherErrorCode };

/** Key 读写状态 */
interface KeyStatus {
  key: string | null;
}

/** 天气快照缓存目录，缓存管理页与服务端共用 */
export const weatherCacheDir = (): string => path.join(getAppCacheDir(), "weather");
const snapshotDir = weatherCacheDir;
const snapshotPath = (): string => path.join(snapshotDir(), "snapshot.json");
const keyPath = (): string => path.join(configDir, "weather-key.bin");
/** 配额计数放配置目录：清缓存或切城市不会重置每日上限 */
const quotaPath = (): string => path.join(configDir, "weather-quota.json");

let startupFetched = false;
let inflight: Promise<FetchOutcome> | null = null;
let lastFailAt = 0;
let lastFailCode: WeatherErrorCode | null = null;
let lastForceAt = 0;
let forceCount = 0;
let forceDay = "";
let keyStatus: KeyStatus | null = null;
let quota: QuotaState = { remaining: QUOTA_UNKNOWN, updatedAt: null };
let memorySnapshot: StoredSnapshot | null = null;
let diskLoaded = false;

/** 本地日期（YYYY-MM-DD），按自然日统计手动刷新次数 */
const todayKey = (): string => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(
    now.getDate(),
  ).padStart(2, "0")}`;
};

const record = (value: unknown): ProviderJson | null =>
  value && typeof value === "object" && !Array.isArray(value) ? (value as ProviderJson) : null;

const num = (value: unknown): number | undefined =>
  typeof value === "number" && Number.isFinite(value) ? value : undefined;

const text = (value: unknown): string => (typeof value === "string" ? value : "");

/** 无时区本地时间串按北京时间解析，兼容带秒与不带秒 */
export const parseChinaTime = (value: unknown): number | null => {
  if (typeof value !== "string" || !value.trim()) return null;
  let normalized = value.trim().replace(" ", "T");
  if (/[+-]\d{2}:\d{2}$/.test(normalized)) {
    return Number.isFinite(Date.parse(normalized)) ? Date.parse(normalized) : null;
  }
  if (/T\d{2}:\d{2}$/.test(normalized)) normalized = `${normalized}:00`;
  const parsed = Date.parse(`${normalized}+08:00`);
  return Number.isFinite(parsed) ? parsed : null;
};

/** 剔除末尾「市」，保留少数民族地区等短名原样 */
export const shortName = (name: string): string =>
  name.endsWith("市") && name.length >= 3 ? name.slice(0, -1) : name;

const ICON_GROUPS: Array<[WeatherIconKey, Set<string>]> = [
  ["clear", new Set(["100", "150"])],
  ["partly-cloudy", new Set(["101", "102", "103", "151", "152", "153"])],
  ["overcast", new Set(["104"])],
  ["rain", new Set(["300", "301", "305", "306", "309", "314", "399", "350", "351"])],
  ["heavy-rain", new Set(["307", "308", "310", "311", "312", "315", "316", "317", "318"])],
  ["thunderstorm", new Set(["302", "303", "304"])],
  ["snow", new Set(["400", "401", "402", "403", "408", "409", "410", "499"])],
  ["sleet", new Set(["404", "405", "406", "456"])],
  ["fog", new Set(["500", "501", "509", "510", "514", "515"])],
  ["haze", new Set(["502", "503", "504", "507", "508", "511", "512", "513"])],
];

const TEXT_ICONS: Array<[WeatherIconKey, string[]]> = [
  ["heavy-rain", ["暴雨"]],
  ["thunderstorm", ["雷"]],
  ["sleet", ["雨夹雪"]],
  ["rain", ["雨"]],
  ["snow", ["雪"]],
  ["fog", ["雾"]],
  ["haze", ["霾", "沙尘"]],
  ["clear", ["晴"]],
  ["partly-cloudy", ["多云", "少云"]],
  ["overcast", ["阴"]],
  ["wind", ["风"]],
];

/** 图标代码映射，未知代码用天气文本关键词兜底 */
export const mapWeatherIcon = (code: unknown, weatherText: string): WeatherIconKey => {
  const iconCode = typeof code === "string" || typeof code === "number" ? String(code) : "";
  if (/^2\d\d$/.test(iconCode)) return "wind";
  for (const [icon, codes] of ICON_GROUPS) {
    if (codes.has(iconCode)) return icon;
  }
  for (const [icon, keywords] of TEXT_ICONS) {
    if (keywords.some((keyword) => weatherText.includes(keyword))) return icon;
  }
  return "unknown";
};

const NIGHT_ICONS = new Set(["150", "151", "152", "153", "350", "351", "456", "457"]);

/** 上游 life_indices 键名与中文展示名对照 */
const LIFE_INDEX_LABELS: Record<string, string> = {
  clothing: "穿衣指数",
  uv: "紫外线指数",
  car_wash: "洗车指数",
  drying: "晾晒指数",
  air_conditioner: "空调开启指数",
  cold_risk: "感冒指数",
  exercise: "运动指数",
  comfort: "舒适度指数",
  travel: "出行指数",
  fishing: "钓鱼指数",
  allergy: "过敏指数",
  sunscreen: "防晒指数",
  mood: "心情指数",
  beer: "啤酒指数",
  umbrella: "雨伞指数",
  traffic: "交通指数",
  air_purifier: "空气净化器指数",
  pollen: "花粉扩散指数",
};

/** 按天气文本挑最相关的生活指数候选键 */
const pickAdviceKeys = (weatherText: string): string[] => {
  if (weatherText.includes("雨")) return ["umbrella", "clothing", "car_wash", "drying"];
  if (weatherText.includes("雪")) return ["clothing", "cold_risk", "travel", "car_wash"];
  if (/晴|多云|少云/.test(weatherText)) return ["uv", "sunscreen", "exercise", "clothing"];
  return ["clothing", "comfort", "exercise", "travel"];
};

/** 候选不足 4 条时按此顺序补足的常见项 */
const COMMON_ADVICE_KEYS = [
  "umbrella",
  "clothing",
  "exercise",
  "comfort",
  "travel",
  "cold_risk",
  "drying",
  "car_wash",
  "uv",
  "traffic",
  "air_conditioner",
  "fishing",
  "allergy",
  "mood",
  "beer",
  "air_purifier",
  "pollen",
  "sunscreen",
];

/** 仅 HH:mm 的日出日落按北京时间解析到指定日期 */
const parseChinaClock = (value: unknown, dayMs: number): number | null => {
  if (typeof value !== "string" || !/^\d{1,2}:\d{2}$/.test(value.trim())) return null;
  const [hour, minute] = value.trim().split(":").map(Number);
  const chinaDate = new Date(dayMs + 8 * 60 * 60_000);
  return (
    Date.UTC(
      chinaDate.getUTCFullYear(),
      chinaDate.getUTCMonth(),
      chinaDate.getUTCDate(),
      hour,
      minute,
    ) -
    8 * 60 * 60_000
  );
};

/** 日出日落缺失时按夜间图标码推断，仍缺失则默认白天 */
const resolveIsDay = (payload: ProviderJson, iconCode: string, now: number): boolean => {
  const forecast = Array.isArray(payload.forecast) ? record(payload.forecast[0]) : null;
  if (forecast) {
    const sunrise = parseChinaClock(forecast.sunrise, now);
    const sunset = parseChinaClock(forecast.sunset, now);
    if (sunrise !== null && sunset !== null) return now >= sunrise && now < sunset;
  }
  return NIGHT_ICONS.has(iconCode) ? false : true;
};

/** 上游响应归一化为渲染层可用的只读快照 */
export const normalizeWeather = (
  payload: ProviderJson,
  fetchedAt = Date.now(),
  manualCity = "",
): WeatherSnapshot => {
  const weatherText = text(payload.weather);
  const iconCode =
    typeof payload.weather_icon === "string" || typeof payload.weather_icon === "number"
      ? String(payload.weather_icon)
      : "";
  const city = text(payload.city) || manualCity.trim() || "未知城市";
  const location: WeatherSnapshot["location"] = {
    name: city,
    shortName: shortName(city),
    source: manualCity.trim() ? "manual" : "auto",
  };
  const district = text(payload.district);
  const province = text(payload.province);
  if (district) location.district = district;
  if (province) location.province = province;

  const temperature: WeatherSnapshot["temperature"] = {
    currentC: num(payload.temperature) ?? 0,
  };
  const feelsLike = num(payload.feels_like);
  const high = num(payload.temp_max);
  const low = num(payload.temp_min);
  if (feelsLike !== undefined) temperature.feelsLikeC = feelsLike;
  if (high !== undefined) temperature.highC = high;
  if (low !== undefined) temperature.lowC = low;

  const snapshot: WeatherSnapshot = {
    location,
    fetchedAt,
    observedAt: parseChinaTime(payload.report_time),
    stale: false,
    lastError: null,
    condition: {
      icon: mapWeatherIcon(iconCode, weatherText),
      text: weatherText,
      isDay: resolveIsDay(payload, iconCode, fetchedAt),
    },
    temperature,
    hourly: [],
    alerts: [],
  };

  const humidity = num(payload.humidity);
  if (humidity !== undefined) snapshot.humidity = humidity;

  const hourlyForecast = Array.isArray(payload.hourly_forecast) ? payload.hourly_forecast : [];
  const firstHour = record(hourlyForecast[0]);
  const windDirection = text(payload.wind_direction);
  const windPower = text(payload.wind_power);
  if (windDirection || windPower || firstHour) {
    const wind: NonNullable<WeatherSnapshot["wind"]> = {
      direction: windDirection,
      power: windPower,
    };
    const speed = firstHour ? num(firstHour.wind_speed) : undefined;
    if (speed !== undefined) wind.speedKph = speed;
    snapshot.wind = wind;
  }

  const aqi = num(payload.aqi);
  if (aqi !== undefined) {
    const air: NonNullable<WeatherSnapshot["air"]> = {
      aqi,
      category: text(payload.aqi_category),
    };
    const primary = text(payload.aqi_primary);
    if (primary) air.primary = primary;
    snapshot.air = air;
  }

  const minutely = record(payload.minutely_precip);
  if (minutely) {
    const granularity = num(minutely.granularity_minutes);
    const data = Array.isArray(minutely.data) ? minutely.data : [];
    if (granularity && granularity > 0 && data.length > 0) {
      const limit = Math.min(Math.ceil(MINUTELY_LIMIT / granularity), data.length);
      const points = data.slice(0, limit).map(record);
      const precip = points.map((point) => num(point?.precip) ?? 0);
      const type = text(points[0]?.type);
      snapshot.minutely = {
        summary: text(minutely.summary),
        granularityMinutes: granularity,
        precip,
        type: type === "snow" ? "snow" : "rain",
      };
    }
  }

  const hours: WeatherHour[] = [];
  for (const raw of hourlyForecast.slice(0, 24)) {
    const hour = record(raw);
    if (!hour) continue;
    const at = parseChinaTime(hour.time);
    if (at === null) continue;
    const hourWeather = text(hour.weather);
    const entry: WeatherHour = {
      at,
      temperatureC: num(hour.temperature) ?? 0,
      // 优先上游逐小时 icon 码，缺失时按小时天气文本兜底
      icon: mapWeatherIcon(hour.weather_icon, hourWeather || weatherText),
      text: hourWeather,
    };
    const pop = num(hour.pop);
    if (pop !== undefined) entry.pop = pop;
    hours.push(entry);
  }
  snapshot.hourly = hours;

  const alerts: WeatherAlert[] = [];
  if (Array.isArray(payload.alerts)) {
    for (const raw of payload.alerts) {
      const alert = record(raw);
      if (!alert) continue;
      const entry: WeatherAlert = {
        type: text(alert.type),
        level: text(alert.level),
        text: text(alert.text),
      };
      const publisher = text(alert.publisher);
      const publishTime = text(alert.publish_time);
      const guidance = Array.isArray(alert.guidance)
        ? alert.guidance.map(text).filter(Boolean)
        : [];
      if (publisher) entry.publisher = publisher;
      if (publishTime) entry.publishTime = publishTime;
      if (guidance.length) entry.guidance = guidance;
      alerts.push(entry);
    }
  }
  snapshot.alerts = alerts;

  const indices = record(payload.life_indices);
  if (indices) {
    const advice: WeatherAdvice[] = [];
    const addAdvice = (key: string): void => {
      if (advice.some((item) => item.key === key)) return;
      const entry = record(indices[key]);
      if (!entry) return;
      const brief = text(entry.brief);
      const adviceText = text(entry.advice);
      if (!brief && !adviceText) return;
      const item: WeatherAdvice = { key, label: LIFE_INDEX_LABELS[key] ?? key, brief };
      if (adviceText) item.adviceText = adviceText;
      advice.push(item);
    };
    for (const key of pickAdviceKeys(weatherText)) addAdvice(key);
    for (const key of COMMON_ADVICE_KEYS) {
      if (advice.length >= 4) break;
      addAdvice(key);
    }
    if (advice.length) snapshot.advice = advice.slice(0, 4);
  }
  return snapshot;
};

/** HTTP 状态码与超时映射为业务错误码 */
export const mapHttpError = (status: number, hasCity: boolean): WeatherErrorCode => {
  if (status === 401) return "invalid-key";
  if (status === 402 || status === 403) return "quota";
  if (status === 429) return "rate-limited";
  if (status === 404) return hasCity ? "invalid-city" : "no-location";
  if (status >= 500) return "network";
  return "unknown";
};

/** 覆盖内存中的配额字段（两个持久化文件共用读取逻辑） */
const applyQuotaFields = (data: {
  forceCount?: number;
  forceDay?: string;
  quota?: QuotaState;
}): void => {
  if (typeof data.forceCount === "number") forceCount = data.forceCount;
  if (typeof data.forceDay === "string") forceDay = data.forceDay;
  if (data.quota) quota = data.quota;
};

/** 懒加载磁盘快照与加密 Key */
const loadStoredSnapshot = (): void => {
  if (diskLoaded) return;
  diskLoaded = true;
  try {
    const stored = JSON.parse(fs.readFileSync(snapshotPath(), "utf-8")) as StoredSnapshot;
    if (stored && stored.snapshot && typeof stored.snapshot === "object") {
      memorySnapshot = stored;
      applyQuotaFields(stored);
    }
  } catch {
    // 快照缺失或损坏均视为无快照
  }
  // 配额文件优先：计数在失败期间也持续落盘，重启后不被旧快照覆盖
  try {
    const q = JSON.parse(fs.readFileSync(quotaPath(), "utf-8")) as {
      forceCount?: number;
      forceDay?: string;
      quota?: QuotaState;
    };
    applyQuotaFields(q);
  } catch {
    // 配额缺失属首次启动
  }
  try {
    const encrypted = fs.readFileSync(keyPath());
    if (encrypted.length > 0) keyStatus = { key: safeStorage.decryptString(encrypted) };
  } catch (err) {
    // 未配置 key 时文件不存在，属正常情况
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
      weatherLog.warn("天气 API Key 读取失败", err);
    }
  }
};

/** 读取 Key 状态并按需解密落盘 Key */
const getKeyStatus = (): KeyStatus => {
  loadStoredSnapshot();
  if (keyStatus) return keyStatus;
  keyStatus = { key: null };
  return keyStatus;
};

/** 配额计数单独落盘（配置目录，不受清缓存影响），失败路径也写，重启后仍生效 */
const persistQuota = (): void => {
  try {
    fs.mkdirSync(configDir, { recursive: true });
    atomicWriteSync(quotaPath(), JSON.stringify({ forceCount, forceDay, quota }), {
      mode: FILE_MODE,
    });
  } catch (err) {
    weatherLog.warn("天气配额落盘失败", err);
  }
};

/** 持久化归一化快照与配额状态（配额文件同步写，保证两文件配额一致） */
const persist = (snapshot: WeatherSnapshot): void => {
  const stored: StoredSnapshot = {
    snapshot: { ...snapshot, stale: false, lastError: null },
    quota,
    forceCount,
    forceDay,
  };
  try {
    fs.mkdirSync(snapshotDir(), { recursive: true });
    atomicWriteSync(snapshotPath(), JSON.stringify(stored), { mode: FILE_MODE });
    persistQuota();
  } catch (err) {
    weatherLog.warn("天气快照写入失败", err);
  }
};

/** 配额闸门：解析 Ratellimit 的月度剩余，头缺失记 unknown 不阻塞 */
const parseQuota = (headers: Headers): QuotaState => {
  const raw = headers.get("ratellimit") ?? headers.get("ratelimit");
  if (!raw) return quota;
  const match = raw.match(/visitor-quota\s*;\s*r=(\d+)/);
  if (!match) return quota;
  const remaining = Number(match[1]);
  if (!Number.isFinite(remaining)) return quota;
  if (remaining !== quota.remaining) weatherLog.info(`天气额度剩余 ${remaining}`);
  return { remaining, updatedAt: Date.now() };
};

const quotaAllowsAutoFetch = (): boolean => {
  if (quota.remaining === QUOTA_UNKNOWN || quota.remaining >= QUOTA_MIN_REMAINING) return true;
  weatherLog.info("天气额度不足，跳过自动取数");
  return false;
};

const buildUrl = (city: string): string => {
  const params = new URLSearchParams({
    extended: "true",
    forecast: "true",
    hourly: "true",
    minutely: "true",
    indices: "true",
    lang: "zh",
  });
  if (city) params.set("city", city);
  return `${API_URL}?${params.toString()}`;
};

/** 构造鉴权头；未配置 Key 时使用访客额度 */
const authHeaders = (): Record<string, string> => {
  const { key } = getKeyStatus();
  return key ? { Authorization: `Bearer ${key}` } : {};
};

/** 判断网络异常是否为超时 */
const isTimeoutError = (err: unknown): boolean =>
  err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError");

/** 执行一次天气请求，成功返回归一化快照与配额状态 */
const fetchWeather = async (city: string): Promise<FetchOutcome> => {
  try {
    const response = await net.fetch(buildUrl(city), {
      headers: authHeaders(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    quota = parseQuota(response.headers);
    if (!response.ok) {
      weatherLog.warn(`天气请求失败：HTTP ${response.status}`);
      const body = await response.text().catch(() => "");
      if (body) weatherLog.debug(`天气错误响应：${body.slice(0, 500)}`);
      return { ok: false, error: mapHttpError(response.status, Boolean(city)) };
    }
    let payload: ProviderJson;
    try {
      payload = (await response.json()) as ProviderJson;
    } catch {
      return { ok: false, error: "invalid-response" };
    }
    if (!record(payload) || num(payload.temperature) === undefined) {
      return { ok: false, error: "invalid-response" };
    }
    const fetchedAt = Date.now();
    return { ok: true, snapshot: normalizeWeather(payload, fetchedAt, city), quota };
  } catch (err) {
    weatherLog.warn(isTimeoutError(err) ? "天气请求超时" : "天气网络请求失败", err);
    return { ok: false, error: isTimeoutError(err) ? "timeout" : "network" };
  }
};

/** 带单飞的取数入口，失败只更新冷却状态 */
const runFetch = (city: string): Promise<FetchOutcome> => {
  if (!inflight) {
    inflight = fetchWeather(city).finally(() => {
      inflight = null;
    });
  }
  return inflight;
};

/** 快照带年龄标记返回，不修改持久化内容 */
const staleWithError = (error: WeatherErrorCode | null): WeatherResult => {
  const stored = memorySnapshot;
  if (!stored) return { ok: false, error: error ?? "unknown" };
  const stale = stored.snapshot.fetchedAt + STALE_THRESHOLD_MS < Date.now();
  return { ok: true, data: { ...stored.snapshot, stale, lastError: error } };
};

/** 取当前天气，仅启动首次与用户主动操作触发网络请求 */
export const getWeather = async (options: WeatherFetchOptions = {}): Promise<WeatherResult> => {
  if (store.get("weather.enabled") === false) {
    weatherLog.info("天气功能已关闭，跳过取数");
    return { ok: false, error: "disabled" };
  }
  loadStoredSnapshot();
  const city = text(store.get("weather.city")).trim();
  const force = Boolean(options.force);
  const now = Date.now();

  if (force) {
    if (forceDay !== todayKey()) {
      forceDay = todayKey();
      forceCount = 0;
    }
    // 最近一次取数（含失败的手动刷新）都要计入 60s 间隔，避免失败后连点烧额度
    const lastFetchAt = Math.max(memorySnapshot?.snapshot.fetchedAt ?? 0, lastForceAt);
    if (now - lastFetchAt < FORCE_INTERVAL_MS) {
      weatherLog.info("手动刷新间隔不足，返回快照");
      return staleWithError(null);
    }
    if (forceCount >= DAILY_FORCE_LIMIT) {
      weatherLog.info("手动刷新已达每日上限，返回快照");
      return staleWithError(null);
    }
    forceCount += 1;
    lastForceAt = now;
    // 计数立即落盘：本次刷新失败时，重启不会把每日上限重置回旧值
    persistQuota();
  } else {
    // 启动后已有快照：保留最近一次失败原因，直到下一次取数成功
    if (startupFetched) return staleWithError(lastFailCode);
    if (lastFailAt && now - lastFailAt < FORCE_COOLDOWN_MS) {
      weatherLog.info("天气取数失败冷却中，返回快照");
      return staleWithError(lastFailCode);
    }
    if (!quotaAllowsAutoFetch()) return staleWithError("quota");
    // 磁盘快照足够新鲜时直接复用：避免每次冷启动都发一次外部请求
    const freshAt = memorySnapshot?.snapshot.fetchedAt ?? 0;
    if (now - freshAt < AUTO_FRESH_MS) {
      startupFetched = true;
      weatherLog.info("天气快照足够新鲜，跳过自动取数");
      return staleWithError(null);
    }
  }

  const outcome = await runFetch(city);
  if (outcome.ok) {
    memorySnapshot = {
      snapshot: outcome.snapshot,
      quota,
      forceCount,
      forceDay: forceDay || todayKey(),
    };
    startupFetched = true;
    lastFailAt = 0;
    lastFailCode = null;
    persist(outcome.snapshot);
    weatherLog.info("天气快照已更新");
    return { ok: true, data: outcome.snapshot };
  }
  lastFailAt = Date.now();
  lastFailCode = outcome.error;
  weatherLog.info(`天气取数失败：${outcome.error}`);
  return staleWithError(outcome.error);
};

/**
 * 配置变更后失效快照
 * @param options.refetch - 允许下一次 get 重新取数
 * @param options.dropSnapshot - 仅城市变更时丢弃旧城市数据
 */
export const invalidate = (options: { refetch?: boolean; dropSnapshot?: boolean } = {}): void => {
  // 不重置失败冷却：冷却是防请求风暴闸门，配置写操作不应取消它
  if (options.refetch) startupFetched = false;
  if (!options.dropSnapshot) return;
  memorySnapshot = null;
  diskLoaded = false;
  try {
    fs.rmSync(snapshotDir(), { recursive: true, force: true });
  } catch (err) {
    weatherLog.warn("天气快照清理失败", err);
  }
  weatherLog.info("天气快照已失效");
};

/** 是否已配置 API Key */
export const hasKey = async (): Promise<boolean> => Boolean(getKeyStatus().key);

/** 保存 API Key；系统不支持加密时仅保留在内存 */
export const setKey = async (key: string): Promise<WeatherKeyResult> => {
  const trimmed = key.trim();
  if (!trimmed) return { success: false, error: "invalid-key" };
  const noSafeStorage = !safeStorage.isEncryptionAvailable();
  keyStatus = { key: trimmed };
  if (!noSafeStorage) {
    try {
      fs.mkdirSync(configDir, { recursive: true });
      atomicWriteSync(keyPath(), safeStorage.encryptString(trimmed), { mode: FILE_MODE });
      weatherLog.info("天气 API Key 已加密保存");
    } catch (err) {
      weatherLog.warn("天气 API Key 写入失败，仅保留在内存", err);
    }
  } else {
    weatherLog.info("系统不支持安全存储，天气 API Key 仅本次会话有效");
  }
  // Key 更换即全新凭证：旧失败原因失去意义，重置冷却让新 Key 立即生效
  invalidate({ refetch: true });
  lastFailAt = 0;
  lastFailCode = null;
  return { success: true };
};

/** 清除 API Key（内存与磁盘）；快照保留，不清空已显示的数据 */
export const clearKey = async (): Promise<void> => {
  keyStatus = { key: null };
  try {
    fs.rmSync(keyPath(), { force: true });
    weatherLog.info("天气 API Key 已清除");
  } catch (err) {
    weatherLog.warn("天气 API Key 清除失败", err);
  }
};

/** 用基础请求校验 Key；401 不计费且不清 key */
export const testKey = async (): Promise<WeatherKeyResult> => {
  try {
    const response = await net.fetch(API_URL, {
      headers: authHeaders(),
      signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    });
    if (!response.ok) {
      const body = await response.text().catch(() => "");
      if (body) weatherLog.debug(`天气 Key 校验响应：${body.slice(0, 500)}`);
      return { success: false, error: mapHttpError(response.status, false) };
    }
    return { success: true };
  } catch (err) {
    weatherLog.warn(isTimeoutError(err) ? "天气 Key 校验超时" : "天气 Key 校验失败", err);
    return { success: false, error: isTimeoutError(err) ? "timeout" : "network" };
  }
};

/** 天气服务暴露给 IPC 的接口，与 WeatherApi 契约对齐 */
export const weatherApi: WeatherApi = {
  get: getWeather,
  hasKey,
  setKey,
  clearKey,
  testKey,
};

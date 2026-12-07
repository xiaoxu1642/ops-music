import type { IpcResponse } from "./player";

/** 天气图标语义键；渲染层映射 lucide 图标，不使用远程图标 */
export type WeatherIconKey =
  | "clear"
  | "partly-cloudy"
  | "overcast"
  | "wind"
  | "rain"
  | "heavy-rain"
  | "thunderstorm"
  | "snow"
  | "sleet"
  | "fog"
  | "haze"
  | "unknown";

/** 天气位置 */
export interface WeatherLocation {
  /** 完整城市名，如"南京市" */
  name: string;
  /** 收起态短名：去掉末尾"市"（长度 ≥ 3 时），如"南京" */
  shortName: string;
  /** 区县级补充，仅 IP 定位时可能返回 */
  district?: string;
  /** 省级补充 */
  province?: string;
  source: "auto" | "manual";
}

/** 天气预警 */
export interface WeatherAlert {
  /** 预警类型，如"强对流" */
  type: string;
  /** 预警级别，如"黄色" */
  level: string;
  /** 预警正文 */
  text: string;
  /** 发布单位；上游缺失时不带 */
  publisher?: string;
  /** 发布时间原串（展示用）；上游缺失时不带 */
  publishTime?: string;
  /** 防御指南逐条文案；上游缺失时不带 */
  guidance?: string[];
}

/** 生活指数建议项 */
export interface WeatherAdvice {
  /** 指数键，如 umbrella / clothing */
  key: string;
  /** 指数中文名，如"雨伞指数" */
  label: string;
  /** 指数简要结论 */
  brief: string;
  /** 详细建议文案；上游缺失时不带 */
  adviceText?: string;
}

/** 逐小时预报 */
export interface WeatherHour {
  /** 预报时刻（epoch ms，由 +08:00 本地串解析） */
  at: number;
  temperatureC: number;
  icon: WeatherIconKey;
  text: string;
  /** 降水概率 0-100；上游可能缺失 */
  pop?: number;
}

/** 归一化天气快照 */
export interface WeatherSnapshot {
  location: WeatherLocation;
  /** 主进程成功取数时间（epoch ms） */
  fetchedAt: number;
  /** 上游 report_time（epoch ms）；缺失为 null */
  observedAt: number | null;
  /** true = 数据年龄超过提示阈值（6h）；仅用于提示，不会导致胶囊隐藏 */
  stale: boolean;
  /** 最近一次取数失败的原因（成功时为 null）；数据仍来自磁盘快照 */
  lastError: WeatherErrorCode | null;
  condition: { icon: WeatherIconKey; text: string; isDay: boolean };
  temperature: { currentC: number; feelsLikeC?: number; highC?: number; lowC?: number };
  /** 相对湿度 0-100 */
  humidity?: number;
  wind?: { direction: string; power: string; speedKph?: number };
  air?: { aqi: number; category: string; primary?: string };
  /** 分钟级降水：等间隔强度序列（mm/点），不携带绝对时间 */
  minutely?: {
    summary: string;
    granularityMinutes: number;
    precip: number[];
    type: "rain" | "snow";
  };
  /** 逐小时，最多 24 条；首条为当前小时 */
  hourly: WeatherHour[];
  /** 无预警时为空数组 */
  alerts: WeatherAlert[];
  /** 生活指数建议，按当前天气挑选最多 4 条；上游缺失时为空 */
  advice?: WeatherAdvice[];
}

export type WeatherErrorCode =
  | "disabled"
  | "no-location"
  | "invalid-city"
  | "invalid-key"
  | "timeout"
  | "network"
  | "quota"
  | "rate-limited"
  | "invalid-response"
  | "unknown";

export type WeatherResult =
  { ok: true; data: WeatherSnapshot } | { ok: false; error: WeatherErrorCode };

/** key 操作结果 */
export type WeatherKeyResult = IpcResponse<void>;

/** 取数选项：force=true 仅用于用户主动刷新 */
export interface WeatherFetchOptions {
  force?: boolean;
}

/** 天气 API（preload 暴露给渲染层） */
export interface WeatherApi {
  /** 取当前天气；force=true 仅用于用户主动刷新（受 60s 与每日 20 次限制） */
  get: (options?: WeatherFetchOptions) => Promise<WeatherResult>;
  /** 是否已配置 API Key */
  hasKey: () => Promise<boolean>;
  /** 保存 key（safeStorage 加密落盘；不可用时仅内存） */
  setKey: (key: string) => Promise<WeatherKeyResult>;
  clearKey: () => Promise<void>;
  /** 用基础请求校验 key；失败（401）不计费 */
  testKey: () => Promise<WeatherKeyResult>;
}

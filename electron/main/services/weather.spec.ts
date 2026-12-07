import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  store: { get: vi.fn() },
  readFileSync: vi.fn(() => {
    throw new Error("ENOENT");
  }),
  net: { fetch: vi.fn() },
  safeStorage: {
    isEncryptionAvailable: vi.fn(() => true),
    encryptString: vi.fn((value: string) => Buffer.from(value)),
    decryptString: vi.fn((value: Buffer) => value.toString("utf-8")),
  },
}));

vi.mock("@main/store", () => ({ store: mocks.store }));
vi.mock("electron", () => ({
  net: mocks.net,
  safeStorage: mocks.safeStorage,
  app: { getPath: () => "userData" },
}));
vi.mock("@main/utils/config", () => ({ getAppCacheDir: () => "cache" }));
vi.mock("@main/utils/logger", () => ({
  weatherLog: { info: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));
vi.mock("atomically", () => ({ writeFileSync: vi.fn() }));
vi.mock("node:fs", () => {
  const fsMock = {
    readFileSync: mocks.readFileSync,
    writeFileSync: vi.fn(),
    mkdirSync: vi.fn(),
    rmSync: vi.fn(),
  };
  return { ...fsMock, default: fsMock };
});

// 服务内多数 export 仅为单测可见性，生产代码只经 weatherApi / invalidate 对外。
import { getWeather, mapHttpError, normalizeWeather, parseChinaTime, shortName } from "./weather";

const SAMPLE = {
  province: "江苏省",
  city: "南京市",
  adcode: "320100",
  weather: "阴",
  weather_icon: "104",
  temperature: 14,
  feels_like: 12,
  temp_max: 18,
  temp_min: 10,
  humidity: 96,
  wind_direction: "东北风",
  wind_power: "4-5",
  report_time: "2026-12-07 10:00",
  aqi: 45,
  aqi_category: "优",
  aqi_primary: "PM2.5",
  forecast: [
    {
      date: "2026-12-07",
      sunrise: "06:40",
      sunset: "17:10",
      temp_max: 18,
      temp_min: 10,
    },
  ],
  hourly_forecast: [
    {
      time: "2026-12-07 10:00",
      weather: "阴",
      weather_icon: "104",
      temperature: 14,
      wind_speed: 12,
      pop: 20,
    },
    {
      time: "2026-12-07 11:00:00",
      weather: "多云",
      weather_icon: "101",
      temperature: 15,
    },
  ],
  minutely_precip: {
    summary: "未来一小时无降水",
    granularity_minutes: 5,
    source: "heytap",
    data: [
      { time: "12/07/2026 10:00:00", precip: 0, type: "rain" },
      { time: "2026-12-07T10:05:00+08:00", precip: 0.1, type: "rain" },
    ],
  },
  life_indices: {
    umbrella: { brief: "无需带伞" },
    clothing: { brief: "建议穿外套" },
  },
  alerts: [{ type: "大风", level: "黄色", text: "注意防风" }],
};

const FETCHED_AT = Date.parse("2026-12-07T10:30:00+08:00");

describe("天气归一化", () => {
  it("实测样例归一化", () => {
    const result = normalizeWeather(SAMPLE, FETCHED_AT);
    expect(result.location).toEqual({
      name: "南京市",
      shortName: "南京",
      district: undefined,
      province: "江苏省",
      source: "auto",
    });
    expect(result.condition).toEqual({ icon: "overcast", text: "阴", isDay: true });
    expect(result.temperature).toEqual({
      currentC: 14,
      feelsLikeC: 12,
      highC: 18,
      lowC: 10,
    });
    expect(result.humidity).toBe(96);
    expect(result.wind).toEqual({ direction: "东北风", power: "4-5", speedKph: 12 });
    expect(result.air).toEqual({ aqi: 45, category: "优", primary: "PM2.5" });
    expect(result.observedAt).toBe(Date.parse("2026-12-07T10:00:00+08:00"));
    expect(result.stale).toBe(false);
    expect(result.lastError).toBeNull();
    expect(result.minutely).toEqual({
      summary: "未来一小时无降水",
      granularityMinutes: 5,
      precip: [0, 0.1],
      type: "rain",
    });
    expect(result.hourly.length).toBe(2);
    expect(result.hourly[0].at).toBe(Date.parse("2026-12-07T10:00:00+08:00"));
    expect(result.hourly[1].at).toBe(Date.parse("2026-12-07T11:00:00+08:00"));
    expect(result.alerts).toEqual([{ type: "大风", level: "黄色", text: "注意防风" }]);
    expect(result.advice).toEqual([
      { key: "clothing", label: "穿衣指数", brief: "建议穿外套" },
      { key: "umbrella", label: "雨伞指数", brief: "无需带伞" },
    ]);
  });

  it("生活建议取真 advice 文案并带指数中文名", () => {
    const result = normalizeWeather(
      {
        weather: "大雨",
        weather_icon: "301",
        temperature: 14,
        life_indices: {
          umbrella: {
            level: "不宜",
            brief: "需带伞",
            advice: "出行请携带雨具，注意路面湿滑。",
          },
          clothing: { brief: "建议穿外套", advice: "建议搭配长袖外套，谨防着凉。" },
          comfort: { brief: "较舒适", advice: "气压偏低，室内活动更舒适。" },
          exercise: { brief: "不宜", advice: "建议改为室内运动。" },
        },
      },
      FETCHED_AT,
    );
    expect(Array.isArray(result.advice)).toBe(true);
    expect(result.advice?.[0]).toEqual({
      key: "umbrella",
      label: "雨伞指数",
      brief: "需带伞",
      adviceText: "出行请携带雨具，注意路面湿滑。",
    });
    expect(result.advice?.length).toBe(4);
  });

  it("预警保留 publisher/guidance 可选字段", () => {
    const result = normalizeWeather(
      {
        weather: "晴",
        temperature: 20,
        alerts: [
          {
            type: "大风",
            level: "黄色",
            text: "注意防风",
            publisher: "南京市气象台",
            publish_time: "2026-12-07 09:00",
            guidance: ["减少户外活动", "加固临时搭建物"],
          },
          { type: "高温", level: "橙色", text: "注意防暑" },
        ],
      },
      FETCHED_AT,
    );
    expect(result.alerts[0]).toEqual({
      type: "大风",
      level: "黄色",
      text: "注意防风",
      publisher: "南京市气象台",
      publishTime: "2026-12-07 09:00",
      guidance: ["减少户外活动", "加固临时搭建物"],
    });
    expect(result.alerts[1]).toEqual({ type: "高温", level: "橙色", text: "注意防暑" });
  });

  it("未知图标码按天气文本兜底", () => {
    expect(
      normalizeWeather({ weather: "小雨", weather_icon: "999", temperature: 12 }).condition.icon,
    ).toBe("rain");
    expect(
      normalizeWeather({ weather: "未知", weather_icon: "999", temperature: 12 }).condition.icon,
    ).toBe("unknown");
  });

  it("缺少可选字段时不崩", () => {
    const result = normalizeWeather({ city: "香港", weather: "晴", temperature: 20 }, FETCHED_AT);
    expect(result.location.shortName).toBe("香港");
    expect(result.temperature).toEqual({ currentC: 20 });
    expect(result.observedAt).toBeNull();
    expect(result.stale).toBe(false);
    expect(result.hourly).toEqual([]);
    expect(result.alerts).toEqual([]);
    expect(result.minutely).toBeUndefined();
    expect(result.air).toBeUndefined();
    expect(result.advice).toBeUndefined();
    expect(result.wind).toBeUndefined();
  });

  it("分钟级时间两种格式都不解析", () => {
    const result = normalizeWeather(SAMPLE, FETCHED_AT);
    expect(result.minutely?.precip).toEqual([0, 0.1]);
  });

  it("逐小时图标不继承实况图标", () => {
    const result = normalizeWeather(
      {
        weather: "阴",
        weather_icon: "104",
        temperature: 14,
        hourly_forecast: [{ time: "2026-12-07 11:00", weather: "小雨", temperature: 12 }],
      },
      FETCHED_AT,
    );
    expect(result.hourly[0].icon).toBe("rain");
  });

  it("按日出日落判定昼夜", () => {
    expect(normalizeWeather(SAMPLE, FETCHED_AT).condition.isDay).toBe(true);
    const night = normalizeWeather(SAMPLE, Date.parse("2026-12-07T22:00:00+08:00"));
    expect(night.condition.isDay).toBe(false);
  });

  it("手动城市标记来源并在空城市时兜底", () => {
    const result = normalizeWeather(
      { city: "", weather: "晴", temperature: 20 },
      FETCHED_AT,
      "上海市",
    );
    expect(result.location).toMatchObject({ name: "上海市", shortName: "上海", source: "manual" });
  });
});

describe("短城市名", () => {
  it("去掉末尾市，保留非市后缀", () => {
    expect(shortName("南京市")).toBe("南京");
    expect(shortName("香港")).toBe("香港");
    expect(shortName("市")).toBe("市");
  });
});

describe("时间解析", () => {
  it("按北京时间解析带秒与不带秒", () => {
    expect(parseChinaTime("2026-12-07 10:00")).toBe(FETCHED_AT - 30 * 60 * 1000);
    expect(parseChinaTime("2026-12-07T11:00:00+08:00")).toBe(
      Date.parse("2026-12-07T11:00:00+08:00"),
    );
    expect(parseChinaTime(undefined)).toBeNull();
  });
});

describe("错误码映射", () => {
  it("401 映射为 invalid-key", () => {
    expect(mapHttpError(401, false)).toBe("invalid-key");
    expect(mapHttpError(404, true)).toBe("invalid-city");
    expect(mapHttpError(404, false)).toBe("no-location");
    expect(mapHttpError(429, false)).toBe("rate-limited");
    expect(mapHttpError(402, false)).toBe("quota");
    expect(mapHttpError(502, false)).toBe("network");
  });
});

describe("取数门控", () => {
  afterEach(() => {
    mocks.readFileSync.mockReset().mockImplementation(() => {
      throw new Error("ENOENT");
    });
  });

  /** 模块级缓存为一次性：用例按顺序消费同一模块实例，读取顺序即磁盘快照首次加载 */

  it("功能关闭时返回 disabled 且不发起请求", async () => {
    mocks.store.get.mockReturnValue(false);
    mocks.net.fetch.mockClear();
    const result = await getWeather();
    expect(result).toEqual({ ok: false, error: "disabled" });
    expect(mocks.net.fetch).not.toHaveBeenCalled();
  });

  it("磁盘快照足够新鲜时跳过网络请求", async () => {
    mocks.store.get.mockReturnValue(true);
    mocks.net.fetch.mockClear();
    mocks.readFileSync.mockImplementation(((file: string) => {
      if (/snapshot\.json$/.test(String(file))) {
        return JSON.stringify({
          snapshot: { fetchedAt: Date.now(), stale: false, lastError: null },
          quota: { remaining: -1, updatedAt: null },
          forceCount: 0,
          forceDay: "",
        });
      }
      throw new Error("ENOENT");
    }) as never);
    const result = await getWeather();
    expect(result.ok).toBe(true);
    expect(mocks.net.fetch).not.toHaveBeenCalled();
  });
});

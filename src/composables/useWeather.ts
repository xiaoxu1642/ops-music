import type { WeatherErrorCode, WeatherResult, WeatherSnapshot } from "@shared/types/weather";
import { useSettingsStore } from "@/stores/settings";

type WeatherState = "loading" | "ready" | "stale" | "error" | "disabled";

const state = ref<WeatherState>("loading");
const snapshot = shallowRef<WeatherSnapshot | null>(null);
const error = ref<WeatherErrorCode | null>(null);
let initialized = false;

const applyResult = (result: WeatherResult): void => {
  if (result.ok) {
    snapshot.value = result.data;
    error.value = result.data.lastError;
    state.value = result.data.stale || result.data.lastError ? "stale" : "ready";
    return;
  }
  error.value = result.error;
  if (result.error === "disabled") state.value = "disabled";
  else if (!snapshot.value) state.value = "error";
};

const load = (): void => {
  if (initialized) return;
  initialized = true;
  void window.api.weather.get().then(applyResult);
};

const refresh = async (): Promise<void> => {
  applyResult(await window.api.weather.get({ force: true }));
};

const reload = async (): Promise<void> => {
  applyResult(await window.api.weather.get());
};

// 开关变化实时生效：关闭立即隐藏胶囊，重新开启立刻取数
const settings = useSettingsStore();
watch(
  () => settings.system?.weather?.enabled,
  (enabled) => {
    if (enabled === false) {
      state.value = "disabled";
      error.value = "disabled";
      snapshot.value = null;
      return;
    }
    if (enabled === true) void reload();
  },
);

export const useWeather = () => ({
  state,
  snapshot,
  load,
  refresh,
});

<script setup lang="ts">
import type { Component } from "vue";
import type { WeatherIconKey } from "@shared/types/weather";
import { useWeather } from "@/composables/useWeather";

import IconLucideCloudy from "~icons/lucide/cloudy";
import IconLucideCloudDrizzle from "~icons/lucide/cloud-drizzle";
import IconLucideCloudFog from "~icons/lucide/cloud-fog";
import IconLucideCloudMoon from "~icons/lucide/cloud-moon";
import IconLucideCloudRain from "~icons/lucide/cloud-rain";
import IconLucideCloudSnow from "~icons/lucide/cloud-snow";
import IconLucideCloudSun from "~icons/lucide/cloud-sun";
import IconLucideCloudLightning from "~icons/lucide/cloud-lightning";
import IconLucideMoonStar from "~icons/lucide/moon-star";
import IconLucideSun from "~icons/lucide/sun";
import IconLucideWind from "~icons/lucide/wind";

defineOptions({ name: "WeatherCapsule" });

const { t } = useI18n();
const { state, snapshot, load, refresh } = useWeather();
const reducedMotion = usePreferredReducedMotion();

const capsuleEl = ref<HTMLElement | null>(null);
const panelEl = ref<HTMLElement | null>(null);
const isOpen = ref(false);
const mode = ref<"idle" | "hoverPending" | "open">("idle");
const refreshing = ref(false);
const activeAlertIndex = ref<number | null>(null);

const hoverDelay = 500;
const hoverBarStyle = {
  animation: `weather-hover-bar ${hoverDelay}ms linear forwards`,
};
let hoverTimer: ReturnType<typeof setTimeout> | null = null;

const iconMap: Record<WeatherIconKey, Component> = {
  clear: IconLucideSun,
  "partly-cloudy": IconLucideCloudSun,
  overcast: IconLucideCloudy,
  wind: IconLucideWind,
  rain: IconLucideCloudRain,
  "heavy-rain": IconLucideCloudDrizzle,
  thunderstorm: IconLucideCloudLightning,
  snow: IconLucideCloudSnow,
  sleet: IconLucideCloudSnow,
  fog: IconLucideCloudFog,
  haze: IconLucideCloudFog,
  unknown: IconLucideCloudy,
};

const iconComp = computed<Component>(() => {
  const condition = snapshot.value?.condition;
  if (!condition) return IconLucideCloudy;
  if (!condition.isDay) {
    if (condition.icon === "clear") return IconLucideMoonStar;
    if (condition.icon === "partly-cloudy") return IconLucideCloudMoon;
  }
  return iconMap[condition.icon];
});

const hidden = computed(() => state.value === "error" || state.value === "disabled");
const loading = computed(() => !snapshot.value && state.value === "loading");
const capsuleAria = computed(() => {
  const data = snapshot.value;
  if (!data) return t("weather.loading");
  return t("weather.capsuleAria", {
    city: data.location.shortName,
    text: data.condition.text,
    temp: Math.round(data.temperature.currentC),
  });
});
const capsuleExpandedAria = computed(() => {
  const data = snapshot.value;
  if (!data) return t("weather.loading");
  return t("weather.capsuleExpandedAria", {
    city: data.location.shortName,
    text: data.condition.text,
    feel: Math.round(data.temperature.feelsLikeC ?? data.temperature.currentC),
  });
});
const expandedLabel = computed(() => {
  const data = snapshot.value;
  if (!data) return "";
  const feel = Math.round(data.temperature.feelsLikeC ?? data.temperature.currentC);
  return t("weather.capsuleExpandedShort", {
    city: data.location.shortName,
    feel,
  });
});
const showStatusDot = computed(
  () => !!snapshot.value && (snapshot.value.stale || snapshot.value.lastError !== null),
);
const statusText = computed(() => {
  const data = snapshot.value;
  if (!data) return "";
  const code = data.lastError;
  return code ? t(`weather.errors.${code}`) : t("weather.stale");
});

const fetchedTime = computed(() => {
  const data = snapshot.value;
  if (!data) return "";
  const at = data.observedAt ?? data.fetchedAt;
  return new Date(at).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
});
const ageHours = computed(() => {
  const data = snapshot.value;
  if (!data) return 0;
  return Math.max(0, Math.floor((Date.now() - data.fetchedAt) / 3600000));
});
const tipText = computed(() => {
  const data = snapshot.value;
  if (!data) return "";
  if (data.lastError) return t(`weather.errors.${data.lastError}`);
  if (ageHours.value >= 24) return t("weather.old");
  if (data.stale) {
    return t("weather.staleDetail", { time: fetchedTime.value, hours: ageHours.value });
  }
  return "";
});
const currentAlert = computed(() => {
  const list = snapshot.value?.alerts ?? [];
  if (activeAlertIndex.value === null) return null;
  return list[activeAlertIndex.value] ?? null;
});
/** 预警卡高度、折叠露出的边距、卡间距，与 CSS 变量同源 */
const ALERT_CARD_H = 54;
const ALERT_PEEK = 12;
const ALERT_CARD_GAP = 4;

/** 堆叠 hover 展开态；仅影响堆叠高度，不参与面板关闭判定 */
const alertStackHovered = ref(false);
const alertCount = computed(() => Math.min(snapshot.value?.alerts.length ?? 0, 3));
/** 收起只露首卡与各卡边，展开则每条卡完整显示 */
const alertStackHeight = computed(() => {
  const n = alertCount.value;
  if (n === 0) return "0px";
  return alertStackHovered.value
    ? `${n * (ALERT_CARD_H + ALERT_CARD_GAP) - ALERT_CARD_GAP}px`
    : `${ALERT_CARD_H + (n - 1) * ALERT_PEEK}px`;
});
const locationLine = computed(() => {
  const loc = snapshot.value?.location;
  if (!loc) return "";
  return [loc.province, loc.name, loc.district].filter(Boolean).join(" · ");
});
const hours = computed(() => (snapshot.value?.hourly ?? []).slice(0, 6));
const maxPrecip = computed(() => Math.max(1, ...(snapshot.value?.minutely?.precip ?? [])));
const usePopFallback = computed(() => !snapshot.value?.minutely?.precip.length);
const popBars = computed(() => {
  const pops = (snapshot.value?.hourly ?? []).slice(0, 6).map((hour) => hour.pop ?? 0);
  return Math.max(1, ...pops);
});

const hourLabel = (at: number, index: number): string => {
  if (index === 0) return t("weather.now");
  return new Date(at).toLocaleTimeString("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });
};

const clearHoverTimer = (): void => {
  if (hoverTimer) {
    clearTimeout(hoverTimer);
    hoverTimer = null;
  }
};

const cancelHover = (): void => {
  clearHoverTimer();
  mode.value = isOpen.value ? "open" : "idle";
};

const openPanel = (): void => {
  clearHoverTimer();
  openedAt = Date.now();
  mode.value = "open";
  isOpen.value = true;
  // 指针监听仅在面板打开期间注册：关闭期间不跑每帧几何判定
  document.addEventListener("pointermove", handleGlobalPointerMove, true);
};

const closePanel = (): void => {
  cancelHover();
  isOpen.value = false;
  mode.value = "idle";
  activeAlertIndex.value = null;
  document.removeEventListener("pointermove", handleGlobalPointerMove, true);
};

const openAlert = (index: number): void => {
  activeAlertIndex.value = index;
};

const togglePanel = (): void => {
  if (isOpen.value) closePanel();
  else openPanel();
};

const PANEL_HOST_GAP = 8;

/** 点是否落在元素矩形内（可外扩 pad） */
const pointInRect = (el: Element | null, x: number, y: number, pad = 0): boolean => {
  if (!el) return false;
  const r = el.getBoundingClientRect();
  return x >= r.left - pad && x <= r.right + pad && y >= r.top - pad && y <= r.bottom + pad;
};

/** 宿主区 = 面板 ∪ 胶囊 ∪ 两者之间的桥接窄带 */
const isPointInsideHost = (x: number, y: number): boolean => {
  const contentEl = panelEl.value?.parentElement ?? null;
  const capsuleRect = capsuleEl.value?.getBoundingClientRect();
  const contentRect = contentEl?.getBoundingClientRect();
  const alertDetail = document.querySelector("[data-alert-detail]");
  if (pointInRect(panelEl.value, x, y, PANEL_HOST_GAP)) return true;
  if (pointInRect(contentEl, x, y, PANEL_HOST_GAP)) return true;
  if (capsuleRect && pointInRect(capsuleEl.value, x, y, PANEL_HOST_GAP)) return true;
  if (alertDetail && pointInRect(alertDetail, x, y, PANEL_HOST_GAP)) return true;
  if (contentRect && capsuleRect) {
    // 桥接区：胶囊与 content 之间的正下方窄带 + 胶囊所在顶栏横向带
    const topBandBottom = Math.max(capsuleRect.bottom, contentRect.top) + PANEL_HOST_GAP;
    if (
      y >= capsuleRect.top - PANEL_HOST_GAP &&
      y <= topBandBottom &&
      x >= capsuleRect.left - PANEL_HOST_GAP &&
      x <= contentRect.right + PANEL_HOST_GAP
    ) {
      return true;
    }
  }
  return false;
};

const handlePointerEnter = (): void => {
  if (isOpen.value || reducedMotion.value === "reduce") return;
  mode.value = "hoverPending";
  clearHoverTimer();
  hoverTimer = setTimeout(() => openPanel(), hoverDelay);
};

/** 最近一次指针坐标 */
let lastPointerX = 0;
let lastPointerY = 0;
/** 打开时刻：展开后 350ms 宽限，避免展开动画/初始坐标未稳定时误判 */
let openedAt = 0;

const handlePanelPointerEnter = (): void => {
  clearHoverTimer();
};

/** 离开判定：坐标在宿主区、或 relatedTarget 仍在宿主内，都不关 */
const handlePointerLeave = (event: PointerEvent): void => {
  clearHoverTimer();
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  if (isPointInsideHost(lastPointerX, lastPointerY)) return;
  closePanel();
};

const handleRefresh = async (): Promise<void> => {
  refreshing.value = true;
  try {
    await refresh();
  } finally {
    refreshing.value = false;
  }
};

const handleFocusOut = (event: FocusEvent): void => {
  const next = event.relatedTarget as Node | null;
  const contentEl = panelEl.value?.parentElement ?? null;
  // 焦点落在内部（含 content 根）或 relatedTarget 为空（点击板块、无聚焦目标）时不关闭，
  // 避免点击详情卡内任意板块因焦点变化误关。
  if (
    next === null ||
    capsuleEl.value?.contains(next) === true ||
    panelEl.value?.contains(next) === true ||
    contentEl === next ||
    contentEl?.contains(next) === true
  ) {
    return;
  }
  closePanel();
};

const handleDocumentPointerDown = (event: PointerEvent): void => {
  cancelHover();
  const target = event.target as Node;
  if (capsuleEl.value?.contains(target) || panelEl.value?.contains(target)) return;
  closePanel();
};

const handleVisibilityChange = (): void => {
  if (document.hidden) cancelHover();
};

/** 子面板打开时 Escape 先收子面板，capture 阶段拦截避免连带收起整个弹层 */
const handleKeydown = (event: KeyboardEvent): void => {
  if (event.key !== "Escape" || activeAlertIndex.value === null) return;
  event.preventDefault();
  event.stopPropagation();
  activeAlertIndex.value = null;
};

const handleWindowBlur = (): void => {
  cancelHover();
};

/** manual 模式下 SPopover 仅在 Escape 时转发 update:open，同步父层状态 */
const handlePopoverUpdate = (open: boolean): void => {
  if (!open) closePanel();
};

const handleGlobalPointerMove = (event: PointerEvent): void => {
  lastPointerX = event.clientX;
  lastPointerY = event.clientY;
  // 面板打开后指针每次移动都做几何判定，离开宿主区即关。
  // 用坐标而非 relatedTarget：慢移/快移结果一致；pointerleave 只在边界触发一次会漏判。
  if (
    isOpen.value &&
    Date.now() - openedAt > 350 &&
    !isPointInsideHost(lastPointerX, lastPointerY)
  ) {
    closePanel();
  }
};

onMounted(() => {
  load();
  document.addEventListener("pointerdown", handleDocumentPointerDown, true);
  document.addEventListener("keydown", handleKeydown, true);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  window.addEventListener("blur", handleWindowBlur);
});

onBeforeUnmount(() => {
  clearHoverTimer();
  document.removeEventListener("pointermove", handleGlobalPointerMove, true);
  document.removeEventListener("pointerdown", handleDocumentPointerDown, true);
  document.removeEventListener("keydown", handleKeydown, true);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  window.removeEventListener("blur", handleWindowBlur);
});
</script>

<template>
  <SPopover
    v-if="!hidden"
    trigger="manual"
    side="bottom"
    align="start"
    :side-offset="PANEL_HOST_GAP"
    :open="isOpen"
    content-class="!w-[360px] !max-w-[calc(100vw-32px)] !rounded-[22px] !p-4 !text-sm data-[state=open]:!animate-island-in data-[state=closed]:!animate-island-out data-[side=bottom]:before:content-[''] data-[side=bottom]:before:absolute data-[side=bottom]:before:inset-x-0 data-[side=bottom]:before:bottom-full data-[side=bottom]:before:h-2"
    @update:open="handlePopoverUpdate"
  >
    <template #trigger>
      <button
        ref="capsuleEl"
        data-glass
        data-material="capsule"
        class="weather-capsule app-no-drag shrink-0 h-10 px-3 rounded-full inline-flex items-center gap-1.5 relative"
        :class="isOpen ? 'max-w-[260px]' : 'max-w-[200px]'"
        type="button"
        :aria-label="isOpen ? capsuleExpandedAria : capsuleAria"
        @pointerenter="handlePointerEnter"
        @pointerleave="handlePointerLeave"
        @pointerdown="cancelHover"
        @click="togglePanel"
        @focusout="handleFocusOut"
      >
        <template v-if="loading">
          <span class="size-5 opacity-50" aria-hidden="true" />
          <span class="w-9 h-4 rounded bg-on-surface/10 opacity-50" aria-hidden="true" />
          <span class="w-9 h-4 rounded bg-on-surface/10 opacity-50" aria-hidden="true" />
          <span class="w-8 h-4 rounded bg-on-surface/10 opacity-50" aria-hidden="true" />
        </template>
        <template v-else-if="snapshot">
          <component :is="iconComp" class="size-5 shrink-0 text-on-surface" />
          <span v-if="isOpen" class="text-sm text-on-surface min-w-0 truncate">
            {{ expandedLabel }}
          </span>
          <template v-else>
            <span class="text-sm text-on-surface-variant min-w-0 truncate max-w-[4.5em]">
              {{ snapshot.location.shortName }}
            </span>
            <span class="text-sm text-on-surface min-w-0 truncate max-w-[5.5em]">
              {{ snapshot.condition.text }}
            </span>
            <span class="text-base font-bold tabular-nums shrink-0">
              {{ Math.round(snapshot.temperature.currentC) }}
            </span>
            <span class="text-xs text-on-surface-variant shrink-0">℃</span>
          </template>
          <span
            v-if="snapshot.alerts.length"
            class="absolute top-1 right-1 size-1.5 rounded-full bg-warning"
            aria-hidden="true"
          />
          <STooltip v-if="showStatusDot" :content="statusText">
            <span
              class="size-1 rounded-full bg-on-surface-variant/40 shrink-0"
              aria-hidden="true"
            />
          </STooltip>
        </template>
        <span
          v-if="mode === 'hoverPending' && reducedMotion !== 'reduce'"
          class="absolute left-3 right-3 bottom-0 h-0.5 origin-left bg-primary"
          :style="hoverBarStyle"
          aria-hidden="true"
        />
      </button>
    </template>

    <div
      ref="panelEl"
      class="relative flex flex-col gap-3"
      @pointerenter="handlePanelPointerEnter"
      @pointerleave="handlePointerLeave"
      @focusout="handleFocusOut"
    >
      <div v-if="tipText" class="text-xs text-on-surface-variant" role="status">{{ tipText }}</div>

      <div v-if="snapshot" class="flex items-start justify-between gap-3">
        <div class="min-w-0 flex-1">
          <div class="truncate text-base font-bold">{{ locationLine }}</div>
        </div>
        <div class="flex items-start shrink-0">
          <span class="text-5xl font-bold leading-none tabular-nums">
            {{ Math.round(snapshot.temperature.currentC) }}
          </span>
          <span class="mt-1 text-xs text-on-surface-variant">℃</span>
          <component :is="iconComp" class="size-10 ml-2 text-on-surface" />
        </div>
      </div>

      <div
        v-if="snapshot?.alerts.length"
        :class="{ 'is-expanded': alertStackHovered }"
        class="weather-alert-stack group relative overflow-visible transition-[height] duration-[350ms] ease-[cubic-bezier(.4,0,.2,1)]"
        role="list"
        :style="{
          height: alertStackHeight,
          '--alert-card-h': `${ALERT_CARD_H}px`,
          '--alert-peek': `${ALERT_PEEK}px`,
          '--alert-card-gap': `${ALERT_CARD_GAP}px`,
        }"
        @pointerenter="alertStackHovered = true"
        @pointerleave="alertStackHovered = false"
      >
        <button
          v-for="(item, index) in snapshot.alerts.slice(0, 3)"
          :key="`${item.type}-${index}`"
          type="button"
          role="listitem"
          :style="{ '--i': index }"
          class="weather-alert-card card absolute top-0 left-0 right-0 rounded-xl bg-warning/10 px-3 py-2 text-left text-xs cursor-pointer origin-top transition-[transform,opacity] duration-[350ms] ease-[cubic-bezier(.4,0,.2,1)] hover:bg-warning/15 focus:outline-none focus-visible:outline-none"
          @click="openAlert(index)"
        >
          <div class="font-bold text-on-surface">{{ item.type }} · {{ item.level }}</div>
          <div class="mt-0.5 line-clamp-1 text-on-surface-variant">{{ item.text }}</div>
        </button>

        <Transition
          enter-active-class="transition duration-[220ms] ease-out"
          enter-from-class="translate-x-2 opacity-0"
          enter-to-class="translate-x-0 opacity-100"
          leave-active-class="transition duration-[220ms] ease-out"
          leave-from-class="translate-x-0 opacity-100"
          leave-to-class="translate-x-2 opacity-0"
        >
          <div
            v-if="activeAlertIndex !== null && currentAlert"
            data-alert-detail
            class="absolute top-0 left-full ml-2 z-30 w-[340px] max-h-[420px] glass-float rounded-2xl p-4 text-sm overflow-y-auto"
          >
            <div class="flex items-center gap-2">
              <button
                type="button"
                class="inline-flex size-6 items-center justify-center rounded-full app-no-drag hover:bg-on-surface/10"
                :aria-label="t('weather.alertDetails.back')"
                @click="activeAlertIndex = null"
              >
                <IconLucideChevronLeft class="size-4" />
              </button>
              <div class="min-w-0 truncate font-bold text-on-surface">
                {{ currentAlert.type }} · {{ currentAlert.level }}
              </div>
            </div>
            <div
              v-if="currentAlert.publisher || currentAlert.publishTime"
              class="mt-2 space-y-0.5 text-xs text-on-surface-variant"
            >
              <div v-if="currentAlert.publisher">
                {{ t("weather.alertDetails.publisher") }}：{{ currentAlert.publisher }}
              </div>
              <div v-if="currentAlert.publishTime">
                {{ t("weather.alertDetails.publishedAt") }}：{{ currentAlert.publishTime }}
              </div>
            </div>
            <div class="mt-2 whitespace-pre-line text-xs text-on-surface">
              {{ currentAlert.text }}
            </div>
            <div v-if="currentAlert.guidance?.length" class="mt-3">
              <div class="text-xs font-bold text-on-surface-variant">
                {{ t("weather.alertDetails.guidance") }}
              </div>
              <ul class="mt-1 list-inside list-disc space-y-1 text-xs text-on-surface-variant">
                <li v-for="(line, index) in currentAlert.guidance" :key="index">{{ line }}</li>
              </ul>
            </div>
            <div
              v-if="!currentAlert.text && !currentAlert.guidance?.length"
              class="mt-2 text-xs text-on-surface-variant"
            >
              {{ t("weather.alertDetails.empty") }}
            </div>
          </div>
        </Transition>
      </div>

      <div
        v-if="snapshot"
        class="rounded-2xl bg-on-surface/5 px-3 py-2 active:scale-[0.97] transition-transform duration-150 ease-out"
      >
        <div class="flex items-center justify-between gap-2 text-xs text-on-surface-variant">
          <span class="shrink-0">
            {{ usePopFallback ? t("weather.precipNextHours") : t("weather.precipNextHour") }}
          </span>
          <span v-if="snapshot.minutely?.summary" class="min-w-0 truncate text-right">
            {{ snapshot.minutely.summary }}
          </span>
        </div>
        <div class="mt-2 flex h-10 items-end gap-1">
          <template v-if="usePopFallback">
            <div
              v-for="hour in hours"
              :key="`pop-${hour.at}`"
              class="flex-1 rounded-t bg-primary/60"
              :style="{ height: `${((hour.pop ?? 0) / popBars) * 100}%` }"
              :title="hour.pop === undefined ? '' : `${hour.pop}%`"
            />
          </template>
          <template v-else>
            <div
              v-for="(value, index) in snapshot.minutely?.precip.slice(0, 30) ?? []"
              :key="index"
              class="flex-1 rounded-t bg-primary/60"
              :style="{ height: `${(value / maxPrecip) * 100}%` }"
            />
          </template>
        </div>
      </div>

      <div v-if="hours.length" class="grid grid-cols-6 gap-1">
        <div
          v-for="(hour, index) in hours"
          :key="hour.at"
          class="flex flex-col items-center gap-1 rounded-xl bg-on-surface/5 py-2 text-xs active:scale-[0.97] transition-transform duration-150 ease-out"
        >
          <span class="text-on-surface-variant">{{ hourLabel(hour.at, index) }}</span>
          <component :is="iconMap[hour.icon]" class="size-5 text-on-surface" />
          <span class="font-bold tabular-nums">{{ Math.round(hour.temperatureC) }}℃</span>
          <span v-if="hour.pop !== undefined" class="text-on-surface-variant">{{ hour.pop }}%</span>
        </div>
      </div>
      <div v-else class="text-xs text-on-surface-variant">{{ t("weather.noHourly") }}</div>

      <div v-if="snapshot" class="grid grid-cols-3 gap-2 text-xs">
        <div
          class="rounded-xl bg-on-surface/5 px-2 py-2 active:scale-[0.97] transition-transform duration-150 ease-out"
        >
          <div class="text-on-surface-variant">{{ t("weather.air") }}</div>
          <div class="mt-1 font-bold">{{ snapshot.air?.aqi ?? "--" }}</div>
          <div class="truncate text-on-surface-variant">{{ snapshot.air?.category ?? "--" }}</div>
        </div>
        <div
          class="rounded-xl bg-on-surface/5 px-2 py-2 active:scale-[0.97] transition-transform duration-150 ease-out"
        >
          <div class="text-on-surface-variant">{{ t("weather.humidity") }}</div>
          <div class="mt-1 font-bold">{{ snapshot.humidity ?? "--" }}%</div>
        </div>
        <div
          class="rounded-xl bg-on-surface/5 px-2 py-2 active:scale-[0.97] transition-transform duration-150 ease-out"
        >
          <div class="text-on-surface-variant">{{ t("weather.wind") }}</div>
          <div class="mt-1 truncate font-bold">
            {{ snapshot.wind?.direction ?? "--" }} {{ snapshot.wind?.power ?? "" }}
          </div>
          <div
            v-if="snapshot.wind?.speedKph !== undefined"
            class="truncate text-on-surface-variant"
          >
            {{ Math.round(snapshot.wind.speedKph) }} km/h
          </div>
        </div>
      </div>

      <div v-if="snapshot?.advice?.length" class="grid grid-cols-2 gap-2 text-xs">
        <div
          v-for="item in snapshot.advice"
          :key="item.key"
          class="rounded-xl bg-on-surface/5 px-3 py-2 active:scale-[0.97] transition-transform duration-150 ease-out"
          :title="item.adviceText || item.brief"
        >
          <div class="font-bold text-on-surface">{{ item.label }}</div>
          <div class="mt-0.5 line-clamp-2 text-on-surface-variant">
            {{ item.adviceText || item.brief }}
          </div>
        </div>
      </div>

      <div
        class="flex items-center justify-between gap-2 border-t border-on-surface/10 pt-2 text-xs text-on-surface-variant"
      >
        <span>{{ t("weather.source") }}</span>
        <div class="flex items-center gap-2">
          <span class="tabular-nums">{{ t("weather.updatedAt", { time: fetchedTime }) }}</span>
          <button
            type="button"
            class="inline-flex items-center gap-1 rounded-full px-2 py-1 app-no-drag disabled:opacity-50 active:scale-[0.97] transition-transform duration-150 ease-out"
            :disabled="refreshing"
            @click="handleRefresh"
          >
            <IconLucideRefreshCw :class="['size-3.5', refreshing && 'animate-spin']" />
            {{ refreshing ? t("weather.refreshing") : t("weather.refresh") }}
          </button>
        </div>
      </div>
    </div>
  </SPopover>
</template>

<style>
@keyframes weather-hover-bar {
  from {
    transform: scaleX(0);
  }
  to {
    transform: scaleX(1);
  }
}

.weather-alert-card {
  transform: translateY(calc(var(--i) * var(--alert-peek))) scale(calc(1 - var(--i) * 0.045));
  z-index: calc(10 - var(--i));
}

.weather-alert-stack.is-expanded .weather-alert-card {
  transform: translateY(calc(var(--i) * (var(--alert-card-h) + var(--alert-card-gap)))) scale(1);
}
</style>

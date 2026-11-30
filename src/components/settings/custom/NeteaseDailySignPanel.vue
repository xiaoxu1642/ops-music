<script setup lang="ts">
import { toast } from "@/composables/useToast";
import type { DailySignState, DailySignTaskKey } from "@shared/types/dailySign";
import { DAILY_SIGN_TASK_KEYS } from "@shared/types/dailySign";

const { t } = useI18n();

const state = ref<DailySignState | null>(null);
const running = ref(false);
let unsubscribe: (() => void) | null = null;

const taskKeys = DAILY_SIGN_TASK_KEYS;

const formatTime = (value: number | null): string => {
  if (!value) return "-";
  return new Date(value).toLocaleString("zh-CN", { hour12: false });
};

const today = (): string => new Date().toLocaleDateString("sv-SE");

const statusText = (key: DailySignTaskKey): string => {
  const task = state.value?.tasks[key];
  if (!task) return t("settings.neteaseDailySignPanel.pending");
  return (
    task.last?.message ||
    (task.doneOn === today()
      ? t("settings.neteaseDailySignPanel.done")
      : t("settings.neteaseDailySignPanel.pending"))
  );
};

const statusDot = (key: DailySignTaskKey): string => {
  const task = state.value?.tasks[key];
  if (task?.last?.ok) return "bg-emerald-500";
  if (task?.last) return "bg-red-500";
  return "bg-on-surface/20";
};

const recentLogs = computed(() => (state.value?.logs ?? []).slice(-5).reverse());

const load = async (): Promise<void> => {
  try {
    state.value = await window.api.dailySign.getState();
  } catch (error) {
    console.error("[dailySign] getState failed", error);
  }
};

const runNow = async (): Promise<void> => {
  if (running.value) return;
  running.value = true;
  try {
    const result = await window.api.dailySign.runNow();
    state.value = result.state;
    toast.info(result.summary);
  } catch (error) {
    toast.error(error instanceof Error ? error.message : String(error));
  } finally {
    running.value = false;
  }
};

onMounted(async () => {
  unsubscribe = window.api.dailySign.onState((next) => {
    state.value = next;
  });
  await load();
});

onBeforeUnmount(() => {
  unsubscribe?.();
  unsubscribe = null;
});
</script>

<template>
  <div
    class="rounded-xl bg-surface-panel border border-solid border-outline-variant/15 px-4 py-3.5 flex flex-col gap-3"
  >
    <div class="flex items-start justify-between gap-4">
      <div class="min-w-0 flex-1">
        <div class="text-base">{{ t("settings.neteaseDailySignPanel.title") }}</div>
        <div class="text-sm text-on-surface-variant/70 mt-0.5">
          {{
            !state?.enabled
              ? t("settings.neteaseDailySignPanel.disabled")
              : state?.loggedIn
                ? t("settings.neteaseDailySignPanel.loggedIn")
                : t("settings.neteaseDailySignPanel.loggedOut")
          }}
        </div>
        <div class="text-xs text-on-surface-variant/50 mt-1">
          {{ t("settings.neteaseDailySignPanel.lastRun") }}
          {{ formatTime(state?.lastRunAt ?? null) }} ·
          {{ t("settings.neteaseDailySignPanel.nextMorning") }}
          {{ formatTime(state?.nextMorningAt ?? null) }}
          · {{ t("settings.neteaseDailySignPanel.nextEvening") }}
          {{ formatTime(state?.nextEveningAt ?? null) }}
        </div>
      </div>
      <SButton
        type="primary"
        variant="secondary"
        size="small"
        :loading="running"
        :disabled="running || !state?.enabled"
        @click="runNow"
      >
        {{ t("settings.neteaseDailySignPanel.runNow") }}
      </SButton>
    </div>

    <div class="flex flex-col gap-1.5">
      <div v-for="key in taskKeys" :key="key" class="flex items-center gap-3 text-sm">
        <span class="w-1.5 h-1.5 rounded-full shrink-0" :class="statusDot(key)" />
        <span class="w-28 shrink-0">{{ t(`settings.neteaseDailySignPanel.task.${key}`) }}</span>
        <span class="min-w-0 flex-1 truncate text-on-surface-variant/70">
          {{ statusText(key) }}
        </span>
        <span class="text-xs text-on-surface-variant/40 shrink-0">
          {{ formatTime(state?.tasks[key]?.last?.at ?? null) }}
        </span>
      </div>
    </div>

    <div v-if="recentLogs.length > 0" class="flex flex-col gap-0.5">
      <div class="text-xs text-on-surface-variant/50">
        {{ t("settings.neteaseDailySignPanel.logs") }}
      </div>
      <div
        v-for="(log, index) in recentLogs"
        :key="`${log.at}-${index}`"
        class="text-xs text-on-surface-variant/60 truncate"
      >
        {{ formatTime(log.at) }} {{ log.message }}
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { toast } from "@/composables/useToast";
import type { IpcResponse } from "@shared/types/player";

defineOptions({ inheritAttrs: false });

const { t } = useI18n();

const open = ref(false);
const apiKey = ref("");
const hasKey = ref(false);
const saving = ref(false);
const testing = ref(false);

/** 刷新 key 配置状态 */
const refreshKeyState = async (): Promise<void> => {
  try {
    hasKey.value = Boolean(await window.api.weather.hasKey());
  } catch {
    hasKey.value = false;
  }
};

/** 打开对话框时拉取 key 状态并清空明文输入 */
watch(open, (val) => {
  if (!val) {
    apiKey.value = "";
    return;
  }
  void refreshKeyState();
});

/** 保存 key 到系统安全存储 */
const handleSave = async (): Promise<void> => {
  const key = apiKey.value.trim();
  if (!key) {
    toast.error(t("settings.weatherApiKey.empty"));
    return;
  }
  saving.value = true;
  try {
    const result: IpcResponse = await window.api.weather.setKey(key);
    if (!result.success) {
      toast.error(result.error ?? t("settings.weatherApiKey.testFail"));
      return;
    }
    apiKey.value = "";
    open.value = false;
    await refreshKeyState();
    toast.success(t("settings.weatherApiKey.saved"));
  } finally {
    saving.value = false;
  }
};

/** 用当前已保存的 key 测试连接 */
const handleTest = async (): Promise<void> => {
  testing.value = true;
  try {
    const result: IpcResponse = await window.api.weather.testKey();
    if (result.success) toast.success(t("settings.weatherApiKey.testOk"));
    else toast.error(t("settings.weatherApiKey.testFail"));
  } finally {
    testing.value = false;
  }
};

/** 清除已保存的 key */
const handleClear = async (): Promise<void> => {
  try {
    await window.api.weather.clearKey();
    apiKey.value = "";
    await refreshKeyState();
    toast.success(t("settings.weatherApiKey.cleared"));
  } catch {
    toast.error(t("settings.weatherApiKey.clearFail"));
  }
};

onMounted(refreshKeyState);
</script>

<template>
  <div class="flex flex-col gap-2">
    <div class="text-xs" :class="hasKey ? 'text-primary' : 'text-on-surface-variant'">
      {{ t(hasKey ? "settings.weatherApiKey.statusSaved" : "settings.weatherApiKey.statusEmpty") }}
    </div>
    <SButton type="primary" variant="secondary" size="small" @click="open = true">
      {{ t("settings.weatherApiKey.button") }}
    </SButton>
  </div>
  <SDialog v-model:open="open" :title="t('settings.weatherApiKey.title')" width="500px">
    <div class="flex flex-col gap-3 text-sm">
      <p class="text-on-surface-variant">{{ t("settings.weatherApiKey.description") }}</p>
      <SInput
        v-model="apiKey"
        type="password"
        clearable
        :placeholder="t('settings.weatherApiKey.placeholder')"
      />
    </div>
    <template #footer="{ close }">
      <SButton variant="secondary" @click="close">{{ t("common.cancel") }}</SButton>
      <SButton v-if="hasKey" variant="secondary" :loading="testing" @click="handleTest">
        {{ t("settings.weatherApiKey.test") }}
      </SButton>
      <SButton v-if="hasKey" type="error" variant="secondary" @click="handleClear">
        {{ t("settings.weatherApiKey.clear") }}
      </SButton>
      <SButton type="primary" :loading="saving" @click="handleSave">
        {{ t("common.confirm") }}
      </SButton>
    </template>
  </SDialog>
</template>

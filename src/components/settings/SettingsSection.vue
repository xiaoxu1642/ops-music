<script setup lang="ts">
import type { SettingSection } from "@/types/settings-schema";

const props = withDefaults(
  defineProps<{
    section: SettingSection;
    highlightKey?: string;
  }>(),
  {},
);

const { t } = useI18n();

const isSectionVisible = computed(() => {
  if (props.section.visible && !props.section.visible()) return false;
  return true;
});

const visibleItems = computed(() => {
  if (!isSectionVisible.value) return [];
  return props.section.items.filter((item) => !item.visible || item.visible());
});
</script>

<template>
  <div v-if="isSectionVisible && visibleItems.length > 0" class="mb-8 last:mb-0">
    <h3 class="flex items-center gap-2 text-lg font-semibold text-on-surface mb-3 px-1">
      <span class="w-0.75 h-4 rounded-full bg-primary" />
      {{ t(`settings.section.${section.id}`) }}
      <STag v-if="section.tag" :type="section.tag.type ?? 'primary'" class="ml-1">
        {{ section.tag.text }}
      </STag>
    </h3>
    <div class="flex flex-col gap-2.5">
      <SettingsItem
        v-for="item in visibleItems"
        :key="item.key"
        :item="item"
        :highlighted="item.key === highlightKey"
      />
    </div>
  </div>
</template>

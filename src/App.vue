<template>
  <div class="app-viewport">
    <RouterView />
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, watch } from "vue";
import { useSettingsStore } from "@/stores/settings";

const settings = useSettingsStore();
const frostedGlass = computed(() => settings.appearance.frostedGlass !== "off");

watch(
  frostedGlass,
  (enabled) => {
    document.body.classList.toggle("frosted-glass", enabled);
    document.body.classList.toggle("frosted-glass-off", !enabled);
  },
  { immediate: true },
);

onBeforeUnmount(() => {
  document.body.classList.remove("frosted-glass", "frosted-glass-off");
});
</script>

<style scoped>
.app-viewport {
  position: relative;
  z-index: 1;
  height: 100%;
}
</style>

<script setup lang="ts">
import { useWindowControls } from "@/composables/useWindowControls";

const { isBorderless } = useWindowControls();
</script>

<template>
  <div class="flex items-center justify-between flex-1 h-full min-w-0 app-drag-region">
    <!-- 左侧 -->
    <div class="flex items-center gap-2 sm:gap-3 min-w-0 shrink-0">
      <WeatherCapsule class="app-no-drag shrink-0" />
      <NavSearch />
    </div>
    <!-- 中间 -->
    <div class="flex-1 h-full min-w-4" />
    <!-- 右侧 -->
    <div class="flex items-center gap-2 sm:gap-3 shrink-0">
      <NavUser />
      <SDivider v-if="isBorderless" vertical />
      <WindowControls />
    </div>
  </div>
</template>

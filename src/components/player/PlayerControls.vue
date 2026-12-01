<script setup lang="ts">
import { useStatusStore } from "@/stores/status";
import { useMediaStore } from "@/stores/media";
import { useSettingsStore } from "@/stores/settings";
import * as player from "@/core/player";

withDefaults(
  defineProps<{
    /** 紧凑模式 */
    compact?: boolean;
  }>(),
  { compact: false },
);

const status = useStatusStore();
const media = useMediaStore();
const settings = useSettingsStore();
const { isPlaying, isLoading, repeatMode, shuffleMode, heartMode, fmMode } = storeToRefs(status);

const hasTrack = computed(() => !!media.track);

/** 切换桌面歌词浮窗 */
const toggleDesktopLyric = (): void => {
  void window.api.window.toggleDesktopLyric().catch(() => {});
};
</script>

<template>
  <div class="flex items-center" :class="compact ? 'gap-0' : 'gap-2.5'">
    <SButton
      class="not-disabled:hover:will-change-transform"
      type="primary"
      variant="ghost"
      circle
      ripple
      :size="compact ? 32 : 38"
      @click="
        fmMode
          ? player.dislikeFmTrack()
          : heartMode
            ? player.exitHeartMode()
            : player.toggleShuffleMode()
      "
    >
      <template #icon>
        <IconLucideHeartOff v-if="fmMode" />
        <IconSpHeartMode v-else-if="heartMode" />
        <IconLucideShuffle v-else-if="shuffleMode === 'on'" />
        <IconSpPlayOrder v-else />
      </template>
    </SButton>
    <SButton
      class="not-disabled:hover:will-change-transform"
      type="primary"
      variant="ghost"
      circle
      ripple
      :size="compact ? 34 : 38"
      :disabled="!hasTrack || fmMode"
      @click="player.prevTrack()"
    >
      <template #icon><IconLucideSkipBack /></template>
    </SButton>
    <SButton
      type="primary"
      variant="secondary"
      circle
      ripple
      :class="[compact ? 'mx-0.5' : 'mx-1', 'not-disabled:hover:will-change-transform']"
      :size="compact ? 40 : 44"
      :loading="isLoading"
      :disabled="!hasTrack && !isLoading"
      @click="player.togglePlay()"
    >
      <template #icon>
        <SIconSwap :active="isPlaying">
          <template #on><IconLucidePause /></template>
          <template #off><IconLucidePlay /></template>
        </SIconSwap>
      </template>
    </SButton>
    <SButton
      class="not-disabled:hover:will-change-transform"
      type="primary"
      variant="ghost"
      circle
      ripple
      :size="compact ? 34 : 38"
      :disabled="!hasTrack"
      @click="player.nextTrack()"
    >
      <template #icon><IconLucideSkipForward /></template>
    </SButton>
    <SButton
      class="not-disabled:hover:will-change-transform"
      type="primary"
      variant="text"
      circle
      ripple
      :size="compact ? 32 : 38"
      :title="settings.isDesktopLyricOpen ? '关闭桌面歌词' : '开启桌面歌词'"
      @click="toggleDesktopLyric"
    >
      <template #icon>
        <span
          class="text-[13px] font-semibold leading-none"
          :class="settings.isDesktopLyricOpen ? 'text-primary' : ''"
        >
          词
        </span>
      </template>
    </SButton>
    <SButton
      class="not-disabled:hover:will-change-transform"
      :type="fmMode ? 'default' : 'primary'"
      variant="ghost"
      circle
      ripple
      :size="compact ? 32 : 38"
      :disabled="fmMode"
      @click="player.cycleRepeatMode()"
    >
      <template #icon>
        <IconLucideInfinity v-if="fmMode" />
        <IconLucideRepeat1 v-else-if="repeatMode === 'one'" />
        <IconLucideRepeat v-else />
      </template>
    </SButton>
  </div>
</template>

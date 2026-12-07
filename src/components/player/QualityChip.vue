<script setup lang="ts">
import { useMediaStore } from "@/stores/media";
import { useSettingsStore } from "@/stores/settings";
import * as player from "@/core/player";
import {
  canSwitchQuality as canSwitchTrackQuality,
  isLosslessLevel,
  QUALITY_LABELS,
  QUALITY_LEVELS,
  type QualityLevel,
} from "@/utils/quality";

const { t } = useI18n();
const media = useMediaStore();
const settings = useSettingsStore();

/** 是否支持切换在线音质：本地源与单一音质源不提供切换 */
const canSwitchQuality = computed(
  () => Boolean(media.track) && canSwitchTrackQuality(media.track!.source),
);

/** 当前选择的音质档位短标签（切换后立即反映） */
const qualityLabel = computed(() => QUALITY_LABELS[settings.player.songLevel]);

/** 当前档位是否为无损及以上 */
const qualityLossless = computed(() => isLosslessLevel(settings.player.songLevel));

/** 音质切换菜单项，当前档位打勾 */
const qualityMenuItems = computed(() => [
  {
    key: "header",
    label: t("player.qualityTitle"),
    disabled: true,
  },
  ...QUALITY_LEVELS.map((level) => ({
    key: level,
    label: `${settings.player.songLevel === level ? "✓ " : "  "}${t(`player.qualityLevels.${level}`)}`,
  })),
]);

/** 切换音质：更新偏好并重载当前曲目 */
const onQualitySelect = (key: string): void => {
  if (key === "header" || settings.player.songLevel === key) return;
  settings.player.songLevel = key as QualityLevel;
  void player.reloadCurrentTrack();
};
</script>

<template>
  <SDropdownMenu
    v-if="canSwitchQuality"
    :items="qualityMenuItems"
    side="top"
    align="start"
    @select="onQualitySelect"
  >
    <template #trigger>
      <button
        type="button"
        class="shrink-0 px-1 rounded text-[10px] leading-[18px] font-bold border border-solid transition-colors"
        :class="
          qualityLossless
            ? 'text-amber-500 border-amber-500/40 hover:bg-amber-500/10'
            : 'text-on-surface-variant border-on-surface-variant/40 hover:bg-on-surface/10'
        "
        :aria-label="t('player.qualitySwitch', { quality: qualityLabel })"
        :title="t('player.qualitySwitch', { quality: qualityLabel })"
      >
        {{ qualityLabel }}
      </button>
    </template>
  </SDropdownMenu>
</template>

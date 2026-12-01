<script setup lang="ts">
import type { DesktopLyricSettings } from "@shared/types/settings";
import { formatArtists } from "@shared/utils/track";
import { pickPrimaryIndex } from "lyric-kit";
import { useNowPlayingSync } from "@windows/shared/composables/useNowPlayingSync";
import LyricLine from "./components/LyricLine.vue";
import { useDragWindow } from "./composables/useDragWindow";
import { useHoverState } from "./composables/useHoverState";
import {
  computeWindowHeight,
  getLineTop,
  makePlaceholderLine,
  resolveAlign,
  type DisplayItem,
} from "./utils";

const config = reactive<DesktopLyricSettings>({
  orientation: "horizontal",
  fontSize: 24,
  fontWeight: 600,
  playedColor: "rgb(254, 121, 113)",
  unplayedColor: "rgb(255, 255, 255)",
  strokeColor: "rgba(0, 0, 0, 0.5)",
  doubleLine: true,
  showTranslation: true,
  align: "center",
  wordByWord: true,
  backgroundMask: false,
  backgroundMaskColor: "rgba(0, 0, 0, 0.3)",
  alwaysShowSongInfo: false,
  animation: true,
  alwaysOnTop: true,
  locked: false,
});

const { track, lyric, primaryIndex, playing } = useNowPlayingSync({
  pickIndex: pickPrimaryIndex,
  logTag: "desktop-lyric",
});
const { isHovered } = useHoverState();
const { onRootPointerDown } = useDragWindow(() => config.locked);
const isVertical = computed(() => config.orientation === "vertical");
const artistsText = computed(() => formatArtists(track.value?.artists));

/** 构造无歌词或前奏时的占位行 */
const placeholder = (key: string, mainText: string, subText?: string): DisplayItem[] => {
  const align = config.align === "justify" ? "center" : config.align;
  const items: DisplayItem[] = [
    { key, index: -1, line: makePlaceholderLine(mainText), align, isPlaceholder: true },
  ];
  if (config.doubleLine && subText) {
    items.push({
      key: `${key}-sub`,
      index: -1,
      line: makePlaceholderLine(subText),
      align,
      isPlaceholder: true,
      isNext: true,
    });
  }
  return items;
};

/** 当前显示的歌词行 */
const displayItems = computed<DisplayItem[]>(() => {
  if (!track.value) return placeholder("idle", "Ops Music 桌面歌词");
  const trackKey = track.value.id || track.value.title;
  if (lyric.value.length === 0)
    return placeholder(`track-${trackKey}`, track.value.title, artistsText.value);
  const primary = primaryIndex.value;
  if (primary < 0) return placeholder(`intro-${trackKey}`, track.value.title, artistsText.value);

  const current = lyric.value[primary];
  const hasTranslation = config.showTranslation && !!current.translatedLyric;
  const align =
    hasTranslation && config.align === "justify" ? "center" : resolveAlign(primary, config.align);
  const items: DisplayItem[] = [
    { key: `main-${primary}`, index: primary, line: current, align, scrollEnabled: true },
  ];
  if (hasTranslation) {
    items.push({
      key: `trans-${primary}`,
      index: primary,
      line: makePlaceholderLine(current.translatedLyric),
      align,
      isPlaceholder: true,
      isNext: true,
      isTranslation: true,
      timingLine: current,
    });
    return items;
  }
  if (config.doubleLine && primary + 1 < lyric.value.length) {
    const next = lyric.value[primary + 1];
    items.push({
      key: `main-${primary + 1}`,
      index: primary + 1,
      line: next,
      align: resolveAlign(primary + 1, config.align),
      isNext: true,
      scrollEnabled: true,
    });
  }
  return items;
});

const rootStyle = computed(() => ({
  "--dl-played": config.playedColor,
  "--dl-unplayed": config.unplayedColor,
  "--dl-stroke": config.strokeColor,
  "--dl-mask": config.backgroundMaskColor,
}));

/** 同步窗口锁定边尺寸 */
const pushLayout = async (): Promise<void> => {
  try {
    await window.api.desktopLyric.setLayout(
      config.orientation,
      computeWindowHeight(config.fontSize),
    );
  } catch (error) {
    console.error("[desktop-lyric] setLayout failed", error);
  }
};

/** 上报按钮实际位置，锁定态只在这些矩形内接收鼠标，其余区域穿透 */
const pushControlRects = (): void => {
  const controls = Array.from(document.querySelectorAll<HTMLElement>("[data-desktop-control]"));
  window.api.desktopLyric.reportControls(
    controls.map((element) => {
      const rect = element.getBoundingClientRect();
      return {
        x: Math.round(rect.left),
        y: Math.round(rect.top),
        width: Math.ceil(rect.width),
        height: Math.ceil(rect.height),
      };
    }),
  );
};

watch(
  () => [config.fontSize, config.orientation],
  () => void pushLayout(),
);

watch(
  () => [config.orientation, config.locked, isVertical.value],
  () => nextTick(pushControlRects),
  { immediate: true },
);

/** 顶栏按钮动作 */
const onAction = (
  action: "focus-main" | "prev" | "next" | "toggle-play" | "settings" | "lock" | "close",
): void => {
  if (action === "focus-main") void window.api.desktopLyric.toggleMainWindow();
  else if (action === "settings")
    void window.api.system.openSettings("externalLyric", "desktopLyricEnabled");
  else if (action === "lock") void window.api.config.set("desktopLyric.locked", !config.locked);
  else if (action === "close") void window.api.window.closeDesktopLyric();
  else if (action === "toggle-play")
    window.api.desktopLyric.playerAction(playing.value ? "pause" : "play");
  else if (action === "prev" || action === "next") window.api.desktopLyric.playerAction(action);
};

let unsubConfig: (() => void) | null = null;

onMounted(async () => {
  try {
    Object.assign(config, await window.api.config.get("desktopLyric"));
  } catch (error) {
    console.error("[desktop-lyric] load config failed", error);
  }
  await pushLayout();
  await nextTick();
  pushControlRects();
  unsubConfig = window.api.desktopLyric.onConfigChange((next) => Object.assign(config, next));
});

onBeforeUnmount(() => {
  unsubConfig?.();
  unsubConfig = null;
});
</script>

<template>
  <div
    class="root"
    :class="{ hovered: isHovered, locked: config.locked, vertical: isVertical }"
    :style="rootStyle"
    @pointerdown="onRootPointerDown"
  >
    <div class="header">
      <div class="section">
        <button
          class="btn header-btn"
          data-desktop-control
          title="显示/隐藏主界面"
          @click="onAction('focus-main')"
        >
          ◎
        </button>
        <div class="song">
          <div class="title">{{ track?.title || "Ops Music 桌面歌词" }}</div>
          <div v-if="track" class="artist">{{ artistsText }}</div>
        </div>
      </div>
      <div class="section">
        <button
          class="btn header-btn"
          data-desktop-control
          title="上一曲"
          @click="onAction('prev')"
        >
          ⏮
        </button>
        <button
          class="btn header-btn"
          data-desktop-control
          title="播放/暂停"
          @click="onAction('toggle-play')"
        >
          {{ playing ? "⏸" : "▶" }}
        </button>
        <button
          class="btn header-btn"
          data-desktop-control
          title="下一曲"
          @click="onAction('next')"
        >
          ⏭
        </button>
      </div>
      <div class="section">
        <button
          class="btn header-btn"
          data-desktop-control
          title="设置"
          @click="onAction('settings')"
        >
          ⚙
        </button>
        <button
          class="btn header-btn"
          data-desktop-control
          title="锁定/解锁"
          @click="onAction('lock')"
        >
          {{ config.locked ? "🔒" : "🔓" }}
        </button>
        <button class="btn header-btn" data-desktop-control title="关闭" @click="onAction('close')">
          ✕
        </button>
      </div>
    </div>
    <div
      v-if="track && config.alwaysShowSongInfo"
      class="persistent"
      :class="{ hidden: isHovered }"
    >
      {{ track.title }}
      <span v-if="artistsText">· {{ artistsText }}</span>
    </div>
    <div class="stage">
      <LyricLine
        v-for="(item, index) in displayItems"
        :key="item.key"
        :line="item.line"
        :font-size="config.fontSize"
        :font-weight="config.fontWeight"
        :align="item.align"
        :word-by-word="config.wordByWord && !item.isPlaceholder"
        :is-next="!!item.isNext"
        :background-mask="config.backgroundMask"
        :vertical="isVertical"
        :style="
          isVertical
            ? { '--dl-x': getLineTop(index, config.fontSize) }
            : { '--dl-y': getLineTop(index, config.fontSize) }
        "
      />
    </div>
  </div>
</template>

<style scoped>
.root {
  height: 100%;
  display: flex;
  flex-direction: column;
  color: var(--dl-unplayed);
  cursor: move;
}
.root.locked {
  cursor: default;
}
.root.hovered:not(.locked) {
  background: rgba(0, 0, 0, 0.5);
  border-radius: 12px;
}
.header {
  height: 52px;
  flex: 0 0 52px;
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  padding: 0 10px;
  opacity: 0;
  transition: opacity 0.2s;
}
.root.hovered:not(.locked) .header,
.root.locked.hovered .header {
  opacity: 1;
}
.section {
  display: flex;
  align-items: center;
  gap: 4px;
}
.section:last-child {
  justify-content: flex-end;
}
.btn {
  width: 32px;
  height: 32px;
  border: 0;
  border-radius: 8px;
  background: transparent;
  color: #fff;
  font-size: 16px;
  cursor: pointer;
}
.btn:hover {
  background: rgba(255, 255, 255, 0.18);
}
.song {
  min-width: 0;
  margin-left: 6px;
  color: #fff;
}
.title,
.artist {
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
}
.title {
  font-size: 13px;
}
.artist {
  font-size: 11px;
  opacity: 0.7;
}
.persistent {
  position: absolute;
  top: 0;
  left: 24px;
  right: 24px;
  height: 52px;
  line-height: 52px;
  color: #fff;
  pointer-events: none;
  text-shadow: 0 1px 3px #000;
}
.persistent.hidden {
  opacity: 0;
}
.stage {
  flex: 1;
  min-height: 0;
  position: relative;
  pointer-events: none;
}
.root.vertical {
  flex-direction: row;
}
.root.vertical .header {
  width: 48px;
  height: 100%;
  flex: 0 0 48px;
  grid-template-columns: none;
  grid-template-rows: auto auto auto;
  padding: 10px 0;
}
.root.vertical .section {
  flex-direction: column;
}
.root.vertical .song {
  display: none;
}
.root.vertical .persistent {
  top: 0;
  bottom: 0;
  left: 0;
  right: auto;
  width: 48px;
  height: auto;
  writing-mode: vertical-rl;
}
</style>

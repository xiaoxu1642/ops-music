<script setup lang="ts">
import type { LyricLine } from "@shared/types/lyrics";
import type { DesktopLyricAlign } from "@shared/types/settings";
import { getNowPlayingCurrentMs } from "@windows/shared/composables/useNowPlayingSync";

const props = defineProps<{
  line: LyricLine;
  fontSize: number;
  fontWeight: number;
  align: DesktopLyricAlign;
  wordByWord: boolean;
  isNext: boolean;
  backgroundMask: boolean;
  vertical?: boolean;
}>();

const text = computed(() => props.line.words.map((word) => word.word).join(""));
const lineStyle = computed(() => ({
  fontSize: `${props.fontSize}px`,
  fontWeight: props.fontWeight,
  textAlign: props.align,
  color: props.isNext ? "var(--dl-unplayed)" : "var(--dl-played)",
}));

const wordRefs = new Map<number, HTMLSpanElement>();
let rafId = 0;
let lastProgress = "";

/** 逐字扫光进度 */
const getWordProgress = (
  word: { startTime: number; endTime: number },
  currentMs: number,
): number => {
  const span = word.endTime - word.startTime;
  if (span <= 0) return currentMs >= word.startTime ? 1 : 0;
  return Math.max(0, Math.min(1, (currentMs - word.startTime) / span));
};

/** 当前行是否启用逐字动画 */
const needsAnimation = (): boolean =>
  props.wordByWord && !props.isNext && props.line.words.length > 1;

/** 将进度写入 DOM，避免每帧触发 Vue 更新 */
const renderFrame = (): void => {
  if (!needsAnimation()) {
    rafId = 0;
    return;
  }
  const currentMs = getNowPlayingCurrentMs();
  const progress = props.line.words
    .map((word, index) => {
      const ratio = getWordProgress(word, currentMs);
      const pct = (ratio * 100).toFixed(1);
      const px = ratio * 6 - 3;
      return { index, value: `calc(${pct}% ${px >= 0 ? "+ " : "- "}${Math.abs(px).toFixed(2)}px)` };
    })
    .map(({ index, value }) => {
      const element = wordRefs.get(index);
      if (element && element.style.getPropertyValue("--p") !== value) {
        element.style.setProperty("--p", value);
      }
      return value;
    })
    .join("|");
  if (progress !== lastProgress) lastProgress = progress;
  rafId = requestAnimationFrame(renderFrame);
};

const startRenderLoop = (): void => {
  if (rafId === 0 && needsAnimation()) rafId = requestAnimationFrame(renderFrame);
};

const stopRenderLoop = (): void => {
  if (rafId !== 0) cancelAnimationFrame(rafId);
  rafId = 0;
  lastProgress = "";
};

const setWordRef = (element: Element | null, index: number): void => {
  if (element instanceof HTMLSpanElement) wordRefs.set(index, element);
  else wordRefs.delete(index);
};

watch(
  () => [props.line, props.wordByWord, props.isNext] as const,
  () => {
    stopRenderLoop();
    startRenderLoop();
  },
);

onMounted(startRenderLoop);
onBeforeUnmount(() => {
  stopRenderLoop();
  wordRefs.clear();
});
</script>

<template>
  <div class="line-block" :class="{ vertical }">
    <span class="line" :class="{ mask: backgroundMask, next: isNext }" :style="lineStyle">
      <template v-if="wordByWord && !isNext && line.words.length > 1">
        <span
          v-for="(word, index) in line.words"
          :key="index"
          :ref="(element) => setWordRef(element as Element | null, index)"
          class="word"
        >
          {{ word.word }}
        </span>
      </template>
      <template v-else>{{ text }}</template>
    </span>
  </div>
</template>

<style scoped>
.line-block {
  position: absolute;
  left: 0;
  right: 0;
  padding: 0 24px;
  transform: translate3d(var(--dl-x, 0px), var(--dl-y, 0px), 0);
}
.line {
  display: block;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  filter: drop-shadow(0 0 2px rgba(0, 0, 0, 0.65));
}
.line.mask {
  border-radius: 6px;
  background: rgba(0, 0, 0, 0.3);
  padding: 2px 8px;
}
.line.next {
  opacity: 0.62;
  transform: scale(0.88);
}
.word {
  --p: 0%;
  display: inline;
  color: transparent;
  -webkit-text-fill-color: transparent;
  background: linear-gradient(
    90deg,
    var(--dl-played) 0%,
    var(--dl-played) calc(var(--p) - 3px),
    var(--dl-unplayed) calc(var(--p) + 3px),
    var(--dl-unplayed) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
}
.vertical {
  top: 0;
  bottom: 0;
  width: 100%;
  padding: 24px 0;
}
.vertical .line {
  writing-mode: vertical-rl;
  height: 100%;
}
.vertical .word {
  background: linear-gradient(
    180deg,
    var(--dl-played) 0%,
    var(--dl-played) calc(var(--p) - 3px),
    var(--dl-unplayed) calc(var(--p) + 3px),
    var(--dl-unplayed) 100%
  );
  -webkit-background-clip: text;
  background-clip: text;
}
</style>

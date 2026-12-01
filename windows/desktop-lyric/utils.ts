import type { LyricLine } from "@shared/types/lyrics";
import type { DesktopLyricAlign } from "@shared/types/settings";

/** 待渲染行的数据载体 */
export interface DisplayItem {
  key: string;
  index: number;
  line: LyricLine;
  align: DesktopLyricAlign;
  timingLine?: LyricLine;
  isPlaceholder?: boolean;
  isNext?: boolean;
  isTranslation?: boolean;
  scrollEnabled?: boolean;
}

/** 构造静态歌词行 */
export const makePlaceholderLine = (text: string): LyricLine => ({
  words: [{ word: text, startTime: 0, endTime: 0 }],
  translatedLyric: "",
  romanLyric: "",
  startTime: 0,
  endTime: 0,
  isBG: false,
  isDuet: false,
});

/** 行索引对应的轴向偏移 */
export const getLineTop = (index: number, fontSize: number): string =>
  index === 0 ? "0px" : `${Math.round(fontSize * 1.6)}px`;

/** 字号映射到窗口高度 */
export const computeWindowHeight = (fontSize: number): number => {
  const clamped = Math.min(Math.max(Math.round(fontSize), 20), 96);
  return Math.round(140 + ((clamped - 20) / 76) * 220);
};

/** 两端对齐时按行号左右交替 */
export const resolveAlign = (index: number, baseAlign: DesktopLyricAlign): DesktopLyricAlign => {
  if (baseAlign !== "justify") return baseAlign;
  return index % 2 === 0 ? "left" : "right";
};

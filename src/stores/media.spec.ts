import { createPinia, setActivePinia } from "pinia";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { LyricLine } from "@shared/types/lyrics";
import type { CjkTransformMode } from "@shared/types/opencc";

const cjkMock = vi.hoisted(() => ({
  pending: [] as {
    resolve: (lines: LyricLine[]) => void;
  }[],
}));

vi.mock("@/utils/lyric/cjkTransform", () => ({
  applyLyricCjkTransform: (_lines: LyricLine[], _mode: CjkTransformMode) =>
    new Promise<LyricLine[]>((resolve) => {
      cjkMock.pending.push({ resolve });
    }),
}));

import { useMediaStore } from "@/stores/media";
import { useSettingsStore } from "@/stores/settings";

const mockWindowApi = {
  window: {
    onDesktopLyricVisibilityChange: vi.fn(() => () => {}),
    isDesktopLyricOpen: vi.fn().mockResolvedValue(false),
    onTaskbarLyricVisibilityChange: vi.fn(() => () => {}),
    isTaskbarLyricOpen: vi.fn().mockResolvedValue(false),
  },
  nowPlaying: {
    update: vi.fn(),
  },
  desktopLyric: {
    onConfigChange: vi.fn(() => () => {}),
  },
};

// @ts-expect-error 测试用 mock
window.api = mockWindowApi;

const createSource = (): NonNullable<ReturnType<typeof useMediaStore>["activeLyric"]> => ({
  source: "external",
  format: "lrc",
});

const createInput = (text: string) => ({ content: `[00:01.00]${text}` });

const convertedLine = (text: string): LyricLine[] => [
  {
    words: [{ word: text, startTime: 1000, endTime: 4000 }],
    translatedLyric: "",
    romanLyric: "",
    startTime: 1000,
    endTime: 4000,
    isBG: false,
    isDuet: false,
  },
];

describe("media store - 简繁转换竞态", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.clearAllMocks();
    cjkMock.pending.length = 0;
    useSettingsStore().lyric.cjkTransform = "s2t";
  });

  it("转换在途时 resetLyricState()，迟到的转换结果不得写回 parsedLyric 或同步主进程", async () => {
    const media = useMediaStore();
    media.setLyric(createSource(), createInput("原歌词"));
    expect(media.parsedLyric[0].words[0].word).toBe("原歌词");
    expect(cjkMock.pending).toHaveLength(1);

    media.resetLyricState();
    expect(media.parsedLyric).toEqual([]);
    mockWindowApi.nowPlaying.update.mockClear();

    cjkMock.pending[0].resolve(convertedLine("迟到的繁体歌词"));
    await Promise.resolve();

    expect(media.parsedLyric).toEqual([]);
    expect(mockWindowApi.nowPlaying.update).not.toHaveBeenCalled();
  });

  it("转换在途时 clear()，迟到的转换结果不得写回 parsedLyric 或同步主进程", async () => {
    const media = useMediaStore();
    media.setLyric(createSource(), createInput("原歌词"));
    expect(cjkMock.pending).toHaveLength(1);

    media.clear();
    expect(media.parsedLyric).toEqual([]);
    mockWindowApi.nowPlaying.update.mockClear();

    cjkMock.pending[0].resolve(convertedLine("迟到的繁体歌词"));
    await Promise.resolve();

    expect(media.parsedLyric).toEqual([]);
    expect(mockWindowApi.nowPlaying.update).not.toHaveBeenCalled();
  });

  it("连续两次转换均完成，最终 parsedLyric 为最后一次转换结果", async () => {
    const media = useMediaStore();
    media.setLyric(createSource(), createInput("第一首"));
    media.setLyric(createSource(), createInput("第二首"));
    expect(cjkMock.pending).toHaveLength(2);

    const first = convertedLine("第一首繁体");
    const second = convertedLine("第二首繁体");
    cjkMock.pending[0].resolve(first);
    cjkMock.pending[1].resolve(second);
    await Promise.resolve();
    await Promise.resolve();

    expect(media.parsedLyric).toEqual(second);
  });
});

import type { AudioQuality, TrackSource } from "@shared/types/player";
import { isPlatform } from "@shared/types/platform";

/** 音质等级 */
export type QualityLevel = "hi-res" | "lossless" | "hq" | "sq" | "lq";

/** 音质档位，从高到低 */
export const QUALITY_LEVELS: readonly QualityLevel[] = ["hi-res", "lossless", "hq", "sq", "lq"];

/** 单一音质的在线源：切档位只会重复取流并打断播放 */
export const SINGLE_QUALITY_SOURCES: readonly string[] = ["bilibili"];

/** 无损编解码器 */
const LOSSLESS_CODECS = new Set(["flac", "alac", "ape", "wav", "aiff", "wavpack", "tta"]);

/**
 * 判断编解码器是否为无损格式
 * @param codec - 编解码器名称
 * @returns 是否为无损格式
 */
export const isLosslessCodec = (codec: string): boolean => LOSSLESS_CODECS.has(codec.toLowerCase());

/** 等级短码文案 */
export const QUALITY_LABELS: Record<QualityLevel, string> = {
  "hi-res": "Hi-Res",
  lossless: "Lossless",
  hq: "HQ",
  sq: "SQ",
  lq: "LQ",
};

/** 等级完整文案 */
const QUALITY_FULL_LABELS: Record<QualityLevel, string> = {
  "hi-res": "Hi-Res",
  lossless: "Lossless",
  hq: "High Quality",
  sq: "Standard Quality",
  lq: "Low Quality",
};

/**
 * 判断音质等级；信息不全时回落到 LQ
 * @param quality - AudioQuality；undefined / 无 codec 时按最低档处理
 * @returns 音质等级
 */
export const getQualityLevel = (quality: AudioQuality | undefined): QualityLevel => {
  if (!quality || !quality.codec || quality.codec === "unknown") return "lq";
  const isLossless = isLosslessCodec(quality.codec);
  if (isLossless) {
    if (quality.sampleRate >= 96000 && quality.bitsPerSample >= 24) return "hi-res";
    return "lossless";
  }
  const kbps = quality.bitRate / 1000;
  if (kbps >= 320) return "hq";
  if (kbps >= 192) return "sq";
  return "lq";
};

/**
 * 取音质等级短码文案
 * @param quality - 音质信息；缺少信息时使用默认 LQ
 * @returns 短码文案（LQ / SQ / HQ / Lossless / Hi-Res）
 */
export const getQualityLabel = (quality: AudioQuality | undefined): string =>
  QUALITY_LABELS[getQualityLevel(quality)];

/**
 * 取音质等级完整文案
 * @param quality - 音质信息；缺少信息时使用默认 Low Quality
 * @returns 完整文案（Low Quality / Standard Quality / High Quality / Lossless / Hi-Res）
 */
export const getQualityFullLabel = (quality: AudioQuality | undefined): string =>
  QUALITY_FULL_LABELS[getQualityLevel(quality)];

/** 档位是否为无损级别（hi-res 或 lossless） */
export const isLosslessLevel = (level: QualityLevel): boolean =>
  level === "hi-res" || level === "lossless";

/** 是否为无损级别（hi-res 或 lossless） */
export const isLosslessQuality = (quality: AudioQuality | undefined): boolean =>
  isLosslessLevel(getQualityLevel(quality));

/** 是否支持切换在线音质：本地源与单一音质源不提供切换 */
export const canSwitchQuality = (source: TrackSource | undefined): boolean =>
  isPlatform(source) && !SINGLE_QUALITY_SOURCES.includes(source);

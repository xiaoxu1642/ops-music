/**
 * 黑胶 VIP / SVIP 徽标判定与文案
 */

/** 中文等级数字 */
const SVIP_LEVEL_CN = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;

/**
 * profile.vipType 是否代表黑胶 SVIP
 * @param vipType - 0=非会员，11=黑胶 VIP，110 起=黑胶 SVIP
 */
export const isSvipType = (vipType?: number): boolean => (vipType ?? 0) >= 100;

/**
 * SVIP 等级文案
 * @param level - 黑胶 SVIP 等级（1-10），0 或缺省时只显示 SVIP
 */
export const svipLevelLabel = (level?: number): string => {
  if (!level || level <= 0) return "SVIP";
  return `SVIP·${SVIP_LEVEL_CN[level - 1] ?? String(level)}`;
};

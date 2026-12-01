import type { SettingCategory, SettingSection } from "@/types/settings-schema";
import { useSettingsStore } from "@/stores/settings";
import IconLucideMonitor from "~icons/lucide/monitor";

/** 桌面歌词设置 */
const desktopLyricSection: SettingSection = {
  id: "desktopLyric",
  tag: { text: "Beta" },
  items: [
    {
      key: "desktopLyricEnabled",
      type: "switch",
      binding: { store: "settings", path: "isDesktopLyricOpen" },
      defaultValue: false,
    },
    {
      key: "desktopLyricOrientation",
      type: "select",
      binding: { store: "settings", path: "system.desktopLyric.orientation" },
      options: [
        { value: "horizontal", labelKey: "settings.desktopLyricOrientation.horizontal" },
        { value: "vertical", labelKey: "settings.desktopLyricOrientation.vertical" },
      ],
      defaultValue: "horizontal",
    },
    {
      key: "desktopLyricFontSize",
      type: "slider",
      binding: { store: "settings", path: "system.desktopLyric.fontSize" },
      min: 20,
      max: 96,
      step: 1,
      defaultValue: 24,
    },
    {
      key: "desktopLyricFontWeight",
      type: "slider",
      binding: { store: "settings", path: "system.desktopLyric.fontWeight" },
      min: 100,
      max: 900,
      step: 100,
      defaultValue: 600,
    },
    {
      key: "desktopLyricDoubleLine",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.doubleLine" },
      defaultValue: true,
    },
    {
      key: "desktopLyricShowTranslation",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.showTranslation" },
      defaultValue: true,
    },
    {
      key: "desktopLyricAlign",
      type: "select",
      binding: { store: "settings", path: "system.desktopLyric.align" },
      options: [
        { value: "left", labelKey: "settings.desktopLyricAlign.left" },
        { value: "center", labelKey: "settings.desktopLyricAlign.center" },
        { value: "right", labelKey: "settings.desktopLyricAlign.right" },
        { value: "justify", labelKey: "settings.desktopLyricAlign.justify" },
      ],
      defaultValue: "center",
    },
    {
      key: "desktopLyricWordByWord",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.wordByWord" },
      defaultValue: true,
    },
    {
      key: "desktopLyricPlayedColor",
      type: "color",
      binding: { store: "settings", path: "system.desktopLyric.playedColor" },
      defaultValue: "rgb(254, 121, 113)",
      showAlpha: false,
    },
    {
      key: "desktopLyricUnplayedColor",
      type: "color",
      binding: { store: "settings", path: "system.desktopLyric.unplayedColor" },
      defaultValue: "rgb(255, 255, 255)",
      showAlpha: false,
    },
    {
      key: "desktopLyricStrokeColor",
      type: "color",
      binding: { store: "settings", path: "system.desktopLyric.strokeColor" },
      defaultValue: "rgba(0, 0, 0, 0.5)",
    },
    {
      key: "desktopLyricBackgroundMask",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.backgroundMask" },
      defaultValue: false,
      children: [
        {
          key: "desktopLyricBackgroundMaskColor",
          type: "color",
          binding: { store: "settings", path: "system.desktopLyric.backgroundMaskColor" },
          defaultValue: "rgba(0, 0, 0, 0.3)",
        },
      ],
    },
    {
      key: "desktopLyricAlwaysShowSongInfo",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.alwaysShowSongInfo" },
      defaultValue: false,
    },
    {
      key: "desktopLyricAnimation",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.animation" },
      defaultValue: true,
    },
    {
      key: "desktopLyricAlwaysOnTop",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.alwaysOnTop" },
      defaultValue: true,
    },
    {
      key: "desktopLyricLocked",
      type: "switch",
      binding: { store: "settings", path: "system.desktopLyric.locked" },
      defaultValue: false,
    },
  ],
};

/** Win 平台限定 */
const taskbarLyricSection: SettingSection = {
  id: "taskbarLyric",
  tag: { text: "Beta" },
  items: [
    {
      key: "taskbarLyricEnabled",
      type: "switch",
      binding: { store: "settings", path: "isTaskbarLyricOpen" },
      defaultValue: false,
    },
    {
      key: "taskbarLyricPosition",
      type: "select",
      binding: { store: "settings", path: "system.taskbarLyric.position" },
      options: [
        { value: "auto", labelKey: "settings.taskbarLyricPosition.auto" },
        { value: "left", labelKey: "settings.taskbarLyricPosition.left" },
        { value: "right", labelKey: "settings.taskbarLyricPosition.right" },
      ],
      defaultValue: "auto",
    },
    {
      key: "taskbarLyricAutoMaxWidth",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.autoMaxWidth" },
      defaultValue: true,
      childrenCondition: () => true,
      children: [
        {
          key: "taskbarLyricAutoAdjustOccupiedSpace",
          type: "switch",
          binding: { store: "settings", path: "system.taskbarLyric.autoAdjustOccupiedSpace" },
          defaultValue: false,
          visible: () => useSettingsStore().system.taskbarLyric.autoMaxWidth === true,
          tag: { text: "Beta" },
        },
        {
          key: "taskbarLyricMaxWidth",
          type: "slider",
          binding: { store: "settings", path: "system.taskbarLyric.maxWidth" },
          visible: () => useSettingsStore().system.taskbarLyric.autoMaxWidth === false,
          min: 200,
          max: 800,
          step: 20,
          defaultValue: 400,
          marks: { 200: "200", 400: "400", 800: "800" },
        },
      ],
    },
    {
      key: "taskbarLyricLeftMargin",
      type: "number",
      binding: { store: "settings", path: "system.taskbarLyric.leftMargin" },
      min: 0,
      max: 500,
      defaultValue: 0,
    },
    {
      key: "taskbarLyricRightMargin",
      type: "number",
      binding: { store: "settings", path: "system.taskbarLyric.rightMargin" },
      min: 0,
      max: 500,
      defaultValue: 0,
    },
    {
      key: "taskbarLyricColorMode",
      type: "select",
      binding: { store: "settings", path: "system.taskbarLyric.colorMode" },
      options: [
        { value: "taskbar", labelKey: "settings.taskbarLyricColorMode.taskbar" },
        { value: "taskbarInverse", labelKey: "settings.taskbarLyricColorMode.taskbarInverse" },
        { value: "light", labelKey: "settings.taskbarLyricColorMode.light" },
        { value: "dark", labelKey: "settings.taskbarLyricColorMode.dark" },
      ],
      defaultValue: "taskbar",
    },
    {
      key: "taskbarLyricShowBackground",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.showBackground" },
      defaultValue: false,
    },
    {
      key: "taskbarLyricFontSize",
      type: "slider",
      binding: { store: "settings", path: "system.taskbarLyric.fontSize" },
      min: 12,
      max: 20,
      step: 1,
      defaultValue: 14,
      marks: { 12: "12", 14: "14", 17: "17", 20: "20" },
    },
    {
      key: "taskbarLyricFontWeight",
      type: "slider",
      binding: { store: "settings", path: "system.taskbarLyric.fontWeight" },
      min: 100,
      max: 900,
      step: 100,
      defaultValue: 400,
      marks: { 100: "100", 400: "400", 700: "700", 900: "900" },
    },
    {
      key: "taskbarLyricShowCover",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.showCover" },
      defaultValue: true,
    },
    {
      key: "taskbarLyricWordByWord",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.wordByWord" },
      defaultValue: true,
    },
    {
      key: "taskbarLyricDoubleLine",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.doubleLine" },
      defaultValue: true,
    },
    {
      key: "taskbarLyricShowTranslation",
      type: "switch",
      binding: { store: "settings", path: "system.taskbarLyric.showTranslation" },
      defaultValue: true,
    },
  ],
};

const externalLyricCategory: SettingCategory = {
  id: "externalLyric",
  icon: IconLucideMonitor,
  sections: [
    desktopLyricSection,
    // taskbarLyric 仅 Windows 可用
    ...(navigator.platform.startsWith("Win") ? [taskbarLyricSection] : []),
  ],
};

export default externalLyricCategory;

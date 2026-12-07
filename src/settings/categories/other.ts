import type { SettingCategory } from "@/types/settings-schema";
import SkipKeywordsConfig from "@/components/settings/custom/SkipKeywordsConfig.vue";
import NeteaseDailySignPanel from "@/components/settings/custom/NeteaseDailySignPanel.vue";
import WeatherKeyConfig from "@/components/settings/custom/WeatherKeyConfig.vue";
import IconLucideSettings from "~icons/lucide/settings";

const otherCategory: SettingCategory = {
  id: "other",
  icon: IconLucideSettings,
  sections: [
    {
      id: "neteaseDailySign",
      tag: { text: "Beta" },
      items: [
        {
          key: "neteaseDailySignEnabled",
          type: "switch",
          binding: { store: "settings", path: "system.system.neteaseDailySign.enabled" },
          defaultValue: true,
        },
        {
          key: "neteaseDailySignNotify",
          type: "select",
          binding: { store: "settings", path: "system.system.neteaseDailySign.notifyMode" },
          options: [
            { value: "toast", labelKey: "settings.neteaseDailySignNotify.toast" },
            { value: "system", labelKey: "settings.neteaseDailySignNotify.system" },
            { value: "off", labelKey: "settings.neteaseDailySignNotify.off" },
          ],
          defaultValue: "toast",
        },
        {
          key: "neteaseDailySignCatchUp",
          type: "switch",
          binding: { store: "settings", path: "system.system.neteaseDailySign.catchUpOnLaunch" },
          defaultValue: true,
        },
        {
          key: "neteaseDailySignRetry",
          type: "switch",
          binding: { store: "settings", path: "system.system.neteaseDailySign.retryInWindow" },
          defaultValue: true,
        },
        {
          key: "neteaseDailySignPanel",
          type: "custom",
          component: NeteaseDailySignPanel,
          fullWidth: true,
          searchable: false,
        },
      ],
    },
    {
      id: "scrobble",
      tag: { text: "Beta" },
      items: [
        {
          key: "neteaseScrobbleEnabled",
          type: "switch",
          binding: { store: "settings", path: "system.system.neteaseScrobbleEnabled" },
          defaultValue: true,
          children: [
            {
              key: "neteaseScrobbleMode",
              type: "select",
              binding: { store: "settings", path: "system.system.neteaseScrobbleMode" },
              options: [
                { value: "legacy", labelKey: "settings.neteaseScrobbleMode.legacy" },
                { value: "ncbl", labelKey: "settings.neteaseScrobbleMode.ncbl" },
              ],
              defaultValue: "ncbl",
            },
          ],
        },
      ],
    },
    {
      id: "weather",
      items: [
        {
          key: "weatherEnabled",
          type: "switch",
          binding: { store: "settings", path: "system.weather.enabled" },
          defaultValue: true,
        },
        {
          key: "weatherCity",
          type: "text",
          binding: { store: "settings", path: "system.weather.city" },
          defaultValue: "",
          placeholderKey: "settings.weatherCity.placeholder",
        },
        {
          key: "weatherApiKey",
          type: "custom",
          component: WeatherKeyConfig,
          fullWidth: true,
          searchable: false,
        },
      ],
    },
    {
      id: "preset",
      items: [
        {
          key: "skipKeywordsSongs",
          type: "custom",
          component: SkipKeywordsConfig,
        },
        {
          key: "hideVipTag",
          type: "switch",
          binding: { store: "settings", path: "preset.hideVipTag" },
          defaultValue: false,
        },
        {
          key: "hideQualityTag",
          type: "switch",
          binding: { store: "settings", path: "preset.hideQualityTag" },
          defaultValue: false,
        },
        {
          key: "showSubtitle",
          type: "switch",
          binding: { store: "settings", path: "preset.showSubtitle" },
          defaultValue: true,
        },
      ],
    },
  ],
};

export default otherCategory;

import type { SettingCategory } from "@/types/settings-schema";
import StorageManager from "@/components/settings/custom/StorageManager.vue";
import IconLucideCog from "~icons/lucide/cog";

const generalCategory: SettingCategory = {
  id: "general",
  icon: IconLucideCog,
  sections: [
    {
      id: "systemConfig",
      items: [
        {
          key: "closeAction",
          type: "select",
          binding: { store: "settings", path: "appearance.closeAction" },
          options: [
            { value: "quit", labelKey: "settings.closeAction.quit" },
            { value: "hide", labelKey: "settings.closeAction.hide" },
          ],
          defaultValue: "hide",
        },
        {
          key: "rememberCloseChoice",
          type: "switch",
          binding: { store: "settings", path: "appearance.rememberCloseChoice" },
          defaultValue: false,
        },
      ],
    },
    {
      id: "backupReset",
      items: [
        {
          key: "storageManager",
          type: "custom",
          component: StorageManager,
          fullWidth: true,
          keywords: ["backup.label", "restore.label", "resetSettings.label", "resetAll.label"],
        },
      ],
    },
  ],
};

export default generalCategory;

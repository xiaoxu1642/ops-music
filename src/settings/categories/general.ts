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
          defaultValue: true,
        },
      ],
    },
    {
      id: "layout",
      items: [
        {
          key: "layoutMode",
          type: "select",
          binding: { store: "settings", path: "appearance.layoutMode" },
          options: [
            { value: "default", labelKey: "settings.layoutMode.default" },
            { value: "sidebar-full", labelKey: "settings.layoutMode.sidebarFull" },
            { value: "floating", labelKey: "settings.layoutMode.floating" },
          ],
          defaultValue: "floating",
        },
        {
          key: "frostedGlass",
          type: "select",
          binding: { store: "settings", path: "appearance.frostedGlass" },
          options: [
            { value: "off", labelKey: "settings.frostedGlass.off" },
            { value: "css", labelKey: "settings.frostedGlass.css" },
          ],
          defaultValue: "css",
        },
        {
          key: "routeTransition",
          type: "select",
          binding: { store: "settings", path: "appearance.routeTransition" },
          options: [
            { value: "none", labelKey: "settings.routeTransition.none" },
            { value: "fade", labelKey: "settings.routeTransition.fade" },
            { value: "slide", labelKey: "settings.routeTransition.slide" },
            { value: "zoom", labelKey: "settings.routeTransition.zoom" },
            { value: "materialize", labelKey: "settings.routeTransition.materialize" },
          ],
          defaultValue: "fade",
        },
        {
          key: "seamlessTransition",
          type: "switch",
          binding: { store: "settings", path: "appearance.seamlessTransition" },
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

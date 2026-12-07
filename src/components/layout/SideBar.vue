<script setup lang="ts">
import type { SMenuItem } from "@/components/ui/SMenu.vue";
import type { DropdownMenuItem } from "@/components/ui/SDropdownMenu.vue";
import type { ContentScope } from "@/types/collection";
import { SIDEBAR_GROUP_MY_PLAYLISTS, SIDEBAR_GROUP_SUBSCRIBED } from "@/types/settings";
import { SIDEBAR_NAV_META, applySavedOrder } from "@/components/layout/sidebarNav";
import { useSettingsStore } from "@/stores/settings";
import { useStatusStore } from "@/stores/status";
import { usePlaylistStore } from "@/stores/playlist";
import { useUserStore } from "@/stores/user";
import { useDownloadStore } from "@/stores/download";
import { useHeartMode } from "@/composables/useHeartMode";
import { useCopyText } from "@/composables/useCopyText";
import { useSettingsDialog } from "@/settings/useSettingsDialog";
import { getCollectionShareUrl } from "@/utils/format/shareUrl";
import * as player from "@/core/player";
import IconLucideListMusic from "~icons/lucide/list-music";
import IconLucidePlus from "~icons/lucide/plus";
import IconLucideEyeOff from "~icons/lucide/eye-off";
import IconSpHeartMode from "~icons/sp/heart-mode";
import IconLucideSettings from "~icons/lucide/settings";
import IconLucideCopy from "~icons/lucide/copy";
import SButton from "@/components/ui/SButton.vue";

const { t } = useI18n();
const router = useRouter();
const route = useRoute();
const { appearance } = useSettingsStore();
const status = useStatusStore();
const playlistStore = usePlaylistStore();
const userStore = useUserStore();
const downloadStore = useDownloadStore();
const { enterHeartMode } = useHeartMode();
const { show: showSettings } = useSettingsDialog();
const { copy } = useCopyText();

/** 心动模式 */
const toggleHeartMode = useThrottleFn((): void => {
  if (status.heartMode) player.exitHeartMode();
  else void enterHeartMode();
}, 800);

const createDialogOpen = ref(false);
const createMode = ref<ContentScope>("online");

const handleCreate = (): void => {
  createDialogOpen.value = true;
};

/** 新建成功后跳转到该歌单 */
const handleCreated = (playlistId: string, scope: ContentScope): void => {
  router.push(`/collection/${scope === "local" ? "local" : "netease"}/playlist/${playlistId}`);
};

/** 我的歌单分组头部 */
const renderMyHeader = () =>
  h("div", { class: "flex items-center justify-between gap-2 pl-3 pr-1 min-h-10" }, [
    h(
      "span",
      { class: "text-sm text-on-surface-variant/70" },
      t("collection.my", { type: t("collection.playlist") }),
    ),
    h(
      SButton,
      { variant: "tertiary", size: 26, round: true, onClick: handleCreate },
      { icon: () => h(IconLucidePlus, { class: "size-3.5" }) },
    ),
  ]);

/** 「收藏的歌单」分组头部 */
const renderSubscribedHeader = () =>
  h("div", { class: "flex items-center px-3 min-h-10" }, [
    h(
      "span",
      { class: "text-sm text-on-surface-variant/70" },
      t("collection.subscribed", { type: t("collection.playlist") }),
    ),
  ]);

const hiddenKeys = computed(() => new Set(appearance.sidebarHiddenKeys));

/** 我的歌单：在线歌单（我喜欢的音乐 + 创建的歌单） */
const myPlaylistItems = computed<SMenuItem[]>(() => {
  const showCover = appearance.sidebarPlaylistCover;
  const hidden = hiddenKeys.value;
  const items: SMenuItem[] = userStore.createdPlaylists.map((pl) => ({
    key: `/collection/netease/playlist/${pl.id}`,
    label: pl.name,
    icon: markRaw(IconLucideListMusic),
    cover: pl.cover ?? "",
    showCover,
  }));
  return applySavedOrder(items, appearance.sidebarPlaylistOrder.myOnline).filter(
    (item) => !hidden.has(item.key),
  );
});

/** 收藏的歌单 */
const subscribedItems = computed<SMenuItem[]>(() => {
  const showCover = appearance.sidebarPlaylistCover;
  const hidden = hiddenKeys.value;
  const items: SMenuItem[] = userStore.subscribedPlaylists.map((pl) => ({
    key: `/collection/netease/playlist/${pl.id}`,
    label: pl.name,
    icon: markRaw(IconLucideListMusic),
    cover: pl.cover ?? "",
    showCover,
  }));
  return applySavedOrder(items, appearance.sidebarPlaylistOrder.subscribed).filter(
    (item) => !hidden.has(item.key),
  );
});

/** 「我喜欢」行尾的心动模式按钮 */
const renderHeartModeTrailing = () =>
  h(
    SButton,
    {
      type: status.heartMode ? "primary" : "default",
      variant: "tertiary",
      size: 26,
      iconSize: 16,
      round: true,
      onClick: toggleHeartMode,
    },
    { icon: () => h(IconSpHeartMode) },
  );

/** 下载任务角标 */
const renderDownloadTrailing = () =>
  h(
    "span",
    {
      class:
        "inline-flex items-center justify-center h-6 min-w-8.5 px-1.5 rounded-full bg-primary/16 text-primary text-xs font-medium tabular-nums leading-none cursor-pointer",
      onClick: () => router.push("/download"),
    },
    String(downloadStore.activeCount),
  );

/** 固定导航区：按分组生成，组间以分隔线或分组名标题区分 */
const navItems = computed<SMenuItem[]>(() => {
  const hidden = hiddenKeys.value;
  const segments: { title: string; items: SMenuItem[] }[] = [];
  for (const group of appearance.sidebarNavGroups) {
    const items: SMenuItem[] = [];
    for (const key of group.keys) {
      if (hidden.has(key)) continue;
      const entry = SIDEBAR_NAV_META[key];
      if (!entry) continue;
      const item: SMenuItem = { key, label: t(entry.labelKey), icon: markRaw(entry.icon) };
      if (key === "/liked") item.trailing = renderHeartModeTrailing;
      if (key === "/download" && downloadStore.activeCount > 0)
        item.trailing = renderDownloadTrailing;
      items.push(item);
    }
    if (items.length === 0 && !appearance.sidebarKeepEmptyDivider) continue;
    segments.push({ title: group.showName ? group.name.trim() : "", items });
  }
  const merged: SMenuItem[] = [];
  segments.forEach((segment, index) => {
    const hasTitle = segment.title.length > 0;
    if (index > 0 && segment.items.length > 0 && (!hasTitle || appearance.sidebarNameWithDivider))
      merged.push({ key: `divider-group-${index}`, type: "divider" });
    if (hasTitle) {
      merged.push({
        key: `group-title-${index}`,
        type: "group",
        render: () =>
          h("div", { class: "flex items-center px-3 min-h-10" }, [
            h("span", { class: "text-sm text-on-surface-variant/70" }, segment.title),
          ]),
      });
    }
    merged.push(...segment.items);
  });
  return merged;
});

const showMy = computed(() => !hiddenKeys.value.has(SIDEBAR_GROUP_MY_PLAYLISTS));

/** 侧栏滚动区样式：折叠态隐藏滚动条，展开态预留槽位避免行宽跳动 */
const sidebarScrollClass = computed(() =>
  appearance.sidebarCollapsed ? "[&::-webkit-scrollbar]:hidden" : "[scrollbar-gutter:stable]",
);

/** 收藏分组沿用原逻辑：未被隐藏且列表非空时才渲染 */
const showSubscribed = computed(
  () => !hiddenKeys.value.has(SIDEBAR_GROUP_SUBSCRIBED) && subscribedItems.value.length > 0,
);

/** 侧栏菜单：导航 + 我的歌单 + 收藏歌单，三块共用同一个滚动容器一起滑动 */
const menuItems = computed<SMenuItem[]>(() => {
  const items: SMenuItem[] = [...navItems.value];
  if (showMy.value || showSubscribed.value)
    items.push({ key: "divider-playlist", type: "divider" });
  if (showMy.value) {
    items.push({ key: "my-playlist-group", type: "group", render: renderMyHeader });
    items.push(...myPlaylistItems.value);
  }
  if (showSubscribed.value) {
    if (showMy.value) items.push({ key: "divider-subscribed", type: "divider" });
    items.push({ key: "subscribed-group", type: "group", render: renderSubscribedHeader });
    items.push(...subscribedItems.value);
  }
  return items;
});

/** 单容器滚动到底时续拉下一页收藏歌单；rAF 节流，重复请求由 store 的 loading 守卫挡住 */
let sidebarScrollRaf: number | null = null;
const onSidebarScroll = (event: Event): void => {
  const element = event.target as HTMLElement;
  if (sidebarScrollRaf !== null) return;
  sidebarScrollRaf = requestAnimationFrame(() => {
    sidebarScrollRaf = null;
    if (element.scrollHeight - element.scrollTop - element.clientHeight < 80) {
      void userStore.loadMoreSubscribedPlaylists();
    }
  });
};

/** 右键目标菜单项 key，在菜单弹出前由 contextmenu 捕获阶段记录 */
const contextTargetKey = ref("");

const onMenuContextMenu = (event: MouseEvent): void => {
  const el = (event.target as HTMLElement).closest("[data-menu-key]");
  contextTargetKey.value = el?.getAttribute("data-menu-key") ?? "";
};

/** 歌单路由键：/collection/{scope}/playlist/{id} */
const PLAYLIST_ROUTE_RE = /^\/collection\/(\w+)\/playlist\/(.+)$/;

/** 歌单路由键 → 展示名（右键复制名称用） */
const playlistTitleOf = (key: string): string | undefined =>
  myPlaylistItems.value.find((item) => item.key === key)?.label ??
  subscribedItems.value.find((item) => item.key === key)?.label;

const contextMenuItems = computed<DropdownMenuItem[]>(() => {
  const target = contextTargetKey.value;
  const entry = SIDEBAR_NAV_META[target];
  // 歌单项（/collection/ 前缀）与可隐藏导航项均支持右键隐藏
  const hideable = entry ? entry.hideable : target.startsWith("/collection/");
  const playlistMatch = target.match(PLAYLIST_ROUTE_RE);
  const items: DropdownMenuItem[] = [];
  if (playlistMatch) {
    const scope = playlistMatch[1];
    items.push(
      {
        key: "copyTitle",
        label: t("collection.context.playlist.copyTitle"),
        icon: markRaw(IconLucideCopy),
        show: scope !== "local",
      },
      {
        key: "copyId",
        label: t("collection.context.playlist.copyId"),
        icon: markRaw(IconLucideCopy),
        show: scope !== "local",
      },
      {
        key: "copyUrl",
        label: t("collection.context.playlist.copyUrl"),
        icon: markRaw(IconLucideCopy),
        show: scope !== "local",
      },
    );
  }
  items.push({
    key: "hide",
    label: t("nav.menu.hideFromSidebar"),
    icon: markRaw(IconLucideEyeOff),
    show: hideable,
    separator: !!playlistMatch,
  });
  return items;
});

const onContextMenuSelect = (key: string): void => {
  const target = contextTargetKey.value;
  if (key === "hide") {
    if (target && !appearance.sidebarHiddenKeys.includes(target)) {
      appearance.sidebarHiddenKeys.push(target);
    }
    return;
  }
  const playlistMatch = target.match(PLAYLIST_ROUTE_RE);
  if (!playlistMatch) return;
  const scope = playlistMatch[1];
  const id = playlistMatch[2];
  if (key === "copyTitle") {
    void copy(playlistTitleOf(target));
  } else if (key === "copyId") {
    void copy(id);
  } else if (key === "copyUrl") {
    void copy(
      getCollectionShareUrl({
        id,
        type: "playlist",
        source: scope === "netease" ? "netease" : "local",
      }),
    );
  }
};

const activeKey = computed(() => {
  // 专辑详情页归属专辑列表
  if (route.path.startsWith("/collection/local/album/")) return "/albums/local";
  // 音乐库子页面
  if (route.path.startsWith("/collection/") && !route.path.includes("/playlist/"))
    return "/library";
  // 歌手详情页归属歌手列表
  if (route.path.startsWith("/artist/local/")) return "/artists/local";
  const items = [...navItems.value, ...myPlaylistItems.value, ...subscribedItems.value].filter(
    (item) => !item.type || item.type === "item",
  );
  return (
    items.find((item) => route.path === item.key || route.path.startsWith(item.key + "/"))?.key ??
    "/"
  );
});

const onSelect = (key: string) => {
  router.push(key);
};

/**
 * 歌单存档收敛：删除歌单或在线列表刷新后，剔除不再存在的歌单键，
 * 防止隐藏/顺序存档随时间无限累积残留
 * @param isStale - 判定歌单路由键对应的歌单是否已不存在
 */
const prunePlaylistArchive = (isStale: (key: string) => boolean): void => {
  const hiddenKeysNext = appearance.sidebarHiddenKeys.filter((key) => !isStale(key));
  if (hiddenKeysNext.length !== appearance.sidebarHiddenKeys.length)
    appearance.sidebarHiddenKeys = hiddenKeysNext;
  const order = appearance.sidebarPlaylistOrder;
  const prune = (list: string[]): string[] => list.filter((key) => !isStale(key));
  const myLocal = prune(order.myLocal);
  const myOnline = prune(order.myOnline);
  const subscribed = prune(order.subscribed);
  if (
    myLocal.length !== order.myLocal.length ||
    myOnline.length !== order.myOnline.length ||
    subscribed.length !== order.subscribed.length
  ) {
    appearance.sidebarPlaylistOrder = { myLocal, myOnline, subscribed };
  }
};

// 本地歌单加载完成后即可收敛
// 在线部分仅在已登录且列表非空时清理
watch(
  () => [playlistStore.playlists, userStore.isLoggedIn ? userStore.playlists : null] as const,
  ([localLists, onlineLists]) => {
    const existing = new Set<string>();
    for (const pl of localLists) existing.add(`/collection/local/playlist/${pl.id}`);
    if (onlineLists && onlineLists.length > 0) {
      for (const pl of onlineLists) existing.add(`/collection/netease/playlist/${pl.id}`);
    }
    if (existing.size === 0) return;
    // 在线列表按分页加载，首页未落地或还有下一页时不能把未加载的歌单当作已删除
    const onlineSettled =
      onlineLists === null || (userStore.playlistsLoaded && !userStore.subscribedHasMore);
    const isStale = (key: string): boolean =>
      key.startsWith("/collection/") &&
      !existing.has(key) &&
      (onlineSettled || !key.startsWith("/collection/netease/"));
    prunePlaylistArchive(isStale);
  },
  { deep: false },
);

onMounted(() => {
  if (!playlistStore.initialized) playlistStore.load();
  void downloadStore.init();
});
</script>

<template>
  <div class="flex flex-col h-full">
    <SideBarLogo :collapsed="appearance.sidebarCollapsed" />
    <SContextMenu :items="contextMenuItems" @select="onContextMenuSelect">
      <div
        class="flex-1 min-h-0 flex flex-col pb-3 transition-[padding] duration-300"
        :class="appearance.sidebarCollapsed ? 'px-2' : 'px-3'"
        @contextmenu.capture="onMenuContextMenu"
      >
        <!-- 导航、我的歌单、收藏歌单共用一个滚动容器一起滑动，滚到底续拉下一页 -->
        <div
          class="flex-1 min-h-0 overflow-y-auto"
          :class="sidebarScrollClass"
          @scroll="onSidebarScroll"
        >
          <SMenu
            :items="menuItems"
            :model-value="activeKey"
            :collapsed="appearance.sidebarCollapsed"
            @select="onSelect"
          />
          <div
            v-if="userStore.subscribedLoading"
            class="flex items-center justify-center gap-2 py-2 text-xs text-on-surface-variant/50"
          >
            <SLoading class="size-3.5 shrink-0 text-primary/70" />
            <span>{{ t("common.loading") }}</span>
          </div>
        </div>
      </div>
    </SContextMenu>
    <!-- 底部固定操作区：分隔线 + 任务栏歌词开关与设置，不随歌单列表滚动 -->
    <div class="shrink-0 px-3 pb-3">
      <div
        class="border-t border-on-surface/10 pt-2"
        :class="
          appearance.sidebarCollapsed
            ? 'flex flex-col items-center gap-2'
            : 'flex items-center gap-2'
        "
      >
        <TaskbarLyricQuickToggle
          :collapsed="appearance.sidebarCollapsed"
          :class="appearance.sidebarCollapsed ? '' : 'min-w-0 flex-1'"
        />
        <SButton
          class="app-no-drag shrink-0"
          variant="tertiary"
          circle
          :size="40"
          @click="showSettings()"
        >
          <template #icon><IconLucideSettings /></template>
        </SButton>
      </div>
    </div>
    <!-- 新建歌单 -->
    <PlaylistCreateDialog
      v-model:open="createDialogOpen"
      :mode="createMode"
      @created="handleCreated"
    />
  </div>
</template>

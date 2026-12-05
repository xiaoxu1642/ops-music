<script setup lang="ts">
import { useStatusStore } from "@/stores/status";
import { useMediaStore } from "@/stores/media";
import { useSettingsStore } from "@/stores/settings";
import { toast, type ToastInstance } from "@/composables/useToast";
import { useFloatingPlayerBar } from "@/composables/useFloatingPlayerBar";
import { coverTransitionActive, installCoverTransitions } from "@/services/coverTransition";
import {
  cancelPlayerTransition,
  fullPlayerReady,
  playerTransitionActive,
} from "@/services/playerTransition";

const route = useRoute();
const router = useRouter();
const status = useStatusStore();
const settings = useSettingsStore();

const { t } = useI18n();

/**
 * 任务栏歌词被自动关闭（全屏应用/长时间暂停）后的告知
 * 只弹应用内 toast 停留 10 分钟，不 show/focus 主窗口；
 * 用户手动打开任务栏歌词或超时后自动消失
 */
let taskbarLyricAutoCloseToast: ToastInstance | null = null;
const showTaskbarLyricAutoCloseToast = (): void => {
  taskbarLyricAutoCloseToast?.close();
  taskbarLyricAutoCloseToast = toast.info(t("taskbarLyricAutoClosed"), {
    sticky: true,
    duration: 10 * 60 * 1000,
  });
};

let unsubscribeTaskbarLyricAutoClosed: (() => void) | null = null;
let unsubscribeTaskbarLyricVisibility: (() => void) | null = null;
onMounted(async () => {
  unsubscribeTaskbarLyricAutoClosed = window.api.window.onTaskbarLyricAutoClosed(() => {
    showTaskbarLyricAutoCloseToast();
  });
  // 用户重新打开任务栏歌词后撤下提示
  unsubscribeTaskbarLyricVisibility = window.api.window.onTaskbarLyricVisibilityChange((open) => {
    if (!open) return;
    taskbarLyricAutoCloseToast?.close();
    taskbarLyricAutoCloseToast = null;
  });
  // 主窗口不存在期间暂存的提示在此补发
  const pending = await window.api.window.consumeTaskbarLyricAutoClose();
  if (pending) showTaskbarLyricAutoCloseToast();
});
onBeforeUnmount(() => {
  unsubscribeTaskbarLyricAutoClosed?.();
  unsubscribeTaskbarLyricVisibility?.();
});

/** 有歌曲信息时显示播放栏 */
const showPlayerBar = computed(() => !!useMediaStore().track);
const { isPlayerExpanded } = storeToRefs(status);
const { appearance } = settings;
const {
  dragStyle: playerBarDragStyle,
  onPointerDown: onPlayerBarPointerDown,
  onPointerMove: onPlayerBarPointerMove,
  onPointerEnd: onPlayerBarPointerEnd,
} = useFloatingPlayerBar();

/** 播放页展开状态同步与懒加载 */
const FullPlayer = defineAsyncComponent(() => import("@/components/player/FullPlayer/index.vue"));
const fullPlayerLoaded = ref(isPlayerExpanded.value);
watch(isPlayerExpanded, (expanded) => {
  if (expanded) fullPlayerLoaded.value = true;
});

/** 路由切换动效 */
const routeTransitionName = computed(() => {
  const transition = appearance.routeTransition;
  return transition === "none" ? "" : `route-${transition}`;
});

/** 路由 key */
const routeKey = computed(() => {
  const hasParam = route.matched.some((m) => m.path.includes(":"));
  return hasParam ? route.path : (route.matched[1]?.path ?? route.path);
});

/** 需要受控缓存的页面组件白名单 */
const cachedViews = [
  "Home",
  "Library",
  "Liked",
  "History",
  "Download",
  "Daily",
  "Favorites",
  "LocalList",
  "Folders",
  "SearchPage",
  "Stats",
];

const mainContainerRef = shallowRef<HTMLElement | null>(null);
const mainScrollMap = new Map<string, number>();
const MAIN_SCROLL_CACHE_LIMIT = 20;

/** 记录滚动位置，超出上限时淘汰最早条目 */
const rememberScroll = (path: string, top: number): void => {
  mainScrollMap.delete(path);
  mainScrollMap.set(path, top);
  if (mainScrollMap.size > MAIN_SCROLL_CACHE_LIMIT) {
    const oldest = mainScrollMap.keys().next().value;
    if (oldest !== undefined) mainScrollMap.delete(oldest);
  }
};

// 路由离开前记录滚动位置
watch(
  () => route.fullPath,
  (_newPath, oldPath) => {
    if (oldPath && mainContainerRef.value) {
      rememberScroll(oldPath, mainContainerRef.value.scrollTop);
    }
  },
);

// 路由切换完成后恢复滚动位置
const handleAfterEnter = (): void => {
  if (!mainContainerRef.value) return;
  const saved = mainScrollMap.get(route.fullPath) ?? 0;
  mainContainerRef.value.scrollTop = saved;
};

let disposeCoverTransitions: (() => void) | undefined;
watch(
  () => appearance.seamlessTransition,
  (enabled) => {
    disposeCoverTransitions?.();
    disposeCoverTransitions = enabled
      ? installCoverTransitions(router, () => mainContainerRef.value, handleAfterEnter)
      : undefined;
    if (!enabled) cancelPlayerTransition();
  },
  { immediate: true },
);
onBeforeUnmount(() => {
  disposeCoverTransitions?.();
  cancelPlayerTransition();
  fullPlayerReady.value = false;
});

/** 侧边栏样式 */
const sidebarClass = computed(() => {
  const classes: string[] = [];
  if (appearance.layoutMode === "floating") {
    classes.push("ml-3 mt-3 mb-3 rounded-xl");
  } else {
    classes.push("border-r border-r-solid border-r-primary/10 rounded-none");
    if (showPlayerBar.value && appearance.layoutMode === "default") classes.push("mb-20");
  }
  return classes.join(" ");
});

/** 主界面底部边距 */
const mainMarginClass = computed(() =>
  showPlayerBar.value && appearance.layoutMode !== "floating" ? "mb-20" : "",
);

/** 外层播放条样式 */
const playerBarWrapperClass = computed(() => {
  const base = "fixed bottom-0 z-50 transition-[left] duration-300 pointer-events-none";
  const collapsed = appearance.sidebarCollapsed;
  switch (appearance.layoutMode) {
    case "sidebar-full":
      return `${base} ${collapsed ? "left-16" : "left-60"} right-0`;
    case "floating":
      return `${base} ${collapsed ? "left-[76px]" : "left-[252px]"} right-0 px-4 pb-6`;
    default:
      return `${base} left-0 right-0`;
  }
});

/** 内层播放条样式 */
const playerBarInnerClass = computed(() => {
  // 禁用底部播放栏交互
  const base = isPlayerExpanded.value ? "pointer-events-none" : "pointer-events-auto";
  switch (appearance.layoutMode) {
    case "floating":
      return `${base} mx-auto max-w-4xl rounded-full`;
    default:
      return `${base} h-20 rounded-none border-0 border-t border-t-solid border-t-primary/10`;
  }
});

/** 播放条毛玻璃属性：悬浮用胶囊，非悬浮用面板 */
const playerBarGlass = computed(() =>
  appearance.layoutMode === "floating"
    ? { "data-glass": "", "data-material": "capsule" }
    : { "data-glass": "", "data-material": "panel" },
);
</script>

<template>
  <!-- 主界面 -->
  <div
    class="h-screen flex overflow-hidden isolate bg-app text-on-surface transition-[transform,opacity] duration-500 ease-[cubic-bezier(0.7,0,0.3,1)] origin-center"
    :style="playerTransitionActive ? { transition: 'none' } : undefined"
    :class="isPlayerExpanded ? 'scale-95 opacity-0 pointer-events-none' : ''"
  >
    <!-- 侧边栏 -->
    <aside
      class="shrink-0 overflow-y-auto z-10 bg-surface-panel/90 border border-solid border-primary/10 shadow-lg"
      :class="[appearance.sidebarCollapsed ? 'w-16' : 'w-60', sidebarClass]"
    >
      <SideBar />
    </aside>

    <!-- 右侧主区域 -->
    <div class="flex-1 flex flex-col min-w-0" :class="mainMarginClass">
      <!-- 顶部导航 -->
      <header class="h-16 shrink-0 flex items-center px-3">
        <NavHeader />
      </header>

      <!-- 主内容区 -->
      <main ref="mainContainerRef" class="flex-1 overflow-y-auto overflow-x-hidden">
        <RouterView v-slot="{ Component }">
          <Transition
            :name="routeTransitionName"
            :css="!coverTransitionActive"
            :mode="coverTransitionActive ? undefined : 'out-in'"
            @after-enter="handleAfterEnter"
          >
            <KeepAlive :max="3" :include="cachedViews">
              <component :is="Component" :key="routeKey" />
            </KeepAlive>
          </Transition>
        </RouterView>
      </main>
    </div>
  </div>

  <!-- 底部播放栏 -->
  <Transition
    enter-active-class="transition-transform duration-300 ease-out"
    leave-active-class="transition-transform duration-300 ease-in"
    enter-from-class="translate-y-full"
    leave-to-class="translate-y-full"
  >
    <div v-if="showPlayerBar" :class="playerBarWrapperClass">
      <footer
        v-bind="playerBarGlass"
        :class="playerBarInnerClass"
        :style="playerBarDragStyle"
        @pointerdown="onPlayerBarPointerDown"
        @pointermove="onPlayerBarPointerMove"
        @pointerup="onPlayerBarPointerEnd"
        @pointercancel="onPlayerBarPointerEnd"
      >
        <PlayerBar />
      </footer>
    </div>
  </Transition>

  <!-- Toast -->
  <SToast :max="1" />
  <!-- Dialog -->
  <SDialogProvider />
  <!-- 全屏播放器 -->
  <FullPlayer v-if="fullPlayerLoaded" @vue:mounted="fullPlayerReady = true" />
  <!-- 全局设置 -->
  <SettingsDialog />
  <!-- 评论弹窗 -->
  <MusicCommentsDialog />
  <!-- 输出信息弹窗 -->
  <AudioInfoDialog />
</template>

<script setup lang="ts">
import { useUserStore } from "@/stores/user";
import { useBilibiliAccountStore } from "@/stores/bilibiliAccount";
import { useMiguAccountStore } from "@/stores/miguAccount";
import { dialog } from "@/composables/useDialog";
import { toast } from "@/composables/useToast";
import { withPicSize } from "@/utils/format/netease";
import vipImg from "@/assets/images/vip.png";
import IconLucideListMusic from "~icons/lucide/list-music";
import IconLucideDisc3 from "~icons/lucide/disc-3";
import IconLucideUserRound from "~icons/lucide/user-round";
import IconLucideTv from "~icons/lucide/tv";

const { t } = useI18n();
const router = useRouter();
const user = useUserStore();
const bilibili = useBilibiliAccountStore();
const bilibiliOpen = ref(false);
const migu = useMiguAccountStore();
const miguOpen = ref(false);

const loginOpen = ref(false);
const popoverOpen = ref(false);

/** 启动时同步登录状态 */
onMounted(() => {
  void user.fetchStatus();
  // 只在有缓存身份时校验，未登录过 B 站的用户不为此多发一次请求
  if (bilibili.isLoggedIn) void bilibili.fetchStatus();
  if (migu.isLoggedIn) void migu.fetchStatus();
});

const isVip = computed(() => !!user.profile?.vipType && user.profile.vipType !== 0);

/** SVIP 判定与中文等级徽标文案 */
const SVIP_LEVEL_CN = ["壹", "贰", "叁", "肆", "伍", "陆", "柒", "捌", "玖", "拾"] as const;
const isSvip = computed(() => (user.profile?.redVipLevel ?? 0) > 0);
const svipLabel = computed(() => {
  const lv = user.profile?.redVipLevel ?? 0;
  return `SVIP·${SVIP_LEVEL_CN[lv - 1] ?? String(lv)}`;
});

/** 收藏计数 */
const stats = computed(() => [
  {
    key: "playlist" as const,
    label: t("collection.playlist"),
    icon: markRaw(IconLucideListMusic),
    value:
      (user.subcount.createdPlaylistCount || 0) + (user.subcount.subPlaylistCount || 0) ||
      user.playlists.length,
  },
  {
    key: "album" as const,
    label: t("collection.album"),
    icon: markRaw(IconLucideDisc3),
    value: user.albums.length,
  },
  {
    key: "artist" as const,
    label: t("artist.label"),
    icon: markRaw(IconLucideUserRound),
    value: user.subcount.artistCount ?? user.artists.length,
  },
]);

const onTriggerClick = (): void => {
  if (!user.isLoggedIn) loginOpen.value = true;
};

const handleStatClick = (key: "playlist" | "album" | "artist"): void => {
  popoverOpen.value = false;
  router.push({ path: "/favorites", query: { tab: key } });
};

const handleLogout = async (): Promise<void> => {
  popoverOpen.value = false;
  const ok = await dialog.confirm({
    title: t("login.logoutConfirmTitle"),
    content: t("login.logoutConfirmDesc"),
    type: "warning",
  });
  if (!ok) return;
  await user.logout();
  toast.success(t("login.logoutDone"));
};
</script>

<template>
  <SPopover
    v-if="user.isLoggedIn"
    v-model:open="popoverOpen"
    trigger="click"
    align="end"
    content-class="w-40"
  >
    <template #trigger>
      <div
        class="app-no-drag inline-flex items-center gap-2 h-10 pl-1 pr-3 rounded-full bg-on-surface/6 hover:bg-on-surface/10 transition-colors cursor-pointer select-none"
      >
        <span
          class="size-8 rounded-full overflow-hidden bg-on-surface/10 flex items-center justify-center"
        >
          <img
            v-if="user.profile?.avatarUrl"
            :src="withPicSize(user.profile.avatarUrl, 96)"
            alt="avatar"
            class="size-full object-cover"
            decoding="async"
            referrerpolicy="no-referrer"
          />
          <IconLucideUserRound v-else class="size-4 text-on-surface-variant" />
        </span>
        <span class="text-sm text-on-surface max-w-[7rem] truncate">
          {{ user.profile?.nickname || t("login.unknownUser") }}
        </span>
        <span v-if="isSvip" class="svip-badge">{{ svipLabel }}</span>
        <img v-else-if="isVip" :src="vipImg" alt="VIP" class="h-4 shrink-0" decoding="async" />
        <IconLucideChevronDown
          :class="[
            'size-3 text-on-surface-variant transition-transform duration-200',
            popoverOpen && 'rotate-180',
          ]"
        />
      </div>
    </template>

    <div class="flex flex-col items-center gap-2">
      <span
        class="size-12 rounded-full overflow-hidden bg-on-surface/10 flex items-center justify-center"
      >
        <img
          v-if="user.profile?.avatarUrl"
          :src="withPicSize(user.profile.avatarUrl, 96)"
          alt="avatar"
          class="size-full object-cover"
          decoding="async"
          referrerpolicy="no-referrer"
        />
        <IconLucideUserRound v-else class="size-5 text-on-surface-variant" />
      </span>
      <span class="w-full text-sm font-semibold text-on-surface text-center truncate">
        {{ user.profile?.nickname || t("login.unknownUser") }}
      </span>
      <div v-if="user.level !== undefined || isVip" class="flex items-center gap-1.5">
        <span
          v-if="user.level !== undefined"
          class="shrink-0 inline-flex items-center px-1.5 py-0.5 rounded-full text-[10px] font-semibold leading-none bg-amber-500/15 text-amber-600 dark:text-amber-400 tabular-nums"
        >
          Lv.{{ user.level }}
        </span>
        <span v-if="isSvip" class="svip-badge">{{ svipLabel }}</span>
        <img v-else-if="isVip" :src="vipImg" alt="VIP" class="h-4 shrink-0" decoding="async" />
      </div>
      <span
        v-if="user.profile?.signature"
        class="text-xs text-on-surface-variant text-center line-clamp-2"
      >
        {{ user.profile.signature }}
      </span>
      <SDivider class="w-full" />
      <!-- 收藏计数 -->
      <div class="w-full flex items-stretch justify-around gap-1">
        <div
          v-for="item in stats"
          :key="item.key"
          :title="item.label"
          class="group flex flex-1 flex-col items-center gap-2 px-2 py-1.5 rounded-lg cursor-pointer transition-colors duration-200 hover:bg-on-surface/8 active:bg-on-surface/12"
          @click="handleStatClick(item.key)"
        >
          <component
            :is="item.icon"
            class="size-4 text-on-surface-variant/70 transition-colors duration-200 group-hover:text-primary"
          />
          <span
            class="text-sm font-semibold text-on-surface tabular-nums leading-none transition-colors duration-200 group-hover:text-primary"
          >
            {{ item.value }}
          </span>
        </div>
      </div>
      <SDivider class="w-full" />
      <SButton variant="secondary" size="small" block @click="handleLogout">
        <template #icon><IconLucideLogOut /></template>
        {{ t("login.logout") }}
      </SButton>
    </div>
  </SPopover>

  <SButton v-else class="app-no-drag" variant="tertiary" :size="40" circle @click="onTriggerClick">
    <template #icon><IconLucideUserRound /></template>
  </SButton>

  <!-- B 站账号入口，与网易云账号相互独立 -->
  <SButton
    class="app-no-drag"
    variant="tertiary"
    :size="40"
    circle
    :title="bilibili.profile?.uname || t('login.bilibiliTitle')"
    @click="bilibiliOpen = true"
  >
    <template #icon>
      <img
        v-if="bilibili.profile?.face"
        :src="bilibili.profile.face"
        alt="avatar"
        class="rounded-full object-cover"
        decoding="async"
      />
      <IconLucideTv v-else />
    </template>
  </SButton>

  <!-- 咪咕账号入口，与其他平台账号相互独立 -->
  <SButton
    class="app-no-drag"
    variant="tertiary"
    :size="40"
    circle
    :title="migu.profile?.phoneMask || t('login.miguTitle')"
    @click="miguOpen = true"
  >
    <template #icon>
      <IconLucideSmartphone v-if="migu.isLoggedIn" />
      <IconLucideMusic v-else />
    </template>
  </SButton>

  <BilibiliAccountDialog v-model:open="bilibiliOpen" />

  <MiguAccountDialog v-model:open="miguOpen" />

  <LoginDialog v-model:open="loginOpen" />
</template>

<style scoped>
.svip-badge {
  background: linear-gradient(135deg, #f7df8e, #e8b64c 45%, #f9e7a0 70%, #d99f2c);
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  font-size: 12px;
  font-weight: 700;
  letter-spacing: 0.02em;
  white-space: nowrap;
  line-height: 1;
}
</style>

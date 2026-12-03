<script setup lang="ts">
import { useUserStore } from "@/stores/user";
import { dialog } from "@/composables/useDialog";
import { toast } from "@/composables/useToast";
import { withPicSize } from "@/utils/format/netease";
import { isSvipType, svipLevelLabel } from "@/utils/userBadge";
import vipImg from "@/assets/images/vip.png";
import IconLucideUserRound from "~icons/lucide/user-round";

const { t } = useI18n();
const user = useUserStore();

const loginOpen = ref(false);
const popoverOpen = ref(false);

/** 启动时同步登录状态 */
onMounted(() => {
  void user.fetchStatus();
});

const isVip = computed(() => !!user.profile?.vipType && user.profile.vipType !== 0);

/** SVIP 判定与等级徽标 */
const isSvip = computed(
  () => isSvipType(user.profile?.vipType) || (user.profile?.redVipLevel ?? 0) > 0,
);
const svipLabel = computed(() => svipLevelLabel(user.svipInfo?.level ?? user.profile?.redVipLevel));
const svipBadgeUrl = computed(() => user.svipInfo?.badgeUrl);
const svipBadgeFailed = ref(false);
watch(svipBadgeUrl, () => {
  svipBadgeFailed.value = false;
});

const onTriggerClick = (): void => {
  if (!user.isLoggedIn) loginOpen.value = true;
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
        <img
          v-if="isSvip && svipBadgeUrl && !svipBadgeFailed"
          :src="svipBadgeUrl"
          :alt="svipLabel"
          class="h-4 shrink-0"
          decoding="async"
          referrerpolicy="no-referrer"
          @error="svipBadgeFailed = true"
        />
        <span v-else-if="isSvip" class="svip-badge">{{ svipLabel }}</span>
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
        <img
          v-if="isSvip && svipBadgeUrl && !svipBadgeFailed"
          :src="svipBadgeUrl"
          :alt="svipLabel"
          class="h-4 shrink-0"
          decoding="async"
          referrerpolicy="no-referrer"
          @error="svipBadgeFailed = true"
        />
        <span v-else-if="isSvip" class="svip-badge">{{ svipLabel }}</span>
        <img v-else-if="isVip" :src="vipImg" alt="VIP" class="h-4 shrink-0" decoding="async" />
      </div>
      <span
        v-if="user.profile?.signature"
        class="text-xs text-on-surface-variant text-center line-clamp-2"
      >
        {{ user.profile.signature }}
      </span>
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

  <LoginDialog v-model:open="loginOpen" />
</template>

<style scoped>
.svip-badge {
  display: inline-flex;
  align-items: center;
  height: 16px;
  padding: 0 6px;
  border-radius: 9999px;
  background: linear-gradient(135deg, #33261a, #171310);
  color: #f3d489;
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.02em;
  line-height: 1;
  white-space: nowrap;
}
</style>

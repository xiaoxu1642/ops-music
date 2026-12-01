import type { Ref } from "vue";

/** 由主进程光标轮询驱动悬停态 */
export const useHoverState = (): { isHovered: Ref<boolean> } => {
  const isHovered = ref(false);
  let unsubscribe: (() => void) | null = null;

  onMounted(() => {
    unsubscribe = window.api.desktopLyric.onHoverChange((inside) => {
      isHovered.value = inside;
    });
  });

  onBeforeUnmount(() => {
    unsubscribe?.();
    unsubscribe = null;
  });

  return { isHovered };
};

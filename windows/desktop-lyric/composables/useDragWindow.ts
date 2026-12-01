const RESIZE_BORDER_WIDTH = 8;

/**
 * 桌面歌词拖拽：用 screenX/Y 与窗口内偏移计算目标位置，避免 DIP 回环误差
 * @param isDisabled - 是否禁用拖拽
 */
export const useDragWindow = (
  isDisabled: () => boolean,
): { onRootPointerDown: (event: PointerEvent) => void } => {
  let dragging = false;
  let offsetX = 0;
  let offsetY = 0;
  let pointerId = -1;
  let target: HTMLElement | null = null;
  let pending = false;
  let nextX = 0;
  let nextY = 0;

  const flush = (): void => {
    pending = false;
    window.api.desktopLyric.move(nextX, nextY);
  };

  const onMove = (event: PointerEvent): void => {
    if (!dragging) return;
    nextX = Math.round(event.screenX - offsetX);
    nextY = Math.round(event.screenY - offsetY);
    if (!pending) {
      pending = true;
      requestAnimationFrame(flush);
    }
  };

  const onUp = (): void => {
    if (!dragging) return;
    dragging = false;
    if (target && pointerId !== -1) {
      try {
        target.releasePointerCapture(pointerId);
      } catch {
        // 捕获已失效
      }
    }
    target?.removeEventListener("pointermove", onMove);
    target?.removeEventListener("pointerup", onUp);
    target?.removeEventListener("pointercancel", onUp);
    target = null;
    pointerId = -1;
    window.api.desktopLyric.saveState();
  };

  const onRootPointerDown = (event: PointerEvent): void => {
    if (isDisabled() || event.button !== 0) return;
    if (
      event.clientX <= RESIZE_BORDER_WIDTH ||
      event.clientX >= window.innerWidth - RESIZE_BORDER_WIDTH ||
      event.clientY <= RESIZE_BORDER_WIDTH ||
      event.clientY >= window.innerHeight - RESIZE_BORDER_WIDTH
    )
      return;
    const element = event.target as HTMLElement | null;
    if (!element || element.closest(".header, .header-btn")) return;
    dragging = true;
    offsetX = event.clientX;
    offsetY = event.clientY;
    pointerId = event.pointerId;
    target = element;
    try {
      element.setPointerCapture(pointerId);
    } catch {
      // 目标不支持捕获
    }
    element.addEventListener("pointermove", onMove);
    element.addEventListener("pointerup", onUp);
    element.addEventListener("pointercancel", onUp);
    event.preventDefault();
  };

  onBeforeUnmount(() => {
    if (target) {
      target.removeEventListener("pointermove", onMove);
      target.removeEventListener("pointerup", onUp);
      target.removeEventListener("pointercancel", onUp);
    }
  });

  return { onRootPointerDown };
};

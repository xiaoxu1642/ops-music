import { useSettingsStore } from "@/stores/settings";
import { useMediaStore } from "@/stores/media";

/** 悬浮播放栏底部留白 */
const PLAYER_BAR_GAP = 112;
/** 播放条归位弹簧响应时间（秒），临界阻尼 */
const RESPONSE = 0.4;
const OMEGA = (2 * Math.PI) / RESPONSE;
const STIFFNESS = OMEGA * OMEGA;
const DAMPING = 2 * OMEGA;
/** 积分最大步长（秒），避免掉帧时数值发散 */
const MAX_STEP = 0.008;
/** 最近指针采样上限 */
const SAMPLE_LIMIT = 6;

interface DragState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

interface PointerSample {
  time: number;
  x: number;
  y: number;
}

/** 播放条拖拽状态，供模板绑定与验证读取 */
export interface FloatingPlayerBarDrag extends DragState {
  active: boolean;
}

/**
 * 悬浮播放栏状态与拖拽归位
 * @returns 布局状态、底部留白与拖拽状态
 */
export const useFloatingPlayerBar = () => {
  const settings = useSettingsStore();
  const media = useMediaStore();

  /** 是否处于悬浮播放栏 */
  const isFloatingBar = computed(
    () => settings.appearance.layoutMode === "floating" && !!media.track,
  );

  const drag = reactive<FloatingPlayerBarDrag>({
    x: 0,
    y: 0,
    vx: 0,
    vy: 0,
    active: false,
  });
  const samples: PointerSample[] = [];
  let grabX = 0;
  let grabY = 0;
  let lastTime = 0;
  let rafId = 0;

  /** 按临界阻尼弹簧朝原位推进，分段积分保持掉帧稳定 */
  const stepSpring = (dt: number): void => {
    const steps = Math.max(1, Math.ceil(dt / MAX_STEP));
    const step = dt / steps;
    for (let index = 0; index < steps; index++) {
      drag.vx += (-STIFFNESS * drag.x - DAMPING * drag.vx) * step;
      drag.vy += (-STIFFNESS * drag.y - DAMPING * drag.vy) * step;
      drag.x += drag.vx * step;
      drag.y += drag.vy * step;
    }
    if (Math.abs(drag.x) < 0.05 && Math.abs(drag.vx) < 0.5) {
      drag.x = 0;
      drag.vx = 0;
    }
    if (Math.abs(drag.y) < 0.05 && Math.abs(drag.vy) < 0.5) {
      drag.y = 0;
      drag.vy = 0;
    }
  };

  /** 帧循环：只在未拖拽且有位移时推进弹簧 */
  const tick = (): void => {
    rafId = 0;
    if (!drag.active && (drag.x !== 0 || drag.y !== 0)) {
      const now = performance.now();
      const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
      lastTime = now;
      stepSpring(dt);
      if (drag.x !== 0 || drag.y !== 0) rafId = requestAnimationFrame(tick);
    }
    if (!rafId) lastTime = 0;
  };

  /** 打断当前动画，让后续输入从当前呈现值起步 */
  const ensureAnimating = (): void => {
    if (rafId) return;
    lastTime = 0;
    rafId = requestAnimationFrame(tick);
  };

  /** 按下：捕获指针，保留抓取偏移，继承当前呈现值与速度 */
  const onPointerDown = (event: PointerEvent): void => {
    if (!isFloatingBar.value || event.button !== 0) return;
    const target = event.currentTarget as HTMLElement | null;
    const element = event.target as HTMLElement | null;
    if (
      element?.closest(
        "button, input, textarea, select, a, [role='button'], [role='slider'], [role='menu'], [role='menuitem'], [data-reka-popper-trigger], [data-state], .s-slider, .s-slider-hitbox, .s-button",
      )
    ) {
      return;
    }
    if (element?.closest("[data-no-player-drag]")) return;
    target?.setPointerCapture(event.pointerId);
    drag.active = true;
    grabX = event.clientX - drag.x;
    grabY = event.clientY - drag.y;
    samples.length = 0;
    samples.push({ time: performance.now(), x: event.clientX, y: event.clientY });
  };

  /** 移动：1:1 跟手并记录最近 6 次采样 */
  const onPointerMove = (event: PointerEvent): void => {
    if (!drag.active) return;
    drag.x = event.clientX - grabX;
    drag.y = event.clientY - grabY;
    samples.push({ time: performance.now(), x: event.clientX, y: event.clientY });
    if (samples.length > SAMPLE_LIMIT) samples.shift();
  };

  /** 松手：释放速度交给弹簧，目标固定为原位 */
  const onPointerEnd = (): void => {
    if (!drag.active) return;
    drag.active = false;
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = Math.max(1, last.time - first.time);
      drag.vx = ((last.x - first.x) / dt) * 1000;
      drag.vy = ((last.y - first.y) / dt) * 1000;
    }
    samples.length = 0;
    if (drag.x !== 0 || drag.y !== 0) ensureAnimating();
  };

  /** 播放条拖拽样式，非悬浮模式保持为空 */
  const dragStyle = computed(() => {
    if (!isFloatingBar.value || (!drag.active && drag.x === 0 && drag.y === 0)) return undefined;
    return {
      transform: `translate3d(${drag.x.toFixed(2)}px, ${drag.y.toFixed(2)}px, 0)`,
      cursor: drag.active ? "grabbing" : "grab",
      touchAction: "none",
    };
  });

  onBeforeUnmount(() => {
    if (rafId) cancelAnimationFrame(rafId);
  });

  return {
    isFloatingBar,
    PLAYER_BAR_GAP,
    drag,
    dragStyle,
    onPointerDown,
    onPointerMove,
    onPointerEnd,
  };
};

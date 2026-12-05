import type { Ref } from "vue";

/** 磁吸位移系数（X/Y），原型 mag 数值 */
const MAGNETIC_X = 0.22;
const MAGNETIC_Y = 0.28;
/** 磁吸归位弹簧响应时间（秒），临界阻尼 */
const MAGNETIC_RESPONSE = 0.4;
const MAGNETIC_OMEGA = (2 * Math.PI) / MAGNETIC_RESPONSE;
const MAGNETIC_STIFFNESS = MAGNETIC_OMEGA * MAGNETIC_OMEGA;
const MAGNETIC_DAMPING = 2 * MAGNETIC_OMEGA;
const SPRING_MAX_STEP = 0.008;
const SPRING_SETTLED_DISTANCE = 0.05;
const SPRING_SETTLED_SPEED = 0.5;

/** 弹簧状态，位置单位为 px，速度单位为 px/s */
interface SpringState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** 按临界阻尼弹簧推进一段时长；分段积分避免掉帧时数值发散 */
const stepSpring = (state: SpringState, dt: number): void => {
  const steps = Math.max(1, Math.ceil(dt / SPRING_MAX_STEP));
  const step = dt / steps;
  for (let index = 0; index < steps; index++) {
    state.vx += (-MAGNETIC_STIFFNESS * state.x - MAGNETIC_DAMPING * state.vx) * step;
    state.vy += (-MAGNETIC_STIFFNESS * state.y - MAGNETIC_DAMPING * state.vy) * step;
    state.x += state.vx * step;
    state.y += state.vy * step;
  }
  if (Math.abs(state.x) < SPRING_SETTLED_DISTANCE && Math.abs(state.vx) < SPRING_SETTLED_SPEED) {
    state.x = 0;
    state.vx = 0;
  }
  if (Math.abs(state.y) < SPRING_SETTLED_DISTANCE && Math.abs(state.vy) < SPRING_SETTLED_SPEED) {
    state.y = 0;
    state.vy = 0;
  }
};

/**
 * 指针磁吸悬停：元素随指针微位移，离开时带速度弹簧归位
 * 直接写 inline transform，不经过 Vue 响应式；按压时的 active:scale 会被 inline 覆盖（与原型行为一致）
 * @param target - 目标元素 ref（组件 ref 需先归一化出 $el）
 */
export const useMagnetic = (target: Ref<HTMLElement | null>): void => {
  const reduce = usePreferredReducedMotion();
  const state: SpringState = { x: 0, y: 0, vx: 0, vy: 0 };
  const samples: Array<{ time: number; x: number; y: number }> = [];
  let lastTime = 0;
  let rafId = 0;

  /** 用弹簧当前值写 transform，归位完成后清空 inline 样式 */
  const render = (): void => {
    rafId = 0;
    const el = target.value;
    if (!el) return;
    if (state.x === 0 && state.y === 0) {
      el.style.transform = "";
      lastTime = 0;
      return;
    }
    el.style.transform = `translate(${state.x.toFixed(2)}px, ${state.y.toFixed(2)}px)`;
    const now = performance.now();
    const dt = lastTime ? Math.min(0.05, (now - lastTime) / 1000) : 0;
    lastTime = now;
    stepSpring(state, dt);
    rafId = requestAnimationFrame(render);
  };

  /** 打断当前动画，从实时呈现值继续，不锁输入 */
  const ensureAnimating = (): void => {
    if (rafId) return;
    lastTime = 0;
    rafId = requestAnimationFrame(render);
  };

  const onMove = (e: PointerEvent): void => {
    const el = target.value;
    if (!el || reduce.value === "reduce") return;
    ensureAnimating();
    const rect = el.getBoundingClientRect();
    const dx = e.clientX - rect.left - rect.width / 2;
    const dy = e.clientY - rect.top - rect.height / 2;
    state.x = dx * MAGNETIC_X;
    state.y = dy * MAGNETIC_Y;
    state.vx = 0;
    state.vy = 0;
    samples.push({ time: performance.now(), x: e.clientX, y: e.clientY });
    if (samples.length > 6) samples.shift();
    el.style.transform = `translate(${state.x.toFixed(2)}px, ${state.y.toFixed(2)}px)`;
  };
  const onLeave = (): void => {
    if (reduce.value === "reduce") {
      const el = target.value;
      if (el) el.style.transform = "";
      if (rafId) cancelAnimationFrame(rafId);
      rafId = 0;
      state.x = state.y = state.vx = state.vy = 0;
      samples.length = 0;
      return;
    }
    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = Math.max(1, last.time - first.time);
      state.vx = ((last.x - first.x) / dt) * 1000 * MAGNETIC_X;
      state.vy = ((last.y - first.y) / dt) * 1000 * MAGNETIC_Y;
    }
    samples.length = 0;
    ensureAnimating();
  };
  const onEnd = (): void => {
    if (samples.length) onLeave();
  };
  useEventListener(target, "pointermove", onMove);
  useEventListener(target, "pointerleave", onLeave);
  useEventListener(target, "pointerup", onEnd);
  useEventListener(target, "pointercancel", onEnd);
  onBeforeUnmount(() => {
    if (rafId) cancelAnimationFrame(rafId);
  });
};

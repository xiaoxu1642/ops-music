import type {
  HotkeyActionId,
  HotkeyBinding,
  HotkeyBindingsMap,
  HotkeyConfig,
  HotkeyConflict,
} from "@shared/types/hotkey";
import { FORCE_OFF_INAPP_ACTIONS } from "@shared/defaults/hotkeys";
import { parseAccelerator, parsedEqual } from "@shared/utils/accelerator";

/**
 * 判断两个 accelerator 是否指向同一组合
 * 字符串相等始终视为相同；darwin 上平台别名与显式 Cmd 指向同一物理键，按解析结果比较
 */
const isSameAccelerator = (a: string, b: string, platform: NodeJS.Platform): boolean => {
  if (a === b) return true;
  if (platform !== "darwin") return false;
  const parsedA = parseAccelerator(a, platform);
  const parsedB = parseAccelerator(b, platform);
  return !!parsedA && !!parsedB && parsedEqual(parsedA, parsedB);
};

/**
 * 快捷键状态
 */
export const useHotkeyStore = defineStore("hotkey", () => {
  const bindings = ref<HotkeyBindingsMap>({} as HotkeyBindingsMap);
  const globalEnabled = ref(true);
  const conflicts = ref<HotkeyConflict[]>([]);
  const initialized = ref(false);

  let unsubscribeConflicts: (() => void) | null = null;

  /** 初始化 */
  const init = async (): Promise<void> => {
    if (initialized.value) return;
    const [cfg, initialConflicts] = await Promise.all([
      window.api.hotkey.getAll(),
      window.api.hotkey.getConflicts(),
    ]);
    applyConfig(cfg);
    conflicts.value = initialConflicts;
    unsubscribeConflicts?.();
    unsubscribeConflicts = window.api.hotkey.onConflicts((list) => {
      conflicts.value = list;
    });
    initialized.value = true;
  };

  /** 应用配置 */
  const applyConfig = (cfg: HotkeyConfig): void => {
    bindings.value = cfg.bindings;
    globalEnabled.value = cfg.globalEnabled;
  };

  /** 单项更新 */
  const updateBinding = async (id: HotkeyActionId, binding: HotkeyBinding): Promise<void> => {
    applyConfig(await window.api.hotkey.set(id, binding));
  };

  /** 重置 */
  const resetBinding = async (id?: HotkeyActionId): Promise<void> => {
    applyConfig(await window.api.hotkey.reset(id));
  };

  /** 切换全局快捷键总开关 */
  const setGlobalEnabled = async (enabled: boolean): Promise<void> => {
    applyConfig(await window.api.hotkey.setGlobalEnabled(enabled));
  };

  /** 探测某 accelerator 在系统层是否可注册 */
  const probe = async (accelerator: string): Promise<boolean> => {
    return window.api.hotkey.probe(accelerator);
  };

  // HMR / store dispose 时清理监听，避免开发期累积
  onScopeDispose(() => {
    unsubscribeConflicts?.();
    unsubscribeConflicts = null;
  });

  /** 检测同 inApp scope 内重复占用 */
  const findInAppDuplicate = (
    accelerator: string,
    excludeId?: HotkeyActionId,
    platform: NodeJS.Platform = window.api.system.platform,
  ): HotkeyActionId | null => {
    const ids = Object.keys(bindings.value) as HotkeyActionId[];
    for (const id of ids) {
      if (id === excludeId) continue;
      const accel = bindings.value[id]?.inApp;
      if (accel && isSameAccelerator(accel, accelerator, platform)) return id;
    }
    return null;
  };

  /**
   * 检测 global accelerator 与"其他动作"既有绑定的冲突
   * - 与另一动作 global 重复：主进程注册时会被静默跳过
   * - 与另一动作 inApp 重复：应用聚焦时该 inApp 会被 OS 拦截而 shadow，用户会困惑；
   *   被 FORCE_OFF_INAPP_ACTIONS 强制停用的 inApp 不生效，不参与比较
   * 同动作自身 inApp == 新 global 不算冲突（OS 拦截后只触发一次，无副作用）
   */
  const findGlobalConflict = (
    accelerator: string,
    excludeId?: HotkeyActionId,
    platform: NodeJS.Platform = window.api.system.platform,
  ): { id: HotkeyActionId; scope: "inApp" | "global" } | null => {
    const ids = Object.keys(bindings.value) as HotkeyActionId[];
    for (const id of ids) {
      if (id === excludeId) continue;
      const b = bindings.value[id];
      if (!b) continue;
      if (b.global && isSameAccelerator(b.global, accelerator, platform)) {
        return { id, scope: "global" };
      }
      if (FORCE_OFF_INAPP_ACTIONS.has(id)) continue;
      if (b.inApp && isSameAccelerator(b.inApp, accelerator, platform)) {
        return { id, scope: "inApp" };
      }
    }
    return null;
  };

  /**
   * 检测新 inApp 与"其他动作已启用 global"的冲突
   * 只补 darwin 上平台别名与显式 Cmd 的重合；同动作自身绑定豁免，关闭全局时不检查
   */
  const findInAppGlobalConflict = (
    accelerator: string,
    excludeId?: HotkeyActionId,
    platform: NodeJS.Platform = window.api.system.platform,
  ): HotkeyActionId | null => {
    if (platform !== "darwin" || !globalEnabled.value) return null;
    const ids = Object.keys(bindings.value) as HotkeyActionId[];
    for (const id of ids) {
      if (id === excludeId) continue;
      const accel = bindings.value[id]?.global;
      if (accel && isSameAccelerator(accel, accelerator, platform)) return id;
    }
    return null;
  };

  return {
    bindings,
    globalEnabled,
    conflicts,
    init,
    updateBinding,
    resetBinding,
    setGlobalEnabled,
    probe,
    findInAppDuplicate,
    findGlobalConflict,
    findInAppGlobalConflict,
  };
});

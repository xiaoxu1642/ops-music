import os from "os";
import { contextBridge, ipcRenderer, webUtils } from "electron";
import { electronAPI } from "@electron-toolkit/preload";
import type { DesktopLyricSettings, TaskbarLyricSettings } from "@shared/types/settings";
import type { WeatherFetchOptions } from "@shared/types/weather";
import type {
  DesktopLyricOrientation,
  TaskbarLyricAutoClosePayload,
  TaskbarLyricLayoutEvent,
} from "@shared/types/window";
import type { LifecycleState } from "@shared/types/window";
import type { HotkeyActionId, HotkeyBinding, HotkeyConflict } from "@shared/types/hotkey";
import type {
  LoadOptions,
  TrackSource,
  TransitionPreference,
  PreparedTrackResult,
} from "@shared/types/player";
import type { PlayEventInput, FavoriteEventInput, HistoryPlayInput } from "@shared/types/stats";
import type { TagEditRequest } from "@shared/types/tagEditor";
import type {
  LegacyPlaylistRecord,
  PlaylistCreateInput,
  PlaylistUpdateInput,
} from "@shared/types/playlist";
import type { CjkTransformMode } from "@shared/types/opencc";
import type { MusicCommentQuery } from "@shared/types/comment";
import type { LyricChangeNotice } from "@shared/types/nowPlaying";
import type { DailySignNotice, DailySignState } from "@shared/types/dailySign";
import type { RecognitionConfig, RecognitionEvent } from "@shared/types/recognition";

/** 订阅主进程推送的事件；先清理遗留监听，避免 HMR 重载叠加 */
const subscribe = <T>(channel: string, callback: (data: T) => void): (() => void) => {
  const handler = (_event: Electron.IpcRendererEvent, data: T): void => callback(data);
  ipcRenderer.removeAllListeners(channel);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

/** 多消费者订阅：同一通道有多个组件并存监听，依赖渲染端自行退订 */
const subscribeShared = <T>(channel: string, callback: (data: T) => void): (() => void) => {
  const handler = (_event: Electron.IpcRendererEvent, data: T): void => callback(data);
  ipcRenderer.on(channel, handler);
  return () => ipcRenderer.removeListener(channel, handler);
};

/**
 * 推断安装类型
 * @returns nsis | portable | appx
 */
const getInstallType = (): "nsis" | "portable" | "appx" => {
  if (process.env.PORTABLE_EXECUTABLE_DIR) return "portable";
  if (process.execPath.includes("WindowsApps")) return "appx";
  return "nsis";
};

// 暴露给渲染进程的自定义 API
const api = {
  config: {
    get: (keyPath: string) => ipcRenderer.invoke("config:get", keyPath),
    set: (keyPath: string, value: unknown) => ipcRenderer.invoke("config:set", keyPath, value),
    getAll: () => ipcRenderer.invoke("config:getAll"),
    reset: () => ipcRenderer.invoke("config:reset"),
    replaceAll: (config: unknown) => ipcRenderer.invoke("config:replaceAll", config),
    exportToFile: (
      payload: unknown,
    ): Promise<{ ok: boolean; reason?: "canceled" | "writeFailed" }> =>
      ipcRenderer.invoke("config:exportToFile", payload),
    importFromFile: (): Promise<
      { ok: true; data: unknown } | { ok: false; reason: "canceled" | "readFailed" | "parseFailed" }
    > => ipcRenderer.invoke("config:importFromFile"),
  },
  player: {
    /**
     * 请求主进程准备下一曲的原生槽位
     * @param id - 预载任务标识
     * @param source - 本地音频文件或缓存文件路径
     * @param startMs - 预载起点，单位为毫秒
     * @param preference - 交接偏好，省略时只预载音频
     * @returns PCM 槽位就绪状态
     */
    prepareNext: (
      id: string,
      source: string,
      startMs?: number,
      preference?: TransitionPreference,
    ): Promise<PreparedTrackResult> =>
      ipcRenderer.invoke("player:prepareNext", id, source, startMs, preference),
    /**
     * 请求主进程取消预载并释放对应的缓存租约
     * @param id - 要取消的预载任务标识
     */
    cancelPrepared: (id: string): Promise<void> => ipcRenderer.invoke("player:cancelPrepared", id),
    /**
     * 在现有输出流中消费备用槽位并等待交接完成
     * @param id - 预载槽位标识
     * @param source - 下一曲缓存音源路径
     * @param remainingMs - 当前曲目剩余的墙钟时间
     * @param preference - 曲尾交接时机与淡化时长偏好
     * @param options - 下一曲的权威元数据和播放上下文
     * @returns 交接成功时返回下一曲信息
     */
    transitionPrepared: (
      id: string,
      source: string,
      remainingMs: number,
      preference: TransitionPreference,
      options: LoadOptions,
    ) =>
      ipcRenderer.invoke("player:transitionPrepared", id, source, remainingMs, preference, options),
    // 加载音频（本地路径或网络地址）
    load: (source: string, options?: LoadOptions) =>
      ipcRenderer.invoke("player:load", source, options ?? {}),
    // 恢复播放
    play: () => ipcRenderer.invoke("player:play"),
    // 暂停播放
    pause: () => ipcRenderer.invoke("player:pause"),
    // 停止播放
    stop: () => ipcRenderer.invoke("player:stop"),
    // 跳转到指定位置（毫秒）
    seek: (position: number) => ipcRenderer.invoke("player:seek", position),
    // 设置音量（0.0 ~ 1.0）
    setVolume: (volume: number) => ipcRenderer.invoke("player:setVolume", volume),
    // 设置输出设备切换时暂停播放
    setPauseOnDeviceSwitch: (enabled: boolean) =>
      ipcRenderer.invoke("player:setPauseOnDeviceSwitch", enabled),
    // 获取当前音量
    getVolume: () => ipcRenderer.invoke("player:getVolume"),
    // 设置暂停/恢复时的渐变时长（毫秒），0 表示禁用
    setFadeDuration: (ms: number) => ipcRenderer.invoke("player:setFadeDuration", ms),
    // 获取当前渐变时长（毫秒）
    getFadeDuration: () => ipcRenderer.invoke("player:getFadeDuration"),
    // 获取播放状态快照
    getStatus: () => ipcRenderer.invoke("player:getStatus"),
    // 获取当前真实的音频流与输出参数
    getStreamInfo: () => ipcRenderer.invoke("player:getStreamInfo"),
    // 启用/禁用音量均衡
    setNormalizationEnabled: (enabled: boolean) =>
      ipcRenderer.invoke("player:setNormalizationEnabled", enabled),
    // 启用/禁用 10 频段均衡器
    setEqualizerEnabled: (enabled: boolean) =>
      ipcRenderer.invoke("player:setEqualizerEnabled", enabled),
    // 更新均衡器各频段增益（dB 数组，长度 10）
    setEqualizerBands: (gainsDb: number[]) =>
      ipcRenderer.invoke("player:setEqualizerBands", gainsDb),
    // 设置前级增益（dB）
    setPreampGain: (preampDb: number) => ipcRenderer.invoke("player:setPreampGain", preampDb),
    // 设置播放速度（0.5 ~ 2.0），引擎侧自动 clamp
    setSpeed: (speed: number) => ipcRenderer.invoke("player:setSpeed", speed),
    // 设置音调偏移（半音 -12 ~ 12），引擎侧自动 clamp
    setPitch: (semitones: number) => ipcRenderer.invoke("player:setPitch", semitones),
    // 设置"音调同步"开关（true = 变速保音调）
    setPitchSync: (sync: boolean) => ipcRenderer.invoke("player:setPitchSync", sync),
    // 重建音频输出设备
    reinit: () => ipcRenderer.invoke("player:reinit"),
    // 获取所有音频输出设备
    getOutputDevices: () => ipcRenderer.invoke("player:getOutputDevices"),
    // 获取系统默认输出设备名称
    getDefaultDeviceName: () => ipcRenderer.invoke("player:getDefaultDeviceName"),
    // 切换输出设备（传设备 ID，null 使用系统默认）
    setOutputDevice: (deviceId: string | null, pauseBeforeSwitch = false) =>
      ipcRenderer.invoke("player:setOutputDevice", deviceId, pauseBeforeSwitch),
    // 获取当前选择的输出设备 ID
    getSelectedDeviceName: () => ipcRenderer.invoke("player:getSelectedDeviceName"),
    // 获取当前歌曲的原始高清封面（base64 data URL）
    getCoverRaw: () => ipcRenderer.invoke("player:getCoverRaw"),
    // 按需读取外部歌词文件内容
    readLyricFile: (filePath: string) => ipcRenderer.invoke("player:readLyricFile", filePath),
    // 同步播放模式到主进程（供托盘菜单显示）
    syncPlayMode: (repeatMode: string, shuffleMode: string) =>
      ipcRenderer.send("player:syncPlayMode", repeatMode, shuffleMode),
    // 同步当前歌曲喜欢状态到主进程（供托盘菜单显示）
    syncLikeState: (liked: boolean) => ipcRenderer.send("player:syncLikeState", liked),
    // 广播播放控制事件到所有渲染进程
    dispatch: (type: string) => ipcRenderer.send("player:dispatch", type),
    // 订阅主进程推送的播放事件
    onEvent: (callback: (event: unknown) => void) => {
      ipcRenderer.removeAllListeners("player:event");
      return subscribe("player:event", callback);
    },
    // 订阅频谱柱数据（主进程仅在主窗口可见时转发）
    onSpectrum: (callback: (data: { bars: number[] }) => void) => {
      return subscribeShared("player:spectrum", callback);
    },
  },
  system: {
    installType: getInstallType(),
    platform: process.platform,
    osInfo: {
      type: os.type(),
      arch: os.arch(),
      release: os.release(),
    },
    // 在文件管理器中显示文件
    showInExplorer: (filePath: string) => ipcRenderer.invoke("system:showInExplorer", filePath),
    // 打开日志目录
    openLogsDir: () => ipcRenderer.invoke("system:openLogsDir"),
    // 显示并聚焦主窗口
    focusMainWindow: () => ipcRenderer.invoke("system:focusMainWindow"),
    // 在主窗口打开设置弹窗
    openSettings: (category?: string, highlight?: string) =>
      ipcRenderer.invoke("system:openSettings", category, highlight),
    // 主窗口监听"打开设置"事件
    onOpenSettings: (callback: (payload: { category?: string; highlight?: string }) => void) =>
      subscribe<{ category?: string; highlight?: string }>("system:openSettings", callback),
    // 拉远端字节回渲染层
    fetchRemoteBytes: (url: string) => ipcRenderer.invoke("system:fetchRemoteBytes", url),
    // 重启应用
    relaunch: () => ipcRenderer.invoke("system:relaunch"),
    // 获取 File 对象的本地绝对路径（用于拖拽播放）
    getPathForFile: (file: File): string => webUtils.getPathForFile(file),
    // 订阅外部音频文件打开事件
    onOpenFiles: (callback: (files: string[]) => void) =>
      subscribe<string[]>("system:open-files", callback),
    // 取走冷启动暂存的外部音频文件
    consumePendingAudioFiles: (): Promise<string[]> =>
      ipcRenderer.invoke("system:consumePendingAudioFiles"),
  },
  library: {
    // 开始扫描（默认增量）
    scan: (incremental?: boolean) => ipcRenderer.invoke("library:scan", incremental),
    // 取消扫描
    cancelScan: () => ipcRenderer.invoke("library:cancelScan"),
    // 获取全部曲目
    getTracks: () => ipcRenderer.invoke("library:getTracks"),
    // 获取专辑聚合列表
    getAlbums: () => ipcRenderer.invoke("library:getAlbums"),
    // 获取歌手聚合列表
    getArtists: () => ipcRenderer.invoke("library:getArtists"),
    // 获取某专辑下的全部曲目
    getAlbumTracks: (albumName: string) => ipcRenderer.invoke("library:getAlbumTracks", albumName),
    // 获取某歌手的全部曲目
    getArtistTracks: (artistName: string) =>
      ipcRenderer.invoke("library:getArtistTracks", artistName),
    // 按 ID 批量获取曲目
    getTracksByIds: (ids: string[]) => ipcRenderer.invoke("library:getTracksByIds", ids),
    // 搜索曲目
    searchTracks: (query: string) => ipcRenderer.invoke("library:searchTracks", query),
    // 获取曲目总数
    getTrackCount: () => ipcRenderer.invoke("library:getTrackCount"),
    // 随机取一首曲目
    getRandomTrack: () => ipcRenderer.invoke("library:getRandomTrack"),
    // 随机取多首曲目
    getRandomTracks: (limit: number) => ipcRenderer.invoke("library:getRandomTracks", limit),
    // 获取扫描状态
    isScanning: () => ipcRenderer.invoke("library:isScanning"),
    // 弹出目录选择器，添加扫描目录
    addScanDir: () => ipcRenderer.invoke("library:addScanDir"),
    // 移除扫描目录及其下曲目
    removeScanDir: (dir: string) => ipcRenderer.invoke("library:removeScanDir", dir),
    // 获取已配置的扫描目录
    getScanDirs: () => ipcRenderer.invoke("library:getScanDirs"),
    // 删除曲目文件并从数据库移除
    deleteTracks: (paths: string[]) => ipcRenderer.invoke("library:deleteTracks", paths),
    // 读取本地文件的可编辑标签
    readTags: (path: string) => ipcRenderer.invoke("library:readTags", path),
    // 批量写入文件标签
    writeTags: (edits: TagEditRequest[]) => ipcRenderer.invoke("library:writeTags", edits),
    // 弹出文件选择器，选择封面图片
    pickCoverImage: () => ipcRenderer.invoke("library:pickCoverImage"),
    // 获取歌手头像
    fetchArtistAvatar: (artistName: string) =>
      ipcRenderer.invoke("library:fetchArtistAvatar", artistName),
    // 预取歌手头像
    prefetchArtistAvatars: (artistNames: string[]) =>
      ipcRenderer.invoke("library:prefetchArtistAvatars", artistNames),
    // 订阅扫描进度事件
    onScanProgress: (callback: (progress: unknown) => void) =>
      subscribe("library:scanProgress", callback),
  },
  playlist: {
    list: () => ipcRenderer.invoke("playlist:list"),
    get: (id: string) => ipcRenderer.invoke("playlist:get", id),
    create: (input: PlaylistCreateInput) => ipcRenderer.invoke("playlist:create", input),
    update: (id: string, input: PlaylistUpdateInput) =>
      ipcRenderer.invoke("playlist:update", id, input),
    remove: (id: string) => ipcRenderer.invoke("playlist:remove", id),
    addTracks: (id: string, trackIds: string[]) =>
      ipcRenderer.invoke("playlist:addTracks", id, trackIds),
    removeTracks: (id: string, trackIds: string[]) =>
      ipcRenderer.invoke("playlist:removeTracks", id, trackIds),
    importLegacy: (records: LegacyPlaylistRecord[]) =>
      ipcRenderer.invoke("playlist:importLegacy", records),
    clear: () => ipcRenderer.invoke("playlist:clear"),
  },
  window: {
    // 切换桌面歌词窗口
    toggleDesktopLyric: () => ipcRenderer.invoke("window:toggleDesktopLyric"),
    // 打开桌面歌词窗口
    openDesktopLyric: () => ipcRenderer.invoke("window:openDesktopLyric"),
    // 关闭桌面歌词窗口
    closeDesktopLyric: () => ipcRenderer.invoke("window:closeDesktopLyric"),
    // 查询桌面歌词窗口是否打开
    isDesktopLyricOpen: () => ipcRenderer.invoke("window:isDesktopLyricOpen"),
    // 订阅桌面歌词窗口开关状态
    onDesktopLyricVisibilityChange: (callback: (open: boolean) => void) =>
      subscribeShared<boolean>("desktopLyric:visibilityChange", callback),
    // 切换任务栏歌词窗口
    toggleTaskbarLyric: () => ipcRenderer.invoke("window:toggleTaskbarLyric"),
    // 关闭任务栏歌词窗口
    closeTaskbarLyric: () => ipcRenderer.invoke("window:closeTaskbarLyric"),
    // 查询任务栏歌词窗口是否打开
    isTaskbarLyricOpen: () => ipcRenderer.invoke("window:isTaskbarLyricOpen"),
    // 取回自动关闭提示（主窗口缺失期间暂存，取后即清）
    consumeTaskbarLyricAutoClose: () => ipcRenderer.invoke("window:consumeTaskbarLyricAutoClose"),
    // 订阅任务栏歌词窗口开关状态（settings store 与 MainLayout 并存订阅）
    onTaskbarLyricVisibilityChange: (callback: (open: boolean) => void) =>
      subscribeShared<boolean>("taskbarLyric:visibilityChange", callback),
    // 订阅任务栏歌词自动关闭推送
    onTaskbarLyricAutoClosed: (callback: (payload: TaskbarLyricAutoClosePayload) => void) =>
      subscribe<TaskbarLyricAutoClosePayload>("taskbarLyric:autoClosed", callback),
    // 主窗口控制
    minimize: () => ipcRenderer.send("window:minimize"),
    toggleMaximize: () => ipcRenderer.send("window:toggleMaximize"),
    isMaximized: () => ipcRenderer.invoke("window:isMaximized"),
    onMaximizeChange: (callback: (maximized: boolean) => void) =>
      subscribeShared<boolean>("window:maximizeChange", callback),
    toggleFullscreen: () => ipcRenderer.send("window:toggleFullscreen"),
    isFullscreen: () => ipcRenderer.invoke("window:isFullscreen"),
    onFullscreenChange: (callback: (fullscreen: boolean) => void) =>
      subscribeShared<boolean>("window:fullscreenChange", callback),
    hide: () => ipcRenderer.send("window:hide"),
    // 订阅主窗口生命周期模式变化（full / minimizedWithLyric / minimizedWithoutLyric / tray）
    onLifecycleModeChange: (callback: (payload: LifecycleState) => void) =>
      subscribeShared("lifecycle:modeChanged", callback),
    // 渲染端启动时读取当前生命周期，避免错过启动前广播
    getLifecycleState: (): Promise<LifecycleState> => ipcRenderer.invoke("lifecycle:getState"),
    quit: () => ipcRenderer.send("window:quit"),
  },
  startup: {
    // 上报渲染进程里程碑，时间戳由主进程记录
    reportMilestone: (milestone: "playbackRuntimeReady" | "playbackReady" | "fullUiReady") =>
      ipcRenderer.send("startup:reportMilestone", milestone),
  },
  taskbarLyric: {
    setContentWidth: (width: number) => ipcRenderer.send("taskbarLyric:setContentWidth", width),
    // 订阅布局变化（锚定方向、是否居中、系统类型、任务栏主题）
    onLayout: (callback: (data: TaskbarLyricLayoutEvent) => void) =>
      subscribe<TaskbarLyricLayoutEvent>("taskbarLyric:layout", callback),
    // 订阅任务栏歌词配置变化
    onConfigChange: (callback: (config: TaskbarLyricSettings) => void) =>
      subscribe<TaskbarLyricSettings>("taskbarLyric:configChange", callback),
    // 订阅悬停态变化（主进程按光标位置轮询判定，渲染端据此展开/收起）
    onHoverChange: (callback: (hovered: boolean) => void) =>
      subscribe<boolean>("taskbarLyric:hoverChange", callback),
    // 订阅暂停 30s 折叠态变化（true = 仅封面，渲染端据此隐藏/恢复歌词区）
    onCollapseChange: (callback: (collapsed: boolean) => void) =>
      subscribe<boolean>("taskbarLyric:collapseChange", callback),
  },
  desktopLyric: {
    // 桌面歌词专用：切换主界面显示/最小化
    toggleMainWindow: () => ipcRenderer.invoke("desktopLyric:toggleMainWindow"),
    // 桌面歌词专用：直接控制播放，不依赖主界面渲染层
    playerAction: (action: "play" | "pause" | "next" | "prev") =>
      ipcRenderer.send("desktopLyric:playerAction", action),
    // 订阅桌面歌词配置变化
    onConfigChange: (callback: (config: DesktopLyricSettings) => void) =>
      subscribe<DesktopLyricSettings>("desktopLyric:configChange", callback),
    // 根据排列方向更新窗口锁定边尺寸
    setLayout: (orientation: DesktopLyricOrientation, fixedSize: number) =>
      ipcRenderer.invoke("desktopLyric:setLayout", orientation, fixedSize),
    // 拖拽移动窗口
    move: (x: number, y: number) => ipcRenderer.send("desktopLyric:move", x, y),
    // 拖拽结束后保存窗口状态
    saveState: () => ipcRenderer.send("desktopLyric:saveState"),
    // 订阅悬停态变化
    onHoverChange: (callback: (hovered: boolean) => void) =>
      subscribe<boolean>("desktopLyric:hoverChange", callback),
    // 上报按钮在窗口内的实际矩形，锁定态据此精确穿透
    reportControls: (rects: Array<{ x: number; y: number; width: number; height: number }>) =>
      ipcRenderer.send("desktopLyric:reportControls", rects),
  },
  apis: {
    // 调用任意平台的任意接口
    call: (platform: string, name: string, params?: Record<string, unknown>) =>
      ipcRenderer.invoke("apis:call", platform, name, params ?? {}),
    // 清空指定平台的登录态
    clearSession: (platform: string) => ipcRenderer.invoke("apis:clearSession", platform),
    // 打开官方网页登录窗口
    openLoginWeb: (platform: string) => ipcRenderer.invoke("apis:openLoginWeb", platform),
    // 手动写入 cookie 登录
    setCookie: (platform: string, cookie: string) =>
      ipcRenderer.invoke("apis:setCookie", platform, cookie),
  },
  dailySign: {
    getState: () => ipcRenderer.invoke("dailySign:getState"),
    runNow: () => ipcRenderer.invoke("dailySign:runNow"),
    onState: (callback: (state: DailySignState) => void) => subscribe("dailySign:state", callback),
    onNotice: (callback: (notice: DailySignNotice) => void) =>
      subscribe("dailySign:notice", callback),
  },
  weather: {
    /** 取当前天气；force=true 仅用于用户主动刷新 */
    get: (options?: WeatherFetchOptions) => ipcRenderer.invoke("weather:get", options),
    /** 是否已配置 API Key */
    hasKey: () => ipcRenderer.invoke("weather:hasKey"),
    /** 保存 API Key */
    setKey: (key: string) => ipcRenderer.invoke("weather:setKey", key),
    /** 清除 API Key */
    clearKey: () => ipcRenderer.invoke("weather:clearKey"),
    /** 校验 API Key */
    testKey: () => ipcRenderer.invoke("weather:testKey"),
  },
  lyrics: {
    // 按 id 直取某平台歌词
    matchById: (platform: string, id: string) =>
      ipcRenderer.invoke("lyrics:matchById", platform, id),
    // 按 Track 元数据在某平台模糊搜索歌词
    matchByQuery: (platform: string, track: unknown) =>
      ipcRenderer.invoke("lyrics:matchByQuery", platform, track),
    // 获取 AMLL TTML DB 的 TTML
    fetchTTMLOverlay: (track: unknown) => ipcRenderer.invoke("lyrics:fetchTTMLOverlay", track),
    // 在本地歌词库目录（.ttml / .lrc / .txt）中按元信息匹配
    matchLocalLyric: (track: unknown) => ipcRenderer.invoke("lyrics:matchLocalLyric", track),
    // LRCLIB 最后兜底歌词
    matchLrclib: (track: unknown) => ipcRenderer.invoke("lyrics:matchLrclib", track),
    // lrcmux 逐字兜底歌词
    matchLrcmux: (track: unknown) => ipcRenderer.invoke("lyrics:matchLrcmux", track),
    // 选择本地歌词库目录
    pickLyricRepoDir: () => ipcRenderer.invoke("lyrics:pickLyricRepoDir"),
  },
  recognition: {
    /** 当前平台是否支持听歌识曲 */
    isSupported: () => ipcRenderer.invoke("recognition:isSupported"),
    /**
     * 启动一次识别
     * @param config - 采集来源与时长
     */
    start: (config: RecognitionConfig) => ipcRenderer.invoke("recognition:start", config),
    /** 取消当前识别 */
    cancel: () => ipcRenderer.invoke("recognition:cancel"),
    /**
     * 提交渲染进程采集的麦克风 PCM（macOS/Linux 路径）
     * @param pcm - 8 kHz 单声道样本
     */
    submitPcm: (pcm: Float32Array) => ipcRenderer.invoke("recognition:submitPcm", pcm),
    /**
     * 订阅识别进度事件
     * @param callback - 进度 / 结果 / 错误
     * @returns 取消订阅函数
     */
    onEvent: (callback: (event: RecognitionEvent) => void) => {
      ipcRenderer.removeAllListeners("recognition:event");
      return subscribe<RecognitionEvent>("recognition:event", callback);
    },
  },
  opencc: {
    // 转换单个文本
    convert: (text: string, config: CjkTransformMode): Promise<string> =>
      ipcRenderer.invoke("opencc:convert", text, config),
    // 批量转换文本
    convertBatch: (texts: string[], config: CjkTransformMode): Promise<string[]> =>
      ipcRenderer.invoke("opencc:convertBatch", texts, config),
  },
  comments: {
    get: (args: MusicCommentQuery) => ipcRenderer.invoke("comments:get", args),
  },
  download: {
    // 入队下载
    start: (req: unknown) => ipcRenderer.invoke("download:start", req),
    // 批量入队下载
    startMany: (reqs: unknown[]) => ipcRenderer.invoke("download:startMany", reqs),
    // 取消任务
    cancel: (taskId: string) => ipcRenderer.invoke("download:cancel", taskId),
    // 重试（复用 taskId 重新入队）
    retry: (req: unknown) => ipcRenderer.invoke("download:retry", req),
    // 回传即时解析结果
    submitResolution: (taskId: string, res: unknown) =>
      ipcRenderer.invoke("download:resolution", taskId, res),
    // 上报即时解析失败
    failResolution: (taskId: string) => ipcRenderer.invoke("download:resolveFailed", taskId),
    // 删除一条任务记录
    remove: (taskId: string) => ipcRenderer.invoke("download:remove", taskId),
    // 清空已结束任务
    clearFinished: () => ipcRenderer.invoke("download:clearFinished"),
    // 拉取全部任务
    list: () => ipcRenderer.invoke("download:list"),
    getDir: (): Promise<string> => ipcRenderer.invoke("download:getDir"),
    resetDir: (): Promise<string> => ipcRenderer.invoke("download:resetDir"),
    pickDir: (): Promise<{ ok: boolean; dir: string; reason?: "canceled" }> =>
      ipcRenderer.invoke("download:pickDir"),
    // 订阅进度
    onProgress: (callback: (data: unknown) => void) => subscribe("download:progress", callback),
    // 订阅状态变更
    onState: (callback: (task: unknown) => void) => subscribe("download:state", callback),
    // 订阅解析请求
    onResolve: (callback: (payload: unknown) => void) => {
      ipcRenderer.removeAllListeners("download:resolve");
      return subscribe("download:resolve", callback);
    },
  },
  nowPlaying: {
    // 渲染进程同步当前播放状态到主进程
    update: (payload: unknown) => ipcRenderer.send("nowPlaying:update", payload),
    // 拉取当前完整快照
    requestSnapshot: () => ipcRenderer.invoke("nowPlaying:requestSnapshot"),
    // 写入指定曲目的歌词偏移（ms），0 视为清除
    setLyricOffset: (trackId: string, offsetMs: number) =>
      ipcRenderer.send("nowPlaying:setLyricOffset", trackId, offsetMs),
    // 订阅歌曲切换事件
    onTrackChange: (callback: (data: unknown) => void) =>
      subscribe("nowPlaying:track-change", callback),
    // 订阅歌词内容变化（轻量通知，正文需 requestSnapshot 拉取）
    onLyricChange: (callback: (notice: LyricChangeNotice) => void) =>
      subscribe("nowPlaying:lyric-change", callback),
    // 订阅播放位置锚点（跟随 position 事件 5Hz）
    onPositionSync: (callback: (data: unknown) => void) =>
      subscribe("nowPlaying:position-sync", callback),
    // 订阅当前曲目歌词偏移变化
    onLyricOffsetChange: (callback: (data: unknown) => void) =>
      subscribe("nowPlaying:lyric-offset-change", callback),
  },
  cache: {
    // 各类别占用统计
    getStats: () => ipcRenderer.invoke("cache:getStats"),
    // 清除单个类别
    clear: (id: string) => ipcRenderer.invoke("cache:clear", id),
    // 按介质清空
    clearAllByKind: (kind: "file" | "db") => ipcRenderer.invoke("cache:clearAllByKind", kind),
    // 获取当前缓存目录
    getDir: () => ipcRenderer.invoke("cache:getDir"),
    // 选择新的缓存目录
    pickDir: () => ipcRenderer.invoke("cache:pickDir"),
    // 还原默认缓存目录
    resetDir: () => ipcRenderer.invoke("cache:resetDir"),
    // 单曲文件缓存运行时
    song: {
      // 命中查询：返回本地绝对路径或 null
      lookup: (cacheKey: string): Promise<string | null> =>
        ipcRenderer.invoke("cache:song:lookup", cacheKey),
      /**
       * 下载歌曲到缓存，预载调用方需要等待下载完成
       * @param cacheKey - 音源与音质对应的缓存键
       * @param source - 歌曲来源
       * @param streamUrl - 下载地址
       * @param preloadId - 可选的预载消费者标识，用于租约保留和独立取消
       * @returns 缓存文件路径，失败或取消时返回 null
       */
      fetch: (
        cacheKey: string,
        source: TrackSource,
        streamUrl: string,
        preloadId?: string,
      ): Promise<string | null> =>
        ipcRenderer.invoke("cache:song:fetch", cacheKey, source, streamUrl, preloadId),
      // 取消正在进行的下载
      cancel: (cacheKey: string): Promise<void> =>
        ipcRenderer.invoke("cache:song:cancel", cacheKey),
    },
  },
  stats: {
    // 将历史页记录幂等回填到播放统计
    importHistory: (entries: HistoryPlayInput[]) =>
      ipcRenderer.invoke("stats:importHistory", entries),
    // 清除历史回填记录
    clearImportedHistory: () => ipcRenderer.invoke("stats:clearImportedHistory"),
    // 记录一次播放
    recordPlay: (event: PlayEventInput) => ipcRenderer.send("stats:recordPlay", event),
    // 记录一次收藏变更
    recordFavorite: (event: FavoriteEventInput) => ipcRenderer.send("stats:recordFavorite", event),
    // 取播放统计汇总
    getStatsSummary: () => ipcRenderer.invoke("stats:getStatsSummary"),
    // 取播放历史口径的概览统计
    getPlayHistoryOverview: () => ipcRenderer.invoke("stats:getPlayHistoryOverview"),
    // 取最常播放的曲目
    getTopTracks: (limit: number) => ipcRenderer.invoke("stats:getTopTracks", limit),
    // 取音乐库统计概览
    getLibraryStats: () => ipcRenderer.invoke("stats:getLibraryStats"),
    // 取最近 N 天的每日播放统计
    getPlayHistoryDaily: (days: number) => ipcRenderer.invoke("stats:getPlayHistoryDaily", days),
    // 取各小时的累计播放统计
    getPlayHistoryHourly: () => ipcRenderer.invoke("stats:getPlayHistoryHourly"),
    // 取最常播放的专辑
    getTopAlbums: (limit: number) => ipcRenderer.invoke("stats:getTopAlbums", limit),
    // 取最常播放的歌手
    getTopArtists: (limit: number) => ipcRenderer.invoke("stats:getTopArtists", limit),
  },
  hotkey: {
    getAll: () => ipcRenderer.invoke("hotkey:getAll"),
    set: (id: HotkeyActionId, binding: HotkeyBinding) =>
      ipcRenderer.invoke("hotkey:set", id, binding),
    reset: (id?: HotkeyActionId) => ipcRenderer.invoke("hotkey:reset", id),
    setGlobalEnabled: (enabled: boolean) => ipcRenderer.invoke("hotkey:setGlobalEnabled", enabled),
    probe: (accelerator: string) => ipcRenderer.invoke("hotkey:probe", accelerator),
    getConflicts: () => ipcRenderer.invoke("hotkey:getConflicts"),
    onTrigger: (callback: (id: HotkeyActionId) => void) =>
      subscribe<HotkeyActionId>("hotkey:trigger", callback),
    onConflicts: (callback: (conflicts: HotkeyConflict[]) => void) =>
      subscribe<HotkeyConflict[]>("hotkey:conflicts", callback),
  },
};

if (process.contextIsolated) {
  try {
    contextBridge.exposeInMainWorld("electron", electronAPI);
    contextBridge.exposeInMainWorld("api", api);
  } catch (error) {
    console.error(error);
  }
} else {
  // @ts-ignore (define in dts)
  window.electron = electronAPI;
  // @ts-ignore (define in dts)
  window.api = api;
}

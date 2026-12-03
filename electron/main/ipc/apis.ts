/**
 * 音源 API 统一 IPC
 *
 * 只注册两个通道：
 * - apis:call(platform, name, params)   调用对应平台的任意接口
 * - apis:clearSession(platform)         清空某平台登录态
 */

import { ipcMain } from "electron";
import { callBilibili, clearBilibiliCookies, mergeBilibiliCookies } from "@main/apis/bilibili";
import {
  hasBilibiliSession,
  normalizeBilibiliCookie,
  pickSessionCookies,
} from "@main/apis/bilibili/core/credential";
import { BilibiliRequestError } from "@main/apis/bilibili/core/request";
import { callMigu, clearMiguCookies, mergeMiguCookies } from "@main/apis/migu";
import { MiguRequestError } from "@main/apis/migu/core/request";
import { callNetease, clearNeteaseCookies, mergeNeteaseCookies } from "@main/apis/netease";
import { NeteaseRequestError } from "@main/apis/netease/core/request";
import { cookieToJson } from "@main/apis/netease/core/cookie";
import { openBilibiliLoginWindow, openNeteaseLoginWindow } from "@main/window/login";
import { coreLog } from "@main/utils/logger";
import type { ApiPlatform } from "@shared/types/apis";

/**
 * 渲染层经 apis:call 合法调用的接口白名单
 *
 * 与 modules/index.ts 注册名对齐；仅排除走专用通道的登录/验证码/会话接口：
 * 扫码登录与手机号登录由 apis:openLoginWeb / apis:clearSession 等专用通道承载，
 * 不经本通道；其余点赞、收藏、歌单变更、FM 反馈由渲染层经本通道调用，故一并放行。
 */
const ALLOWED_APIS: Readonly<Record<ApiPlatform, ReadonlySet<string>>> = {
  netease: new Set([
    // 登录态查询与用户信息
    "login_status",
    "user_account",
    "user_detail",
    "user_detail_new",
    "user_followeds",
    "user_follows",
    "user_level",
    "user_playlist",
    "user_record",
    "record_recent_song",
    "user_subcount",
    "vip_level",
    // 扫码登录轮询（验证码下发/手机号登录走专用通道）
    "login_qr_key",
    "login_qr_check",
    "login_refresh",
    "logout",
    // 搜索与推荐
    "cloudsearch",
    "search",
    "search_default",
    "search_hot",
    "search_hot_detail",
    "search_match",
    "search_multimatch",
    "search_suggest",
    "search_suggest_pc",
    "personal_fm",
    "playmode_intelligence",
    "recommend_songs",
    "recommend_resource",
    "personalized",
    "top_artists",
    // 歌曲 / 歌词 / 评论
    "song_detail",
    "song_url",
    "song_url_v1",
    "song_download_url",
    "song_simi_get",
    "song_wiki_info",
    "lyric",
    "lyric_new",
    "comment_music",
    "comment_hot",
    // 专辑 / 歌手 / 歌单浏览与收藏
    "album",
    "album_new",
    "album_sub",
    "album_sublist",
    "artist_album",
    "artist_songs",
    "artist_sub",
    "artist_sublist",
    "artists",
    "playlist_detail",
    "likelist",
    "playlist_create",
    "playlist_delete",
    "playlist_tracks",
    "playlist_name_update",
    "playlist_desc_update",
    "playlist_order_update",
    "playlist_subscribe",
    // 红心与私人 FM 反馈
    "like",
    "like_v1",
    "fm_trash",
  ]),
  bilibili: new Set(["nav", "search", "video_detail", "song_url", "lyric"]),
  // 咪咕短信登录由用户主动触发，写回会话仍由主进程控制，故与查询一并放行
  migu: new Set([
    "search",
    "song_detail",
    "song_url",
    "check_token",
    "login_send_code",
    "login_verify",
    "token_validate",
  ]),
};

/** 各平台的调用器：统一返回 `{ status?, body?, data? }` 由前端按需取 */
const dispatch = async (
  platform: ApiPlatform,
  name: string,
  params: Record<string, unknown>,
): Promise<Record<string, unknown>> => {
  switch (platform) {
    case "netease": {
      const res = await callNetease(name, params);
      return { status: res.status, body: res.body };
    }
    case "bilibili": {
      const res = await callBilibili(name, params);
      return { status: res.status, body: res.body };
    }
    case "migu": {
      const res = await callMigu(name, params);
      return { status: res.status, body: res.body };
    }
    default:
      throw new Error(`unknown platform: ${platform}`);
  }
};

export const registerApisIpc = (): void => {
  ipcMain.handle(
    "apis:call",
    async (_evt, platform: ApiPlatform, name: string, params?: Record<string, unknown>) => {
      if (!ALLOWED_APIS[platform]?.has(name)) {
        coreLog.warn(`[apis] ${platform}.${name} rejected: not in allowlist`);
        return { ok: false, error: `API not allowed: ${platform}.${name}` };
      }
      try {
        const result = await dispatch(platform, name, params ?? {});
        return { ok: true, ...result };
      } catch (err) {
        coreLog.warn(`[apis] ${platform}.${name} failed:`, err);
        if (
          err instanceof NeteaseRequestError ||
          err instanceof BilibiliRequestError ||
          err instanceof MiguRequestError
        ) {
          return {
            ok: false,
            error: err.message,
            status: err.response.status,
            body: err.response.body,
          };
        }
        return { ok: false, error: err instanceof Error ? err.message : String(err) };
      }
    },
  );

  ipcMain.handle("apis:clearSession", (_evt, platform: ApiPlatform) => {
    switch (platform) {
      case "netease":
        clearNeteaseCookies();
        break;
      case "bilibili":
        clearBilibiliCookies();
        break;
      case "migu":
        clearMiguCookies();
        break;
    }
  });

  // 打开官方网页登录，成功后把 cookies 合并写入 session
  ipcMain.handle("apis:openLoginWeb", async (_evt, platform: ApiPlatform) => {
    try {
      switch (platform) {
        case "netease": {
          const cookies = await openNeteaseLoginWindow();
          if (!cookies) return { ok: false, error: "canceled" };
          mergeNeteaseCookies(cookies);
          return { ok: true };
        }
        case "bilibili": {
          const cookies = await openBilibiliLoginWindow();
          if (!cookies) return { ok: false, error: "canceled" };
          mergeBilibiliCookies(cookies);
          return { ok: true };
        }
        default:
          // 类型上已穷尽，这里只挡旧渲染进程传来的非法平台值
          return { ok: false, error: `unsupported platform: ${platform}` };
      }
    } catch (err) {
      coreLog.warn(`[apis] openLoginWeb ${platform} failed:`, err);
      return { ok: false, error: err instanceof Error ? err.message : String(err) };
    }
  });

  // 手动写入 cookie 登录
  ipcMain.handle("apis:setCookie", (_evt, platform: ApiPlatform, raw: string) => {
    switch (platform) {
      case "netease": {
        const parsed = cookieToJson(raw);
        if (!parsed.MUSIC_U) return { ok: false, error: "missing MUSIC_U" };
        mergeNeteaseCookies(parsed);
        return { ok: true };
      }
      case "bilibili": {
        // 用户常把整行 `Cookie: ...` 粘进来，先剥掉头再解析
        const parsed = cookieToJson(normalizeBilibiliCookie(raw));
        if (!hasBilibiliSession(parsed)) return { ok: false, error: "missing SESSDATA" };
        mergeBilibiliCookies(pickSessionCookies(parsed));
        return { ok: true };
      }
      case "migu": {
        const parsed = cookieToJson(raw);
        if (!parsed.pacmtoken) return { ok: false, error: "missing pacmtoken" };
        mergeMiguCookies(parsed);
        return { ok: true };
      }
      default:
        return { ok: false, error: `unsupported platform: ${platform}` };
    }
  });
};

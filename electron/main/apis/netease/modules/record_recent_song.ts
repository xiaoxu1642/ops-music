/**
 * 最近播放歌曲
 */

import { createOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

const recordRecentSong: NeteaseModule = (query, request) =>
  request(
    "/api/play-record/song/list",
    { limit: query.limit ?? 100 },
    createOption(query, "weapi"),
  );

export default recordRecentSong;

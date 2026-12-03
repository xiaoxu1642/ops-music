/**
 * 黑胶 SVIP 等级（vipnewcenter）
 */

import { createOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

const VIP_DOMAIN = "https://interface3.music.163.com";

const vipLevel: NeteaseModule = (query, request) =>
  request(
    "/api/vipnewcenter/app/level/growhpoint/basic",
    {},
    { ...createOption(query, "weapi"), domain: VIP_DOMAIN },
  );

export default vipLevel;

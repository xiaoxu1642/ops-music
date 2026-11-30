/**
 * 网易云每日签到
 *
 * 复用现有 weapi 加密、cookie 与请求层；action 对应扩展的八个任务。
 */

import { createOption } from "../core/option";
import type { NeteaseModule } from "../core/types";

const INTERFACE_DOMAIN = "https://interface.music.163.com";
const VIP_DOMAIN = "https://interface3.music.163.com";

const dailySign: NeteaseModule = (query, request) => {
  const base = createOption(query, "weapi");
  const at = (domain: string) => ({ ...base, domain });
  const action = String(query.action ?? "");

  switch (action) {
    case "dailyTask":
      return request("/api/point/dailyTask", { type: "1" }, base);
    case "yunbeiSign":
      return request("/api/pointmall/user/sign", {}, base);
    case "yunbeiStageConfig":
      return request("/api/pointmall/user/sign/config", {}, base);
    case "yunbeiStageClaim":
      return request(
        "/api/pointmall/user/sign/lottery/get",
        { userLotteryId: String(query.userLotteryId) },
        at(INTERFACE_DOMAIN),
      );
    case "vipSign":
      return request("/api/vip-center-bff/task/sign", {}, at(VIP_DOMAIN));
    case "growthDetails":
      return request(
        "/api/vipnewcenter/app/level/growth/details",
        { limit: String(query.limit), offset: String(query.offset) },
        at(VIP_DOMAIN),
      );
    case "yunbeiTodo":
      return request("/api/usertool/task/todo/query", {}, base);
    case "yunbeiReceive":
      return request(
        "/api/usertool/task/point/receive",
        {
          period: String(query.period),
          userTaskId: String(query.userTaskId),
          depositCode: String(query.depositCode),
        },
        base,
      );
    case "vipGrowth":
      return request("/api/vipnewcenter/app/level/task/reward/getall", {}, base);
    case "vipGrowthBasic":
      return request("/api/vipnewcenter/app/level/growhpoint/basic", {}, base);
    default:
      throw new Error(`unknown daily_sign action: ${action}`);
  }
};

export default dailySign;

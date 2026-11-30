/**
 * 把任意远端 URL 拉成字节，给 SMTC 高清封面用
 *
 * 主进程要拿封面字节是因为系统媒体集成 API 接受 Buffer，
 * 而渲染层的 Blob 跨进程传输不方便。
 */
import { net } from "electron";

/** 默认 15s 超时 */
export const FETCH_BYTES_TIMEOUT_MS = 15_000;
/** 最大允许 5MB */
export const FETCH_BYTES_MAX_BYTES = 5 * 1024 * 1024;

const DEFAULT_TIMEOUT_MS = FETCH_BYTES_TIMEOUT_MS;
const MAX_BYTES = FETCH_BYTES_MAX_BYTES;

/**
 * 获取远端 URL 的字节
 *
 * 流式累加并按 MAX_BYTES 提前 abort，避免恶意/异常服务器返回 GB 级 body 时
 * 把主进程内存吃光（res.arrayBuffer() 会无视 5MB 上限先全部缓冲）
 *
 * @param url 目标 URL
 * @param options.timeoutMs 总超时（包含读 body）
 * @param options.requireImage 要求响应为 image/* 类型，否则丢弃（封面代理场景防 SSRF 外带）
 */
export const fetchBytes = async (
  url: string,
  options: { timeoutMs?: number; requireImage?: boolean } = {},
): Promise<Buffer | null> => {
  const { timeoutMs = DEFAULT_TIMEOUT_MS, requireImage = false } = options;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await net.fetch(url, { signal: controller.signal });
    if (!res.ok || !res.body) return null;
    if (requireImage) {
      // 只放行明确声明 image/* 的响应：空 MIME/octet-stream 可能是内网服务响应，借道外带
      // 风险：未配 MIME 的封面 CDN 会被拒绝，取色返回 null（由 UI 兜底为默认色）
      const type = (res.headers.get("content-type") ?? "").toLowerCase();
      if (!type.startsWith("image/")) return null;
    }

    // Content-Length 优先：超 MAX_BYTES 直接拒绝，不开始读
    const contentLength = Number(res.headers.get("content-length") ?? "");
    if (Number.isFinite(contentLength) && contentLength > MAX_BYTES) return null;

    // 流式读取，累计超 MAX_BYTES 时 abort 释放底层 socket
    const chunks: Uint8Array[] = [];
    let total = 0;
    const reader = res.body.getReader();
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      if (total > MAX_BYTES) {
        controller.abort();
        return null;
      }
      chunks.push(value);
    }
    if (total === 0) return null;
    return Buffer.concat(chunks, total);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
};

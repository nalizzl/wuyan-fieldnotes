import { AwsV4Signer } from "aws4fetch";

const GRAPHQL_ENDPOINT = "https://api.cloudflare.com/client/v4/graphql";
const CACHE_TTL_SEC = 600;
const REFRESH_COOLDOWN_MS = 15_000;
const MAX_LIST_PAGES = 5;
const MAX_MULTIPART_PAGES = 5;
const DEFAULT_ABORT_MIN_AGE_SEC = 60;

export const R2_FREE_LIMITS = {
  storageBytes: 10_000_000_000, // 10 GB (decimal, Cloudflare R2 billing unit)
  classA: 1_000_000,            // 1M Class A ops / UTC month
  classB: 10_000_000,           // 10M Class B ops / UTC month
};

const CLASS_A_ACTIONS = new Set([
  "ListBuckets",
  "PutBucket",
  "ListObjects",
  "ListObjectsV2",
  "PutObject",
  "CopyObject",
  "CompleteMultipartUpload",
  "CreateMultipartUpload",
  "LifecycleStorageTierTransition",
  "ListMultipartUploads",
  "UploadPart",
  "UploadPartCopy",
  "ListParts",
  "PutBucketEncryption",
  "PutBucketCors",
  "PutBucketLifecycleConfiguration",
  "PutBucketNotificationConfiguration",
  "PutBucketSippyConfiguration",
]);

const CLASS_B_ACTIONS = new Set([
  "HeadBucket",
  "HeadObject",
  "GetObject",
  "UsageSummary",
  "GetBucketEncryption",
  "GetBucketLocation",
  "GetBucketCors",
  "GetBucketLifecycleConfiguration",
  "GetBucketNotificationConfiguration",
  "GetBucketSippyConfiguration",
]);

const FREE_ACTIONS = new Set([
  "DeleteObject",
  "DeleteObjects",
  "DeleteBucket",
  "AbortMultipartUpload",
]);

function currentUtcMonthRange(now = new Date()) {
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth();
  const start = new Date(Date.UTC(year, month, 1, 0, 0, 0, 0));
  const resetAt = new Date(Date.UTC(year, month + 1, 1, 0, 0, 0, 0));
  const recentStart = new Date(Math.max(start.getTime(), now.getTime() - 7 * 24 * 3600 * 1000));
  return {
    month: `${year}-${String(month + 1).padStart(2, "0")}`,
    start: start.toISOString(),
    resetAt: resetAt.toISOString(),
    recentStart: recentStart.toISOString(),
  };
}

function classifyAction(actionType) {
  if (CLASS_A_ACTIONS.has(actionType)) return "classA";
  if (CLASS_B_ACTIONS.has(actionType)) return "classB";
  if (FREE_ACTIONS.has(actionType)) return "free";
  return "other";
}

function emptyOpTotals() {
  return { classA: 0, classB: 0, freeOps: 0, errorOps: 0, otherOps: 0 };
}

function emptyStorageTotals() {
  return { payloadBytes: 0, metadataBytes: 0, totalBytes: 0, objectCount: 0, uploadCount: 0 };
}

async function scanLiveBucket(env) {
  let cursor;
  let objectCount = 0;
  let bytes = 0;
  let fileObjectCount = 0;
  let fileBytes = 0;
  let truncated = false;
  for (let page = 0; page < MAX_LIST_PAGES; page++) {
    const listed = await env.FILES.list(cursor ? { limit: 1000, cursor } : { limit: 1000 });
    for (const obj of listed.objects || []) {
      const sz = Number(obj.size) || 0;
      objectCount += 1;
      bytes += sz;
      if (obj.key.startsWith("files/")) {
        fileObjectCount += 1;
        fileBytes += sz;
      }
    }
    if (!listed.truncated || !listed.cursor) {
      truncated = false;
      break;
    }
    truncated = true;
    cursor = listed.cursor;
  }
  return { objectCount, bytes, fileObjectCount, fileBytes, truncated };
}

function unescapeXml(text) {
  return String(text || "").replace(/&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi, (full, entity) => {
    const low = entity.toLowerCase();
    if (low === "amp") return "&";
    if (low === "lt") return "<";
    if (low === "gt") return ">";
    if (low === "quot") return '"';
    if (low === "apos") return "'";
    if (low.startsWith("#x")) {
      const code = Number.parseInt(low.slice(2), 16);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    if (low.startsWith("#")) {
      const code = Number.parseInt(low.slice(1), 10);
      return Number.isFinite(code) ? String.fromCodePoint(code) : full;
    }
    return full;
  });
}

function readXmlTag(block, tag) {
  const match = new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, "i").exec(block);
  return match ? unescapeXml(match[1].trim()) : "";
}

export function parseListMultipartUploadsXml(xml) {
  const text = String(xml || "");
  const uploads = [];
  const uploadRe = /<Upload\b[^>]*>([\s\S]*?)<\/Upload>/gi;
  let match;
  while ((match = uploadRe.exec(text)) !== null) {
    const block = match[1];
    const key = readXmlTag(block, "Key");
    const uploadId = readXmlTag(block, "UploadId");
    const initiated = readXmlTag(block, "Initiated");
    if (key && uploadId) {
      uploads.push({ key, uploadId, initiated });
    }
  }
  const truncated = readXmlTag(text, "IsTruncated").toLowerCase() === "true";
  const nextKeyMarker = readXmlTag(text, "NextKeyMarker");
  const nextUploadIdMarker = readXmlTag(text, "NextUploadIdMarker");
  return { uploads, truncated, nextKeyMarker, nextUploadIdMarker };
}

function encodeS3Key(key) {
  return String(key || "")
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

function hasS3Credentials(env) {
  return Boolean(
    String(env.R2_ACCOUNT_ID || "").trim() &&
    String(env.R2_BUCKET_NAME || "").trim() &&
    String(env.R2_ACCESS_KEY_ID || "").trim() &&
    String(env.R2_SECRET_ACCESS_KEY || "").trim()
  );
}

export async function listIncompleteMultipartUploads(env, { maxPages = MAX_MULTIPART_PAGES } = {}) {
  if (!hasS3Credentials(env)) {
    return { supported: false, ok: false, count: 0, truncated: false, items: [], error: "" };
  }
  const accountId = String(env.R2_ACCOUNT_ID).trim();
  const bucketName = String(env.R2_BUCKET_NAME).trim();
  const items = [];
  let keyMarker = "";
  let uploadIdMarker = "";
  let truncated = false;

  for (let page = 0; page < maxPages; page++) {
    const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}`);
    url.searchParams.set("uploads", "");
    url.searchParams.set("max-uploads", "100");
    if (keyMarker) url.searchParams.set("key-marker", keyMarker);
    if (uploadIdMarker) url.searchParams.set("upload-id-marker", uploadIdMarker);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 8_000);
    try {
      const signer = new AwsV4Signer({
        url,
        method: "GET",
        service: "s3",
        region: "auto",
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
      });
      const signed = await signer.sign();
      const res = await fetch(signed.url.href, {
        method: signed.method,
        headers: signed.headers,
        signal: controller.signal,
      });
      if (!res.ok) {
        return {
          supported: true,
          ok: false,
          count: items.length,
          truncated: false,
          items,
          error: `列举未完成分片失败（HTTP ${res.status}）。`,
        };
      }
      const xml = await res.text();
      const parsed = parseListMultipartUploadsXml(xml);
      items.push(...parsed.uploads);
      if (!parsed.truncated || (!parsed.nextKeyMarker && !parsed.nextUploadIdMarker)) {
        truncated = false;
        break;
      }
      truncated = true;
      keyMarker = parsed.nextKeyMarker;
      uploadIdMarker = parsed.nextUploadIdMarker;
    } catch (err) {
      const isAbort = err instanceof Error && err.name === "AbortError";
      return {
        supported: true,
        ok: false,
        count: items.length,
        truncated: false,
        items,
        error: isAbort ? "列举未完成分片超时，请稍后重试。" : "无法列举未完成分片，请稍后重试。",
      };
    } finally {
      clearTimeout(timer);
    }
  }

  return {
    supported: true,
    ok: true,
    count: items.length,
    truncated,
    items,
    error: "",
  };
}

async function abortSingleUpload(env, item) {
  if (env.FILES && typeof env.FILES.resumeMultipartUpload === "function") {
    try {
      await env.FILES.resumeMultipartUpload(item.key, item.uploadId).abort();
      return true;
    } catch {
      // Fall back to signed S3 AbortMultipartUpload below
    }
  }
  if (!hasS3Credentials(env)) return false;
  const accountId = String(env.R2_ACCOUNT_ID).trim();
  const bucketName = String(env.R2_BUCKET_NAME).trim();
  const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${encodeS3Key(item.key)}`);
  url.searchParams.set("uploadId", item.uploadId);
  const signer = new AwsV4Signer({
    url,
    method: "DELETE",
    service: "s3",
    region: "auto",
    accessKeyId: env.R2_ACCESS_KEY_ID,
    secretAccessKey: env.R2_SECRET_ACCESS_KEY,
  });
  const signed = await signer.sign();
  const res = await fetch(signed.url.href, { method: signed.method, headers: signed.headers });
  return res.ok || res.status === 404;
}

export function parseListPartsXml(xml) {
  const text = String(xml || "");
  let partCount = 0;
  let uploadedBytes = 0;
  const partRe = /<Part\b[^>]*>([\s\S]*?)<\/Part>/gi;
  let match;
  while ((match = partRe.exec(text)) !== null) {
    partCount += 1;
    const size = Number(readXmlTag(match[1], "Size")) || 0;
    if (size > 0) uploadedBytes += size;
  }
  const truncated = readXmlTag(text, "IsTruncated").toLowerCase() === "true";
  return { partCount, uploadedBytes, truncated };
}

async function fetchUploadPartsSummary(env, item) {
  if (!hasS3Credentials(env)) return null;
  const accountId = String(env.R2_ACCOUNT_ID).trim();
  const bucketName = String(env.R2_BUCKET_NAME).trim();
  const url = new URL(`https://${accountId}.r2.cloudflarestorage.com/${bucketName}/${encodeS3Key(item.key)}`);
  url.searchParams.set("uploadId", item.uploadId);
  url.searchParams.set("max-parts", "1000");

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5_000);
  try {
    const signer = new AwsV4Signer({
      url,
      method: "GET",
      service: "s3",
      region: "auto",
      accessKeyId: env.R2_ACCESS_KEY_ID,
      secretAccessKey: env.R2_SECRET_ACCESS_KEY,
    });
    const signed = await signer.sign();
    const res = await fetch(signed.url.href, {
      method: signed.method,
      headers: signed.headers,
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const xml = await res.text();
    return parseListPartsXml(xml);
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function abortIncompleteMultipartUploads(
  env,
  { minAgeSec = DEFAULT_ABORT_MIN_AGE_SEC, force = false, targetKey = "" } = {}
) {
  const bucketName = String(env.R2_BUCKET_NAME || "wuyan-vault-files").trim();
  const period = currentUtcMonthRange();
  const listed = await listIncompleteMultipartUploads(env);
  if (!listed.supported) {
    return {
      ok: false,
      error: "尚未配置 R2 直传签名密钥，暂时无法自动列举并清理未完成分片。",
      aborted: 0,
      failed: 0,
      skippedRecent: 0,
      remaining: 0,
    };
  }
  if (!listed.ok) {
    return {
      ok: false,
      error: listed.error || "列举未完成分片失败。",
      aborted: 0,
      failed: 0,
      skippedRecent: 0,
      remaining: 0,
    };
  }

  const now = Date.now();
  const minAgeMs = Math.max(0, Number(minAgeSec) || 0) * 1000;
  const keyFilter = String(targetKey || "").trim();
  const targets = keyFilter ? listed.items.filter((item) => item.key === keyFilter) : listed.items;
  let aborted = 0;
  let failed = 0;
  let skippedRecent = 0;

  for (const item of targets) {
    const initiatedTs = Date.parse(item.initiated || "");
    const ageMs = Number.isFinite(initiatedTs) ? now - initiatedTs : Infinity;
    if (!force && !keyFilter && ageMs >= 0 && ageMs < minAgeMs) {
      skippedRecent += 1;
      continue;
    }
    const ok = await abortSingleUpload(env, item).catch(() => false);
    if (ok) aborted += 1;
    else failed += 1;
  }

  if (env.WUYAN_KV) {
    try {
      await env.WUYAN_KV.delete(`r2:usage:v2:${bucketName}:${period.month}`);
    } catch {
      // Cache delete failure is non-fatal
    }
  }

  const report = await getR2UsageReport(env, { fresh: true, bypassCooldown: true });
  return {
    ok: failed === 0,
    error: failed > 0 ? `有 ${failed} 个未完成分片清理失败，请稍后重试。` : "",
    aborted,
    failed,
    skippedRecent,
    remaining: report.live?.incompleteUploads?.ok ? report.live.incompleteUploads.count : Math.max(0, listed.count - aborted),
    report,
  };
}

async function fetchR2Analytics(env, bucketName, period) {
  const token = String(env.CF_ANALYTICS_TOKEN || "").trim();
  const accountId = String(env.R2_ACCOUNT_ID || "").trim();
  if (!token) {
    return { configured: false, ok: false, error: "" };
  }
  if (!accountId) {
    return { configured: true, ok: false, error: "缺少 R2_ACCOUNT_ID 环境变量。" };
  }

  const query = `query R2Quota($accountTag: String!, $bucketName: String!, $monthStart: Time!, $recentStart: Time!) {
    viewer {
      accounts(filter: { accountTag: $accountTag }) {
        bucketStorage: r2StorageAdaptiveGroups(
          limit: 1
          filter: { bucketName: $bucketName, datetime_geq: $monthStart }
          orderBy: [datetime_DESC]
        ) {
          dimensions { bucketName datetime }
          max { payloadSize metadataSize objectCount uploadCount }
        }
        accountStorage: r2StorageAdaptiveGroups(
          limit: 200
          filter: { datetime_geq: $recentStart }
          orderBy: [datetime_DESC]
        ) {
          dimensions { bucketName datetime }
          max { payloadSize metadataSize objectCount uploadCount }
        }
        ops: r2OperationsAdaptiveGroups(
          limit: 500
          filter: { datetime_geq: $monthStart }
        ) {
          dimensions { bucketName actionType actionStatus }
          sum { requests }
        }
      }
    }
  }`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10_000);
  try {
    const res = await fetch(GRAPHQL_ENDPOINT, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + token,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query,
        variables: {
          accountTag: accountId,
          bucketName,
          monthStart: period.start,
          recentStart: period.recentStart,
        },
      }),
      signal: controller.signal,
    });
    const body = await res.json().catch(() => null);
    if (res.status === 401 || res.status === 403) {
      return {
        configured: true,
        ok: false,
        error: "CF_ANALYTICS_TOKEN 鉴权失败，请确认令牌具有 Account → Account Analytics → Read 权限。",
      };
    }
    if (!res.ok || !body) {
      return { configured: true, ok: false, error: `Cloudflare Analytics 请求失败（HTTP ${res.status}）。` };
    }
    if (Array.isArray(body.errors) && body.errors.length > 0) {
      const msg = body.errors[0]?.message || "GraphQL 查询失败";
      const hint = /auth|permission|forbidden|unauthorized/i.test(msg)
        ? "CF_ANALYTICS_TOKEN 权限不足，请确认已开启 Account → Account Analytics → Read。"
        : `Cloudflare Analytics 返回错误：${msg}`;
      return { configured: true, ok: false, error: hint };
    }

    const accountNode = body.data?.viewer?.accounts?.[0];
    if (!accountNode) {
      return { configured: true, ok: false, error: "未查询到对应账号的 R2 统计数据，请核对 R2_ACCOUNT_ID 与令牌范围。" };
    }

    // Latest storage snapshot per bucket (orderBy datetime_DESC -> first seen per bucket is newest)
    const latestByBucket = new Map();
    for (const row of accountNode.accountStorage || []) {
      const b = row.dimensions?.bucketName;
      if (!b || latestByBucket.has(b)) continue;
      latestByBucket.set(b, row);
    }
    const targetRow = accountNode.bucketStorage?.[0];
    if (targetRow?.dimensions?.bucketName) {
      const existing = latestByBucket.get(targetRow.dimensions.bucketName);
      const targetTs = Date.parse(targetRow.dimensions.datetime || "") || 0;
      const existingTs = Date.parse(existing?.dimensions?.datetime || "") || 0;
      if (!existing || targetTs >= existingTs) {
        latestByBucket.set(targetRow.dimensions.bucketName, targetRow);
      }
    }

    const toStorage = (row) => {
      if (!row?.max) return emptyStorageTotals();
      const payloadBytes = Number(row.max.payloadSize) || 0;
      const metadataBytes = Number(row.max.metadataSize) || 0;
      return {
        payloadBytes,
        metadataBytes,
        totalBytes: payloadBytes + metadataBytes,
        objectCount: Number(row.max.objectCount) || 0,
        uploadCount: Number(row.max.uploadCount) || 0,
      };
    };

    const bucketStorage = toStorage(latestByBucket.get(bucketName));
    const accountStorage = emptyStorageTotals();
    let sampleAt = targetRow?.dimensions?.datetime || "";
    for (const row of latestByBucket.values()) {
      const s = toStorage(row);
      accountStorage.payloadBytes += s.payloadBytes;
      accountStorage.metadataBytes += s.metadataBytes;
      accountStorage.totalBytes += s.totalBytes;
      accountStorage.objectCount += s.objectCount;
      accountStorage.uploadCount += s.uploadCount;
      const dt = row.dimensions?.datetime || "";
      if (dt && (!sampleAt || dt > sampleAt)) sampleAt = dt;
    }

    // Aggregate monthly operations for target bucket and whole account
    const bucketOps = emptyOpTotals();
    const accountOps = emptyOpTotals();
    const actionMap = new Map();
    const seenBuckets = new Set(latestByBucket.keys());

    for (const row of accountNode.ops || []) {
      const b = row.dimensions?.bucketName || "";
      const action = row.dimensions?.actionType || "Unknown";
      const status = row.dimensions?.actionStatus || "success";
      const requests = Number(row.sum?.requests) || 0;
      if (!requests) continue;
      if (b) seenBuckets.add(b);

      const tier = classifyAction(action);
      const applyTo = (target) => {
        if (status !== "success") {
          target.errorOps += requests;
          return;
        }
        if (tier === "classA") target.classA += requests;
        else if (tier === "classB") target.classB += requests;
        else if (tier === "free") target.freeOps += requests;
        else target.otherOps += requests;
      };

      applyTo(accountOps);
      if (b === bucketName) {
        applyTo(bucketOps);
        if (status === "success") {
          const prev = actionMap.get(action) || { action, tier, requests: 0 };
          prev.requests += requests;
          actionMap.set(action, prev);
        }
      }
    }

    const breakdown = Array.from(actionMap.values())
      .sort((a, b) => b.requests - a.requests)
      .slice(0, 10);

    return {
      configured: true,
      ok: true,
      error: "",
      sampleAt,
      bucket: { ...bucketStorage, ...bucketOps, breakdown },
      account: { bucketCount: Math.max(1, seenBuckets.size), ...accountStorage, ...accountOps },
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === "AbortError";
    return {
      configured: true,
      ok: false,
      error: isAbort ? "请求 Cloudflare Analytics 超时，请稍后重试。" : "读取 Cloudflare Analytics 失败，请稍后重试。",
    };
  } finally {
    clearTimeout(timer);
  }
}

export async function getR2UsageReport(env, { fresh = false, bypassCooldown = false } = {}) {
  const bucketName = String(env.R2_BUCKET_NAME || "wuyan-vault-files").trim();
  const period = currentUtcMonthRange();
  const analyticsConfigured = Boolean(String(env.CF_ANALYTICS_TOKEN || "").trim());
  const cacheKey = `r2:usage:v2:${bucketName}:${period.month}`;

  let cached = null;
  if (env.WUYAN_KV && !bypassCooldown) {
    try {
      const raw = await env.WUYAN_KV.get(cacheKey);
      if (raw) cached = JSON.parse(raw);
    } catch {
      cached = null;
    }
  }

  const configMatches = cached && Boolean(cached.analytics?.configured) === analyticsConfigured;
  const ageMs = cached?.fetchedAt ? Date.now() - Date.parse(cached.fetchedAt) : Infinity;

  if (cached && configMatches && !bypassCooldown) {
    if (!fresh) {
      return { ...cached, cached: true, cooldown: false };
    }
    if (ageMs >= 0 && ageMs < REFRESH_COOLDOWN_MS) {
      return { ...cached, cached: true, cooldown: true };
    }
  }

  const [liveBucket, incomplete, analytics] = await Promise.all([
    scanLiveBucket(env),
    listIncompleteMultipartUploads(env),
    fetchR2Analytics(env, bucketName, period),
  ]);

  const previewItems = incomplete.ok ? incomplete.items.slice(0, 20) : [];
  const partSummaries = incomplete.ok && previewItems.length > 0
    ? await Promise.all(previewItems.slice(0, 10).map((item) => fetchUploadPartsSummary(env, item)))
    : [];

  const live = {
    ...liveBucket,
    incompleteUploads: {
      supported: incomplete.supported,
      ok: incomplete.ok,
      count: incomplete.count,
      truncated: incomplete.truncated,
      items: previewItems.map((item, idx) => {
        const parts = partSummaries[idx];
        return {
          key: item.key,
          initiated: item.initiated,
          partCount: parts ? parts.partCount : null,
          uploadedBytes: parts ? parts.uploadedBytes : null,
          partsTruncated: parts ? parts.truncated : false,
        };
      }),
      error: incomplete.error,
    },
  };

  const report = {
    fetchedAt: new Date().toISOString(),
    cached: false,
    cooldown: false,
    cacheTtlSec: CACHE_TTL_SEC,
    bucketName,
    period: {
      month: period.month,
      start: period.start,
      resetAt: period.resetAt,
    },
    limits: R2_FREE_LIMITS,
    live,
    analytics,
  };

  if (env.WUYAN_KV && (!analytics.configured || analytics.ok)) {
    try {
      await env.WUYAN_KV.put(cacheKey, JSON.stringify(report), { expirationTtl: CACHE_TTL_SEC });
    } catch {
      // Cache write failure is non-fatal
    }
  }

  return report;
}

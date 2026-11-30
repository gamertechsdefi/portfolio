import { createHash, createHmac } from "node:crypto";

export type Chant = {
  key: string;
  title: string;
  url: string;
  size?: number;
};

const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;
const REVALIDATE_SECONDS = 3600;

/**
 * Loads the chant list from the R2 bucket.
 *
 * The public bucket URL (R2_URL) can serve objects but cannot list them, so the list
 * comes from one of two sources:
 *  1. The S3-compatible API, when R2_ACCOUNT_ID and R2_BUCKET are set along
 *     with either R2_API_KEY (an R2 API token) or R2_ACCESS_KEY_ID +
 *     R2_SECRET_ACCESS_KEY. A read-only token scoped to the bucket is enough.
 *  2. Otherwise, a `chants.json` manifest at the bucket root containing
 *     either an array of object keys or `{ key, title? }` objects.
 *
 * Files are always streamed to the browser from the public R2_URL.
 */
export async function getChants(): Promise<Chant[]> {
  const publicUrl = process.env.R2_URL?.replace(/\/+$/, "");
  if (!publicUrl) return [];

  const prefix = process.env.R2_PREFIX ?? "";

  try {
    const entries = hasS3Credentials()
      ? await listViaS3(prefix)
      : await listViaManifest(publicUrl);

    // Shortest key first so "Song.mp3" wins over its "Song (1).mp3" copy.
    const audio = entries
      .filter((e) => AUDIO_EXT.test(e.key))
      .sort((a, b) => a.key.length - b.key.length);

    const seen = new Set<string>();
    const chants: Chant[] = [];
    for (const e of audio) {
      const title = e.title ?? titleFromKey(e.key);
      const id = title.toLowerCase();
      if (seen.has(id)) continue;
      seen.add(id);
      chants.push({
        key: e.key,
        title,
        size: e.size,
        url: `${publicUrl}/${e.key.split("/").map(encodeURIComponent).join("/")}`,
      });
    }

    return chants.sort((a, b) =>
      a.title.localeCompare(b.title, undefined, { numeric: true }),
    );
  } catch (err) {
    console.error("[chants] failed to load list from R2:", err);
    return [];
  }
}

type Entry = { key: string; title?: string; size?: number };

const SMALL_WORDS = new Set([
  "a",
  "an",
  "and",
  "as",
  "at",
  "by",
  "for",
  "if",
  "in",
  "of",
  "on",
  "or",
  "the",
  "to",
  "ft",
]);

function titleFromKey(key: string) {
  const name = (key.split("/").pop() ?? key)
    .replace(AUDIO_EXT, "")
    .replace(/\s*\(\d+\)$/, "") // browser duplicate suffix: "Song (1)"
    .replace(/_+/g, " ")
    .replace(/\s+-\s*|\s*-\s+/g, " — ") // spaced hyphens are separators
    .replace(/\s+/g, " ")
    .replace(/\(\s+/g, "(")
    .replace(/\s+\)/g, ")")
    .trim();

  // Only re-case shouty (mostly upper-case) names; leave the rest as uploaded.
  const upper = name.replace(/[^A-Z]/g, "").length;
  const letters = name.replace(/[^A-Za-z]/g, "").length;
  return letters && upper / letters > 0.8 ? toTitleCase(name) : name;
}

function toTitleCase(s: string) {
  let first = true;
  return s.replace(/[A-Za-z0-9'’.]+/g, (word) => {
    const lower = word.toLowerCase();
    const isFirst = first;
    first = false;
    if (/^[IVX]+$/.test(word) && word.length > 1) return word; // II, IV
    if (!isFirst && SMALL_WORDS.has(lower))
      return lower === "ft" ? "ft." : lower;
    return lower.charAt(0).toUpperCase() + lower.slice(1);
  });
}

/* ---------------------------------- manifest --------------------------------- */

async function listViaManifest(publicUrl: string): Promise<Entry[]> {
  const res = await fetch(`${publicUrl}/chants.json`, {
    next: { revalidate: REVALIDATE_SECONDS },
  });
  if (!res.ok) {
    throw new Error(
      `No chants.json manifest in bucket (HTTP ${res.status}) and no R2 S3 credentials configured.`,
    );
  }
  const data: unknown = await res.json();
  if (!Array.isArray(data)) throw new Error("chants.json must be an array");
  return data.flatMap((item): Entry[] => {
    if (typeof item === "string") return [{ key: item }];
    if (item && typeof item === "object" && typeof item.key === "string") {
      return [
        {
          key: item.key,
          title: typeof item.title === "string" ? item.title : undefined,
        },
      ];
    }
    return [];
  });
}

/* ------------------------------ S3 ListObjectsV2 ----------------------------- */

function hasS3Credentials() {
  const e = process.env;
  return Boolean(
    e.R2_ACCOUNT_ID &&
      e.R2_BUCKET &&
      ((e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY) || e.R2_API_KEY),
  );
}

type S3Creds = { accessKeyId: string; secretAccessKey: string };
let cachedCreds: Promise<S3Creds> | undefined;

/**
 * Explicit S3 keys win. Otherwise derive them from a Cloudflare R2 API token
 * (R2_API_KEY): the Access Key ID is the token's id and the Secret Access Key
 * is the SHA-256 of the token value.
 */
function getCreds(): Promise<S3Creds> {
  const e = process.env;
  if (e.R2_ACCESS_KEY_ID && e.R2_SECRET_ACCESS_KEY) {
    return Promise.resolve({
      accessKeyId: e.R2_ACCESS_KEY_ID,
      secretAccessKey: e.R2_SECRET_ACCESS_KEY,
    });
  }
  cachedCreds ??= (async () => {
    const token = e.R2_API_KEY as string;
    const accessKeyId = e.R2_ACCESS_KEY_ID || (await tokenId(token));
    return { accessKeyId, secretAccessKey: sha256(token) };
  })().catch((err) => {
    cachedCreds = undefined;
    throw err;
  });
  return cachedCreds;
}

async function tokenId(token: string) {
  // Account-owned tokens verify under /accounts/:id, user tokens under /user.
  const urls = [
    `https://api.cloudflare.com/client/v4/accounts/${process.env.R2_ACCOUNT_ID}/tokens/verify`,
    "https://api.cloudflare.com/client/v4/user/tokens/verify",
  ];
  for (const url of urls) {
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    const body = (await res.json().catch(() => null)) as {
      result?: { id?: string };
    } | null;
    if (res.ok && body?.result?.id) return body.result.id;
  }
  throw new Error(
    "Could not resolve the R2 API token id (is R2_API_KEY valid?)",
  );
}

async function listViaS3(prefix: string): Promise<Entry[]> {
  const entries: Entry[] = [];
  let token: string | undefined;

  do {
    const params: Record<string, string> = { "list-type": "2" };
    if (prefix) params.prefix = prefix;
    if (token) params["continuation-token"] = token;

    const xml = await signedGet(params);
    for (const block of xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)) {
      const key = tag(block[1], "Key");
      if (!key) continue;
      const size = Number(tag(block[1], "Size"));
      entries.push({ key, size: Number.isFinite(size) ? size : undefined });
    }
    token =
      tag(xml, "IsTruncated") === "true"
        ? tag(xml, "NextContinuationToken")
        : undefined;
  } while (token);

  return entries;
}

function tag(xml: string, name: string) {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? decodeXml(m[1]) : undefined;
}

function decodeXml(s: string) {
  return s
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&amp;/g, "&");
}

const rfc3986 = (s: string) =>
  encodeURIComponent(s).replace(
    /[!'()*]/g,
    (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`,
  );

const sha256 = (s: string) => createHash("sha256").update(s).digest("hex");
const hmac = (key: string | Buffer, s: string) =>
  createHmac("sha256", key).update(s).digest();

/** Minimal AWS SigV4-signed GET against the R2 S3 endpoint. */
async function signedGet(params: Record<string, string>) {
  const { R2_ACCOUNT_ID: accountId, R2_BUCKET: bucket } = process.env as Record<
    string,
    string
  >;
  const { accessKeyId: accessKey, secretAccessKey: secretKey } =
    await getCreds();

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const path = `/${rfc3986(bucket)}`;
  const region = "auto";
  const service = "s3";

  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256("");

  const query = Object.keys(params)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(params[k])}`)
    .join("&");

  const signedHeaders = "host;x-amz-content-sha256;x-amz-date";
  const canonicalRequest = [
    "GET",
    path,
    query,
    `host:${host}\nx-amz-content-sha256:${payloadHash}\nx-amz-date:${amzDate}\n`,
    signedHeaders,
    payloadHash,
  ].join("\n");

  const scope = `${dateStamp}/${region}/${service}/aws4_request`;
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join("\n");

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kSigning = hmac(hmac(hmac(kDate, region), service), "aws4_request");
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  const res = await fetch(`https://${host}${path}?${query}`, {
    headers: {
      "x-amz-content-sha256": payloadHash,
      "x-amz-date": amzDate,
      Authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    },
    // Signed headers change every call, so the fetch cache can't dedupe this;
    // the page's `revalidate` export is what keeps it to ~1 call per hour.
    next: { revalidate: REVALIDATE_SECONDS },
  });

  if (!res.ok) {
    throw new Error(
      `R2 ListObjectsV2 failed: HTTP ${res.status} ${await res.text()}`,
    );
  }
  return res.text();
}

/* --------------------------------- downloads --------------------------------- */

/** True if `key` is something the download route is allowed to hand out. */
export function isDownloadableKey(key: string) {
  const prefix = process.env.R2_PREFIX ?? "";
  return (
    AUDIO_EXT.test(key) &&
    key.startsWith(prefix) &&
    !key.startsWith("/") &&
    !key.split("/").includes("..")
  );
}

/** Friendly file name for the saved file, e.g. "Ah Ah Eh Chant Instrumental.mp3". */
export function downloadName(key: string) {
  const ext = key.match(AUDIO_EXT)?.[0] ?? "";
  const base = titleFromKey(key)
    .replace(/ — /g, " - ")
    .replace(/[\\/:*?"<>|]+/g, "") // characters not allowed in file names
    .slice(0, 180)
    .trim();
  return `${base || "chant"}${ext}`;
}

/**
 * URL the browser should be sent to so the file is *saved* rather than played.
 * With S3 credentials this is a short-lived presigned R2 URL that sets
 * Content-Disposition: attachment, so the bytes go straight from R2 to the
 * visitor and never through this server.
 */
export async function getDownloadUrl(key: string, expiresIn = 3600) {
  const publicUrl = process.env.R2_URL?.replace(/\/+$/, "");
  const encodedPath = key.split("/").map(rfc3986).join("/");

  if (!hasS3Credentials()) {
    // No way to force a download header; fall back to the plain file.
    return publicUrl ? `${publicUrl}/${encodedPath}` : null;
  }

  const { R2_ACCOUNT_ID: accountId, R2_BUCKET: bucket } = process.env as Record<
    string,
    string
  >;
  const { accessKeyId, secretAccessKey } = await getCreds();

  const host = `${accountId}.r2.cloudflarestorage.com`;
  const path = `/${rfc3986(bucket)}/${encodedPath}`;
  const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, "");
  const dateStamp = amzDate.slice(0, 8);
  const scope = `${dateStamp}/auto/s3/aws4_request`;

  const name = downloadName(key);
  const asciiName = name.replace(/[^\x20-\x7e]/g, "_").replace(/"/g, "'");
  const params: Record<string, string> = {
    "X-Amz-Algorithm": "AWS4-HMAC-SHA256",
    "X-Amz-Credential": `${accessKeyId}/${scope}`,
    "X-Amz-Date": amzDate,
    "X-Amz-Expires": String(expiresIn),
    "X-Amz-SignedHeaders": "host",
    "response-content-disposition": `attachment; filename="${asciiName}"; filename*=UTF-8''${rfc3986(name)}`,
  };

  const query = Object.keys(params)
    .sort()
    .map((k) => `${rfc3986(k)}=${rfc3986(params[k])}`)
    .join("&");

  const canonicalRequest = [
    "GET",
    path,
    query,
    `host:${host}\n`,
    "host",
    "UNSIGNED-PAYLOAD",
  ].join("\n");
  const stringToSign = [
    "AWS4-HMAC-SHA256",
    amzDate,
    scope,
    sha256(canonicalRequest),
  ].join("\n");

  const kSigning = hmac(
    hmac(hmac(hmac(`AWS4${secretAccessKey}`, dateStamp), "auto"), "s3"),
    "aws4_request",
  );
  const signature = createHmac("sha256", kSigning)
    .update(stringToSign)
    .digest("hex");

  return `https://${host}${path}?${query}&X-Amz-Signature=${signature}`;
}

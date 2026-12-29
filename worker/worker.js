const CORS_HEADERS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, HEAD, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Range",
  "Access-Control-Expose-Headers": "Content-Length, Content-Range, Accept-Ranges"
};

const MIME_TYPES = {
  pdf: "application/pdf",
  svg: "image/svg+xml",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  webp: "image/webp",
  gif: "image/gif",
  bmp: "image/bmp",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mkv: "video/x-matroska",
  ppt: "application/vnd.ms-powerpoint",
  pptx: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  md: "text/markdown; charset=utf-8",
  markdown: "text/markdown; charset=utf-8",
  txt: "text/plain; charset=utf-8",
  json: "application/json; charset=utf-8"
};

const IGNORED_FILES = new Set([".DS_Store", "Thumbs.db", "desktop.ini"]);

function getExt(name) {
  const idx = name.lastIndexOf(".");
  return idx >= 0 ? name.slice(idx + 1).toLowerCase() : "";
}

function getFileType(name) {
  const ext = getExt(name);
  if (ext === "pdf") return "pdf";
  if (ext === "pptx" || ext === "ppt") return "pptx";
  if (ext === "svg") return "svg";
  if (["png", "jpg", "jpeg", "webp", "gif", "bmp", "avif"].includes(ext)) return "image";
  if (["mp4", "webm", "mov", "mkv"].includes(ext)) return "video";
  if (ext === "md" || ext === "markdown") return "md";
  return "other";
}

function getContentType(key, object) {
  const ext = getExt(key);
  if (MIME_TYPES[ext]) return MIME_TYPES[ext];
  if (object?.httpMetadata?.contentType) return object.httpMetadata.contentType;
  return "application/octet-stream";
}

function isSafeKey(key) {
  if (!key || typeof key !== "string") return false;
  if (key.includes("\0") || key.includes("\\")) return false;
  if (key.startsWith("/")) return false;
  if (!key.startsWith("content/") && !key.startsWith("contacts/")) return false;
  const segments = key.split("/");
  if (segments.some(seg => seg === "" || seg === "." || seg === "..")) return false;
  return true;
}

function jsonResponse(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff"
    }
  });
}

async function listAllObjects(bucket, prefix) {
  const objects = [];
  let cursor;
  do {
    const listed = await bucket.list({ prefix, cursor });
    objects.push(...listed.objects);
    cursor = listed.truncated ? listed.cursor : undefined;
  } while (cursor);
  return objects;
}

function ensureFolder(root, segments) {
  let current = root;
  for (const segment of segments) {
    let next = current.children.find(child => child.type === "folder" && child.name === segment);
    if (!next) {
      next = { name: segment, type: "folder", readme: null, children: [] };
      current.children.push(next);
    }
    current = next;
  }
  return current;
}

async function handleTree(bucket) {
  const [contentObjects, contactObjects] = await Promise.all([
    listAllObjects(bucket, "content/"),
    listAllObjects(bucket, "contacts/")
  ]);

  const tree = { name: "content", type: "folder", readme: null, children: [] };
  const readmeTasks = [];

  for (const obj of contentObjects) {
    if (obj.key.endsWith("/")) continue;
    const relative = obj.key.slice("content/".length);
    if (!relative) continue;
    const parts = relative.split("/").filter(Boolean);
    if (parts.length === 0) continue;
    const fileName = parts.pop();
    if (IGNORED_FILES.has(fileName)) continue;

    const parent = ensureFolder(tree, parts);

    if (fileName.toLowerCase() === "readme.md") {
      readmeTasks.push(
        bucket.get(obj.key).then(async res => {
          if (res) {
            parent.readme = await res.text();
          }
        })
      );
      continue;
    }

    parent.children.push({
      name: fileName,
      type: "file",
      key: obj.key,
      fileType: getFileType(fileName),
      size: obj.size,
      uploaded: obj.uploaded ? obj.uploaded.toISOString() : null,
      url: `/api/file?key=${encodeURIComponent(obj.key)}`
    });
  }

  const contacts = [];
  const contactTasks = contactObjects
    .filter(obj => !obj.key.endsWith("/") && obj.key.toLowerCase().endsWith(".json"))
    .map(async obj => {
      const fileName = obj.key.slice("contacts/".length);
      if (!fileName || fileName.includes("/") || IGNORED_FILES.has(fileName)) return;
      const res = await bucket.get(obj.key);
      if (!res) return;
      try {
        const parsed = await res.json();
        if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
          contacts.push({ ...parsed, file: fileName });
        }
      } catch {
      }
    });

  await Promise.all([...readmeTasks, ...contactTasks]);
  contacts.sort((a, b) => String(a.file || "").localeCompare(String(b.file || "")));

  return jsonResponse({ tree, contacts });
}

async function handleFile(request, bucket, url) {
  const key = url.searchParams.get("key");
  if (!isSafeKey(key)) {
    return jsonResponse({ error: "Invalid file key" }, 400);
  }

  if (request.method === "HEAD") {
    const head = await bucket.head(key);
    if (!head) return jsonResponse({ error: "File not found" }, 404);
    const headers = new Headers(CORS_HEADERS);
    headers.set("Content-Type", getContentType(key, head));
    headers.set("Content-Length", String(head.size));
    headers.set("Accept-Ranges", "bytes");
    headers.set("X-Content-Type-Options", "nosniff");
    if (head.httpEtag) headers.set("ETag", head.httpEtag);
    return new Response(null, { status: 200, headers });
  }

  const rangeHeader = request.headers.get("Range");
  const object = await bucket.get(key, rangeHeader ? { range: request.headers } : undefined);
  if (!object) {
    return jsonResponse({ error: "File not found" }, 404);
  }

  const headers = new Headers(CORS_HEADERS);
  headers.set("Content-Type", getContentType(key, object));
  headers.set("Accept-Ranges", "bytes");
  headers.set("Cache-Control", "public, max-age=3600");
  headers.set("X-Content-Type-Options", "nosniff");
  if (object.httpEtag) headers.set("ETag", object.httpEtag);

  let status = 200;
  if (rangeHeader && object.range) {
    const offset = object.range.offset ?? 0;
    const length = object.range.length ?? object.size - offset;
    const end = Math.max(offset, offset + length - 1);
    headers.set("Content-Range", `bytes ${offset}-${end}/${object.size}`);
    headers.set("Content-Length", String(length));
    status = 206;
  } else {
    headers.set("Content-Length", String(object.size));
  }

  return new Response(object.body, { status, headers });
}

export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return jsonResponse({ error: "Method not allowed" }, 405);
    }

    if (!env.ATLANTIS_BUCKET) {
      return jsonResponse({ error: "R2 bucket binding missing" }, 500);
    }

    const url = new URL(request.url);

    try {
      if (url.pathname === "/api/tree") {
        return await handleTree(env.ATLANTIS_BUCKET);
      }

      if (url.pathname === "/api/file") {
        return await handleFile(request, env.ATLANTIS_BUCKET, url);
      }

      return jsonResponse({ error: "Not found" }, 404);
    } catch {
      return jsonResponse({ error: "Internal server error" }, 500);
    }
  }
};

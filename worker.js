const FIRESTORE =
  "https://firestore.googleapis.com/v1/projects/mdallal-sport/databases/(default)/documents";

const CACHE_SECONDS = 300;

const PRICE_API =
  "https://mdallal-prices.mustafanujoom-453.workers.dev/prices";

const PRODUCT_FIELDS = [
  "name", "description", "category",
  "category_id", "image", "image_url", "images", "image_thumb_url",
  "active", "stock", "sale_unit",
  "pieces_per_unit", "has_colors",
  "colors", "has_sizes", "sizes",
  "show_dozen_colors", "dozen_colors",
  "show_dozen_sizes", "dozen_sizes",
  "offer_active", "offer_percent",
  "offer_featured", "offer_order",
  "offer_end", "created_at"
];

const CATEGORY_FIELDS = [
  "name", "image", "image_url",
  "icon", "parent_id", "active",
  "old_names", "order"
];

// ==========================================
// قراءة بيانات Firebase
// ==========================================

function decode(value) {

  if (!value) return null;

  if ("stringValue" in value)
    return value.stringValue;

  if ("integerValue" in value)
    return Number(value.integerValue);

  if ("doubleValue" in value)
    return value.doubleValue;

  if ("booleanValue" in value)
    return value.booleanValue;

  if ("timestampValue" in value)
    return value.timestampValue;

  if ("arrayValue" in value)
    return (value.arrayValue.values || []).map(decode);

  if ("mapValue" in value)
    return Object.fromEntries(
      Object.entries(value.mapValue.fields || {})
        .map(([key, val]) => [key, decode(val)])
    );

  return null;
}

async function readCollection(collection, fields) {

  const response = await fetch(
    FIRESTORE + ":runQuery",
    {
      method: "POST",

      headers: {
        "Content-Type": "application/json"
      },

      body: JSON.stringify({
        structuredQuery: {

          from: [
            { collectionId: collection }
          ],

          where: {
            fieldFilter: {
              field: {
                fieldPath: "active"
              },
              op: "EQUAL",
              value: {
                booleanValue: true
              }
            }
          },

          select: {
            fields: fields.map(fieldPath => ({
              fieldPath
            }))
          }
        }
      })
    }
  );

  if (!response.ok) {
    throw new Error("Firestore request failed");
  }

  const result = await response.json();

  if (
    !Array.isArray(result) ||
    result.some(item => item.error)
  ) {
    throw new Error("Invalid Firestore response");
  }

  return result
    .filter(item => item.document)
    .map(item => {

      const doc = item.document;

      const data = {
        id: doc.name.split("/").pop()
      };

      for (const field of fields) {

        if (doc.fields && field in doc.fields) {
          data[field] = decode(doc.fields[field]);
        }

      }

      return data;

    });
}

// ==========================================
// تجهيز الاستجابات
// ==========================================

function json(data, status = 200) {

  return Response.json(data, {

    status,

    headers: {
      "Cache-Control": "no-store, private",
      "X-Content-Type-Options": "nosniff"
    }

  });

}

function output(response, header, value) {

  const r = new Response(
    response.body,
    {
      status: response.status,
      headers: new Headers(response.headers)
    }
  );

  r.headers.set(
    "Cache-Control",
    "no-store, private"
  );

  r.headers.set(header, value);

  return r;

}

// ==========================================
// تحميل الكتالوج العام
// ==========================================

// Only this anonymous, field-allowlisted endpoint is browser-cacheable.
function catalogOutput(response, result) {
  const headers = new Headers(response.headers);
  const cachedAt = Number(headers.get("X-Catalog-Generated"));
  const remaining = cachedAt > 0
    ? Math.max(0, CACHE_SECONDS - Math.ceil((Date.now() - cachedAt) / 1000))
    : 0;
  headers.delete("X-Catalog-Generated");
  headers.delete("Age"); // Remaining freshness already accounts for the cached snapshot age.
  headers.set("Cache-Control", `public, max-age=${Math.min(60, remaining)}, must-revalidate`);
  headers.set("X-Catalog-Cache", result);
  return new Response(response.body, {status: response.status, headers});
}

async function catalog(request, ctx) {

  const cache = caches.default;

  const url = new URL(request.url);

  url.pathname = "/api/__catalog-cache/gallery-v1";
  url.search = ""; // The synthetic cache key is independent of client query strings.
  url.hash = "";

  const key = new Request(url.toString());

  let cached = null;

  try {

    cached = await cache.match(key);

  } catch {

    console.warn("Catalog cache read failed");

  }

  if (cached) {

    return catalogOutput(cached, "HIT");

  }

  try {

    const [products, categories] =
      await Promise.all([

        readCollection(
          "products",
          PRODUCT_FIELDS
        ),

        readCollection(
          "categories",
          CATEGORY_FIELDS
        )

      ]);

    const generated = Date.now();
    const response = Response.json(
      {
        success: true,
        products,
        categories,
        updated_at: new Date(generated).toISOString()
      },
      {
        headers: {
          "Cache-Control":
            `public, max-age=${CACHE_SECONDS}`,
          "X-Catalog-Generated": String(generated),

          "X-Content-Type-Options": "nosniff"
        }
      }
    );

    try {

      ctx.waitUntil(
        cache.put(key, response.clone())
          .catch(() => {
            console.warn("Catalog cache write failed");
          })
      );

    } catch {

      console.warn("Catalog cache unavailable");

    }

    return catalogOutput(response, "MISS");

  } catch {

    return json(
      {
        success: false,
        error: "Catalog temporarily unavailable"
      },
      503
    );

  }

}

// ==========================================
// توقيع جلسات التجار
// ==========================================

const encoder = new TextEncoder();

async function signature(secret, message) {

  const key = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    {
      name: "HMAC",
      hash: "SHA-256"
    },
    false,
    ["sign"]
  );

  const bytes = new Uint8Array(
    await crypto.subtle.sign(
      "HMAC",
      key,
      encoder.encode(message)
    )
  );

  return Array.from(
    bytes,
    b => b.toString(16).padStart(2, "0")
  ).join("");

}

function equal(a, b) {

  if (a.length !== b.length) {
    return false;
  }

  let diff = 0;

  for (let i = 0; i < a.length; i++) {

    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);

  }

  return diff === 0;

}

// ==========================================
// التحقق من جلسة التاجر
// ==========================================

async function authorized(request, secret) {

  const token =
    (request.headers.get("Cookie") || "")
      .split(";")
      .map(s => s.trim())
      .find(s =>
        s.startsWith("__Secure-mdallal-trader=")
      )
      ?.split("=")[1] || "";

  const match =
    /^(\d{10})\.([a-f0-9]{64})$/.exec(token);

  if (
    !match ||
    Number(match[1]) <= Math.floor(Date.now() / 1000)
  ) {

    return false;

  }

  return equal(
    match[2],
    await signature(
      secret,
      "trader-session-v1:" + match[1]
    )
  );

}

// ==========================================
// فتح رابط التجار
// ==========================================

async function traderPage(request, env) {

  if (!env.PRICE_ACCESS_KEY) {

    return json(
      {
        error: "Trader service unavailable"
      },
      503
    );

  }

  const url = new URL(request.url);

  url.pathname = "/";
  url.search = "";

  const asset = await env.ASSETS.fetch(
    new Request(
      url.toString(),
      {
        method: "GET"
      }
    )
  );

  if (!asset.ok) {

    return asset;

  }

  const expires =
    Math.floor(Date.now() / 1000) + 86400;

  const token =
    expires + "." +
    await signature(
      env.PRICE_ACCESS_KEY,
      "trader-session-v1:" + expires
    );

  const response = new Response(
    asset.body,
    {
      status: asset.status,
      headers: new Headers(asset.headers)
    }
  );

  response.headers.set(
    "Cache-Control",
    "private, no-store"
  );

  response.headers.set(
    "X-Robots-Tag",
    "noindex, nofollow"
  );

  response.headers.set(
    "Referrer-Policy",
    "no-referrer"
  );

  response.headers.append(
    "Set-Cookie",
    `__Secure-mdallal-trader=${token}; Path=/api/prices; Max-Age=86400; Secure; HttpOnly; SameSite=Strict`
  );

  return response;

}

// ==========================================
// تسجيل الأخطاء بطريقة آمنة
// ==========================================

function diagnostic(stage, error) {

  const allowedNames = [
    "TypeError",
    "SyntaxError",
    "Error",
    "AbortError",
    "RangeError",
    "NetworkError",
    "SecurityError",
    "InvalidStateError"
  ];

  const type = allowedNames.includes(error?.name)
    ? error.name
    : "UnknownError";

  const message = String(error?.message || "");

  let reason = "unclassified";

  if (/invalid.*header|header.*invalid/i.test(message)) {

    reason = "invalid-request-header";

  } else if (/fetch is not a function/i.test(message)) {

    reason = "binding-fetch-not-function";

  } else if (/invalid.*url|failed to parse url/i.test(message)) {

    reason = "invalid-request-url";

  } else if (/redirect/i.test(message)) {

    reason = "unexpected-redirect";

  } else if (/network|connection|connect/i.test(message)) {

    reason = "network-or-connection-error";

  } else if (/service|binding/i.test(message)) {

    reason = "service-binding-error";

  } else if (/body|stream/i.test(message)) {

    reason = "request-body-or-stream-error";

  } else if (/illegal invocation/i.test(message)) {

    reason = "illegal-invocation";

  } else if (/internal error/i.test(message)) {

    reason = "worker-internal-error";

  }

  console.error(
    "Price diagnostic: stage=" +
    stage +
    " type=" +
    type +
    " reason=" +
    reason
  );

}

// ==========================================
// تحميل أسعار التجار
// ==========================================

async function prices(request, env, ctx) {

  const secret = env.PRICE_ACCESS_KEY;

  if (!secret) {

    console.error("PRICE_ACCESS_KEY missing");

    return json(
      { authorized: false },
      503
    );

  }

  if (!await authorized(request, secret)) {

    return json(
      { authorized: false },
      401
    );

  }

  const origin = request.headers.get("Origin");

  if (
    origin &&
    origin !== new URL(request.url).origin
  ) {

    return json(
      { authorized: false },
      403
    );

  }

  let stage = "cache-key";

  try {

    // ======================================
    // إنشاء مفتاح التخزين المؤقت
    // ======================================

    const url = new URL(request.url);

    url.pathname = "/api/_internal-price-cache";

    url.search =
      "v=" +
      await signature(
        secret,
        "price-cache-v1"
      );

    url.hash = "";

    const key = new Request(
      url.toString(),
      {
        method: "GET"
      }
    );

    const cache = caches.default;

    // ======================================
    // قراءة الأسعار المخزنة مؤقتاً
    // ======================================

    stage = "cache-match";

    let cached = null;

    try {

      cached = await cache.match(key);

    } catch (error) {

      diagnostic("cache-match", error);

    }

    if (cached) {

      return output(
        cached,
        "X-Price-Cache",
        "HIT"
      );

    }

    // ======================================
    // التحقق من الربط الداخلي
    // ======================================

    stage = "binding-check";

    if (
      !env.PRICE_SERVICE ||
      typeof env.PRICE_SERVICE.fetch !== "function"
    ) {

      console.error(
        "Price diagnostic: invalid PRICE_SERVICE binding"
      );

      return json(
        {
          authorized: false,
          error: "Price service unavailable"
        },
        503
      );

    }

    // ======================================
    // تجهيز الطلب بشكل مستقل
    // ======================================

    stage = "request-headers";

    const headers = new Headers();

    headers.set(
      "Authorization",
      "Bearer " + secret
    );

    headers.set(
      "Content-Type",
      "application/json"
    );

    headers.set(
      "Accept",
      "application/json"
    );

    stage = "request-options";

    const options = {

      method: "POST",

      headers,

      body: "{}",

      redirect: "manual"

    };

    // ======================================
    // الاتصال الداخلي بخدمة الأسعار
    // ======================================

    stage = "service-fetch";

    const upstream =
      await env.PRICE_SERVICE.fetch(
        PRICE_API,
        options
      );

    // ======================================
    // التحقق من استجابة خدمة الأسعار
    // ======================================

    stage = "service-status";

    console.log(
      "Price upstream HTTP status: " +
      upstream.status
    );

    if (!upstream.ok) {

      console.error(
        "Price upstream failed: HTTP " +
        upstream.status
      );

      return json(
        {
          authorized: false,
          error: "Price service unavailable"
        },
        503
      );

    }

    // ======================================
    // قراءة الأسعار
    // ======================================

    stage = "response-json";

    const data = await upstream.json();

    if (
      !data ||
      data.authorized !== true ||
      !data.prices ||
      typeof data.prices !== "object" ||
      Array.isArray(data.prices)
    ) {

      console.error(
        "Price diagnostic: invalid-response-shape"
      );

      return json(
        {
          authorized: false,
          error: "Invalid price response"
        },
        503
      );

    }

    // ======================================
    // تجهيز استجابة الأسعار
    // ======================================

    stage = "response-create";

    const response = Response.json(
      {
        authorized: true,
        prices: data.prices
      },
      {
        headers: {
          "Cache-Control":
            `public, max-age=${CACHE_SECONDS}`,

          "X-Content-Type-Options": "nosniff"
        }
      }
    );

    // ======================================
    // التخزين المؤقت لمدة خمس دقائق
    // ======================================

    stage = "cache-put";

    try {

      ctx.waitUntil(
        cache.put(key, response.clone())
          .catch(error => {

            diagnostic("cache-put", error);

          })
      );

    } catch (error) {

      diagnostic("cache-put", error);

    }

    // ======================================
    // إرسال الأسعار إلى التاجر
    // ======================================

    stage = "response-output";

    console.log("Price service request successful");

    return output(
      response,
      "X-Price-Cache",
      "MISS"
    );

  } catch (error) {

    diagnostic(stage, error);

    return json(
      {
        authorized: false,
        error: "Price service unavailable"
      },
      503
    );

  }

}

// ==========================================
// إدارة روابط الموقع
// ==========================================

export default {

  async fetch(request, env, ctx) {

    const url = new URL(request.url);

    // فحص إصدار Worker

    if (
      url.pathname === "/api/health" &&
      request.method === "GET"
    ) {

      return json({
        status: "ok",
        service: "mdallal-sport",
        version: "1.2.3"
      });

    }

    // الكتالوج العام

    if (
      url.pathname === "/api/catalog" &&
      request.method === "GET"
    ) {

      return catalog(request, ctx);

    }

    // رابط التجار

    if (
      url.pathname === "/wh0" &&
      request.method === "GET"
    ) {

      return traderPage(request, env);

    }

    // تصحيح مسار رابط التجار

    if (
      url.pathname === "/wh0/" &&
      request.method === "GET"
    ) {

      return new Response(null, {
        status: 302,
        headers: {
          Location: "/wh0",
          "Cache-Control": "no-store"
        }
      });

    }

    // خدمة الأسعار

    if (
      url.pathname === "/api/prices" &&
      request.method === "POST"
    ) {

      return prices(request, env, ctx);

    }

    // منع الوصول إلى المسارات الداخلية

    if (
      url.pathname.startsWith("/api/") ||
      url.pathname.startsWith("/wh0/")
    ) {

      return json(
        { error: "Not found" },
        404
      );

    }

    // عرض ملفات الموقع

    return env.ASSETS.fetch(request);

  }

};

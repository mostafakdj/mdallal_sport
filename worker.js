const FIRESTORE =
  "https://firestore.googleapis.com/v1/projects/mdallal-sport/databases/(default)/documents";

const CACHE_SECONDS = 300;

const PRODUCT_FIELDS = [
  "name", "description", "category",
  "category_id", "image", "image_url",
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

function decode(value) {
  if (!value) return null;

  if ("stringValue" in value)
    return value.stringValue;

  if ("integerValue" in value)
    return Number(value.integerValue);

  if ("doubleValue" in value)
    return Number(value.doubleValue);

  if ("booleanValue" in value)
    return value.booleanValue;

  if ("timestampValue" in value)
    return value.timestampValue;

  if ("arrayValue" in value)
    return (value.arrayValue.values || [])
      .map(decode);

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

  if (!Array.isArray(result)) {
    throw new Error("Invalid Firestore response");
  }

  if (result.some(item => item.error)) {
    throw new Error("Firestore query failed");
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

async function catalog(request, ctx) {

  const cache = caches.default;

  const cacheURL = new URL(request.url);

  cacheURL.pathname = "/api/catalog";
  cacheURL.search = "";
  cacheURL.hash = "";

  const cacheKey = new Request(
    cacheURL.toString(),
    { method: "GET" }
  );

  const cached = await cache.match(cacheKey);

  if (cached) {
    const response = new Response(
      cached.body,
      cached
    );

    response.headers.set(
      "X-Catalog-Cache", "HIT"
    );

    response.headers.set(
      "Cache-Control", "no-store"
    );

    return response;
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

    const data = {
      success: true,
      products,
      categories,
      updated_at: new Date().toISOString()
    };

    const response = Response.json(data, {
      headers: {
        "Cache-Control":
          `public, max-age=${CACHE_SECONDS}`,
        "X-Content-Type-Options": "nosniff"
      }
    });

    ctx.waitUntil(
      cache.put(cacheKey, response.clone())
        .catch(() => {})
    );

    const output = new Response(
      response.body,
      response
    );

    output.headers.set(
      "X-Catalog-Cache", "MISS"
    );

    output.headers.set(
      "Cache-Control", "no-store"
    );

    return output;

  } catch {

    return Response.json(
      {
        success: false,
        error: "Catalog temporarily unavailable"
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );

  }
}

export default {

  async fetch(request, env, ctx) {

    const url = new URL(request.url);

    if (
      url.pathname === "/api/health" &&
      request.method === "GET"
    ) {
      return Response.json(
        {
          status: "ok",
          service: "mdallal-sport",
          version: "1.1.0"
        },
        {
          headers: {
            "Cache-Control": "no-store"
          }
        }
      );
    }

    if (
      url.pathname === "/api/catalog" &&
      request.method === "GET"
    ) {
      return catalog(request, ctx);
    }

    return env.ASSETS.fetch(request);

  }

};

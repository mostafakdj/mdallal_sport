const CACHE_NAME = "mdallal-sports-auto-v7";

const SCOPE = self.registration.scope;

// ==========================================
// تثبيت الإصدار الجديد
// ==========================================

self.addEventListener("install", event => {

  event.waitUntil(self.skipWaiting());

});

// ==========================================
// حذف التخزين المؤقت القديم
// ==========================================

self.addEventListener("activate", event => {

  event.waitUntil((async () => {

    const keys = await caches.keys();

    await Promise.all(

      keys
        .filter(key =>
          key.startsWith("mdallal-sports-") &&
          key !== CACHE_NAME
        )
        .map(key => caches.delete(key))

    );

    await self.clients.claim();

  })());

});

// ==========================================
// تفعيل التحديثات الجديدة
// ==========================================

self.addEventListener("message", event => {

  if (event.data?.type === "SKIP_WAITING") {

    event.waitUntil(self.skipWaiting());

  }

});

// ==========================================
// تحديد الملفات الثابتة
// ==========================================

function isStaticFile(url) {

  return /\.(js|css|png|jpg|jpeg|webp|avif|svg|ico|woff|woff2|json|webmanifest)$/i
    .test(url.pathname);

}

// ==========================================
// حماية البيانات الحساسة
// ==========================================

function isSensitiveRequest(request, url) {

  const path = url.pathname.toLowerCase();

  return (

    path.includes("/api/") ||

    path.endsWith("/api") ||

    path.includes("/wh0") ||

    path.includes("/prices") ||

    path.includes("/admin") ||

    url.searchParams.get("mode") === "private" ||

    url.searchParams.has("key") ||

    request.headers.has("Authorization")

  );

}

// ==========================================
// رسالة انقطاع الإنترنت
// ==========================================

function offlineResponse() {

  return new Response(

    "لا يوجد اتصال بالإنترنت. يرجى إعادة المحاولة.",

    {

      status: 503,

      headers: {

        "Content-Type":
          "text/plain; charset=UTF-8",

        "Cache-Control":
          "no-store"

      }

    }

  );

}

// ==========================================
// إدارة طلبات الموقع
// ==========================================

self.addEventListener("fetch", event => {

  const request = event.request;

  const url = new URL(request.url);

  if (

    url.origin !== self.location.origin ||

    !url.href.startsWith(SCOPE)

  ) {

    return;

  }

  // Immutable media and the public catalog use normal HTTP cache rules.
  if (request.method === "GET" && !url.search && !request.headers.has("Authorization") && (
    url.pathname === "/api/catalog" ||
    /^\/media\/products\/[0-9a-f]{64}\.webp$/.test(url.pathname)
  )) return;

  const isNavigation =
    request.mode === "navigate";

  // ========================================
  // الطلبات الحساسة: الشبكة فقط
  // ========================================

  if (isSensitiveRequest(request, url)) {

    event.respondWith((async () => {

      try {

        return await fetch(request, {

          cache: "no-store"

        });

      } catch {

        if (isNavigation) {

          return offlineResponse();

        }

        return Response.error();

      }

    })());

    return;

  }

  // عدم تخزين طلبات POST وغيرها

  if (request.method !== "GET") {

    return;

  }

  if (!isNavigation && !isStaticFile(url)) {

    return;

  }

  // ========================================
  // إدارة الملفات العامة
  // ========================================

  event.respondWith((async () => {

    const cache =
      await caches.open(CACHE_NAME);

    try {

      // صفحات الموقع: أحدث نسخة من الشبكة
      // الملفات الثابتة: الاستفادة من HTTP Cache

      const response = await fetch(request, {

        cache: isNavigation
          ? "no-store"
          : "default"

      });

      const cacheControl =

        response.headers.get("Cache-Control") || "";

      const contentType =

        response.headers.get("Content-Type") || "";

      const canCache =

        response.ok &&

        !response.redirected &&

        response.type === "basic" &&

        !/\b(no-store|private|no-cache)\b/i
          .test(cacheControl) &&

        (

          isNavigation ||

          !contentType.toLowerCase()
            .includes("text/html")

        );

      if (canCache) {

        try {

          await cache.put(

            request,

            response.clone()

          );

        } catch (error) {

          console.warn(

            "Cache update failed",

            error

          );

        }

      } else {

        await cache.delete(request);

      }

      return response;

    } catch {

      // استخدام آخر نسخة عامة محفوظة
      // عند انقطاع الإنترنت فقط

      const cached =
        await cache.match(request);

      if (cached) {

        return cached;

      }

      if (isNavigation) {

        return offlineResponse();

      }

      return Response.error();

    }

  })());

});

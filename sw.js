const CACHE_NAME = "mdallal-sports-auto-v3";

const SCOPE = self.registration.scope;

// ==========================================
// تثبيت الإصدار الجديد
// ==========================================

self.addEventListener("install", event => {

  event.waitUntil(self.skipWaiting());

});

// ==========================================
// حذف التخزين المؤقت للإصدارات القديمة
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
// تحديد الملفات المسموح بتخزينها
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
// إدارة طلبات الموقع
// ==========================================

self.addEventListener("fetch", event => {

  const request = event.request;

  const url = new URL(request.url);

  if (

    request.method !== "GET" ||

    url.origin !== self.location.origin ||

    !url.href.startsWith(SCOPE)

  ) {

    return;

  }

  // عدم تخزين بيانات المنتجات والأسعار
  // أو لوحة التحكم داخل Service Worker

  if (isSensitiveRequest(request, url)) {

    event.respondWith(

      fetch(request, {

        cache: "no-store"

      })

    );

    return;

  }

  const isNavigation =
    request.mode === "navigate";

  if (!isNavigation && !isStaticFile(url)) {

    return;

  }

  event.respondWith((async () => {

    const cache =
      await caches.open(CACHE_NAME);

    try {

      // الشبكة أولاً للحصول على أحدث نسخة

      const response = await fetch(request, {

        cache: "no-store"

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

          !contentType.includes("text/html")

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

        // إزالة أي نسخة قديمة لم يعد
        // مسموحاً بتخزينها

        await cache.delete(request);

      }

      return response;

    } catch (error) {

      // استخدام آخر نسخة محفوظة
      // عند انقطاع الاتصال فقط

      const cached =
        await cache.match(request);

      if (cached) {

        return cached;

      }

      if (isNavigation) {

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

      return Response.error();

    }

  })());

});

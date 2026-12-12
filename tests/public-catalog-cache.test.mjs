import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker.js";

test("public catalog caches only projected fields and private routes remain uncached", async (t) => {
  const originalFetch = globalThis.fetch;
  const originalNow = Date.now;
  const current = Date.now();
  let now = current;
  let firestoreCalls = 0;
  let outage = false;
  let key;
  const stored = new Map();
  globalThis.caches = {default:{
    async match(request) {
      const hit = stored.get(request.url);
      return hit?.clone();
    },
    async put(request, response) {
      key = request.url;
      stored.set(key, response);
    }
  }};
  Date.now = () => now;
  globalThis.fetch = async (url, init) => {
    assert.equal(new URL(url).hostname, "firestore.googleapis.com");
    assert.equal(init.method, "POST");
    firestoreCalls++;
    if (outage) return new Response(null,{status: 503});
    const kind = JSON.parse(init.body).structuredQuery.from[0].collectionId;
    const fields = kind === "products"
      ? {name:{stringValue:"أداة تدريب"},stock:{integerValue:"8"},image:{stringValue:"https://img.test/cover.webp"},
         images:{arrayValue:{values:[{stringValue:"https://img.test/cover.webp"},{stringValue:"https://img.test/second.webp"}]}},
         price:{integerValue:"4000"}}
      : {name:{stringValue:"تدريب"},image_url:{stringValue:"https://img.test/category.webp"}};
    return Response.json([{document:{name:"tests/"+kind,fields}}]);
  };
  t.after(()=>{globalThis.fetch=originalFetch;Date.now=originalNow;delete globalThis.caches;});
  const env = {PRICE_ACCESS_KEY:"local-test-only", ASSETS:{async fetch() {
    return new Response("<html>same original storefront</html>");
  }}};
  const tasks = [];
  const ctx = {waitUntil: p => tasks.push(p)};
  const origin = "https://store.test";
  const request = (path,init) => worker.fetch(new Request(origin+path,init),env,ctx);
  const a = await request("/api/catalog?from=A");
  await Promise.all(tasks);
  assert.equal(key,origin+"/api/__catalog-cache/gallery-v1");
  assert.equal(a.headers.get("x-catalog-cache"),"MISS");
  assert.match(a.headers.get("cache-control"),/^public, max-age=60, must-revalidate$/);
  const data=await a.json();
  assert.equal(data.products[0].images.length,2);
  assert.equal(data.products[0].stock,8);
  assert.ok(!("price" in data.products[0]));
  assert.equal(data.categories[0].image_url,"https://img.test/category.webp");
  now += 295_000;
  const b=await request("/api/catalog?from=B");
  assert.equal(b.headers.get("x-catalog-cache"),"HIT");
  assert.equal(b.headers.get("cache-control"),"public, max-age=5, must-revalidate");
  assert.deepEqual(await b.json(),data);
  assert.equal(firestoreCalls,2);
  const trader=await request("/wh0");
  assert.equal(trader.headers.get("cache-control"),"private, no-store");
  assert.ok(trader.headers.has("set-cookie"));
  const price=await request("/api/prices",{method:"POST"});
  assert.ok([401,403].includes(price.status),String(price.status));
  assert.match(price.headers.get("cache-control"),/no-store/);
  stored.clear();
  outage=true;
  const error=await request("/api/catalog");
  assert.equal(error.status,503);
  assert.match(error.headers.get("cache-control"),/no-store/);
  assert.equal(stored.size,0);
});

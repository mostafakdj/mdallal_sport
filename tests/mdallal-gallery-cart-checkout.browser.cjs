const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const { chromium, devices } = require("playwright");

const simulateSafari = process.env.MDALLAL_NO_WEBP === "1";

const fixture = {
  id:"demo", name:"منتج تجريبي", description:"صور تجريبية",
  category:"ملاكمة", category_id:"boxing", active:true, stock:8, sale_unit:"piece",
  image:"https://media.test/a.webp", image_thumb_url:"https://media.test/ta.webp",
  images:["https://media.test/a.webp","https://media.test/b.webp"],
};
const legacy = {...fixture,id:"legacy",name:"منتج قديم",image:"https://media.test/old.webp",image_thumb_url:"",images:undefined};
const cat = {id:"boxing",name:"ملاكمة",active:true,order:1};
const img = Buffer.from("R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7","base64");
const sdk = `
const fixture = ${JSON.stringify(fixture)};
const category = ${JSON.stringify(cat)};
const prices = {id:'demo', price: 37, currency:'JOD'};
const rows = {products:[fixture],categories:[category],private_prices:[prices]};
export const collection = (_,...segs)=>segs.join('/');
export const doc = (...segs)=>segs.filter(x=>typeof x==='string').join('/');
export const getDoc = async()=>({exists:()=>false});
export const query=(x)=>x; export const where=()=>null; export const orderBy=()=>null;
const snapshot=(key)=>({docs:(rows[key]||[]).map(row=>({id:row.id,data:()=>({...row})}))});
export const onSnapshot=(key,next)=>{queueMicrotask(()=>next(snapshot(key))); return ()=>{};};
export const getDocsFromServer=async key=>snapshot(key); export const getDocs=getDocsFromServer;
export const serverTimestamp=()=> 'stub-timestamp'; export const deleteField=()=>null;
export const setDoc=async()=>{}; export const addDoc=async()=>{}; export const deleteDoc=async()=>{};
export const writeBatch=()=>({set(){},update(){},delete(){},async commit(){window.__writes.push({batch:true});}});
export const updateDoc=async (ref,data)=>{window.__writes.push({ref,data});};
export const signInWithEmailAndPassword=async()=>{}; export const signOut=async()=>{};
export const onAuthStateChanged=(auth,fn)=>{queueMicrotask(()=>fn(auth.currentUser));return ()=>{};};
`;
const root=process.env.MDALLAL_TEST_ROOT || path.resolve(__dirname,"..");
const origin="https://mdallal.app";
async function routeMock(context, options={}) {
  const mock={images:[],upload:0,types:[],orderPayloads:[],unexpected:[],firebaseRequests:0};
  await context.addInitScript(()=>{ window.__writes=[]; });
  await context.route("**/*",async route=>{
    const url=new URL(route.request().url());
    const res=(status, contentType, body)=>route.fulfill({status,contentType,body,headers:{"access-control-allow-origin":"*","access-control-allow-methods":"POST, OPTIONS","access-control-allow-headers":"authorization, content-type"}});
    const js=b=>res(200,"application/javascript",b);
    const json=(status,b)=>res(status,"application/json",JSON.stringify(b));
    if(url.origin===origin) {
      if(url.pathname==="/api/catalog") return options.fallback ? json(503,{}) : json(200,{success:true,products:options.scale ? Array.from({length:1000},(_,i)=> ({...legacy,id:`scale-${i+1}`,name:`منتج رقم ${i+1}`,image:`https://media.test/scale-${i+1}.webp`})) : [fixture, legacy],categories:[cat]});
      if(url.pathname==="/api/prices") return json(401,{});
      if(url.pathname==="/firebase-config.js") {
        const admin=fs.readFileSync(path.join(root,"admin.html"),"utf8").match(/const ADMIN_UID =\s*"([^"]+)"/)[1];
        return js(`export const db={}; export const app={}; export const auth={currentUser:{ uid:${JSON.stringify(admin)}, getIdToken:async()=> "test-only" }};`);
      }
      const name=url.pathname==="/" || url.pathname==="/wh0" ? "index.html" : url.pathname.slice(1);
      const file=path.join(root,name);
      if(fs.existsSync(file) && fs.statSync(file).isFile()) return route.fulfill({path:file});
      return res(404,"text/plain","");
    }
    if(url.hostname==="www.gstatic.com") {mock.firebaseRequests++;return js(sdk);}
    if(url.hostname==="challenges.cloudflare.com") return js("window.turnstile={render(_target, opts){opts.callback('synthetic-checkout-token');return 1},reset(){}};");
    if(url.hostname.startsWith("mdallal-sport-order.")) {
      if(route.request().method()==="OPTIONS") return res(204,"text/plain","");
      const payload=route.request().postDataJSON();
      mock.orderPayloads.push(payload);
      return json(200,{success:true,status:"accepted",order_id:payload.order_id});
    }
    if(url.hostname==="media.test") {mock.images.push(url.pathname); return res(200,"image/gif",img);}
    if(route.request().method()==="OPTIONS") return res(204,"text/plain","");
    if(url.hostname.startsWith("mdallal-upload.")) return json(200,{cloud_name:"test",api_key:"test",timestamp:1,signature:"test",upload_preset:"test"});
    if(url.hostname==="api.cloudinary.com") {
      const n=++mock.upload;
      const data = route.request().postDataBuffer();
      const [mime,ext,magic] = simulateSafari
        ? ["image/jpeg","jpg",Buffer.from([0xff,0xd8,0xff])]
        : ["image/webp","webp",Buffer.from("RIFF")];
      mock.types.push(data.includes(Buffer.concat([Buffer.from('filename="product.'+ext+'"\r\nContent-Type: '+mime+'\r\n\r\n'),magic])));
      return n===2 ? json(500,{error:{message:"test upload failure"}}) : json(200,{secure_url:`https://media.test/new-${n}.webp`});
    }
    mock.unexpected.push(url.pathname);
    return route.abort();
  });
  return mock;
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || "/usr/bin/chromium", args:["--no-sandbox"]});
  try {
    for(const fallback of [false,true]) {
      const ctx=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"block"});
      const mock=await routeMock(ctx,{fallback});
      const page=await ctx.newPage();

    page.setDefaultTimeout(5000);
      const errors=[];page.on("pageerror", e=>errors.push(e.message));
      await page.goto(origin+"/");
      const card=page.locator('[data-product-id="demo"]').first();
      await card.locator("img").waitFor();
      assert.equal(await card.locator("img").getAttribute("src"),fixture.image_thumb_url);
      assert(!mock.images.includes("/a.webp")&&!mock.images.includes("/b.webp"),"grid must load thumbnail, not detail gallery");
      await card.click();
      const detail=page.locator("#detailImage");
      assert.equal(await detail.getAttribute("src"), fixture.images[0]);
      await detail.dispatchEvent("touchstart",{touches:[{identifier:1,clientX:60,clientY:20}]});
      await detail.dispatchEvent("touchend",{changedTouches:[{identifier:1,clientX:120,clientY:20}]});
      assert.equal(await detail.getAttribute("src"),fixture.images[1]);
      await detail.click();
      assert.equal(await page.locator("#viewerImage").getAttribute("src"),fixture.images[1]);
      assert(!errors.some(x=>x.includes("data is not defined")), errors.join(";"));
      await page.locator("#closeViewer").click();
      await page.locator("#detailQuantity").fill("2");
      await page.locator("#detailAdd").click();
      await page.waitForFunction(()=>document.querySelector("#cartCount").textContent.trim()==="2");
      if(await page.locator("#closeProduct").isVisible()) await page.locator("#closeProduct").click();
      await page.locator('.bottom-nav [data-tab="cart"]').click();
      await page.locator("#checkout").waitFor();
      assert.equal(await page.locator("#cartItems .cart-row").count(),1);
      const built=await page.evaluate(()=>buildOrderItems());
      assert.equal(built[0].image_url,fixture.images[0],"cart image is first cover, not selected gallery slide");
      assert.equal(built[0].quantity,2);
      assert.equal(built[0].total_pieces,2);
      assert.equal(built[0].sale_unit,"piece");
      assert.equal("images" in built[0],false);
      assert.equal("price" in built[0],false);
      for(const [id,value] of Object.entries({customerName:"اسم تجريبي",shopName:"متجر تجريبي",customerPhone:"0000000000",customerCity:"مدينة تجريبية",customerAddress:"عنوان تجريبي"}))
        await page.locator("#"+id).fill(value);
      await page.locator("#sendOrder").click();
      await page.locator("#orderSuccess").waitFor();
      assert.equal(mock.orderPayloads.length,1,"exactly one mocked order request");
      assert.deepEqual(mock.orderPayloads[0].items,built);
      assert.equal(mock.orderPayloads[0].totals.total_pieces,2);
      assert.equal(mock.orderPayloads[0].turnstile_token,"synthetic-checkout-token");
      assert.equal(await page.locator("#cartItems .cart-row").count(),0);
      assert(!mock.unexpected.some(x=>x.includes("whatsapp")),"must not open WhatsApp for test");
      console.log("PASS isolated cart and order submit; no WhatsApp contacted");
      console.log(fallback?"PASS mobile Firestore fallback gallery":"PASS mobile Worker gallery, cover thumbnail, selected-photo zoom");
      assert.equal(mock.firebaseRequests > 0, fallback);
      await ctx.close();
    }
    {
      const ctx=await browser.newContext({...devices["iPhone 13"],serviceWorkers:"block"});
      const mock=await routeMock(ctx,{scale:true});
      const page=await ctx.newPage();
      await page.goto(origin+"/");
      await page.waitForFunction(()=>document.querySelectorAll("#products .product").length===1000 || document.querySelectorAll("[data-product-id]").length===1000);
      assert.equal(mock.firebaseRequests,0);
      assert.ok(mock.images.length<200,"original storefront lazy-loads off-screen images");
      const search=page.locator("#search");
      await search.fill("منتج رقم 1000");
      await page.locator('[data-product-id="scale-1000"]').waitFor();
      assert.equal(await page.locator("[data-product-id]").count(),1);
      console.log("PASS original layout: 1,000 searchable products, lazy images, no Firebase SDK on edge success");
      await ctx.close();
    }
    const ctx=await browser.newContext({serviceWorkers:"block"});
    const mock=await routeMock(ctx);
    if (simulateSafari) await ctx.addInitScript(() => {
      const original = HTMLCanvasElement.prototype.toBlob;
      HTMLCanvasElement.prototype.toBlob = function(callback, mime, quality) {
        return original.call(this, callback, mime === "image/webp" ? "image/png" : mime, quality);
      };
      window.createImageBitmap = undefined;
    });
    const page=await ctx.newPage();

    page.setDefaultTimeout(5000);
    await page.goto(origin+"/admin.html");
    await page.locator("#mdProductsFold > summary").click();
    await page.locator("#productList .md-product-fold > summary").first().click();
    await page.locator("#productList").getByRole("button",{name:"تعديل",exact:true}).first().click();
    await page.locator("#productImageFile").setInputFiles([
      {name:"a.gif",mimeType:"image/gif",buffer:img},
      {name:"b.gif",mimeType:"image/gif",buffer:img},
      {name:"c.gif",mimeType:"image/gif",buffer:img},
    ]);
    await page.locator("#uploadImageButton").click();
    await page.getByText("المتبقي: 2",{exact:false}).waitFor();
    assert.equal(mock.upload,2);
    await page.locator("#uploadImageButton").click();
    await page.getByText("تم رفع الصورة بنجاح. اضغط حفظ المنتج.",{exact:true}).waitFor();
    assert.equal(mock.upload,4,"should retry only the two remaining files");
    assert(mock.types.every(Boolean),"uploaded bytes, MIME and filename match the selected codec");
    await page.getByRole("button",{name:"رئيسية",exact:true}).first().click();
    await page.locator("#saveProductPhotos").click();
    await page.getByText("تم حفظ الصور فقط، دون تعديل السعر أو المخزون.",{exact:true}).waitFor();
    const [write]=await page.evaluate(()=>window.__writes);
    assert.deepEqual(Object.keys(write.data).sort(),["image","image_thumb_url","image_url","images","updated_at"]);
    assert.equal(write.ref,"products/demo");
    assert.equal(write.data.image,"https://media.test/b.webp");
    assert.equal(write.data.images.length,5);
    console.log(simulateSafari ? "PASS WebKit-style JPEG fallback, image decode, retry, and photo-only save" : "PASS admin WebP batch, failed upload/retry, cover selection and media-only write");
    await ctx.close();
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});

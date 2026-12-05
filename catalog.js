import { db } from "./firebase-config.js";

import {
  collection,
  query,
  where,
  getDocsFromServer
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// إعدادات تحميل البيانات

const CATALOG_API =
  "https://mdallal.app/api/catalog";

const CATALOG_REFRESH_INTERVAL = 300000;

const PRICE_API =
  "https://mdallal-prices.mustafanujoom-453.workers.dev/prices";

const PRICE_STORAGE_KEY =
  "mdallal_private_access_v1";

const PRICE_REFRESH_INTERVAL = 300000;
let lastPriceAttempt = 0;

let privatePrices = Object.create(null);
let priceAccessKey = "";
let pricesAuthorized = false;
let pricesLoading = false;
let priceGeneration = 0;
let activePriceRequest = null;

let products = [];
let categories = [];

let productsReady = false;
let categoriesReady = false;

let catalogLoading = false;
let lastCatalogLoad = 0;

// ==========================================
// نظام الأسعار المحمية
// ==========================================

function readPriceAccess(){

  const url = new URL(window.location.href);

  const fragment = new URLSearchParams(
    url.hash.slice(1)
  );

  const mode = url.searchParams.get("mode");
  const incomingKey = fragment.get("key");

  if(mode === "public"){
    return "";
  }

  if(incomingKey){

    if(incomingKey.length > 1024){
      return "";
    }

    try{
      localStorage.setItem(
        PRICE_STORAGE_KEY,
        incomingKey
      );
    }catch{
      console.warn(
        "Private access storage unavailable."
      );
    }

    return incomingKey;
  }

  if(mode === "private"){

    try{
      return localStorage.getItem(
        PRICE_STORAGE_KEY
      ) || "";
    }catch{
      return "";
    }

  }

  return "";
}

priceAccessKey = readPriceAccess();

window.mdallalHasPriceAccess = function(){
  return pricesAuthorized === true;
};

function clearPrices(){
  privatePrices = Object.create(null);
  pricesAuthorized = false;
}

async function loadPrivatePrices(){

  if(!priceAccessKey || pricesLoading ||
     Date.now() - lastPriceAttempt < PRICE_REFRESH_INTERVAL){
    return;
  }

  lastPriceAttempt = Date.now();
  pricesLoading = true;

  const generation = ++priceGeneration;

  const controller = new AbortController();

  activePriceRequest = controller;

  const timeout = setTimeout(()=>{
    controller.abort();
  },15000);

  try{

    const response = await fetch(
      PRICE_API,
      {
        method:"POST",

        headers:{
          "Content-Type":"application/json",
          "Authorization":
            "Bearer " + priceAccessKey
        },

        body:JSON.stringify({}),
        cache:"no-store",
        credentials:"omit",
        referrerPolicy:"no-referrer",
        signal:controller.signal
      }
    );

    if(generation !== priceGeneration){
      return;
    }

    if(
      response.status === 401 ||
      response.status === 403
    ){

      clearPrices();
      priceAccessKey = "";

      try{
        localStorage.removeItem(
          PRICE_STORAGE_KEY
        );
      }catch{}

      return;
    }

    if(!response.ok){
      throw new Error(
        "Price service unavailable"
      );
    }

    const result = await response.json();

    if(generation !== priceGeneration){
      return;
    }

    if(
      result.authorized !== true ||
      !result.prices ||
      typeof result.prices !== "object" ||
      Array.isArray(result.prices)
    ){
      clearPrices();
      return;
    }

    const verifiedPrices =
      Object.create(null);

    for(const [id,item] of
      Object.entries(result.prices)){

      if(
        !item ||
        item.price === null ||
        item.price === undefined ||
        item.price === ""
      ){
        continue;
      }

      const price = Number(item.price);

      if(
        !Number.isFinite(price) ||
        price < 0
      ){
        continue;
      }

      verifiedPrices[id] = {

        price:price,

        currency:
          typeof item.currency === "string"
            ? item.currency
            : "JOD"
      };

    }

    privatePrices = verifiedPrices;
    pricesAuthorized = true;

  }catch(error){

    if(generation === priceGeneration){

      clearPrices();

      console.warn(
        "Private prices unavailable."
      );

    }

  }finally{

    clearTimeout(timeout);

    if(generation === priceGeneration){

      pricesLoading = false;
      activePriceRequest = null;

      publishCatalog();

    }

  }

}

function refreshPriceAccess(){

  const nextKey = readPriceAccess();

  if(nextKey !== priceAccessKey){

    priceGeneration++;

    if(activePriceRequest){
      activePriceRequest.abort();
    }

    activePriceRequest = null;
    pricesLoading = false;
    priceAccessKey = nextKey;
    lastPriceAttempt = 0;

    clearPrices();
    publishCatalog();

  }

  if(priceAccessKey){
    loadPrivatePrices();
  }

}

function getProtectedPrice(productId){

  if(!pricesAuthorized){
    return {
      price:null,
      currency:""
    };
  }

  const item = privatePrices[productId];

  if(!item){
    return {
      price:null,
      currency:""
    };
  }

  return {
    price:item.price,
    currency:item.currency
  };

}

// ==========================================
// رموز الأقسام
// ==========================================

const icons = {

  fitness:"💪",
  bags:"🎒",
  sea:"🤿",
  swimming:"🏊",
  basketball:"🏀",
  supports:"🩹",
  weights:"🏋️",
  gym:"🏋️",
  handball:"🤾",
  martial:"🥊",
  football:"⚽",
  volleyball:"🏐",
  trophies:"🏆",
  treadmills:"🏃",
  "sports-tables":"🏓",
  "sports-machines":"🚴",
  electric:"⚡",
  clothes:"👕",
  shoes:"👟",
  rackets:"🎾",
  games:"♟️",
  other:"📦",
  baseball:"⚾",
  boxing:"🥊"

};

function cleanOptions(value){

  if(!Array.isArray(value)){
    return [];
  }

  return [...new Set(

    value
      .filter(item =>
        typeof item === "string"
      )
      .map(item => item.trim())
      .filter(Boolean)

  )];

}

function cleanText(value){

  return typeof value === "string"
    ? value.trim()
    : "";

}

function positiveInteger(
  value,
  fallback = 1
){

  const number = Number(value);

  return Number.isSafeInteger(number) &&
    number > 0
      ? number
      : fallback;

}

function normalizeDate(value){

  if(!value){
    return null;
  }

  if(typeof value.toDate === "function"){
    return value.toDate().toISOString();
  }

  return value;

}

function findCategory(value){

  return categories.find(category =>

    category.id === value ||

    category.name === value ||

    (category.old_names || [])
      .includes(value)

  );

}

// ==========================================
// تجهيز الأقسام
// ==========================================

function normalizeCategory(data){

  return {

    id:data.id,

    name:data.name || "",

    image:
      data.image ||
      data.image_url ||
      "",

    image_url:
      data.image ||
      data.image_url ||
      "",

    icon:
      data.icon ||
      icons[data.id] ||
      "📦",

    parent_id:
      data.parent_id || "",

    active:true,

    old_names:
      Array.isArray(data.old_names)
        ? data.old_names
        : [],

    order:
      Number(data.order) || 0

  };

}

// ==========================================
// تجهيز المنتجات
// ==========================================

function normalizeProduct(data){

  const colors =
    cleanOptions(data.colors);

  const sizes =
    cleanOptions(data.sizes);

  const hasColors =
    data.has_colors !== false &&
    colors.length > 0;

  const hasSizes =
    data.has_sizes !== false &&
    sizes.length > 0;

  const saleUnit =
    data.sale_unit === "dozen"
      ? "dozen"
      : "piece";

  const piecesPerUnit =
    saleUnit === "dozen"
      ? positiveInteger(
          data.pieces_per_unit,
          12
        )
      : 1;

  const rawStock =
    Number(data.stock);

  const stock =
    Number.isSafeInteger(rawStock) &&
    rawStock >= 0
      ? rawStock
      : 0;

  const availableUnits =
    Math.floor(
      stock / piecesPerUnit
    );

  const dozenColors =
    cleanText(data.dozen_colors);

  const dozenSizes =
    cleanText(data.dozen_sizes);

  const showDozenColors =
    saleUnit === "dozen" &&
    data.show_dozen_colors === true &&
    dozenColors.length > 0;

  const showDozenSizes =
    saleUnit === "dozen" &&
    data.show_dozen_sizes === true &&
    dozenSizes.length > 0;

  return {

    id:data.id,

    name:
      data.name || "",

    description:
      data.description || "",

    category:
      data.category || "",

    category_id:
      data.category_id || "",

    // الأسعار لا تأتي من البيانات العامة

    price:null,

    currency:"",

    image_url:
      data.image ||
      data.image_url ||
      "",

    active:true,

    stock:stock,

    available:
      availableUnits > 0,

    available_units:
      availableUnits,

    sale_unit:saleUnit,

    unit_label:
      saleUnit === "dozen"
        ? "دزينة"
        : "قطعة",

    pieces_per_unit:
      piecesPerUnit,

    has_colors:hasColors,

    colors:
      hasColors ? colors : [],

    has_sizes:hasSizes,

    sizes:
      hasSizes ? sizes : [],

    show_dozen_colors:
      showDozenColors,

    dozen_colors:
      showDozenColors
        ? dozenColors
        : "",

    show_dozen_sizes:
      showDozenSizes,

    dozen_sizes:
      showDozenSizes
        ? dozenSizes
        : "",

    offer_active:
      data.offer_active === true,

    offer_percent:
      Number(data.offer_percent) || 0,

    offer_featured:
      data.offer_featured === true,

    offer_order:
      Number(data.offer_order) || 0,

    offer_end:
      normalizeDate(data.offer_end),

    created_at:
      normalizeDate(data.created_at)

  };

}

// ==========================================
// إرسال البيانات إلى واجهة المتجر
// ==========================================

function publishCatalog(){

  if(
    !productsReady ||
    !categoriesReady
  ){
    return;
  }

  const mappedProducts =
    products.map(product => {

      const category =

        findCategory(product.category_id) ||

        findCategory(product.category);

      const protectedPrice =
        getProtectedPrice(product.id);

      return {

        ...product,

        category_id:

          category?.id ||

          product.category_id ||

          product.category,

        category:

          category?.name ||

          product.category,

        price:protectedPrice.price,

        currency:protectedPrice.currency

      };

    });

  if(
    typeof window.setCatalogData ===
    "function"
  ){

    window.setCatalogData({

      products:mappedProducts,

      categories:categories

    });

  }

}

// ==========================================
// التحقق من البيانات وتطبيقها
// ==========================================

function validCatalogItems(items){

  return Array.isArray(items) &&

    items.every(item =>

      item &&
      typeof item === "object" &&
      typeof item.id === "string" &&
      item.id.length > 0 &&
      item.active === true

    );

}

function applyCatalog(data){

  if(
    !validCatalogItems(data.products) ||
    !validCatalogItems(data.categories)
  ){
    throw new Error(
      "Invalid catalog data"
    );
  }

  const nextCategories =
    data.categories
      .map(normalizeCategory)
      .sort((a,b) =>

        a.order - b.order ||

        a.name.localeCompare(b.name,"ar")

      );

  const nextProducts =
    data.products.map(normalizeProduct);

  // لا يتم استبدال البيانات الحالية
  // إلا بعد تجهيز القائمتين بنجاح

  categories = nextCategories;
  products = nextProducts;

  categoriesReady = true;
  productsReady = true;

  lastCatalogLoad = Date.now();

  publishCatalog();

}

// ==========================================
// تحميل البيانات من Cloudflare
// ==========================================

async function loadFromCloudflare(){

  const controller =
    new AbortController();

  const timeout = setTimeout(()=>{
    controller.abort();
  },10000);

  try{

    const response = await fetch(

      CATALOG_API,

      {
        method:"GET",
        cache:"no-store",
        credentials:"omit",
        signal:controller.signal
      }

    );

    if(!response.ok){
      throw new Error(
        "Cloudflare catalog unavailable"
      );
    }

    const data = await response.json();

    if(data.success !== true){
      throw new Error(
        "Cloudflare catalog failed"
      );
    }

    applyCatalog(data);

    console.info(

      "Catalog loaded from Cloudflare:",

      response.headers.get(
        "X-Catalog-Cache"
      ) || "OK"

    );

  }finally{

    clearTimeout(timeout);

  }

}

// ==========================================
// Firebase: المصدر الاحتياطي
// ==========================================

async function loadFromFirebase(){

  const categoriesQuery = query(

    collection(db,"categories"),

    where("active","==",true)

  );

  const productsQuery = query(

    collection(db,"products"),

    where("active","==",true)

  );

  const [
    categoriesSnapshot,
    productsSnapshot
  ] = await Promise.all([

    getDocsFromServer(categoriesQuery),

    getDocsFromServer(productsQuery)

  ]);

  applyCatalog({

    categories:
      categoriesSnapshot.docs.map(item => ({

        ...item.data(),
        id:item.id

      })),

    products:
      productsSnapshot.docs.map(item => ({

        ...item.data(),
        id:item.id

      }))

  });

  console.info(
    "Catalog loaded from Firebase fallback."
  );

}

// ==========================================
// إدارة تحميل البيانات
// ==========================================

async function loadCatalog(){

  if(catalogLoading){
    return;
  }

  catalogLoading = true;

  try{

    try{

      await loadFromCloudflare();

    }catch(error){

      console.warn(
        "Cloudflare unavailable. Using Firebase.",
        error
      );

      await loadFromFirebase();

    }

  }catch(error){

    console.error(
      "Catalog loading failed:",
      error
    );

    // الاحتفاظ بالبيانات المعروضة
    // عند حدوث عطل مؤقت

    if(!categoriesReady){

      const element =
        document.getElementById(
          "categoryList"
        );

      if(element){

        element.textContent =
          "تعذر تحميل الأقسام مؤقتاً.";

      }

    }

    if(!productsReady){

      const element =
        document.getElementById(
          "products"
        );

      if(element){

        element.textContent =
          "تعذر تحميل المنتجات مؤقتاً.";

      }

    }

  }finally{

    catalogLoading = false;

  }

}

// ==========================================
// تحديث البيانات تلقائياً
// ==========================================

function refreshCatalogIfNeeded(){

  if(
    document.visibilityState !== "visible"
  ){
    return;
  }

  if(

    !productsReady ||

    !categoriesReady ||

    Date.now() - lastCatalogLoad >=
      CATALOG_REFRESH_INTERVAL

  ){

    loadCatalog();

  }

}

loadCatalog();

setInterval(

  refreshCatalogIfNeeded,

  CATALOG_REFRESH_INTERVAL

);

// ==========================================
// تحديث الأسعار تلقائياً
// ==========================================

if(priceAccessKey){

  loadPrivatePrices();

}

setInterval(()=>{

  if(

    priceAccessKey &&

    document.visibilityState === "visible"

  ){

    loadPrivatePrices();

  }

},PRICE_REFRESH_INTERVAL);

document.addEventListener(

  "visibilitychange",

  ()=>{

    if(
      document.visibilityState === "visible"
    ){

      refreshCatalogIfNeeded();

      refreshPriceAccess();

    }

  }

);

window.addEventListener(

  "hashchange",

  refreshPriceAccess

);

window.addEventListener(

  "popstate",

  refreshPriceAccess

);

window.addEventListener(

  "pageshow",

  ()=>{

    refreshCatalogIfNeeded();

    refreshPriceAccess();

  }

);

window.addEventListener(

  "online",

  ()=>{

    refreshCatalogIfNeeded();

    refreshPriceAccess();

  }

);

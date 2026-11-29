
import { db } from "./firebase-config.js";

import {
  collection,
  query,
  where,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

// ==========================================
// نظام الأسعار المحمية
// ==========================================

const PRICE_API =
  "https://mdallal-prices.mustafanujoom-453.workers.dev/prices";

const PRICE_STORAGE_KEY =
  "mdallal_private_access_v1";

const PRICE_REFRESH_INTERVAL = 60000;

let privatePrices = Object.create(null);

let priceAccessKey = "";

let pricesAuthorized = false;

let pricesLoading = false;

let priceGeneration = 0;

let activePriceRequest = null;

function readPriceAccess(){

  const url = new URL(window.location.href);

  const fragment = new URLSearchParams(
    url.hash.slice(1)
  );

  const mode = url.searchParams.get("mode");

  const incomingKey = fragment.get("key");

  // الرابط العام لا يستخدم الأسعار

  if(mode === "public"){

    return "";

  }

  // الرابط السري

  if(incomingKey){

    if(incomingKey.length > 1024){

      return "";

    }

    try{

      localStorage.setItem(
        PRICE_STORAGE_KEY,
        incomingKey
      );

    }catch(error){

      console.warn(
        "Private access storage unavailable."
      );

    }

    return incomingKey;

  }

  // استعادة صلاحية التطبيق الخاص

  if(mode === "private"){

    try{

      return localStorage.getItem(
        PRICE_STORAGE_KEY
      ) || "";

    }catch{

      return "";

    }

  }

  // الرابط العادي لا يعرض الأسعار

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

  if(!priceAccessKey || pricesLoading){

    return;

  }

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

    if(response.status === 401 ||
       response.status === 403){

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
// بيانات المنتجات والأقسام
// ==========================================

let products = [];

let categories = [];

let productsReady = false;

let categoriesReady = false;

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

  if(!Array.isArray(value)) return [];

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

function findCategory(value){

  return categories.find(category =>

    category.id === value ||

    category.name === value ||

    (category.old_names || [])
      .includes(value)

  );

}

// ==========================================
// إرسال المنتجات إلى واجهة المتجر
// ==========================================

function publishCatalog(){

  if(!productsReady ||
     !categoriesReady){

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
// تحميل الأقسام
// ==========================================

const categoriesQuery = query(

  collection(db,"categories"),

  where("active","==",true)

);

onSnapshot(

  categoriesQuery,

  snapshot => {

    categories = snapshot.docs.map(item => {

      const data = item.data();

      return {

        id:item.id,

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

          icons[item.id] ||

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

    }).sort((a,b) =>

      a.order - b.order ||

      a.name.localeCompare(b.name,"ar")

    );

    categoriesReady = true;

    publishCatalog();

  },

  error => {

    console.error(
      "Categories error:",
      error
    );

    const element =
      document.getElementById(
        "categoryList"
      );

    if(element){

      element.textContent =
        "تعذر تحميل الأقسام.";

    }

  }

);

// ==========================================
// تحميل المنتجات العامة بدون الأسعار
// ==========================================

const productsQuery = query(

  collection(db,"products"),

  where("active","==",true)

);

onSnapshot(

  productsQuery,

  snapshot => {

    products = snapshot.docs.map(item => {

      const data = item.data();

      // خيارات الألوان والمقاسات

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

      // طريقة البيع

      const saleUnit =

        data.sale_unit === "dozen"

          ? "dozen"

          : "piece";

      // عدد القطع داخل الدزينة

      const piecesPerUnit =

        saleUnit === "dozen"

          ? positiveInteger(
              data.pieces_per_unit,
              12
            )

          : 1;

      // المخزون محسوب بالقطع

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

      // محتويات الدزينة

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

        id:item.id,

        name:

          data.name || "",

        description:

          data.description || "",

        category:

          data.category || "",

        category_id:

          data.category_id || "",

        // لا يتم أخذ الأسعار
        // من مجموعة المنتجات العامة

        price:null,

        currency:"",

        image_url:

          data.image ||

          data.image_url ||

          "",

        active:true,

        // المخزون

        stock:stock,

        available:

          availableUnits > 0,

        available_units:

          availableUnits,

        // طريقة البيع

        sale_unit:saleUnit,

        unit_label:

          saleUnit === "dozen"

            ? "دزينة"

            : "قطعة",

        pieces_per_unit:

          piecesPerUnit,

        // اختيار الألوان

        has_colors:hasColors,

        colors:

          hasColors ? colors : [],

        // اختيار المقاسات

        has_sizes:hasSizes,

        sizes:

          hasSizes ? sizes : [],

        // توضيح ألوان الدزينة

        show_dozen_colors:

          showDozenColors,

        dozen_colors:

          showDozenColors

            ? dozenColors

            : "",

        // توضيح مقاسات الدزينة

        show_dozen_sizes:

          showDozenSizes,

        dozen_sizes:

          showDozenSizes

            ? dozenSizes

            : "",

        // العروض والخصومات

        offer_active:

          data.offer_active === true,

        offer_percent:

          Number(data.offer_percent) || 0,

        offer_featured:

          data.offer_featured === true,

        offer_order:

          Number(data.offer_order) || 0,

        offer_end:

          data.offer_end?.toDate

            ? data.offer_end
                .toDate()
                .toISOString()

            : data.offer_end || null,

        // تاريخ إضافة المنتج

        created_at:

          data.created_at?.toDate

            ? data.created_at
                .toDate()
                .toISOString()

            : data.created_at || null

      };

    });

    productsReady = true;

    publishCatalog();

    if(priceAccessKey){

      loadPrivatePrices();

    }

  },

  error => {

    console.error(
      "Products error:",
      error
    );

    const element =
      document.getElementById(
        "products"
      );

    if(element){

      element.textContent =
        "تعذر تحميل المنتجات.";

    }

  }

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
  refreshPriceAccess
);

window.addEventListener(
  "online",
  refreshPriceAccess
);

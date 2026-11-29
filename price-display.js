
(function(){

  "use strict";

  const style = document.createElement("style");

  style.textContent = `
    html:not([data-price-access="allowed"]) .price,
    html:not([data-price-access="allowed"]) #detailPrice {
      display:none!important;
    }

    .price[hidden],
    #detailPrice[hidden] {
      display:none!important;
    }
  `;

  document.head.appendChild(style);

  document.documentElement.setAttribute(
    "data-price-access",
    "denied"
  );

  function hasPriceAccess(){

    return (
      typeof window.mdallalHasPriceAccess === "function" &&
      window.mdallalHasPriceAccess() === true
    );

  }

  function getProduct(id){

    if(typeof window.getStoreProduct !== "function"){
      return null;
    }

    return window.getStoreProduct(id);

  }

  function validPrice(product){

    return (
      product &&
      product.price !== null &&
      product.price !== undefined &&
      product.price !== "" &&
      Number.isFinite(Number(product.price)) &&
      Number(product.price) >= 0
    );

  }

  function formatPrice(product){

    return String(product.price) +
      " " +
      (product.currency || "");

  }

  function updatePriceCards(){

    const allowed = hasPriceAccess();

    document.documentElement.setAttribute(
      "data-price-access",
      allowed ? "allowed" : "denied"
    );

    document.querySelectorAll(
      ".product[data-product-id]"
    ).forEach(card=>{

      const price = card.querySelector(".price");

      if(!price) return;

      const product = getProduct(
        card.dataset.productId
      );

      const visible =
        allowed && validPrice(product);

      const text = visible
        ? formatPrice(product)
        : "";

      if(price.textContent !== text){

        price.textContent = text;

      }

      if(price.hidden === visible){

        price.hidden = !visible;

      }

    });

    const detailPrice =
      document.getElementById("detailPrice");

    if(detailPrice && !allowed){

      detailPrice.hidden = true;

      if(detailPrice.textContent !== ""){

        detailPrice.textContent = "";

      }

    }

  }

  let scheduled = false;

  function scheduleUpdate(){

    if(scheduled) return;

    scheduled = true;

    requestAnimationFrame(()=>{

      scheduled = false;

      updatePriceCards();

    });

  }

  const originalSetCatalogData =
    window.setCatalogData;

  if(typeof originalSetCatalogData === "function"){

    window.setCatalogData = function(data){

      const allowed = hasPriceAccess();

      const safeData = {

        ...data,

        products: Array.isArray(data.products)

          ? data.products.map(product=>({

              ...product,

              price:allowed
                ? product.price
                : null,

              currency:allowed
                ? product.currency
                : ""

            }))

          : []

      };

      if(!allowed){

        document.documentElement.setAttribute(
          "data-price-access",
          "denied"
        );

      }

      const result =
        originalSetCatalogData.call(this,safeData);

      updatePriceCards();

      return result;

    };

  }

  const observer = new MutationObserver(
    scheduleUpdate
  );

  observer.observe(document.body,{

    childList:true,

    subtree:true,

    characterData:true

  });

  window.addEventListener(
    "pageshow",
    scheduleUpdate
  );

  window.addEventListener(
    "hashchange",
    scheduleUpdate
  );

  window.addEventListener(
    "popstate",
    scheduleUpdate
  );

  document.addEventListener(
    "visibilitychange",
    scheduleUpdate
  );

  updatePriceCards();

})();

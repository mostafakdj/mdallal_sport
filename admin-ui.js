
(() => {
  "use strict";

  const $ = id => document.getElementById(id);

  const dashboard = $("dashboard");
  const productList = $("productList");
  const originalSearch = $("search");

  if (!dashboard || !productList || !originalSearch) return;
  if ($("mdAdminInterface")) return;

  let selectedCategory = "";
  let categoryOptions = [];
  let categoryObserver = null;
  let observedCategoryList = null;
  let observedCategoryField = null;
  let fieldObserver = null;
  let scheduled = false;

  function normalize(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0640]/g, "")
      .replace(/[أإآ]/g, "ا")
      .replace(/ى/g, "ي")
      .replace(/ة/g, "ه")
      .trim();
  }

  function element(tag, id, text) {
    const node = document.createElement(tag);

    if (id) node.id = id;
    if (text) node.textContent = text;

    return node;
  }

  function button(text, action) {
    const node = element("button", "", text);

    node.type = "button";
    node.addEventListener("click", action);

    return node;
  }

  function createFold(id, title) {
    const fold = element("details", id);
    fold.className = "md-admin-fold";

    const summary = element("summary", "", title);

    const body = element("div");
    body.className = "md-fold-body";

    fold.append(summary, body);

    return { fold, body, summary };
  }

  // =====================================
  // تصميم لوحة التحكم
  // =====================================

  const style = element("style", "mdAdminInterface");

  style.textContent = `
    #dashboard {
      direction: rtl;
    }

    #mdGlobalSearchBox {
      background: #ffffff;
      color: #101b2c;
      border-radius: 14px;
      padding: 16px;
      margin: 18px 0;
      border-top: 4px solid #b7192b;
    }

    #mdGlobalSearchBox h3 {
      margin: 0 0 12px;
    }

    #mdGlobalSearchBox input,
    #mdProductsFold input,
    #mdProductsFold select,
    #mdCategoriesFold input {
      background: #f5f6f8;
      color: #101b2c;
      border: 1px solid #d7dbe0;
      border-radius: 9px;
      padding: 13px;
      width: 100%;
      margin: 8px 0;
      font-size: 16px;
    }

    .md-admin-fold {
      border: 1px solid #dce0e5;
      background: #ffffff;
      color: #101b2c;
      border-radius: 13px;
      margin: 16px 0;
      overflow: hidden;
    }

    .md-admin-fold > summary {
      background: #101b2c;
      color: #ffffff;
      padding: 18px 15px;
      cursor: pointer;
      font-weight: bold;
      font-size: 17px;
      list-style: none;
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
    }

    .md-admin-fold > summary::-webkit-details-marker,
    .md-product-fold > summary::-webkit-details-marker {
      display: none;
    }

    .md-admin-fold > summary::after,
    .md-product-fold > summary::after {
      content: "▼";
      font-size: 13px;
      flex-shrink: 0;
    }

    .md-admin-fold[open] > summary::after,
    .md-product-fold[open] > summary::after {
      content: "▲";
    }

    #mdCategoriesFold > summary {
      background: #b7192b;
    }

    .md-fold-body {
      padding: 14px;
    }

    #mdCategoryButtons {
      display: grid;
      grid-template-columns:
        repeat(auto-fit, minmax(125px, 1fr));
      gap: 8px;
      margin: 12px 0;
    }

    #mdCategoryButtons button {
      background: #eef0f3;
      color: #101b2c;
      border: 1px solid #d9dde3;
      border-radius: 9px;
      padding: 12px 8px;
      font-size: 13px;
      line-height: 1.7;
      margin: 0;
      overflow-wrap: anywhere;
    }

    #mdCategoryButtons button.md-selected {
      background: #b7192b;
      color: white;
      border-color: #b7192b;
    }

    #mdAddSelectedProduct {
      width: 100%;
      background: #b7192b;
      color: white;
      margin: 12px 0;
      padding: 15px;
    }

    #mdClearSearch {
      background: #101b2c;
      color: white;
    }

    #mdProductResults,
    #mdCategoryResults {
      font-size: 13px;
      color: #596273;
      padding: 10px 0;
      font-weight: bold;
    }

    #mdProductsFold .product {
      background: #ffffff;
      color: #101b2c;
      border: 1px solid #dce0e5;
      padding: 0;
      margin: 9px 0;
      overflow: hidden;
    }

    #mdProductsFold .product p {
      color: #454d59;
    }

    #mdProductsFold .product .gold {
      color: #b7192b;
    }

    .md-product-fold > summary {
      background: #f4f5f7;
      padding: 14px;
      cursor: pointer;
      list-style: none;
      display: flex;
      align-items: center;
      gap: 12px;
      font-weight: bold;
      color: #101b2c;
    }

    .md-product-fold > summary span {
      flex: 1;
      overflow-wrap: anywhere;
    }

    #mdProductsFold .md-product-fold
    > summary img {
      width: 54px;
      height: 54px;
      object-fit: contain;
      background: white;
      border-radius: 7px;
    }

    .md-product-content {
      padding: 14px;
    }

    #mdProductsFold .actions button {
      background: #101b2c;
      color: white;
    }

    #mdProductsFold .actions button.danger {
      background: #b7192b;
      color: white;
    }

    #mdProductsFold .actions button.secondary {
      background: #68717e;
      color: white;
    }

    #mdCategoriesFold #categoryManagement {
      margin: 0;
      padding: 0;
      border: none;
      box-shadow: none;
    }

    #mdCategoriesFold #categoryManagement > h2 {
      display: none;
    }

    #mdCategoriesFold .cm-row {
      background: #f5f6f8;
    }

    #dashboard [hidden] {
      display: none !important;
    }

    @media(max-width: 480px) {
      #mdCategoryButtons {
        grid-template-columns: repeat(2, 1fr);
      }

      .md-fold-body {
        padding: 10px;
      }

      .md-admin-fold > summary {
        font-size: 15px;
      }
    }
  `;

  document.head.appendChild(style);

  // =====================================
  // البحث الشامل
  // =====================================

  const globalBox = element(
    "section",
    "mdGlobalSearchBox"
  );

  const globalTitle = element(
    "h3",
    "",
    "🔍 البحث السريع"
  );

  const globalSearch = element(
    "input",
    "mdGlobalSearch"
  );

  globalSearch.type = "search";
  globalSearch.placeholder =
    "ابحث عن قسم أو منتج بالاسم...";

  const clearSearch = button(
    "مسح البحث",
    () => {
      globalSearch.value = "";
      categorySearch.value = "";
      originalSearch.value = "";
      selectedCategory = "";

      originalSearch.dispatchEvent(
        new Event("input", { bubbles: true })
      );

      productsSection.fold.open = false;
      categoriesSection.fold.open = false;

      refresh();
    }
  );

  clearSearch.id = "mdClearSearch";

  globalBox.append(
    globalTitle,
    globalSearch,
    clearSearch
  );

  const stats = dashboard.querySelector(".stats");

  if (stats) {
    stats.after(globalBox);
  } else {
    dashboard.prepend(globalBox);
  }

  // =====================================
  // إدارة الأقسام
  // =====================================

  const categoriesSection = createFold(
    "mdCategoriesFold",
    "📁 إدارة الأقسام"
  );

  const categorySearch = element(
    "input",
    "mdCategorySearch"
  );

  categorySearch.type = "search";
  categorySearch.placeholder = "ابحث عن قسم...";

  const categoryResults = element(
    "div",
    "mdCategoryResults"
  );

  categoriesSection.body.append(
    categorySearch,
    categoryResults
  );

  globalBox.after(categoriesSection.fold);

  // =====================================
  // إدارة المنتجات
  // =====================================

  const productsSection = createFold(
    "mdProductsFold",
    "📦 إدارة المنتجات"
  );

  const filterTitle = element(
    "strong",
    "",
    "اختر القسم الرئيسي أو الفرعي"
  );

  const categoryButtons = element(
    "div",
    "mdCategoryButtons"
  );

  const categorySelect = element(
    "select",
    "mdProductCategoryFilter"
  );

  categorySelect.setAttribute(
    "aria-label",
    "تصفية المنتجات حسب القسم"
  );

  const addSelectedProduct = button(
    "＋ إضافة منتج جديد",
    () => {
      const add = $("addProduct");

      if (!add || add.disabled) return;

      add.click();

      const field = $("category");
      const editor = $("editor");

      if (
        selectedCategory &&
        field &&
        editor &&
        !editor.hidden
      ) {
        field.value = selectedCategory;

        field.dispatchEvent(
          new Event("change", { bubbles: true })
        );
      }
    }
  );

  addSelectedProduct.id = "mdAddSelectedProduct";

  const productResults = element(
    "div",
    "mdProductResults"
  );

  const oldHeading = originalSearch.previousElementSibling;

  originalSearch.before(productsSection.fold);

  if (
    oldHeading &&
    oldHeading.tagName === "H2"
  ) {
    oldHeading.hidden = true;
  }

  originalSearch.placeholder =
    "ابحث داخل المنتجات...";

  productsSection.body.append(
    filterTitle,
    categorySelect,
    categoryButtons,
    addSelectedProduct,
    originalSearch,
    productResults,
    productList
  );

  // =====================================
  // قراءة الأقسام الموجودة فعلياً
  // =====================================

  function readCategories() {
    const field = $("category");

    if (!field || field.tagName !== "SELECT") {
      return [];
    }

    const result = [];

    Array.from(field.children).forEach(node => {
      if (node.tagName === "OPTGROUP") {
        const options = Array.from(node.children);

        const parentId = options[0]?.value || "";

        options.forEach((option, index) => {
          if (!option.value) return;

          const name = window.getCategoryName
            ? window.getCategoryName(option.value)
            : option.textContent
                .replace(/^↳\s*/, "")
                .replace(/\s*—\s*مخفي$/, "");

          result.push({
            id: option.value,
            name,
            parent: index === 0 ? "" : parentId,
            label: option.textContent
          });
        });

      } else if (
        node.tagName === "OPTION" &&
        node.value
      ) {
        result.push({
          id: node.value,
          name: window.getCategoryName
            ? window.getCategoryName(node.value)
            : node.textContent,
          parent: "",
          label: node.textContent
        });
      }
    });

    return result;
  }

  function getProductCategory(card) {
    const paragraph = Array.from(
      card.querySelectorAll("p")
    ).find(p =>
      p.textContent.trim().startsWith("القسم:")
    );

    const name = paragraph
      ? paragraph.textContent
          .replace(/^القسم:\s*/, "")
          .trim()
      : "";

    const id = window.getCategoryId
      ? window.getCategoryId(name)
      : name;

    return { id, name };
  }

  function belongsTo(categoryId, filterId) {
    if (!filterId) return true;

    if (categoryId === filterId) return true;

    return categoryOptions.some(category =>
      category.id === categoryId &&
      category.parent === filterId
    );
  }

  function selectCategory(id) {
    selectedCategory = id;

    productsSection.fold.open = true;

    refresh();
  }

  // =====================================
  // أزرار الأقسام والفلترة
  // =====================================

  function renderCategoryFilters() {
    categoryOptions = readCategories();

    if (
      selectedCategory &&
      !categoryOptions.some(c =>
        c.id === selectedCategory
      )
    ) {
      selectedCategory = "";
    }

    categorySelect.replaceChildren(
      new Option("جميع الأقسام", "")
    );

    categoryOptions.forEach(category => {
      categorySelect.add(
        new Option(category.label, category.id)
      );
    });

    categorySelect.value = selectedCategory;

    categoryButtons.replaceChildren();

    const roots = categoryOptions.filter(
      category => !category.parent
    );

    const children = categoryOptions.filter(
      category => category.parent === selectedCategory
    );

    const selected = categoryOptions.find(
      category => category.id === selectedCategory
    );

    const siblings = selected?.parent
      ? categoryOptions.filter(
          category => category.parent === selected.parent
        )
      : [];

    const shown = [
      { id: "", name: "جميع المنتجات" },
      ...roots,
      ...children,
      ...siblings
    ];

    const used = new Set();

    shown.forEach(category => {
      if (used.has(category.id)) return;

      used.add(category.id);

      const item = button(
        (category.parent ? "↳ " : "") +
          category.name,
        () => selectCategory(category.id)
      );

      item.classList.toggle(
        "md-selected",
        category.id === selectedCategory
      );

      item.setAttribute(
        "aria-pressed",
        String(category.id === selectedCategory)
      );

      categoryButtons.appendChild(item);
    });

    addSelectedProduct.textContent = selected
      ? "＋ إضافة منتج في " + selected.name
      : "＋ إضافة منتج جديد";

    addSelectedProduct.disabled =
      Boolean($("addProduct")?.disabled);
  }

  // =====================================
  // تصغير كل منتج داخل سهم مستقل
  // =====================================

  function compactProducts() {
    const cards = productList.querySelectorAll(
      ":scope > .product"
    );

    cards.forEach(card => {
      if (card.dataset.mdCompacted === "1") return;

      const title = card.querySelector("h3");
      const image = card.querySelector("img");

      const fold = element("details");
      fold.className = "md-product-fold";

      const summary = element("summary");

      if (image) {
        const thumbnail = image.cloneNode(false);

        thumbnail.loading = "lazy";
        thumbnail.onerror = () => {
          thumbnail.hidden = true;
        };

        summary.appendChild(thumbnail);
      }

      const name = element(
        "span",
        "",
        title?.textContent || "منتج"
      );

      summary.appendChild(name);

      const content = element("div");
      content.className = "md-product-content";

      while (card.firstChild) {
        content.appendChild(card.firstChild);
      }

      fold.append(summary, content);
      card.appendChild(fold);

      card.dataset.mdCompacted = "1";
    });
  }

  // =====================================
  // البحث عن المنتجات
  // =====================================

  function filterProducts() {
    compactProducts();

    const query = normalize(globalSearch.value);

    const cards = Array.from(
      productList.querySelectorAll(
        ":scope > .product"
      )
    );

    const matchingCategories = categoryOptions
      .filter(category =>
        query &&
        normalize(category.name).includes(query)
      )
      .map(category => category.id);

    let visible = 0;

    cards.forEach(card => {
      const category = getProductCategory(card);

      const categoryMatch = belongsTo(
        category.id,
        selectedCategory
      );

      const searchMatch =
        !query ||
        normalize(card.textContent).includes(query) ||
        matchingCategories.some(id =>
          belongsTo(category.id, id)
        );

      card.hidden = !(categoryMatch && searchMatch);

      if (!card.hidden) visible++;
    });

    productResults.textContent =
      "عدد المنتجات المطابقة: " + visible;

    productsSection.summary.textContent =
      "📦 إدارة المنتجات (" +
      ($("total")?.textContent || cards.length) +
      ")";

    if (query && visible > 0) {
      productsSection.fold.open = true;
    }
  }

  // =====================================
  // البحث عن الأقسام
  // =====================================

  function filterCategories() {
    const list = $("cmList");

    if (!list) return;

    const globalQuery = normalize(globalSearch.value);
    const localQuery = normalize(categorySearch.value);

    const rows = Array.from(
      list.querySelectorAll(".cm-row")
    );

    let visible = 0;

    rows.forEach(row => {
      const name = row.querySelector(".cm-name")
        ?.textContent || "";

      const categoryId = window.getCategoryId
        ? window.getCategoryId(name)
        : name;

      const category = categoryOptions.find(
        item => item.id === categoryId
      );

      const parent = categoryOptions.find(
        item => item.id === category?.parent
      );

      const searchable = normalize(
        name + " " + (parent?.name || "")
      );

      const matches =
        (!globalQuery ||
          searchable.includes(globalQuery)) &&
        (!localQuery ||
          searchable.includes(localQuery));

      row.hidden = !matches;

      if (matches) visible++;
    });

    categoryResults.textContent =
      "عدد الأقسام المطابقة: " + visible;

    categoriesSection.summary.textContent =
      "📁 إدارة الأقسام (" + rows.length + ")";

    if (
      (globalQuery || localQuery) &&
      visible > 0
    ) {
      categoriesSection.fold.open = true;
    }
  }

  // =====================================
  // ربط إدارة الأقسام الحالية
  // =====================================

  function connectCategories() {
    const panel = $("categoryManagement");

    if (
      panel &&
      panel.parentElement !== categoriesSection.body
    ) {
      categoriesSection.body.appendChild(panel);
    }

    const list = $("cmList");

    if (list !== observedCategoryList) {
      categoryObserver?.disconnect();

      observedCategoryList = list;

      if (list) {
        categoryObserver = new MutationObserver(
          scheduleRefresh
        );

        categoryObserver.observe(list, {
          childList: true
        });
      }
    }

    const field = $("category");

    if (field !== observedCategoryField) {
      fieldObserver?.disconnect();

      observedCategoryField = field;

      if (field) {
        fieldObserver = new MutationObserver(
          scheduleRefresh
        );

        fieldObserver.observe(field, {
          childList: true,
          subtree: true
        });
      }
    }
  }

  function refresh() {
    connectCategories();
    renderCategoryFilters();
    filterProducts();
    filterCategories();
  }

  function scheduleRefresh() {
    if (scheduled) return;

    scheduled = true;

    requestAnimationFrame(() => {
      scheduled = false;
      refresh();
    });
  }

  // =====================================
  // الأحداث
  // =====================================

  categorySelect.addEventListener(
    "change",
    () => selectCategory(categorySelect.value)
  );

  globalSearch.addEventListener("input", () => {
    selectedCategory = "";
    categorySearch.value = "";

    if (originalSearch.value) {
      originalSearch.value = "";

      originalSearch.dispatchEvent(
        new Event("input", { bubbles: true })
      );
    }

    if (!globalSearch.value.trim()) {
      categoriesSection.fold.open = false;
      productsSection.fold.open = false;
    }

    refresh();
  });

  categorySearch.addEventListener(
    "input",
    filterCategories
  );

  originalSearch.addEventListener(
    "input",
    scheduleRefresh
  );

  const productObserver = new MutationObserver(
    scheduleRefresh
  );

  productObserver.observe(productList, {
    childList: true
  });

  const dashboardObserver = new MutationObserver(
    scheduleRefresh
  );

  dashboardObserver.observe(dashboard, {
    childList: true
  });

  const editor = $("editor");

  if (editor) {
    const editorObserver = new MutationObserver(
      scheduleRefresh
    );

    editorObserver.observe(editor, {
      childList: true,
      subtree: true
    });
  }

  const originalAdd = $("addProduct");

  if (originalAdd) {
    const buttonObserver = new MutationObserver(
      () => {
        addSelectedProduct.disabled =
          originalAdd.disabled;
      }
    );

    buttonObserver.observe(originalAdd, {
      attributes: true,
      attributeFilter: ["disabled"]
    });
  }

  const loginObserver = new MutationObserver(() => {
    if (dashboard.hidden) {
      selectedCategory = "";
      globalSearch.value = "";
      categorySearch.value = "";
      originalSearch.value = "";

      productsSection.fold.open = false;
      categoriesSection.fold.open = false;
    }

    scheduleRefresh();
  });

  loginObserver.observe(dashboard, {
    attributes: true,
    attributeFilter: ["hidden"]
  });

  refresh();

})();

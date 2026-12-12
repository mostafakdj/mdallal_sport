import { productPhotos, readPhotoList, MAX_PRODUCT_IMAGES } from "./image-gallery.js";

import { auth } from "./firebase-config.js";

const WORKER_URL =
  "https://mdallal-upload.mustafanujoom-453.workers.dev/";

const ADMIN_UID =
  "vAwEHEC8iHNvHnLsDSWUORZM4kv2";

const imageInput = document.getElementById("image");

const uploadPanel = document.createElement("div");

uploadPanel.style.cssText = `
  background: #151515;
  border: 1px dashed #C9A227;
  border-radius: 12px;
  padding: 16px;
  margin-bottom: 20px;
  text-align: center;
`;

uploadPanel.innerHTML = `
  <h3 style="color:#F2D675">
    📷 صورة المنتج
  </h3>

  <input
    id="productImageFile"
    type="file"
    accept="image/*" multiple
  >

  <img
    id="imagePreview"
    alt="معاينة الصورة"
    hidden
    style="
      width:100%;
      max-height:250px;
      object-fit:contain;
      border-radius:10px;
      margin-bottom:12px;
    "
  >

  <button
    id="uploadImageButton"
    type="button"
    style="width:100%"
  >
    رفع الصورة
  </button>

  <p
    id="uploadMessage"
    style="color:#F2D675;font-size:14px"
    aria-live="polite"
  ></p>
`;

imageInput.after(uploadPanel);

const fileInput =
  document.getElementById("productImageFile");

const preview =
  document.getElementById("imagePreview");

const uploadButton =
  document.getElementById("uploadImageButton");

const message =
  document.getElementById("uploadMessage");

const saveButton =
  document.getElementById("saveButton");

let previewUrl = null;
let uploading = false;
let pendingFiles = [];
const photoSave = document.createElement("button");
photoSave.id = "saveProductPhotos";
photoSave.type = "button";
photoSave.textContent = "حفظ الصور فقط";
photoSave.hidden = true;
photoSave.onclick = () => document.dispatchEvent(new Event("mdallal:save-product-photos"));
uploadPanel.append(photoSave);
const gallery = document.createElement("div");
uploadPanel.append(gallery);
function urls(){
  return productPhotos(imageInput.value, readPhotoList(imageInput.dataset.gallery));
}
function setGallery(values){
  imageInput.value = values[0] || "";
  imageInput.dataset.gallery = JSON.stringify(values);
  renderGallery();
}
function renderGallery(){
  gallery.replaceChildren();
  const values=urls();
  values.forEach((url,i)=>{
    const row=document.createElement("div");
    row.style.cssText="display:flex;align-items:center;gap:6px;flex-wrap:wrap;margin:8px 0";
    const img=document.createElement("img");img.src=url;img.alt="صورة "+(i+1);img.style.cssText="width:64px;height:64px;object-fit:contain";row.append(img);
    const button=(label,fn)=>{const b=document.createElement("button");b.type="button";b.textContent=label;b.disabled=uploading;b.onclick=fn;row.append(b);};
    if(i===0){const t=document.createElement("span");t.textContent="الرئيسية";row.append(t);}
    else {button("رئيسية",()=>setGallery([url,...values.filter(x=>x!==url)]));button("↑",()=>{const v=[...values];[v[i-1],v[i]]=[v[i],v[i-1]];setGallery(v);});}
    button("حذف",()=>setGallery(values.filter(x=>x!==url)));
    gallery.append(row);
  });
}
imageInput.addEventListener("input",renderGallery);


function resetUpload() {

  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  pendingFiles = [];
  fileInput.value = "";
  preview.removeAttribute("src");
  preview.hidden = true;
  message.textContent = "";

}

document.getElementById("addProduct")
  .addEventListener("click", resetUpload);

document.getElementById("cancelEdit")
  .addEventListener("click", resetUpload);

document.getElementById("productForm")
  .addEventListener("reset", resetUpload);

fileInput.addEventListener("change", () => {

  if (previewUrl) {
    URL.revokeObjectURL(previewUrl);
    previewUrl = null;
  }

  pendingFiles = Array.from(fileInput.files);
  const file = pendingFiles[0];

  preview.hidden = true;
  preview.removeAttribute("src");
  message.textContent = "";

  if (!file) return;

  if (!file.type.startsWith("image/")) {
    message.textContent = "اختر ملف صورة صالحاً.";
    pendingFiles = [];
    fileInput.value = "";
    return;
  }

  previewUrl = URL.createObjectURL(file);

  preview.src = previewUrl;
  preview.hidden = false;

  message.textContent = "عدد الصور المختارة: " + fileInput.files.length;

});

async function decodeUploadImage(file) {
  if (typeof createImageBitmap === "function") {
    try {
      const bitmap = await createImageBitmap(file);
      return {image: bitmap, release: () => bitmap.close()};
    } catch {
      // Try the browser's image decoder (e.g. when the OS can open this format).
    }
  }

  const url = URL.createObjectURL(file);
  try {
    const image = await new Promise((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () => reject(new Error("تعذر فتح الصورة. جرّب صورة JPG أو PNG"));
      element.src = url;
    });
    return {image, release: () => URL.revokeObjectURL(url)};
  } catch (error) {
    URL.revokeObjectURL(url);
    throw error;
  }
}

function encodeCanvas(canvas, mime, quality) {
  return new Promise(resolve => {
    try {
      canvas.toBlob(blob => resolve(blob?.type === mime && blob.size ? blob : null), mime, quality);
    } catch {
      resolve(null);
    }
  });
}

async function compressImage(file) {
  const {image, release} = await decodeUploadImage(file);
  const canvas = document.createElement("canvas");
  try {
    const width = image.naturalWidth || image.width;
    const height = image.naturalHeight || image.height;
    if (!width || !height) throw new Error("تعذر قراءة أبعاد الصورة");
    const ratio = Math.min(1, 1600 / Math.max(width, height));
    canvas.width = Math.max(1, Math.round(width * ratio));
    canvas.height = Math.max(1, Math.round(height * ratio));

    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("تعذر تجهيز الصورة");
    ctx.fillStyle = "#FFFFFF";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(image, 0, 0, canvas.width, canvas.height);

    const webp = await encodeCanvas(canvas, "image/webp", 0.82);
    if (webp) return {blob: webp, name: "product.webp"};

    // Some Safari versions return PNG when asked to encode WebP.
    // Explicitly choose compressed JPEG instead and keep MIME and filename aligned.
    const jpeg = await encodeCanvas(canvas, "image/jpeg", 0.88);
    if (jpeg) return {blob: jpeg, name: "product.jpg"};

    throw new Error("تعذر ضغط الصورة. جرّب صورة JPG أو PNG أخرى");
  } finally {
    release();
    canvas.width = canvas.height = 1;
  }
}

uploadButton.addEventListener("click", async () => {

  if (uploading) return;

  const user = auth.currentUser;

  if (!user || user.uid !== ADMIN_UID) {

    message.textContent =
      "يجب تسجيل الدخول بحساب المدير.";

    return;

  }

  const files = pendingFiles.slice();
  if (urls().length + files.length > MAX_PRODUCT_IMAGES) { message.textContent="الحد الأقصى 12 صورة للمنتج."; return; }
  const file = files[0];

  if (!file) {

    message.textContent = "اختر صورة أولاً.";

    return;

  }

  if (files.some(f=>!f.type.startsWith("image/") || f.size > 20 * 1024 * 1024)) {

    message.textContent =
      "اختر صورة أصغر من 20 ميغابايت.";

    return;

  }

  uploading = true;
  imageInput.dataset.uploading = "1";
  photoSave.disabled = true;
  renderGallery();
  uploadButton.disabled = true;
  saveButton.disabled = true;
  fileInput.disabled = true;

  document.getElementById("cancelEdit").disabled = true;
  document.getElementById("addProduct").disabled = true;

  const list = document.getElementById("productList");
  list.inert = true;

  try {

    message.textContent = "جاري تجهيز الصورة...";

    for (const file of files) {
    const {blob, name} = await compressImage(file);

    const token = await user.getIdToken();

    message.textContent = "جاري التحقق من الصلاحيات...";

    const signatureResponse = await fetch(
      WORKER_URL,
      {
        method: "POST",
        headers: {
          "Authorization": "Bearer " + token,
          "Content-Type": "application/json"
        },
        body: "{}"
      }
    );

    const signed = await signatureResponse.json();

    if (!signatureResponse.ok) {

      throw new Error(
        signed.error || "تعذر الاتصال بخدمة الرفع"
      );

    }

    const formData = new FormData();

    formData.append(
      "file", blob, name
    );

    formData.append("api_key", signed.api_key);

    formData.append("timestamp", signed.timestamp);

    formData.append("signature", signed.signature);

    formData.append(
      "upload_preset",
      signed.upload_preset
    );

    message.textContent = "جاري رفع الصورة...";

    const uploadResponse = await fetch(
      "https://api.cloudinary.com/v1_1/" +
      signed.cloud_name +
      "/image/upload",
      {
        method: "POST",
        body: formData
      }
    );

    const result = await uploadResponse.json();

    if (!uploadResponse.ok || !result.secure_url) {

      throw new Error(
        result.error?.message || "فشل رفع الصورة"
      );

    }

    if (auth.currentUser?.uid !== ADMIN_UID) {
      throw new Error("انتهت جلسة تسجيل الدخول");
    }

    setGallery([...urls(), result.secure_url]);
    pendingFiles.shift();

    if (previewUrl) {
      URL.revokeObjectURL(previewUrl);
      previewUrl = null;
    }

    preview.src = result.secure_url;
    preview.hidden = false;

    message.textContent =
      "تم رفع الصورة بنجاح. اضغط حفظ المنتج.";
    }
    fileInput.value = "";

  } catch (error) {

    message.textContent =
      "تعذر رفع الصورة: " + error.message + ". المتبقي: " + pendingFiles.length + "؛ اضغط الرفع لإعادة المحاولة.";

  } finally {

    uploading = false;
    delete imageInput.dataset.uploading;
    photoSave.disabled = false;
    renderGallery();
    uploadButton.disabled = false;
    saveButton.disabled = false;
    fileInput.disabled = false;

    document.getElementById("cancelEdit").disabled = false;
    document.getElementById("addProduct").disabled = false;

    list.inert = false;

  }

});

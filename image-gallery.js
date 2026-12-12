export const MAX_PRODUCT_IMAGES = 12;

export function safeProductImage(value) {
  if (typeof value !== "string") return "";
  try {
    const url = new URL(value.trim());
    return url.protocol === "https:" && !url.username && !url.password ? url.href : "";
  } catch { return ""; }
}

export function productPhotos(cover, photos) {
  return [...new Set([cover, ...(Array.isArray(photos) ? photos : [])].map(safeProductImage).filter(Boolean))]
    .slice(0, MAX_PRODUCT_IMAGES);
}

export function readPhotoList(value) {
  try {
    const parsed = JSON.parse(value || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function productImageFields(cover, photos) {
  const images = productPhotos(cover, photos);
  return {image: images[0] || "", image_url: images[0] || "", images};
}

export function productThumbnail(cover, thumbnail) {
  return safeProductImage(thumbnail) || safeProductImage(cover);
}

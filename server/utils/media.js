// server/utils/media.js
import { v2 as cloudinary } from "cloudinary";

/** Delete an uploaded file for good. Does nothing for addresses that aren't ours. */
export const destroyMedia = async (url) => {
  const found = url?.match(/\/(image|video|raw)\/upload\/(?:v\d+\/)?(pingup\/.+)$/);
  if (!found) return;
  cloudinary.config({
    cloud_name: process.env.CLOUDINARY_CLOUD_NAME,
    api_key:    process.env.CLOUDINARY_API_KEY,
    api_secret: process.env.CLOUDINARY_API_SECRET,
    secure:     true
  });
  const [, kind, path] = found;
  // Raw files keep their extension as part of the id; pictures and videos don't
  const id = decodeURIComponent(kind === "raw" ? path : path.replace(/\.[^./]+$/, ""));
  await cloudinary.uploader.destroy(id, { resource_type: kind, invalidate: true }).catch(() => {});
};

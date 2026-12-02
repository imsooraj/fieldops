// Every "In designing a finance…" picture in the assets folder, in file order.
const files = import.meta.glob("../../assets/In designing*.jpg", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

export type GalleryImage = { id: string; url: string; label: string };

export const GALLERY_IMAGES: GalleryImage[] = Object.entries(files)
  .sort(([a], [b]) => a.localeCompare(b, undefined, { numeric: true }))
  .map(([, url], index) => ({ id: String(index + 1), url, label: `Image ${index + 1}` }));

export const galleryPath = (id: string) => `/app/gallery/${id}`;

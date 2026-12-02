import { useEffect } from "react";
import { Navigate, useLocation, useNavigate, useParams } from "react-router-dom";

import { GALLERY_IMAGES } from "../gallery-images";
import "./ImageViewPage.css";

/*
 * One image on a page of its own, full screen. The only control is the close
 * button, which goes back to where the person came from.
 */
function ImageViewPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const image = GALLERY_IMAGES.find((entry) => entry.id === id);

  // "default" means this page was opened directly, so there is nothing to go back to.
  const close = () => (location.key === "default" ? navigate("/app/dashboard", { replace: true }) : navigate(-1));

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  if (!image) return <Navigate to="/app/dashboard" replace />;

  return (
    <main className="image-page" aria-label={image.label}>
      <button type="button" className="image-page-close" onClick={close} aria-label="Close image">
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M6 6l12 12M18 6L6 18" />
        </svg>
      </button>
      <h1 className="ui-sr-only">{image.label}</h1>
      <img src={image.url} alt={image.label} />
    </main>
  );
}

export default ImageViewPage;

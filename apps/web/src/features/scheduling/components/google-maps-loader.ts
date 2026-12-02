// The small part of the Maps JavaScript API this app uses.
type LatLng = { lat: number; lng: number };

export type GoogleMarker = {
  setMap(map: unknown): void;
  setLabel(label: unknown): void;
  setIcon(icon: unknown): void;
  setZIndex(index: number): void;
  getPosition(): LatLng | null | undefined;
  addListener(event: string, handler: () => void): void;
};

export type GoogleMaps = {
  Map: new (element: HTMLElement, options: object) => {
    setCenter(point: LatLng): void;
    setZoom(zoom: number): void;
    getZoom(): number | undefined;
    panTo(point: LatLng): void;
    fitBounds(bounds: unknown, padding?: number): void;
  };
  Marker: new (options: object) => GoogleMarker;
  Polyline: new (options: object) => { setMap(map: unknown): void };
  InfoWindow: new () => {
    setContent(content: HTMLElement): void;
    open(options: object): void;
    close(): void;
  };
  LatLngBounds: new () => { extend(point: LatLng): void };
  SymbolPath: { CIRCLE: unknown };
};

type MapsWindow = Window & {
  google?: { maps?: GoogleMaps };
  __fieldopsMapsReady?: () => void;
  // Google calls this when the key is rejected.
  gm_authFailure?: () => void;
};

let pending: Promise<GoogleMaps> | null = null;

// Loads Google's script once, the first time a map is shown.
export function loadGoogleMaps(key: string, onAuthFailure: () => void): Promise<GoogleMaps> {
  const target = window as MapsWindow;

  target.gm_authFailure = onAuthFailure;

  if (target.google?.maps?.Map) return Promise.resolve(target.google.maps);

  pending ??= new Promise<GoogleMaps>((resolve, reject) => {
    const script = document.createElement("script");
    const fail = () => {
      pending = null;
      script.remove();
      reject(new Error("Google Maps could not be loaded"));
    };

    target.__fieldopsMapsReady = () => {
      if (target.google?.maps) resolve(target.google.maps);
      else fail();
    };
    script.src = `https://maps.googleapis.com/maps/api/js?${new URLSearchParams({
      key,
      v: "weekly",
      loading: "async",
      callback: "__fieldopsMapsReady",
    })}`;
    script.async = true;
    script.onerror = fail;
    document.head.appendChild(script);
  });

  return pending;
}

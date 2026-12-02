import { useState } from "react";

import Button from "./Button";
import { Modal } from "./Page";
import { directionsUrl, embedUrl, MAX_MAP_POINTS, type MapPlace } from "./google-maps";

type Props = {
  title: string;
  // One place shows a pin; several show a route in the order given.
  places: MapPlace[];
};

function MapDialog({ title, places, onClose }: Props & { onClose: () => void }) {
  const online = typeof navigator === "undefined" || navigator.onLine;

  return (
    <Modal title={title} className="ui-modal-map" onClose={onClose}>
      {online ? (
        <iframe
          className="map-frame"
          title={title}
          src={embedUrl(places)}
          // Lets a referrer-restricted API key work without exposing the page path.
          referrerPolicy="strict-origin-when-cross-origin"
          allowFullScreen
        />
      ) : (
        <p className="ui-state">The map needs an internet connection.</p>
      )}
      {places.length > MAX_MAP_POINTS && (
        <p className="ui-notice">Only the first {MAX_MAP_POINTS} points are shown.</p>
      )}
      <div className="map-footer">
        <ol>
          {places.map((place, index) => (
            <li key={`${index}-${place.query}`}>{place.label}</li>
          ))}
        </ol>
        {/* The embedded map has no turn-by-turn navigation; phones need the app. */}
        <a className="ui-link" href={directionsUrl(places)} target="_blank" rel="noreferrer">
          Navigate in Google Maps ↗
        </a>
      </div>
    </Modal>
  );
}

// A button that opens the map without leaving the current screen.
export default function MapButton(props: Props & { label?: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <Button variant="secondary" onClick={() => setOpen(true)}>
        {props.label ?? "View map"}
      </Button>
      {open && <MapDialog title={props.title} places={props.places} onClose={() => setOpen(false)} />}
    </>
  );
}

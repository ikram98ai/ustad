"use client";

import "maplibre-gl/dist/maplibre-gl.css";
import "@maplibre/maplibre-gl-leaflet";
import L from "leaflet";
import { useEffect } from "react";
import { useMap } from "react-leaflet";

// CARTO's raster tiles need an API key since September 2026; its vector styles
// still load without one.
const STYLE_URL =
  "https://basemaps.cartocdn.com/gl/positron-gl-style/style.json";
const ATTRIBUTION =
  '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; <a href="https://carto.com/attributions">CARTO</a>';

/** The street map drawn under every Leaflet map in the app. */
const Basemap = () => {
  const map = useMap();

  useEffect(() => {
    const layer = L.maplibreGL({
      style: STYLE_URL,
      attributionControl: false,
    }).addTo(map);
    map.attributionControl?.addAttribution(ATTRIBUTION);

    return () => {
      map.attributionControl?.removeAttribution(ATTRIBUTION);
      layer.remove();
    };
  }, [map]);

  return null;
};

export default Basemap;

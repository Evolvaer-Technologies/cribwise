"use client";

import { useEffect, useRef, useState } from "react";
import type { Map as LeafletMap } from "leaflet";
import { findPlaces, type Place } from "../../lib/area-search";
import "leaflet/dist/leaflet.css";
import "./area-map.css";

type MapProps = { selected: string[]; places: Place[] };

export function AreaMap(props: MapProps) {
  const [attempt, setAttempt] = useState(0);
  return <MapView key={attempt} {...props} retry={() => setAttempt(n => n + 1)} />;
}

function MapView({ selected, places, retry }: MapProps & { retry: () => void }) {
  const resolved = useRef(new Map<string, Place>());
  const container = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<LeafletMap>();
  const [failed, setFailed] = useState(false);
  const [missing, setMissing] = useState<string[]>([]);

  useEffect(() => {
    let disposed = false;
    let instance: LeafletMap | undefined;
    let observer: ResizeObserver | undefined;
    const timeout = setTimeout(() => setFailed(true), 10000);
    import("leaflet").then(L => {
      if (!container.current || disposed) return;
      instance = L.map(container.current, { scrollWheelZoom: false, attributionControl: false });
      L.control.attribution({ prefix: false }).addTo(instance);
      const tiles = L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
        maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors',
      });
      tiles.on("tileerror", () => { if (!container.current?.querySelector(".leaflet-tile-loaded")) setFailed(true); });
      tiles.on("tileload", () => { clearTimeout(timeout); setFailed(false); });
      tiles.addTo(instance);
      observer = new ResizeObserver(() => instance?.invalidateSize());
      observer.observe(container.current);
      setMap(instance);
    }).catch(() => setFailed(true));
    return () => { disposed = true; clearTimeout(timeout); observer?.disconnect(); instance?.remove(); };
  }, []);

  useEffect(() => {
    if (!map) return;
    const controller = new AbortController();
    const { signal } = controller;
    let clear: (() => void) | undefined;
    setMissing([]);
    async function draw(view: LeafletMap) {
      const L = await import("leaflet");
      if (signal.aborted) return;
      const markers = L.layerGroup().addTo(view);
      const bounds = L.latLngBounds([]);
      const fit = () => {
        if (bounds.isValid()) view.fitBounds(bounds, { padding: [32,32], maxZoom: 13, animate: false });
      };
      view.on("resize", fit);
      clear = () => { view.off("resize", fit); markers.remove(); };
      if (!selected.length || view.getZoom() === undefined) view.setView([53.477, -2.248], 12, { animate: false });
      await Promise.all(selected.map(async (name,i) => {
        const matches = (p: Place) => p.name.toLowerCase() === name.toLowerCase();
        let place = places.find(matches) ?? resolved.current.get(name);
        if (!place) {
          const results = await findPlaces(name, AbortSignal.any([signal, AbortSignal.timeout(6000)])).catch(() => []);
          place = results.find(matches);
        }
        if (signal.aborted) return;
        if (!place) return setMissing(names => [...names, name]);
        resolved.current.set(name, place);
        const label = document.createElement("strong");
        label.textContent = name;
        L.marker(place.point, {
          title: name, alt: name,
          icon: L.divIcon({ className: "area-pin", html: String(i + 1), iconSize: [30,30] }),
        }).bindTooltip(label).addTo(markers);
        bounds.extend(place.point);
        fit();
      }));
    }
    void draw(map);
    return () => { controller.abort(); clear?.(); };
  }, [map, selected, places]);

  return <figure className="area-map">
    <div ref={container} role="region" aria-label="Map of selected areas" />
    {(failed || missing.length > 0) && <figcaption>
      <span role="status">
      {failed ? "Map unavailable. You can still choose areas." : "Couldn’t locate " + missing.join(", ") + ". Still selected."}</span>
      {failed && <button type="button" onClick={retry}>Retry map</button>}
    </figcaption>}
  </figure>;
}

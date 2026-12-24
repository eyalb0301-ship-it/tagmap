import type { StyleSpecification } from 'maplibre-gl';
import type { Lang } from '@/i18n';

/**
 * TagMap's own style over OpenFreeMap vector tiles. Neutral charcoal ground tuned to --bg-base, so only game elements carry
 * colour; paths and buildings stay a clear step brighter than the ground because the map is read outdoors.
 * No glyph URL: labels are drawn with the app's own Hebrew font.
 */
export function mapStyle(lang: Lang, font: string): StyleSpecification {
  const label = ['coalesce', ['get', lang === 'he' ? 'name:he' : 'name:en'], ['get', 'name']] as never;
  const width = (z14: number, z18: number) => ['interpolate', ['exponential', 1.5], ['zoom'], 13, z14 * 0.7, 14, z14, 18, z18] as never;
  const cls = (classes: string[]) => ['match', ['get', 'class'], classes, true, false] as never;
  const text = { 'text-font': [font], 'text-max-width': 8 };
  const halo = { 'text-color': '#c3cad3', 'text-halo-color': '#0b0d10', 'text-halo-width': 1.5 };
  const src = { source: 'omt', type: 'fill' as const };
  const line = { source: 'omt', type: 'line' as const, layout: { 'line-cap': 'round' as const, 'line-join': 'round' as const } };
  const MAJOR = ['primary', 'secondary', 'tertiary', 'trunk', 'motorway'];
  return {
    version: 8,
    sources: {
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      topo: { type: 'geojson', data: { type: 'FeatureCollection', features: [] } },
    },
    layers: [
      { id: 'bg', type: 'background', paint: { 'background-color': '#12151a' } },
      { id: 'topo', type: 'line', source: 'topo', paint: { 'line-color': '#39424d', 'line-width': ['get', 'w'] } },
      { ...src, id: 'grass', 'source-layer': 'landcover', filter: cls(['grass', 'farmland']), paint: { 'fill-color': '#17211f' } },
      { ...src, id: 'park', 'source-layer': 'landuse', filter: cls(['park', 'pitch', 'playground', 'cemetery', 'garden']), paint: { 'fill-color': '#1a2724' } },
      { ...src, id: 'parks', 'source-layer': 'park', paint: { 'fill-color': '#192522', 'fill-opacity': 0.6 } },
      { ...src, id: 'wood', 'source-layer': 'landcover', filter: cls(['wood', 'forest']), paint: { 'fill-color': '#1b302a', 'fill-opacity': 0.8 } },
      { ...src, id: 'sand', 'source-layer': 'landcover', filter: cls(['sand']), paint: { 'fill-color': '#2a2820' } },
      { ...src, id: 'water', 'source-layer': 'water', paint: { 'fill-color': '#17324a' } },
      { ...line, id: 'waterway', 'source-layer': 'waterway', paint: { 'line-color': '#17324a', 'line-width': width(1.5, 6) } },
      { ...src, id: 'building', 'source-layer': 'building', minzoom: 14, paint: { 'fill-color': '#262b33', 'fill-outline-color': '#3c4450' } },
      { ...line, id: 'path', 'source-layer': 'transportation', filter: cls(['path', 'track']), paint: { 'line-color': '#7d8792', 'line-width': width(0.7, 2.6), 'line-dasharray': [2, 1.6] } },
      { ...line, id: 'minor', 'source-layer': 'transportation', filter: cls(['minor', 'service', 'busway']), paint: { 'line-color': '#3f4753', 'line-width': width(1.4, 11) } },
      { ...line, id: 'major-case', 'source-layer': 'transportation', filter: cls(MAJOR), paint: { 'line-color': '#0b0d10', 'line-width': width(4, 23) } },
      { ...line, id: 'major', 'source-layer': 'transportation', filter: cls(MAJOR), paint: { 'line-color': '#5c6673', 'line-width': width(2.6, 18) } },
      { ...line, id: 'rail', 'source-layer': 'transportation', filter: cls(['rail', 'transit']), paint: { 'line-color': '#59626d', 'line-width': 1.2, 'line-dasharray': [3, 3] } },
      { id: 'road-name', type: 'symbol', source: 'omt', 'source-layer': 'transportation_name', minzoom: 14, layout: { ...text, 'symbol-placement': 'line', 'text-field': label, 'text-size': 12 }, paint: halo },
      { id: 'water-name', type: 'symbol', source: 'omt', 'source-layer': 'water_name', layout: { ...text, 'text-field': label, 'text-size': 13 }, paint: { ...halo, 'text-color': '#8fb4d2' } },
      { id: 'poi-name', type: 'symbol', source: 'omt', 'source-layer': 'poi', minzoom: 16, filter: ['<', ['get', 'rank'], 12] as never, layout: { ...text, 'text-field': label, 'text-size': 11 }, paint: { ...halo, 'text-color': '#9aa4af' } },
      { id: 'place-name', type: 'symbol', source: 'omt', 'source-layer': 'place', maxzoom: 16, layout: { ...text, 'text-field': label, 'text-size': 14 }, paint: halo },
    ],
  };
}

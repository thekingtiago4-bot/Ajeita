import { Linking, Platform } from 'react-native';

/**
 * Opens the phone's own maps app at a point (no map SDK or API key in the app — DEC-035).
 * Android: geo: intent (any maps app) · iOS: Apple Maps URL · web: OpenStreetMap.
 */
export function mapUrl(p: { lat: number; lng: number }, label: string): string {
  const ll = `${p.lat},${p.lng}`;
  if (Platform.OS === 'android') return `geo:${ll}?q=${ll}(${encodeURIComponent(label)})`;
  if (Platform.OS === 'ios')
    return `http://maps.apple.com/?ll=${ll}&q=${encodeURIComponent(label)}`;
  return `https://www.openstreetmap.org/?mlat=${p.lat}&mlon=${p.lng}#map=16/${p.lat}/${p.lng}`;
}

export function openMap(p: { lat: number; lng: number }, label: string): void {
  void Linking.openURL(mapUrl(p, label)).catch(() => undefined);
}

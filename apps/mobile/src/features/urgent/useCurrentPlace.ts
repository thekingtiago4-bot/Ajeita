import { type LatLng } from '@ajeita/shared';
import * as Location from 'expo-location';
import { useCallback, useState } from 'react';

export type PlaceState =
  | { status: 'idle' | 'locating' }
  | { status: 'denied' | 'error' }
  | { status: 'ok'; point: LatLng; label: string };

/** Current device position + a short street label (best effort). */
export async function currentPosition(): Promise<LatLng | null> {
  const perm = await Location.requestForegroundPermissionsAsync();
  if (perm.status !== Location.PermissionStatus.GRANTED) return null;
  const pos = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
  return { lat: pos.coords.latitude, lng: pos.coords.longitude };
}

export function useCurrentPlace() {
  const [state, setState] = useState<PlaceState>({ status: 'idle' });
  const locate = useCallback(async () => {
    setState({ status: 'locating' });
    try {
      const point = await currentPosition();
      if (!point) return setState({ status: 'denied' });
      let label = 'Minha localização atual';
      try {
        const [place] = await Location.reverseGeocodeAsync({
          latitude: point.lat,
          longitude: point.lng,
        });
        const street = place?.street ?? place?.name;
        if (street) label = [street, place?.streetNumber].filter(Boolean).join(', ');
      } catch {
        // label stays generic: reverse geocoding is optional
      }
      setState({ status: 'ok', point, label });
    } catch {
      setState({ status: 'error' });
    }
  }, []);
  return { state, locate };
}

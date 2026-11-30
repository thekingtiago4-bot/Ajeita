import { Injectable } from '@nestjs/common';
import { type LatLng } from '@ajeita/shared';
import { CITY_CENTROIDS, normalizeCity } from './city-centroids.js';

export const GEOCODING_PROVIDER = Symbol('GEOCODING_PROVIDER');

export interface GeocodeResult {
  point: LatLng;
  precision: 'CITY';
}

export interface GeocodingProvider {
  geocode(address: {
    street: string;
    number: string;
    district: string;
    city: string;
    state: string;
    zip: string;
  }): Promise<GeocodeResult | null>;
}

/**
 * Offline fallback: city centroid. A street-level provider (paid/third-party) needs authorization
 * and will implement the same interface (DEC-025). No address data leaves our servers here.
 */
@Injectable()
export class CityCentroidGeocoder implements GeocodingProvider {
  geocode(a: { city: string; state: string }): Promise<GeocodeResult | null> {
    const hit = CITY_CENTROIDS[normalizeCity(a.city, a.state)];
    return Promise.resolve(hit ? { point: { lat: hit[0], lng: hit[1] }, precision: 'CITY' } : null);
  }
}

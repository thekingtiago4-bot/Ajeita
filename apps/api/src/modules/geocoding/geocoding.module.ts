import { Global, Module } from '@nestjs/common';
import { CityCentroidGeocoder, GEOCODING_PROVIDER } from './geocoding.provider.js';

@Global()
@Module({
  providers: [
    CityCentroidGeocoder,
    { provide: GEOCODING_PROVIDER, useExisting: CityCentroidGeocoder },
  ],
  exports: [GEOCODING_PROVIDER],
})
export class GeocodingModule {}

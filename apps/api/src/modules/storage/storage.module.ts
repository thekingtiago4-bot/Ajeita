import { Global, Module } from '@nestjs/common';
import { LocalStorageProvider, STORAGE_PROVIDER } from './storage.provider.js';

@Global()
@Module({
  providers: [
    LocalStorageProvider,
    { provide: STORAGE_PROVIDER, useExisting: LocalStorageProvider },
  ],
  exports: [STORAGE_PROVIDER],
})
export class StorageModule {}

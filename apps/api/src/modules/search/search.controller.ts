import { Controller, Get, Param, ParseUUIDPipe, Query } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  latLngSchema,
  type PublicProfessionalDto,
  type SearchResultDto,
  searchProfessionalsSchema,
} from '@ajeita/shared';
import { z } from 'zod';
import { ZodPipe } from '../../common/zod-validation.pipe.js';
import { Public } from '../auth/decorators.js';
import { SearchService } from './search.service.js';

const nearQuery = z
  .object({ lat: z.coerce.number().optional(), lng: z.coerce.number().optional() })
  .transform((v) =>
    v.lat !== undefined && v.lng !== undefined
      ? latLngSchema.parse({ lat: v.lat, lng: v.lng })
      : undefined,
  );

/** Public discovery endpoints (no sensitive data; distances are coarse — see publicDistanceKm). */
@Public()
@Throttle({ default: { limit: 60, ttl: 60_000 } })
@Controller()
export class SearchController {
  constructor(private readonly searchService: SearchService) {}

  @Get('search/professionals')
  search(
    @Query(new ZodPipe(searchProfessionalsSchema)) q: z.output<typeof searchProfessionalsSchema>,
  ): Promise<SearchResultDto> {
    return this.searchService.search(q);
  }

  @Get('professionals/:id')
  profile(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Query(new ZodPipe(nearQuery)) near: z.output<typeof nearQuery>,
  ): Promise<PublicProfessionalDto> {
    return this.searchService.publicProfile(id, near);
  }
}

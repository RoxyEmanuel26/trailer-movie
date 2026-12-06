import { cache } from 'react';
import { PersonRepository } from '../repositories/PersonRepository';
import { personPath } from '../public-routes';
import { createMemoryCache } from '../memory-cache';
import { prisma } from '../prisma';

type PublicPersonLookupResult =
  | {
      person: NonNullable<Awaited<ReturnType<typeof PersonRepository.findPublicProfileBySlug>>>;
      canonicalPath: string;
      shouldRedirect: false;
    }
  | {
      person: null;
      canonicalPath: string;
      shouldRedirect: true;
    }
  | null;

const publicPersonCache = createMemoryCache<PublicPersonLookupResult>({
  maxEntries: 1500,
  ttlMs: 30 * 60_000,
});

export class PersonService {
  static getPublicProfile = cache(async (routeParam: string) =>
    publicPersonCache.getOrLoad(routeParam, async () => {
      const canonicalPerson = await PersonRepository.findPublicProfileBySlug(routeParam);
      if (canonicalPerson) {
        return {
          person: canonicalPerson,
          canonicalPath: personPath(canonicalPerson.slug),
          shouldRedirect: false as const,
        };
      }

      const canonicalSlug = await PersonRepository.resolveCanonicalSlug(routeParam, prisma, {
        skipSlugCheck: true,
      });
      if (!canonicalSlug) return null;

      return {
        person: null,
        canonicalPath: personPath(canonicalSlug),
        shouldRedirect: true as const,
      };
    })
  );
}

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
  staleOnErrorMs: 4 * 3_600_000,
});

const collaboratorCache = createMemoryCache<
  Awaited<ReturnType<typeof PersonRepository.findFrequentCollaborators>>
>({
  maxEntries: 1000,
  ttlMs: 6 * 3_600_000,
  staleOnErrorMs: 24 * 3_600_000,
});

const notableDirectorsCache = createMemoryCache<
  Awaited<ReturnType<typeof PersonRepository.listNotableDirectors>>
>({
  maxEntries: 10,
  ttlMs: 6 * 3_600_000,
  staleOnErrorMs: 24 * 3_600_000,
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

  static getFrequentCollaborators = cache(async (personId: string, limit = 6) =>
    collaboratorCache
      .getOrLoad(`${personId}:${limit}`, () =>
        PersonRepository.findFrequentCollaborators(personId, limit),
      )
      .catch(() => []),
  );

  static listNotableDirectors = cache(async (limit = 48) =>
    notableDirectorsCache.getOrLoad(`directors:${limit}`, () =>
      PersonRepository.listNotableDirectors({ skip: 0, take: limit }),
    ),
  );
}

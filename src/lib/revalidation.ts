import { timingSafeEqual } from 'node:crypto';

const PUBLIC_PATH_PREFIXES = [
  '/movie/',
  '/watch/',
  '/movies-like/',
  '/person/',
  '/genre/',
  '/origin/',
  '/year/',
  '/decade/',
  '/upcoming/',
  '/popular/',
  '/tag/',
  '/collection/',
  '/streaming/',
  '/studio/',
  '/theme/',
  '/box-office/',
  '/best-movies/',
  '/trailers/',
] as const;

export function isAllowedRevalidationPath(path: string) {
  if (!path.startsWith('/') || path.includes('?') || path.includes('#') || path.includes('\\')) return false;
  if (path.includes('//') || path.split('/').some((segment) => segment === '..' || segment === '.')) return false;
  return PUBLIC_PATH_PREFIXES.some((prefix) => path.startsWith(prefix) && path.length > prefix.length);
}

export function hasValidRevalidationSecret(request: Request) {
  const expected = process.env.REVALIDATION_SECRET?.trim() || '';
  const authorization = request.headers.get('authorization') || '';
  const received = authorization.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (expected.length < 32 || !received) return false;
  const left = Buffer.from(received);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

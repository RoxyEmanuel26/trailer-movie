#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const http = require('http');
const Module = require('module');
const { pathToFileURL } = require('url');
const { AsyncLocalStorage } = require('async_hooks');

const requestOverloadStore = new AsyncLocalStorage();
globalThis.__movieflixRequestOverloadStore = requestOverloadStore;

function isDatabaseCircuitOpen() {
  const state = globalThis.__movieflixDbCircuitState;
  return Boolean(state && typeof state.openUntilMs === 'number' && state.openUntilMs > Date.now());
}

// Collapse repetitive Next.js RSC stack traces caused by PostgreSQL 57P03 recovery /
// open DB circuit breaker to at most 1 concise line per 15s (never hides real bugs).
(function installTransientDbConsoleDedupe() {
  const RECOVERY_RE =
    /the database system is (?:not yet accepting connections|in recovery mode|starting up|shutting down)|circuit breaker open|Code:\s*`?57P0[123]`?|server (?:has )?closed the connection|ConnectionClosed|DatabaseNotReachable|The movie catalog is temporarily unavailable/i;
  const origConsoleError = console.error.bind(console);
  let lastLoggedAt = 0;
  let suppressed = 0;

  console.error = function (...args) {
    try {
      const text = args
        .map((arg) => {
          if (typeof arg === 'string') return arg;
          if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
          if (arg && typeof arg === 'object' && 'message' in arg) return String(arg.message);
          return '';
        })
        .join(' ');
      if (RECOVERY_RE.test(text)) {
        const now = Date.now();
        if (now - lastLoggedAt < 15_000) {
          suppressed += 1;
          return;
        }
        const skipped = suppressed;
        suppressed = 0;
        lastLoggedAt = now;
        const firstLine = text.replace(/\s+/g, ' ').trim().slice(0, 180);
        origConsoleError(
          `[MovieFlix] PostgreSQL recovering/unavailable (HTTP 503 active${skipped > 0 ? `, suppressed ${skipped} duplicate stack traces` : ''}): ${firstLine}`,
        );
        return;
      }
    } catch {}
    return origConsoleError(...args);
  };
})();

const dir = path.resolve(__dirname);

// 1. Auto-load env files (.env.production.local > .env)
function loadEnvFileSafe(filePath) {
  if (!fs.existsSync(filePath)) return;
  try {
    if (typeof process.loadEnvFile === 'function') {
      process.loadEnvFile(filePath);
      return;
    }
  } catch {}

  try {
    const raw = fs.readFileSync(filePath, 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const idx = trimmed.indexOf('=');
      if (idx > 0) {
        const key = trimmed.slice(0, idx).trim();
        let val = trimmed.slice(idx + 1).trim();
        if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
          val = val.slice(1, -1);
        }
        if (process.env[key] === undefined) {
          process.env[key] = val;
        }
      }
    }
  } catch {}
}

loadEnvFileSafe(path.join(dir, '.env.production.local'));
loadEnvFileSafe(path.join(dir, '.env'));

// 2. Comprehensive pnpm virtual store resolver
// Turbopack extracts synthetic external modules into .next/node_modules/ which breaks pnpm's strict isolation.
// This O(1) resolver bridges any missing transitive dependency (e.g. pino-std-serializers, pg-types, .prisma)
const pnpmDir = path.resolve(dir, 'node_modules', '.pnpm');
const pnpmPackageMap = new Map();

if (fs.existsSync(pnpmDir)) {
  try {
    for (const folder of fs.readdirSync(pnpmDir)) {
      const nm = path.join(pnpmDir, folder, 'node_modules');
      if (fs.existsSync(nm)) {
        for (const pkg of fs.readdirSync(nm)) {
          if (!pnpmPackageMap.has(pkg)) {
            pnpmPackageMap.set(pkg, path.join(nm, pkg));
          }
          if (pkg.startsWith('@')) {
            const scopeDir = path.join(nm, pkg);
            for (const subPkg of fs.readdirSync(scopeDir)) {
              const fullScope = pkg + '/' + subPkg;
              if (!pnpmPackageMap.has(fullScope)) {
                pnpmPackageMap.set(fullScope, path.join(scopeDir, subPkg));
              }
            }
          }
        }
      }
    }
  } catch {}
}

// Ensure .prisma is mapped explicitly
const rootPrisma = path.join(dir, 'node_modules', '.prisma');
if (fs.existsSync(rootPrisma)) {
  pnpmPackageMap.set('.prisma', rootPrisma);
  pnpmPackageMap.set('.prisma/client', path.join(rootPrisma, 'client'));
  pnpmPackageMap.set('.prisma/client/default', path.join(rootPrisma, 'client', 'default.js'));
}

const TURBOPACK_HASH_RE = /^((?:@[^/]+\/)?[^/]+)-[0-9a-f]{16}(\/.*)?$/;

// Auto-create .next/node_modules symlinks for Turbopack hashed externals
// Required because Node.js ESM `await import('pg-4c0d8067d674414d')` bypasses Module._resolveFilename
// and looks directly on disk inside .next/node_modules/.
function ensureTurbopackExternalLinks() {
  const chunksDir = path.join(dir, '.next', 'server', 'chunks');
  const nextNodeModules = path.join(dir, '.next', 'node_modules');
  if (!fs.existsSync(chunksDir)) return;

  const scanRe = /((?:@[a-z0-9._-]+\/)?[a-z0-9._-]+)-[0-9a-f]{16}/g;
  const hashedNames = new Set([
    '@prisma/client-e2ab672a1d5aaaa9',
    'pg-4c0d8067d674414d',
    'pino-2e79642258e38174',
    'sharp-9b5cd53f6851c3b7',
  ]);

  const collectJsFiles = (dirPath, depth = 0) => {
    const out = [];
    if (depth > 2) return out;
    try {
      for (const entry of fs.readdirSync(dirPath, { withFileTypes: true })) {
        const full = path.join(dirPath, entry.name);
        if (entry.isDirectory()) {
          out.push(...collectJsFiles(full, depth + 1));
        } else if (entry.isFile() && entry.name.endsWith('.js')) {
          out.push(full);
        }
      }
    } catch {}
    return out;
  };

  try {
    for (const filePath of collectJsFiles(chunksDir)) {
      const content = fs.readFileSync(filePath, 'utf8');
      let match;
      while ((match = scanRe.exec(content)) !== null) {
        hashedNames.add(match[0]);
      }
    }
  } catch {}

  const pruneBrokenLinks = (rootDir, depth = 0) => {
    if (depth > 1) return;
    let entries;
    try {
      entries = fs.readdirSync(rootDir);
    } catch {
      return;
    }
    for (const name of entries) {
      const full = path.join(rootDir, name);
      try {
        const st = fs.lstatSync(full);
        if (st.isSymbolicLink()) {
          if (!fs.existsSync(full) || !fs.existsSync(path.join(full, 'package.json'))) {
            fs.unlinkSync(full);
          }
        } else if (st.isDirectory() && name.startsWith('@')) {
          pruneBrokenLinks(full, depth + 1);
        }
      } catch {}
    }
  };
  pruneBrokenLinks(nextNodeModules);

  for (const hashedName of hashedNames) {
    const parsed = TURBOPACK_HASH_RE.exec(hashedName);
    if (!parsed) continue;
    const basePkg = parsed[1];
    const directPkgDir = path.join(dir, 'node_modules', basePkg);
    const rawTarget = fs.existsSync(path.join(directPkgDir, 'package.json'))
      ? directPkgDir
      : pnpmPackageMap.get(basePkg) || null;
    if (!rawTarget || !fs.existsSync(rawTarget)) continue;

    let resolvedTarget = rawTarget;
    try {
      resolvedTarget = fs.realpathSync(rawTarget);
    } catch {}

    const linkPath = path.join(nextNodeModules, hashedName);
    // Only keep an existing link when it resolves cleanly to the exact active package target.
    // A dangling symlink (e.g. after pnpm upgrades pg@8.22 -> pg@8.23) fails existsSync()
    // yet still causes symlinkSync() to throw EEXIST unless explicitly unlinked first.
    try {
      const existingStat = fs.lstatSync(linkPath);
      if (
        fs.existsSync(path.join(linkPath, 'package.json')) &&
        fs.realpathSync(linkPath) === resolvedTarget
      ) {
        continue;
      }
      if (existingStat.isSymbolicLink() || existingStat.isFile()) {
        fs.unlinkSync(linkPath);
      } else {
        fs.rmSync(linkPath, { recursive: true, force: true });
      }
    } catch {}

    try {
      fs.mkdirSync(path.dirname(linkPath), { recursive: true });
      fs.symlinkSync(resolvedTarget, linkPath, process.platform === 'win32' ? 'junction' : 'dir');
    } catch (linkErr) {
      try {
        fs.rmSync(linkPath, { recursive: true, force: true });
        fs.cpSync(resolvedTarget, linkPath, { recursive: true });
      } catch (cpErr) {
        console.warn(
          `[MovieFlix] Failed to link Turbopack external ${hashedName}:`,
          (cpErr && cpErr.message) || (linkErr && linkErr.message) || linkErr,
        );
      }
    }
  }
}

// 2b. Zero-disk in-memory ESM + CJS resolver hook (Node 22.15+ / 24+)
// Intercepts Turbopack hashed externals (e.g. `await import('pg-4c0d8067d674414d')`)
// directly in RAM without writing symlinks to `.next/node_modules/`, so the server
// still boots and resolves `pg`, `@prisma/client`, `pino`, and `sharp` even if the
// host filesystem is temporarily read-only or reports ENOSPC.
const rootPackageJsonUrl = pathToFileURL(path.join(dir, 'package.json')).href;

function installInMemoryTurbopackResolverHook() {
  if (typeof Module.registerHooks !== 'function') return false;
  Module.registerHooks({
    resolve(specifier, context, nextResolve) {
      if (typeof specifier === 'string') {
        const hashMatch = TURBOPACK_HASH_RE.exec(specifier);
        if (hashMatch) {
          const basePkg = hashMatch[1];
          const subPath = hashMatch[2] || '';
          const stripped = basePkg + subPath;
          try {
            return nextResolve(stripped, { ...context, parentURL: rootPackageJsonUrl });
          } catch {}

          const mappedPkg = pnpmPackageMap.get(basePkg);
          if (mappedPkg) {
            const parentDir = basePkg.startsWith('@')
              ? path.dirname(path.dirname(mappedPkg))
              : path.dirname(mappedPkg);
            const mappedParentUrl = pathToFileURL(path.join(parentDir, 'package.json')).href;
            try {
              return nextResolve(stripped, { ...context, parentURL: mappedParentUrl });
            } catch {}
            if (subPath) {
              try {
                const candidate = path.join(mappedPkg, subPath.replace(/^\/+/, ''));
                return nextResolve(pathToFileURL(candidate).href, context);
              } catch {}
            }
          }
        }
      }

      try {
        return nextResolve(specifier, context);
      } catch (err) {
        if (
          typeof specifier === 'string' &&
          !specifier.startsWith('.') &&
          !specifier.startsWith('/') &&
          !specifier.startsWith('file:') &&
          !specifier.startsWith('node:')
        ) {
          const parts = specifier.split('/');
          const pkgName = specifier.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
          const mappedPkg = pnpmPackageMap.get(pkgName);
          if (mappedPkg) {
            const parentDir = pkgName.startsWith('@')
              ? path.dirname(path.dirname(mappedPkg))
              : path.dirname(mappedPkg);
            const mappedParentUrl = pathToFileURL(path.join(parentDir, 'package.json')).href;
            try {
              return nextResolve(specifier, { ...context, parentURL: mappedParentUrl });
            } catch {}
          }
        }
        throw err;
      }
    },
  });
  return true;
}

const hasInMemoryResolverHook = installInMemoryTurbopackResolverHook();

// Fallback for legacy Node < 22.15 without Module.registerHooks: create disk symlinks
if (!hasInMemoryResolverHook) {
  ensureTurbopackExternalLinks();
}

const origResolve = Module._resolveFilename;
Module._resolveFilename = function (request, parent, isMain, options) {
  try {
    return origResolve.call(this, request, parent, isMain, options);
  } catch (err) {
    if (err.code === 'MODULE_NOT_FOUND') {
      const matched = pnpmPackageMap.get(request);
      if (matched) {
        try {
          return origResolve.call(this, matched, parent, isMain, options);
        } catch {}
      }

      const hashMatch = typeof request === 'string' ? TURBOPACK_HASH_RE.exec(request) : null;
      if (hashMatch) {
        const basePkg = hashMatch[1];
        const subPath = hashMatch[2] || '';
        const strippedRequest = basePkg + subPath;
        try {
          return origResolve.call(this, strippedRequest, parent, isMain, options);
        } catch {}
        const mappedPkg = pnpmPackageMap.get(basePkg);
        if (mappedPkg) {
          try {
            return origResolve.call(this, mappedPkg + subPath, parent, isMain, options);
          } catch {}
        }
      }
    }
    throw err;
  }
};

// 3. Public HTML Edge & Browser Cache-Control Optimizer
// Because RootLayout uses force-dynamic so builds succeed without a live database,
// Next.js defaults HTML responses to `private, no-cache, no-store`. We upgrade public
// 200 OK indexable HTML responses to public SWR caching for Cloudflare & crawlers.
const NON_CACHEABLE_PREFIXES = [
  '/api',
  '/admin',
  '/embed',
  '/login',
  '/search',
  '/tonight',
  '/watchlist',
  '/monitoring',
  '/person-not-found',
  '/_next',
  '/sitemap.xml',
  '/sitemaps',
  '/feed.xml',
  '/robots.txt',
  '/llms.txt',
  '/indexnow-key.txt',
  '/manifest.webmanifest',
];

const LONG_TTL_PREFIXES = [
  '/movie/',
  '/movies-like/',
  '/collection/',
  '/person/',
  '/about',
  '/methodology',
  '/privacy',
  '/terms',
  '/contact',
  '/dmca',
];

function getPublicCachePolicy(pathname) {
  for (const prefix of NON_CACHEABLE_PREFIXES) {
    if (pathname === prefix || pathname.startsWith(prefix + '/')) {
      return null;
    }
  }
  for (const prefix of LONG_TTL_PREFIXES) {
    const isMatch = prefix.endsWith('/')
      ? pathname.startsWith(prefix)
      : pathname === prefix || pathname.startsWith(prefix + '/');
    if (isMatch) {
      return {
        browserAndEdge: 'public, max-age=60, s-maxage=3600, stale-while-revalidate=86400, stale-if-error=86400',
        cdnOnly: 'public, max-age=3600, stale-while-revalidate=86400, stale-if-error=86400',
      };
    }
  }
  return {
    browserAndEdge: 'public, max-age=30, s-maxage=600, stale-while-revalidate=3600, stale-if-error=86400',
    cdnOnly: 'public, max-age=600, stale-while-revalidate=3600, stale-if-error=86400',
  };
}

let nextValidateFlightRouterState = null;
try {
  nextValidateFlightRouterState = require('next/dist/server/app-render/parse-and-validate-flight-router-state')
    .parseAndValidateFlightRouterState;
} catch {}

function isValidRouterStateHeader(rawVal) {
  if (rawVal === undefined) return true;
  if (typeof nextValidateFlightRouterState === 'function') {
    try {
      nextValidateFlightRouterState(rawVal);
      return true;
    } catch {
      return false;
    }
  }
  if (Array.isArray(rawVal) || typeof rawVal !== 'string' || !rawVal || rawVal.length > 40_000) {
    return false;
  }
  try {
    const parsed = JSON.parse(decodeURIComponent(rawVal));
    return Array.isArray(parsed) && parsed.length >= 2 && parsed.length <= 6;
  } catch {
    return false;
  }
}

function installPublicCacheHeaderHook() {
  const origEmit = http.Server.prototype.emit;
  http.Server.prototype.emit = function (event, req, res) {
    if (event === 'request' && req && res) {
      // Reject malformed/fuzzed/legacy Next-Router-State-Tree headers before Next.js
      // app-render throws noisy 500 stack traces ("The router state header was sent
      // but could not be parsed."). Returning 400 text/plain causes stale Next.js
      // browser tabs to fall back cleanly to MPA navigation while blocking scanners
      // with zero DB/SSR overhead.
      const rawRouterState = req.headers && req.headers['next-router-state-tree'];
      if (rawRouterState !== undefined && !isValidRouterStateHeader(rawRouterState)) {
        if (req.headers['rsc'] !== undefined) {
          res.statusCode = 400;
          res.setHeader('Content-Type', 'text/plain; charset=utf-8');
          res.setHeader('Cache-Control', 'no-store');
          res.setHeader('X-Robots-Tag', 'noindex, nofollow');
          res.end('Invalid router state header');
          return true;
        }
        delete req.headers['next-router-state-tree'];
      }
      res.__movieflixReq = req;
      const overloadCtx = { transientOverload: false };
      res.__movieflixOverloadCtx = overloadCtx;
      return requestOverloadStore.run(overloadCtx, () => origEmit.apply(this, arguments));
    }
    return origEmit.apply(this, arguments);
  };

  const origWriteHead = http.ServerResponse.prototype.writeHead;
  http.ServerResponse.prototype.writeHead = function (statusCode, statusMessage, headers) {
    let nextArgs = arguments;
    try {
      const req = this.__movieflixReq;
      const code = typeof statusCode === 'number' ? statusCode : this.statusCode;

      // SEO Protection: if a public request hit a transient catalog queue overload (53300/57014),
      // upgrade Next.js's 500 error boundary status to 503 Service Unavailable + Retry-After: 10
      // + Cache-Control: no-store so Googlebot/Bingbot retry politely without ranking drops.
      const overloadCtx = this.__movieflixOverloadCtx;
      if (req && code === 500 && overloadCtx && overloadCtx.transientOverload) {
        const hdrArgIndex =
          typeof statusMessage === 'object' && statusMessage !== null
            ? 1
            : typeof headers === 'object' && headers !== null
              ? 2
              : -1;
        const rawHdrArg = hdrArgIndex === 1 ? statusMessage : hdrArgIndex === 2 ? headers : null;
        if (!Array.isArray(rawHdrArg)) {
          const hdrObj = rawHdrArg ? { ...rawHdrArg } : null;
          const setOverloadHdr = (name, value) => {
            if (hdrObj) {
              for (const k of Object.keys(hdrObj)) {
                if (k.toLowerCase() === name.toLowerCase()) delete hdrObj[k];
              }
            }
            this.setHeader(name, value);
          };
          this.statusCode = 503;
          const retryAfter = String(
            overloadCtx.retryAfterSec || (isDatabaseCircuitOpen() ? 15 : 10),
          );
          setOverloadHdr('Retry-After', retryAfter);
          setOverloadHdr('Cache-Control', 'no-store');
          setOverloadHdr('CDN-Cache-Control', 'no-store');
          setOverloadHdr('Cloudflare-CDN-Cache-Control', 'no-store');
          nextArgs = Array.from(arguments);
          if (typeof nextArgs[0] === 'number') {
            nextArgs[0] = 503;
          }
          if (typeof nextArgs[1] === 'string') {
            nextArgs[1] = 'Service Unavailable';
          }
          if (hdrObj && hdrArgIndex >= 0) {
            nextArgs[hdrArgIndex] = hdrObj;
          }
          return origWriteHead.apply(this, nextArgs);
        }
      }
      if (req && (req.method === 'GET' || req.method === 'HEAD')) {
        const rawUrl = req.url || '/';
        const qIndex = rawUrl.indexOf('?');
        const pathname = (qIndex >= 0 ? rawUrl.slice(0, qIndex) : rawUrl).replace(/\/{2,}/g, '/');
        const search = qIndex >= 0 ? rawUrl.slice(qIndex + 1) : '';
        const isRsc =
          req.headers['rsc'] === '1' ||
          Boolean(req.headers['next-router-prefetch']) ||
          Boolean(req.headers['next-router-segment-prefetch']) ||
          /(?:^|&)_rsc=/.test(search);

        if (isRsc) {
          // Never allow Cloudflare or intermediary proxies to cache ANY RSC Flight response
          // (200 text/x-component OR 307 ?_rsc redirect) under a public HTML URL
          // (Cloudflare ignores `Vary: RSC`).
          const hdrArgIndex =
            typeof statusMessage === 'object' && statusMessage !== null
              ? 1
              : typeof headers === 'object' && headers !== null
                ? 2
                : -1;
          const rawHdrArg = hdrArgIndex === 1 ? statusMessage : hdrArgIndex === 2 ? headers : null;
          if (!Array.isArray(rawHdrArg)) {
            const hdrObj = rawHdrArg ? { ...rawHdrArg } : null;
            const setRscHdr = (name, value) => {
              if (hdrObj) {
                for (const k of Object.keys(hdrObj)) {
                  if (k.toLowerCase() === name.toLowerCase()) delete hdrObj[k];
                }
              }
              this.setHeader(name, value);
            };
            setRscHdr('Cache-Control', 'private, no-store');
            setRscHdr('CDN-Cache-Control', 'no-store');
            setRscHdr('Cloudflare-CDN-Cache-Control', 'no-store');
            if (hdrObj && hdrArgIndex >= 0) {
              nextArgs = Array.from(arguments);
              nextArgs[hdrArgIndex] = hdrObj;
            }
          }
          return origWriteHead.apply(this, nextArgs);
        }

        if (code === 200) {
          const cookieHeader = req.headers['cookie'] || '';
          const hasAuthCookie =
            cookieHeader.includes('trailer-movie.session_token') ||
            cookieHeader.includes('better-auth.session_token');
          const hasAuthHeader = Boolean(req.headers['authorization']);

          if (!hasAuthCookie && !hasAuthHeader) {
          const policy = getPublicCachePolicy(pathname);
          if (policy) {
            const hdrArgIndex =
              typeof statusMessage === 'object' && statusMessage !== null
                ? 1
                : typeof headers === 'object' && headers !== null
                  ? 2
                  : -1;
            const rawHdrArg = hdrArgIndex === 1 ? statusMessage : hdrArgIndex === 2 ? headers : null;
            // Bail out cleanly if Node's flat-array headers form was passed to writeHead.
            if (Array.isArray(rawHdrArg)) {
              return origWriteHead.apply(this, arguments);
            }
            const hdrObj = rawHdrArg ? { ...rawHdrArg } : null;

            const getHdr = (name) => {
              const lower = name.toLowerCase();
              if (hdrObj) {
                for (const k of Object.keys(hdrObj)) {
                  if (k.toLowerCase() === lower) return String(hdrObj[k]);
                }
              }
              const existing = this.getHeader(name);
              return existing ? String(existing) : '';
            };

            const setHdr = (name, value) => {
              if (hdrObj) {
                for (const k of Object.keys(hdrObj)) {
                  if (k.toLowerCase() === name.toLowerCase()) {
                    delete hdrObj[k];
                  }
                }
              }
              this.setHeader(name, value);
            };

            const contentType = getHdr('content-type').toLowerCase();
            const robotsTag = getHdr('x-robots-tag').toLowerCase();
            const setCookie = getHdr('set-cookie');
            const isDegraded = getHdr('x-movieflix-degraded') === '1';
            if (contentType.startsWith('text/html') && !robotsTag.includes('noindex') && !setCookie && !isDegraded) {
              setHdr('Cache-Control', policy.browserAndEdge);
              setHdr('CDN-Cache-Control', policy.cdnOnly);
              setHdr('Cloudflare-CDN-Cache-Control', policy.cdnOnly);
              const existingVary = getHdr('vary')
                .split(',')
                .map((v) => v.trim())
                .filter(Boolean);
              const requiredVary = [
                'RSC',
                'Next-Router-State-Tree',
                'Next-Router-Prefetch',
                'Next-Router-Segment-Prefetch',
                'Next-Url',
                'Accept-Encoding',
              ];
              const varyMap = new Map();
              for (const token of [...existingVary, ...requiredVary]) {
                const lower = token.toLowerCase();
                if (!varyMap.has(lower)) varyMap.set(lower, token);
              }
              setHdr('Vary', Array.from(varyMap.values()).join(', '));
              if (hdrObj && hdrArgIndex >= 0) {
                nextArgs = Array.from(arguments);
                nextArgs[hdrArgIndex] = hdrObj;
              }
            }
          }
        }
        }
      }
    } catch {}
    return origWriteHead.apply(this, nextArgs);
  };
}

installPublicCacheHeaderHook();

// 4. Gentle Background Sitemap Warmer & Local Force-Rebuilder
function fetchLocalText(port, urlPath, hostHeader, originToken, revalidationSecret, discardBody = false) {
  return new Promise((resolve, reject) => {
    const req = http.get(
      {
        hostname: '127.0.0.1',
        port,
        path: urlPath,
        timeout: 120_000,
        headers: {
          Host: hostHeader,
          'User-Agent': 'MovieFlix-Sitemap-Warmer/1.0',
          ...(originToken ? { 'x-movieflix-origin-token': originToken } : {}),
          ...(revalidationSecret ? { Authorization: `Bearer ${revalidationSecret}` } : {}),
        },
      },
      (res) => {
        res.on('error', reject);
        if (discardBody) {
          res.resume();
          res.on('end', () => {
            if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
              resolve('');
            } else {
              reject(new Error(`HTTP ${res.statusCode} for ${urlPath}`));
            }
          });
          return;
        }
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => {
          body += chunk;
        });
        res.on('end', () => {
          if (res.statusCode && res.statusCode >= 200 && res.statusCode < 300) {
            resolve(body);
          } else {
            reject(new Error(`HTTP ${res.statusCode} for ${urlPath}`));
          }
        });
      },
    );
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error(`Timeout warming ${urlPath}`));
    });
  });
}

function scheduleSitemapWarmup(port) {
  const appUrl = process.env.NEXT_PUBLIC_APP_URL || 'https://www.movieflix.site';
  let hostHeader = 'www.movieflix.site';
  try {
    hostHeader = new URL(appUrl).host;
  } catch {}
  const originToken = process.env.ORIGIN_GATE_SECRET || '';
  const revalidationSecret = process.env.REVALIDATION_SECRET || '';
  const FORCE_COOLDOWN_MS = 10 * 60_000;
  let warmupRunning = false;
  let pendingForceRefresh = false;
  let bootRetryScheduled = false;
  let debounceTimer = null;
  let cooldownTimer = null;
  let lastForceRebuildAt = 0;

  const scheduleDeferredForce = (delayMs) => {
    if (cooldownTimer) return;
    cooldownTimer = setTimeout(() => {
      cooldownTimer = null;
      void runWarmup(true);
    }, Math.max(1_000, delayMs)).unref();
  };

  const runWarmup = async (forceRefresh = false) => {
    if (isDatabaseCircuitOpen()) {
      console.warn('[MovieFlix] Background sitemap warmup deferred: PostgreSQL circuit breaker open');
      if (forceRefresh) {
        scheduleDeferredForce(60_000);
      } else if (!bootRetryScheduled) {
        bootRetryScheduled = true;
        setTimeout(() => {
          bootRetryScheduled = false;
          void runWarmup(false);
        }, 60_000).unref();
      }
      return;
    }
    if (warmupRunning) {
      if (forceRefresh) pendingForceRefresh = true;
      return;
    }
    if (forceRefresh) {
      const elapsed = Date.now() - lastForceRebuildAt;
      if (lastForceRebuildAt > 0 && elapsed < FORCE_COOLDOWN_MS) {
        scheduleDeferredForce(FORCE_COOLDOWN_MS - elapsed);
        return;
      }
    }
    warmupRunning = true;
    try {
      const secretToUse = forceRefresh ? revalidationSecret : '';
      const indexXml = await fetchLocalText(port, '/sitemap.xml', hostHeader, originToken, secretToUse, false);
      const shardEntries = [
        ...indexXml.matchAll(/<sitemap><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?<\/sitemap>/g),
      ].map((m) => ({ loc: m[1].replace(/&amp;/g, '&'), lastmod: m[2] || null }));
      const locMatches = shardEntries.length > 0
        ? shardEntries
        : [...indexXml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => ({ loc: m[1].replace(/&amp;/g, '&'), lastmod: null }));
      const MOVIE_SHARD_PATH_RE = /^\/sitemaps\/movies-\d+$/;
      const movieShards = locMatches.filter((entry) => {
        try {
          return MOVIE_SHARD_PATH_RE.test(new URL(entry.loc).pathname);
        } catch {
          return false;
        }
      });
      const hottestMovieShard = movieShards[0]?.loc || '';
      const recentCutoffMs = Date.now() - 6 * 3600 * 1000;

      let hotShardsAttempted = 0;
      let hotShardsSucceeded = 0;

      for (const entry of locMatches) {
        let isHotShard = false;
        try {
          const parsed = new URL(entry.loc);
          const lastModMs = entry.lastmod ? Date.parse(entry.lastmod) : NaN;
          const modifiedRecently =
            MOVIE_SHARD_PATH_RE.test(parsed.pathname) &&
            Number.isFinite(lastModMs) &&
            lastModMs >= recentCutoffMs;
          // Force-refresh /sitemaps/fresh, /sitemaps/core, /sitemaps/guides, /sitemaps/movies-0
          // (popularity-ordered hottest shard), and any movie shard modified in the last 6h.
          isHotShard =
            parsed.pathname === '/sitemaps/fresh' ||
            parsed.pathname === '/sitemaps/core' ||
            parsed.pathname === '/sitemaps/guides' ||
            entry.loc === hottestMovieShard ||
            modifiedRecently;
          if (isHotShard) hotShardsAttempted += 1;
          await fetchLocalText(
            port,
            parsed.pathname,
            hostHeader,
            originToken,
            forceRefresh && isHotShard ? revalidationSecret : '',
            true,
          );
          if (isHotShard) hotShardsSucceeded += 1;
          // Pause 2s between shards to keep CPU and DB load minimal
          await new Promise((r) => setTimeout(r, 2000));
        } catch {}
      }
      if (forceRefresh && (hotShardsAttempted === 0 || hotShardsSucceeded === hotShardsAttempted)) {
        lastForceRebuildAt = Date.now();
      }
      console.log(
        `[MovieFlix] Background sitemap cache ${forceRefresh ? 'rebuilt' : 'warmed'} (${locMatches.length} shards ready).`,
      );
    } catch (err) {
      console.warn('[MovieFlix] Background sitemap warmup skipped:', err && err.message ? err.message : err);
      if (!forceRefresh && !bootRetryScheduled) {
        bootRetryScheduled = true;
        setTimeout(() => {
          void runWarmup(false);
        }, 45_000).unref();
      }
    } finally {
      warmupRunning = false;
      if (pendingForceRefresh) {
        pendingForceRefresh = false;
        void runWarmup(true);
      }
    }
  };

  global.__movieflixTriggerSitemapRefresh = () => {
    if (debounceTimer) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void runWarmup(true);
    }, 10_000).unref();
  };

  const warmCoreHubs = async () => {
    const corePaths = [
      '/',
      '/in-theaters',
      '/stats',
      '/upcoming',
      '/collections',
      '/studios',
      '/themes',
      '/movies/under-90-minutes',
      '/years',
      '/countries',
      '/genres',
      '/streaming',
      '/popular',
      '/llms.txt',
      '/llms-full.txt',
      '/feed.xml',
    ];
    for (const p of corePaths) {
      if (isDatabaseCircuitOpen()) break;
      try {
        await fetchLocalText(port, p, hostHeader, originToken, '', true);
        await new Promise((r) => setTimeout(r, 800));
      } catch {}
    }
  };

  const runDailySeoMaintenanceIfEnabled = () => {
    if (process.env.ENABLE_AUTO_SEO_MAINTENANCE !== 'true' || !revalidationSecret) return;
    try {
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/internal/seo-maintain',
          method: 'POST',
          headers: {
            Host: hostHeader,
            'Content-Type': 'application/json',
            Authorization: `Bearer ${revalidationSecret}`,
            ...(originToken ? { 'x-movieflix-origin-token': originToken } : {}),
          },
          timeout: 120_000,
        },
        (res) => {
          let body = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            if (body.length < 4096) body += chunk;
          });
          res.on('error', () => {});
          res.on('end', () => {
            try {
              const data = JSON.parse(body);
              console.log(
                `[MovieFlix] Daily SEO maintenance completed: promoted=${data?.upcoming?.promotedCount ?? 0}, franchises=${data?.franchises?.updatedCount ?? 0}, indexNow=${data?.indexNow?.submitted ?? 0}`,
              );
            } catch {
              console.log(`[MovieFlix] Daily SEO maintenance finished (HTTP ${res.statusCode}).`);
            }
          });
        },
      );
      req.on('timeout', () => req.destroy());
      req.on('error', () => {});
      req.write(JSON.stringify({ dryRun: false, submitIndexNow: true }));
      req.end();
    } catch {}
  };

  const callInternalAutoImport = (method, payload, timeoutMs) =>
    new Promise((resolve, reject) => {
      const bodyStr = payload ? JSON.stringify(payload) : null;
      const req = http.request(
        {
          hostname: '127.0.0.1',
          port,
          path: '/api/internal/auto-import',
          method,
          headers: {
            Host: hostHeader,
            Authorization: `Bearer ${revalidationSecret}`,
            ...(originToken ? { 'x-movieflix-origin-token': originToken } : {}),
            ...(bodyStr
              ? {
                  'Content-Type': 'application/json',
                  'Content-Length': Buffer.byteLength(bodyStr),
                }
              : {}),
          },
          timeout: timeoutMs,
        },
        (res) => {
          let raw = '';
          res.setEncoding('utf8');
          res.on('data', (chunk) => {
            if (raw.length < 262_144) raw += chunk;
          });
          res.on('error', reject);
          res.on('end', () => {
            try {
              resolve({ statusCode: res.statusCode || 0, data: JSON.parse(raw) });
            } catch {
              resolve({ statusCode: res.statusCode || 0, data: null });
            }
          });
        },
      );
      req.on('error', reject);
      req.on('timeout', () => req.destroy(new Error(`Timeout calling ${method} /api/internal/auto-import`)));
      if (bodyStr) req.write(bodyStr);
      req.end();
    });

  let autoImportTickBusy = false;
  let lastDrainCheckAt = 0;

  const runAutoImportSchedulerTick = async () => {
    if (process.env.ENABLE_AUTO_DAILY_IMPORT !== 'true' || !revalidationSecret) return;
    if (isDatabaseCircuitOpen()) return;
    if (autoImportTickBusy) return;
    autoImportTickBusy = true;
    try {
      const statusRes = await callInternalAutoImport('GET', null, 15_000);
      if (statusRes.statusCode !== 200 || !statusRes.data) return;
      const status = statusRes.data;
      if (!status.enabled || status.inProgress) return;

      if (status.dailyDue) {
        console.log(
          `[MovieFlix] Starting scheduled daily TMDB auto-import & SEO sync (slot=${status.currentSlotDate})...`,
        );
        const runRes = await callInternalAutoImport('POST', { mode: 'daily' }, 25 * 60_000);
        lastDrainCheckAt = Date.now();
        const s = runRes.data;
        if (s && !s.skipped) {
          console.log(
            `[MovieFlix] Daily auto-import finished: batchCreated=${s.batchCreated}, draftsQueued=${s.releasedDraftsQueued}, completed=${s.completed}, published=${s.publishedMovieCount}, upcoming=${s.seo?.upcomingPromoted ?? 0}, franchises=${s.seo?.franchisesActivated ?? 0}, indexNow=${s.seo?.indexNowSubmitted ?? 0}, remaining=${s.remainingJobs}`,
          );
        }
        return;
      }

      // Gently drain any queued manual batches or remaining daily items every 30 minutes
      if (Date.now() - lastDrainCheckAt >= 30 * 60_000) {
        lastDrainCheckAt = Date.now();
        const drainRes = await callInternalAutoImport('POST', { mode: 'drain' }, 25 * 60_000);
        const s = drainRes.data;
        if (s && !s.skipped) {
          console.log(
            `[MovieFlix] Auto-worker drain finished: completed=${s.completed}, published=${s.publishedMovieCount}, indexNow=${s.seo?.indexNowSubmitted ?? 0}, remaining=${s.remainingJobs}`,
          );
        }
      }
    } catch (err) {
      console.warn(
        '[MovieFlix] Auto-import scheduler tick deferred:',
        err && err.message ? err.message : err,
      );
    } finally {
      autoImportTickBusy = false;
    }
  };

  setTimeout(() => {
    // Warm sitemap index & /sitemaps/core FIRST so public-data snapshots
    // (`indexable-facet-guides.json`, `streaming-group-counts.json`) exist on disk
    // before warming hub pages and `/llms.txt`.
    void runWarmup(false).finally(() => warmCoreHubs());
    // Periodic check only regenerates genuinely expired sitemap snapshots; real catalog
    // mutations (daily auto-import, drain, admin edits) call __movieflixTriggerSitemapRefresh().
    setInterval(() => {
      void runWarmup(false);
    }, 6 * 3600 * 1000).unref();

    if (process.env.ENABLE_AUTO_DAILY_IMPORT === 'true' && revalidationSecret) {
      // Wait 3 minutes after boot so core hubs & initial sitemap warmup finish first,
      // then check daily slot & pending manual queue every 15 minutes (restart-proof).
      setTimeout(() => {
        void runAutoImportSchedulerTick();
        setInterval(() => {
          void runAutoImportSchedulerTick();
        }, 15 * 60_000).unref();
      }, 180_000).unref();
    } else if (process.env.ENABLE_AUTO_SEO_MAINTENANCE === 'true') {
      setInterval(() => {
        runDailySeoMaintenanceIfEnabled();
      }, 24 * 3600 * 1000).unref();
    }
  }, 15_000).unref();
}

// 5. Periodic Async Disk Housekeeper (prevents cache bloat on small VPS/Pterodactyl disks)
const ACTIVE_SITEMAP_PREFIX = 'v8-';

async function collectFilesRecursive(rootDir, maxDepth = 4, depth = 0, out = []) {
  if (depth > maxDepth) return out;
  let entries;
  try {
    entries = await fs.promises.readdir(rootDir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const entry of entries) {
    const fullPath = path.join(rootDir, entry.name);
    if (entry.isDirectory()) {
      await collectFilesRecursive(fullPath, maxDepth, depth + 1, out);
    } else if (entry.isFile()) {
      try {
        const info = await fs.promises.stat(fullPath);
        out.push({ path: fullPath, name: entry.name, size: info.size, mtimeMs: info.mtimeMs });
      } catch {}
    }
  }
  return out;
}

async function runDiskHousekeeping() {
  const fsp = fs.promises;
  let removedFiles = 0;
  let reclaimedBytes = 0;
  const now = Date.now();

  const unlinkSafe = async (filePath, knownSize = 0) => {
    try {
      let size = knownSize;
      if (!size) {
        const info = await fsp.stat(filePath);
        size = info.size;
      }
      await fsp.unlink(filePath);
      removedFiles += 1;
      reclaimedBytes += size;
    } catch {}
  };

  // 1. Remove build/dev-only Next.js caches and any leftover runtime ISR route-cache
  // (runtime ISR stays in bounded 64 MB RAM LRU via experimental.isrFlushToDisk: false
  // so small VPS/Pterodactyl 3 GiB disks can never fill up from bot crawls)
  const ephemeralNextDirs = [
    path.join(dir, '.next', 'dev'),
    path.join(dir, '.next', 'cache', 'turbopack'),
    path.join(dir, '.next', 'cache', 'webpack'),
    path.join(dir, '.next', 'cache', 'swc'),
    path.join(dir, '.next', 'server', 'route-cache'),
  ];
  for (const target of ephemeralNextDirs) {
    try {
      if (fs.existsSync(target)) {
        const files = await collectFilesRecursive(target, 6);
        for (const f of files) reclaimedBytes += f.size;
        removedFiles += files.length || 1;
        await fsp.rm(target, { recursive: true, force: true });
      }
    } catch {}
  }

  // 2. Bound .next/cache/fetch-cache (Next.js never GCs expired fetch-cache entries)
  const fetchCacheDir = path.join(dir, '.next', 'cache', 'fetch-cache');
  const fetchCacheFiles = (await collectFilesRecursive(fetchCacheDir, 2)).filter(
    (f) => f.name !== 'tags-manifest.json',
  );
  const fetchCutoffMs = now - 2 * 3600 * 1000;
  const survivors = [];
  for (const file of fetchCacheFiles) {
    if (file.mtimeMs < fetchCutoffMs) {
      await unlinkSafe(file.path, file.size);
    } else {
      survivors.push(file);
    }
  }
  const MAX_FETCH_CACHE_FILES = 400;
  const MAX_FETCH_CACHE_BYTES = 20 * 1024 * 1024;
  let totalBytes = survivors.reduce((acc, f) => acc + f.size, 0);
  if (survivors.length > MAX_FETCH_CACHE_FILES || totalBytes > MAX_FETCH_CACHE_BYTES) {
    survivors.sort((a, b) => a.mtimeMs - b.mtimeMs);
    let remaining = survivors.length;
    for (const file of survivors) {
      if (remaining <= MAX_FETCH_CACHE_FILES && totalBytes <= MAX_FETCH_CACHE_BYTES) break;
      await unlinkSafe(file.path, file.size);
      remaining -= 1;
      totalBytes -= file.size;
    }
  }

  const pruneEmptyDirs = async (rootDir, depth = 0) => {
    if (depth > 3) return;
    let entries;
    try {
      entries = await fsp.readdir(rootDir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        const sub = path.join(rootDir, entry.name);
        await pruneEmptyDirs(sub, depth + 1);
        try {
          const remaining = await fsp.readdir(sub);
          if (remaining.length === 0) await fsp.rmdir(sub);
        } catch {}
      }
    }
  };

  // 3. Prune any stale .next/cache/images entries older than 24 hours
  const imageCacheDir = path.join(dir, '.next', 'cache', 'images');
  const imageCutoffMs = now - 24 * 3600 * 1000;
  for (const file of await collectFilesRecursive(imageCacheDir, 3)) {
    if (file.mtimeMs < imageCutoffMs) {
      await unlinkSafe(file.path, file.size);
    }
  }
  await pruneEmptyDirs(fetchCacheDir);
  await pruneEmptyDirs(imageCacheDir);

  // 4. Prune obsolete sitemap snapshot versions (!= v8-*) and orphaned .tmp files
  const tmpCutoffMs = now - 30 * 60 * 1000;
  const sitemapDirs = Array.from(
    new Set(
      [
        process.env.SITEMAP_CACHE_DIR && process.env.SITEMAP_CACHE_DIR.trim(),
        path.join(dir, '.cache', 'sitemaps'),
        path.join(dir, 'shared', 'sitemaps'),
      ].filter(Boolean),
    ),
  );
  for (const smDir of sitemapDirs) {
    let entries;
    try {
      entries = await fsp.readdir(smDir, { withFileTypes: true });
    } catch {
      continue;
    }
    for (const entry of entries) {
      if (!entry.isFile()) continue;
      const fullPath = path.join(smDir, entry.name);
      if (entry.name.endsWith('.xml') && !entry.name.startsWith(ACTIVE_SITEMAP_PREFIX)) {
        await unlinkSafe(fullPath);
      } else if (entry.name.endsWith('.tmp')) {
        try {
          const info = await fsp.stat(fullPath);
          if (info.mtimeMs < tmpCutoffMs) await unlinkSafe(fullPath, info.size);
        } catch {}
      }
    }
    // Prune orphaned .tmp files inside public-data/
    const publicDataDir = path.join(smDir, 'public-data');
    try {
      for (const entry of await fsp.readdir(publicDataDir, { withFileTypes: true })) {
        if (!entry.isFile() || !entry.name.endsWith('.tmp')) continue;
        const fullPath = path.join(publicDataDir, entry.name);
        try {
          const info = await fsp.stat(fullPath);
          if (info.mtimeMs < tmpCutoffMs) await unlinkSafe(fullPath, info.size);
        } catch {}
      }
    } catch {}
  }

  if (removedFiles > 0) {
    const reclaimedMb = (reclaimedBytes / (1024 * 1024)).toFixed(2);
    console.log(
      `[MovieFlix] Disk housekeeper removed ${removedFiles} stale file(s) (${reclaimedMb} MB reclaimed).`,
    );
  }
}

function scheduleDiskHousekeeping() {
  setTimeout(() => {
    void runDiskHousekeeping().catch(() => {});
    setInterval(() => {
      void runDiskHousekeeping().catch(() => {});
    }, 1 * 3600 * 1000).unref();
  }, 120_000).unref();
}

const port = parseInt(process.env.PORT || process.env.SERVER_PORT || '5060', 10);
// Always bind to 0.0.0.0 by default in container environments (Docker sets HOSTNAME to the container UUID,
// which binds only to the container's internal hostname IP and blocks 127.0.0.1 and external port forwarding).
const hostname = process.env.BIND_HOST || '0.0.0.0';

process.env.NODE_ENV = 'production';
process.env.PORT = String(port);
process.env.HOSTNAME = hostname;

const { startServer } = require('next/dist/server/lib/start-server');

const shutdown = (signal) => {
  console.log(`[MovieFlix] Received ${signal}, shutting down cleanly...`);
  process.exit(0);
};
process.once('SIGTERM', () => shutdown('SIGTERM'));
process.once('SIGINT', () => shutdown('SIGINT'));

startServer({
  dir,
  isDev: false,
  hostname,
  port,
})
  .then(() => {
    scheduleSitemapWarmup(port);
    scheduleDiskHousekeeping();
  })
  .catch((err) => {
    console.error('[MovieFlix] Server startup error:', err);
    process.exit(1);
  });

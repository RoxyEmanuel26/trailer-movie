import fs from 'node:fs';
import path from 'node:path';
import { execSync } from 'node:child_process';

const ROOT = process.cwd();
const STAGING_DIR = path.join(ROOT, '.deploy-staging');
const OUTPUT_ARCHIVE = path.join(ROOT, 'movieflix-deploy.tar.gz');

function log(msg: string) {
  console.log(`\x1b[36m[Deploy Pack]\x1b[0m ${msg}`);
}

function copyRecursiveSync(src: string, dest: string, excludeDirNames?: Set<string>) {
  if (!fs.existsSync(src)) return;
  const stat = fs.statSync(src);
  if (stat.isDirectory()) {
    fs.mkdirSync(dest, { recursive: true });
    for (const item of fs.readdirSync(src)) {
      if (excludeDirNames?.has(item)) continue;
      copyRecursiveSync(path.join(src, item), path.join(dest, item), excludeDirNames);
    }
  } else {
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.copyFileSync(src, dest);
  }
}

function collectRelativeFiles(baseDir: string, currentDir = baseDir, out: string[] = []): string[] {
  if (!fs.existsSync(currentDir)) return out;
  for (const entry of fs.readdirSync(currentDir, { withFileTypes: true })) {
    const fullPath = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      collectRelativeFiles(baseDir, fullPath, out);
    } else if (entry.isFile()) {
      out.push(path.relative(baseDir, fullPath).split(path.sep).join('/'));
    }
  }
  return out;
}

async function main() {
  log('Step 1/4: Checking Next.js pre-compiled production build...');
  if (!fs.existsSync(path.join(ROOT, '.next', 'server')) || !fs.existsSync(path.join(ROOT, '.next', 'BUILD_ID'))) {
    log('Pre-compiled build not found. Running pnpm build on PC first...');
    execSync('pnpm build', { stdio: 'inherit' });
  }

  log('Step 2/4: Preparing clean staging folder (EXCLUDING node_modules)...');
  if (fs.existsSync(STAGING_DIR)) {
    fs.rmSync(STAGING_DIR, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  }
  fs.mkdirSync(STAGING_DIR, { recursive: true });

  // 1. Copy essential compiled Next.js output (.next/server, .next/static, manifests)
  const stagingNext = path.join(STAGING_DIR, '.next');
  fs.mkdirSync(stagingNext, { recursive: true });

  log('Copying .next/server and .next/static...');
  copyRecursiveSync(path.join(ROOT, '.next', 'server'), path.join(stagingNext, 'server'), new Set(['route-cache']));
  copyRecursiveSync(path.join(ROOT, '.next', 'static'), path.join(stagingNext, 'static'));

  // Record the exact file list of .next/server and .next/static so start.sh can
  // prune orphaned chunks left behind by previous Unarchive overwrites.
  const packagedNextFiles = [
    ...collectRelativeFiles(stagingNext, path.join(stagingNext, 'server')),
    ...collectRelativeFiles(stagingNext, path.join(stagingNext, 'static')),
  ].sort();
  fs.writeFileSync(
    path.join(stagingNext, '.movieflix-file-manifest'),
    packagedNextFiles.join('\n') + '\n',
    'utf8',
  );

  if (fs.existsSync(path.join(ROOT, '.next', 'types'))) {
    copyRecursiveSync(path.join(ROOT, '.next', 'types'), path.join(stagingNext, 'types'));
  }

  // Copy manifest files
  for (const file of fs.readdirSync(path.join(ROOT, '.next'))) {
    if (file.endsWith('.json') || file === 'BUILD_ID') {
      fs.copyFileSync(path.join(ROOT, '.next', file), path.join(stagingNext, file));
    }
  }

  // 2. Copy public directory
  log('Copying public assets...');
  copyRecursiveSync(path.join(ROOT, 'public'), path.join(STAGING_DIR, 'public'));

  // 3. Copy Prisma schema & migrations
  log('Copying Prisma schema...');
  copyRecursiveSync(path.join(ROOT, 'prisma'), path.join(STAGING_DIR, 'prisma'));

  // 4. Copy config files and runtime source files imported by next.config.ts
  const configFiles = [
    'package.json',
    'pnpm-lock.yaml',
    'pnpm-workspace.yaml',
    'next.config.ts',
    'tsconfig.json',
    'postcss.config.mjs',
    'prisma.config.ts',
    '.gitattributes',
    'server.js',
    'src/env.ts',
    'src/lib/ad-config.ts',
    'src/lib/site-config.ts',
    'src/lib/tmdb-image-loader.ts',
  ];
  for (const cf of configFiles) {
    const srcPath = path.join(ROOT, cf);
    if (fs.existsSync(srcPath)) {
      const destPath = path.join(STAGING_DIR, cf);
      fs.mkdirSync(path.dirname(destPath), { recursive: true });
      fs.copyFileSync(srcPath, destPath);
    }
  }

  // 5. Setup production environment files with internal Docker DB host
  log('Configuring production environment files (.env & .env.production.local)...');
  const envSource = fs.existsSync(path.join(ROOT, '.env.production.local'))
    ? path.join(ROOT, '.env.production.local')
    : path.join(ROOT, '.env');

  const upsertEnvVar = (envText: string, key: string, value: string, overwrite = true) => {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const anchoredRe = new RegExp(`^[ \\t]*${escapedKey}=.*$`, 'm');
    const line = `${key}="${value}"`;
    if (anchoredRe.test(envText)) {
      return overwrite ? envText.replace(anchoredRe, line) : envText;
    }
    const sep = envText.endsWith('\n') ? '' : '\n';
    return `${envText}${sep}${line}\n`;
  };

  const stripEnvVar = (envText: string, key: string) => {
    const escapedKey = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    return envText.replace(new RegExp(`^[ \\t]*${escapedKey}=.*(?:\\r?\\n)?`, 'gm'), '');
  };

  const resolveReleaseSha = () => {
    try {
      return execSync('git rev-parse --short=12 HEAD', { cwd: ROOT, encoding: 'utf8' }).trim();
    } catch {
      return '';
    }
  };

  if (fs.existsSync(envSource)) {
    let rawEnv = fs.readFileSync(envSource, 'utf8').replace(/\r\n/g, '\n');
    const internalDbHost =
      process.env.INTERNAL_DB_HOST?.trim() || '461b710f-642a-4ea8-af0a-668edcfa5d6a.pterodactyl_nw';
    rawEnv = rawEnv.replace(/@nano-1\.(nura\.host|nurahost\.com):5112/g, `@${internalDbHost}:5112`);

    // Strip non-runtime high-privilege/CLI-only credentials before packaging deploy artifact.
    for (const nonRuntimeKey of [
      'DIRECT_DATABASE_URL',
      'ADMIN_PASSWORD',
      'ADMIN_EMAIL',
      'CRON_SECRET',
      'DEEPSEEK_API_KEY',
      'TAVILY_API_KEY',
      'SERPER_API_KEY',
    ]) {
      rawEnv = stripEnvVar(rawEnv, nonRuntimeKey);
    }

    rawEnv = upsertEnvVar(rawEnv, 'DB_POOL_MAX', '10', true);
    rawEnv = upsertEnvVar(rawEnv, 'DB_CONNECTION_TIMEOUT_MS', '20000', true);
    rawEnv = upsertEnvVar(rawEnv, 'DB_STATEMENT_TIMEOUT_MS', '30000', true);
    rawEnv = upsertEnvVar(rawEnv, 'SEO_INDEXING_ENABLED', 'true', false);
    rawEnv = upsertEnvVar(rawEnv, 'ENABLE_AUTO_SEO_MAINTENANCE', 'true', false);
    rawEnv = upsertEnvVar(rawEnv, 'ENABLE_AUTO_DAILY_IMPORT', 'true', false);
    rawEnv = upsertEnvVar(rawEnv, 'AUTO_IMPORT_HOUR_UTC', '20', false);
    rawEnv = upsertEnvVar(rawEnv, 'AUTO_IMPORT_LOOKBACK_DAYS', '3', false);
    rawEnv = upsertEnvVar(rawEnv, 'AUTO_IMPORT_LOOKAHEAD_DAYS', '14', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MAX_MOVIES', '2500', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MOVIE_MIN_VOTES', '250', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MOVIE_MIN_POPULARITY', '12', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_SHORT_FILM_MAX_RUNTIME', '40', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_SHORT_FILM_MIN_VOTES', '50', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_PERSON_MIN_POPULARITY', '2.5', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MAX_PEOPLE', '500', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MOVIES_LIKE_MIN_VOTES', '200', false);
    rawEnv = upsertEnvVar(rawEnv, 'SITEMAP_MAX_MOVIES_LIKE', '500', false);
    rawEnv = upsertEnvVar(rawEnv, 'BING_SITE_VERIFICATION', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'NEXT_PUBLIC_ORG_SAME_AS', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'ADS_ENABLED', 'false', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_CSP_ORIGINS', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_NATIVE_SCRIPT_URL', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_NATIVE_CONTAINER_ID', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_BANNER_DESKTOP_KEY', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_BANNER_DESKTOP_SCRIPT_URL', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_BANNER_MOBILE_KEY', '', false);
    rawEnv = upsertEnvVar(rawEnv, 'AD_BANNER_MOBILE_SCRIPT_URL', '', false);
    const releaseSha = resolveReleaseSha();
    if (releaseSha) {
      rawEnv = upsertEnvVar(rawEnv, 'APP_RELEASE_SHA', releaseSha, true);
    }

    fs.writeFileSync(path.join(STAGING_DIR, '.env.production.local'), rawEnv, 'utf8');
    fs.writeFileSync(path.join(STAGING_DIR, '.env'), rawEnv, 'utf8');
  }

  // 6. Copy start.sh script
  log('Step 3/4: Creating Linux launcher start.sh...');
  const startShContent = `#!/usr/bin/env bash
set -Eeuo pipefail

ROOT="$(cd "$(dirname "\${BASH_SOURCE[0]}")" && pwd)"
cd "$ROOT"

if [ -f "$ROOT/.env.production.local" ]; then
  ENV_FILE="$ROOT/.env.production.local"
elif [ -f "$ROOT/.env" ]; then
  ENV_FILE="$ROOT/.env"
else
  ENV_FILE=""
fi

# Tighten permissions after Windows tar extraction (0666 -> 0600 on secrets, +x on launcher)
chmod 600 "$ROOT/.env.production.local" "$ROOT/.env" 2>/dev/null || true
chmod +x "$ROOT/start.sh" 2>/dev/null || true

export NODE_ENV=production
export HOSTNAME=0.0.0.0
export PORT="\${SERVER_PORT:-\${PORT:-5060}}"
export UV_THREADPOOL_SIZE="\${UV_THREADPOOL_SIZE:-2}"
export RAYON_NUM_THREADS="\${RAYON_NUM_THREADS:-1}"
export VIPS_CONCURRENCY="\${VIPS_CONCURRENCY:-1}"
export MALLOC_ARENA_MAX="\${MALLOC_ARENA_MAX:-2}"
export NODE_OPTIONS="\${NODE_OPTIONS:---max-old-space-size=1536}"
export COREPACK_ENABLE_DOWNLOAD_PROMPT=0
export COREPACK_ENABLE_AUTO_PIN=0

echo "============================================================"
echo "[MovieFlix] Starting Server (Pre-built on PC)"
echo "[MovieFlix] Port: $PORT | Host: $HOSTNAME"
echo "============================================================"

# Ensure pnpm path
export PATH="$ROOT/.local/bin:$PATH"
mkdir -p "$ROOT/.local/bin"

if ! command -v pnpm >/dev/null 2>&1; then
  if command -v corepack >/dev/null 2>&1; then
    corepack enable --install-directory "$ROOT/.local/bin" 2>/dev/null || true
  fi
fi

if command -v pnpm >/dev/null 2>&1; then
  PM="pnpm"
elif [ -x "$ROOT/.local/bin/pnpm" ]; then
  PM="$ROOT/.local/bin/pnpm"
elif command -v corepack >/dev/null 2>&1; then
  PM="corepack pnpm"
elif command -v npx >/dev/null 2>&1; then
  PM="npx pnpm"
else
  PM="npm"
fi

# 0. Automatic Disk Cleanup (reclaim caches, orphaned chunks, and old deploy artifacts)
if command -v du >/dev/null 2>&1; then
  echo "[MovieFlix] Disk usage before cleanup: $(du -sh "$ROOT" 2>/dev/null | awk '{print $1}')"
fi

# Remove leftover upload archives if not manually deleted after Unarchive
rm -f "$ROOT/movieflix-deploy.tar.gz" "$ROOT/movieflix-source.tar.gz" 2>/dev/null || true

# Remove build/dev-only Next.js caches, stale fetch/image caches, and any leftover ISR route-cache
rm -rf \\
  "$ROOT/.next/dev" \\
  "$ROOT/.next/cache/turbopack" \\
  "$ROOT/.next/cache/webpack" \\
  "$ROOT/.next/cache/swc" \\
  "$ROOT/.next/cache/fetch-cache" \\
  "$ROOT/.next/cache/images" \\
  "$ROOT/.next/server/route-cache" \\
  "$ROOT/.next/node_modules" \\
  2>/dev/null || true

# Remove legacy Pterodactyl multi-release directories if running standalone root server.js
if [ -f "$ROOT/server.js" ] && [ -d "$ROOT/.next/server" ]; then
  rm -rf \\
    "$ROOT/releases" \\
    "$ROOT/current" \\
    "$ROOT/previous" \\
    "$ROOT/shared/.pnpm-store" \\
    "$ROOT/shared/.cache" \\
    2>/dev/null || true
fi

# Prune orphaned .next/server and .next/static chunks left behind by previous Unarchive overwrites
if [ -s "$ROOT/.next/.movieflix-file-manifest" ] && command -v node >/dev/null 2>&1; then
  node -e '
    const fs = require("fs");
    const path = require("path");
    const nextDir = path.resolve("./.next");
    const manifestPath = path.join(nextDir, ".movieflix-file-manifest");
    const expected = new Set(
      fs.readFileSync(manifestPath, "utf8").split(/\\r?\\n/).map((l) => l.trim()).filter(Boolean)
    );
    if (expected.size === 0) process.exit(0);
    let removed = 0;
    const walk = (dir) => {
      if (!fs.existsSync(dir)) return;
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          walk(full);
          try {
            if (fs.readdirSync(full).length === 0) fs.rmdirSync(full);
          } catch {}
        } else if (entry.isFile()) {
          const rel = path.relative(nextDir, full).split(path.sep).join("/");
          if (!expected.has(rel)) {
            try { fs.unlinkSync(full); removed += 1; } catch {}
          }
        }
      }
    };
    walk(path.join(nextDir, "server"));
    walk(path.join(nextDir, "static"));
    if (removed > 0) console.log("[MovieFlix] Pruned " + removed + " orphaned .next build artifact(s).");
  ' 2>/dev/null || true
fi

# Prune obsolete sitemap snapshot versions (!= v8-*) and orphaned .tmp files;
# also invalidate v8-*.xml automatically whenever SITEMAP_* quality caps/thresholds change.
CUSTOM_SM_DIR=""
SITEMAP_CFG_HASH=""
if [ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ]; then
  CUSTOM_SM_DIR="$(awk -F= '/^[[:space:]]*SITEMAP_CACHE_DIR=/{val=$2; gsub(/^[[:space:]"]*|[[:space:]"\\r]*$/, "", val); print val; exit}' "$ENV_FILE" 2>/dev/null || true)"
  if command -v sha256sum >/dev/null 2>&1; then
    SITEMAP_CFG_HASH="$(grep -E '^[[:space:]]*SITEMAP_(MAX_|MOVIE_|PERSON_|MOVIES_LIKE_|SHORT_FILM_)' "$ENV_FILE" 2>/dev/null | tr -d '\\r' | sort | sha256sum | awk '{print $1}')"
  fi
fi
for SM_DIR in "$CUSTOM_SM_DIR" "$ROOT/.cache/sitemaps" "$ROOT/shared/sitemaps"; do
  if [ -n "$SM_DIR" ] && [ -d "$SM_DIR" ]; then
    find "$SM_DIR" -maxdepth 1 -type f -name '*.xml' ! -name 'v8-*' -delete 2>/dev/null || true
    find "$SM_DIR" -maxdepth 2 -type f -name '*.tmp' -delete 2>/dev/null || true
    if [ -n "$SITEMAP_CFG_HASH" ]; then
      PREV_SM_HASH="$(cat "$SM_DIR/.sitemap-config-hash" 2>/dev/null || true)"
      if [ "$SITEMAP_CFG_HASH" != "$PREV_SM_HASH" ]; then
        find "$SM_DIR" -maxdepth 1 -type f -name 'v8-*.xml' -delete 2>/dev/null || true
        printf '%s\\n' "$SITEMAP_CFG_HASH" > "$SM_DIR/.sitemap-config-hash" 2>/dev/null || true
        echo "[MovieFlix] Sitemap thresholds changed; cleared stale v8 snapshots in $SM_DIR."
      fi
    fi
  fi
done

# Clear package manager & Prisma download/metadata caches
rm -rf "$HOME/.cache/pnpm" "$HOME/.cache/prisma" "$HOME/.npm" "$ROOT/.npm" "$ROOT/.cache/pnpm" "$ROOT/.cache/prisma" 2>/dev/null || true

# 1. Install production dependencies if node_modules is missing, pnpm-lock.yaml changed,
# core pinned runtime packages drifted, or devDependencies bloat is still installed
LOCK_HASH=""
if [ -f "$ROOT/pnpm-lock.yaml" ] && command -v sha256sum >/dev/null 2>&1; then
  LOCK_HASH="$(sha256sum "$ROOT/pnpm-lock.yaml" | awk '{print $1}')"
fi
PREV_LOCK_HASH=""
if [ -f "$ROOT/node_modules/.movieflix-lock-hash" ]; then
  PREV_LOCK_HASH="$(cat "$ROOT/node_modules/.movieflix-lock-hash" 2>/dev/null || true)"
fi

NEEDS_INSTALL=0
if [ ! -d "$ROOT/node_modules" ]; then
  NEEDS_INSTALL=1
elif [ -n "$LOCK_HASH" ] && [ -n "$PREV_LOCK_HASH" ] && [ "$LOCK_HASH" != "$PREV_LOCK_HASH" ]; then
  NEEDS_INSTALL=1
elif [ -d "$ROOT/node_modules/eslint" ] || [ -d "$ROOT/node_modules/typescript" ] || [ -d "$ROOT/node_modules/openai" ] || [ -d "$ROOT/node_modules/tsx" ]; then
  echo "[MovieFlix] Pruning devDependencies from production node_modules..."
  NEEDS_INSTALL=1
elif ! node -e '
  const fs = require("fs");
  const pkg = JSON.parse(fs.readFileSync("./package.json", "utf8"));
  for (const name of ["next", "better-auth", "@prisma/client", "pg", "sharp"]) {
    const expected = String(pkg.dependencies?.[name] || "").replace(/^[^0-9]*/, "");
    if (!expected) continue;
    const installed = JSON.parse(fs.readFileSync("./node_modules/" + name + "/package.json", "utf8")).version;
    if (installed !== expected) process.exit(1);
  }
' >/dev/null 2>&1; then
  NEEDS_INSTALL=1
fi

if [ "$NEEDS_INSTALL" -eq 1 ]; then
  echo "[MovieFlix] Installing production dependencies (--prod)..."
  if [[ "$PM" == *"pnpm"* ]]; then
    $PM install --prod --frozen-lockfile || $PM install --prod --no-frozen-lockfile
  else
    npm install --omit=dev --legacy-peer-deps
  fi
  if [ -n "$LOCK_HASH" ] && [ -d "$ROOT/node_modules" ]; then
    echo "$LOCK_HASH" > "$ROOT/node_modules/.movieflix-lock-hash" 2>/dev/null || true
  fi
else
  if [ -n "$LOCK_HASH" ] && [ -z "$PREV_LOCK_HASH" ] && [ -d "$ROOT/node_modules" ]; then
    echo "$LOCK_HASH" > "$ROOT/node_modules/.movieflix-lock-hash" 2>/dev/null || true
  fi
  echo "[MovieFlix] Production node_modules up to date. Skipping installation."
fi

# Reclaim pnpm content-addressable store & caches inside container quota.
# Safe because pnpm links files into node_modules/.pnpm via hardlinks/copies
# (never symlinks to the store), while Pterodactyl Wings double-counts hardlinks
# across node_modules and ~/.local/share/pnpm/store against the 3 GiB disk quota.
if [[ "$PM" == *"pnpm"* ]]; then
  $PM store prune 2>/dev/null || true
fi
rm -rf \\
  "$HOME/.local/share/pnpm/store" \\
  "$ROOT/.local/share/pnpm/store" \\
  "$HOME/.pnpm-store" \\
  "$ROOT/.pnpm-store" \\
  "$HOME/.cache/pnpm" \\
  "$HOME/.npm" \\
  "$ROOT/.npm" \\
  2>/dev/null || true

# 2. Check Prisma Client (regenerate & re-link after fresh install so client & symlink match schema)
if [ "$NEEDS_INSTALL" -eq 1 ] || [ ! -d "$ROOT/node_modules/.prisma/client" ]; then
  echo "[MovieFlix] Generating & linking Prisma Client..."
  rm -rf "$ROOT/node_modules/.prisma" 2>/dev/null || true
  if [[ "$PM" == *"pnpm"* ]]; then
    $PM exec prisma generate || npx prisma generate || true
  else
    npx prisma generate || true
  fi
  if [ ! -d "$ROOT/node_modules/.prisma" ]; then
    PNPM_PRISMA="$(find "$ROOT/node_modules/.pnpm" -type d -name ".prisma" 2>/dev/null | head -n 1 || true)"
    if [ -n "$PNPM_PRISMA" ] && [ -d "$PNPM_PRISMA" ]; then
      ln -sfn "$PNPM_PRISMA" "$ROOT/node_modules/.prisma" 2>/dev/null || cp -r "$PNPM_PRISMA" "$ROOT/node_modules/.prisma" 2>/dev/null || true
    fi
  fi
fi

# 3. Check if .next was uploaded
if [ ! -d "$ROOT/.next/server" ]; then
  echo "[MovieFlix] .next not found. Running build..."
  if [[ "$PM" == *"pnpm"* ]]; then
    $PM build
  else
    npm run build
  fi
else
  echo "[MovieFlix] Pre-built .next found. Skipping build!"
fi

# Always clear stale .next/node_modules symlinks (e.g. after pnpm upgrades pg/prisma/sharp)
# so server.js recreates valid Turbopack external links pointing at the active node_modules.
rm -rf "$ROOT/.next/node_modules" 2>/dev/null || true

if command -v du >/dev/null 2>&1; then
  echo "[MovieFlix] Disk usage after cleanup: $(du -sh "$ROOT" 2>/dev/null | awk '{print $1}')"
  echo "[MovieFlix] Top disk folders: $(du -sh "$ROOT"/* "$ROOT/.next" "$ROOT/.cache" "$ROOT/.local" 2>/dev/null | sort -hr | head -n 6 | awk '{sub("^.*/", "", $2); printf "%s=%s ", $2, $1}')"
fi
if command -v df >/dev/null 2>&1; then
  echo "[MovieFlix] Filesystem space: $(df -h "$ROOT" 2>/dev/null | awk 'NR==2 {printf "used=%s/%s (%s) avail=%s", $3, $2, $5, $4}')"
  echo "[MovieFlix] Filesystem inodes: $(df -i "$ROOT" 2>/dev/null | awk 'NR==2 {printf "used=%s/%s (%s) avail=%s", $3, $2, $5, $4}')"
fi

echo "============================================================"
echo "[MovieFlix] Launching Next.js Production Server..."
echo "============================================================"

if [ -f "$ROOT/server.js" ]; then
  if [ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ]; then
    exec node --env-file="$ENV_FILE" server.js
  else
    exec node server.js
  fi
elif [ -f "$ROOT/node_modules/next/dist/bin/next" ]; then
  if [ -n "$ENV_FILE" ] && [ -f "$ENV_FILE" ]; then
    exec node --env-file="$ENV_FILE" ./node_modules/next/dist/bin/next start -p "$PORT" -H "$HOSTNAME"
  else
    exec node ./node_modules/next/dist/bin/next start -p "$PORT" -H "$HOSTNAME"
  fi
elif [[ "$PM" == *"pnpm"* ]]; then
  exec $PM start
else
  exec npm start
fi
`.replace(/\r\n/g, '\n');

  fs.writeFileSync(path.join(STAGING_DIR, 'start.sh'), startShContent, { encoding: 'utf8', mode: 0o755 });
  // Also update local start.sh
  fs.writeFileSync(path.join(ROOT, 'start.sh'), startShContent, { encoding: 'utf8', mode: 0o755 });

  log('Step 4/4: Compressing package into movieflix-deploy.tar.gz...');
  if (fs.existsSync(OUTPUT_ARCHIVE)) {
    fs.unlinkSync(OUTPUT_ARCHIVE);
  }

  execSync(`tar.exe -czf "${OUTPUT_ARCHIVE}" -C "${STAGING_DIR}" .`, { stdio: 'inherit' });

  // Cleanup staging dir (retry on transient Windows Defender locks after tar.exe)
  fs.rmSync(STAGING_DIR, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });

  if (fs.existsSync(OUTPUT_ARCHIVE)) {
    const stats = fs.statSync(OUTPUT_ARCHIVE);
    const sizeMb = (stats.size / (1024 * 1024)).toFixed(2);
    console.log('\n\x1b[32m============================================================');
    console.log(`[SUCCESS] Package created: movieflix-deploy.tar.gz (${sizeMb} MB)`);
    console.log(`[INFO] ZERO node_modules included! Upload size is super light.`);
    console.log('============================================================\x1b[0m\n');
    console.log('Cara Deploy ke NuraHost:');
    console.log('1. Buka File Manager di panel NuraHost.');
    console.log('2. Drag & drop file "movieflix-deploy.tar.gz" ke File Manager.');
    console.log('3. Klik tombol titik tiga (...) -> pilih "Unarchive" (timpa saja, node_modules lama akan tetap aman).');
    console.log('4. Hapus file "movieflix-deploy.tar.gz" setelah diekstrak.');
    console.log('5. Klik "Restart" di Console NuraHost.');
    console.log('6. Web langsung online dalam 1 detik tanpa perlu build di server!\n');
  } else {
    throw new Error('Failed to create movieflix-deploy.tar.gz');
  }
}

main().catch((err) => {
  console.error('\x1b[31m[Deploy Pack Error]\x1b[0m', err);
  process.exit(1);
});

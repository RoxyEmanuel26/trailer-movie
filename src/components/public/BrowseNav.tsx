'use client';

import * as React from 'react';
import Link from 'next/link';
import { ArrowRight, ChevronDown, Sparkles } from 'lucide-react';
import { usePathname } from 'next/navigation';

export interface NavCatalogLink {
  slug: string;
  label: string;
  href: string;
}

interface BrowseNavProps {
  genres: Array<{ id: string; name: string; slug: string }>;
  years: number[];
  popularItems: NavCatalogLink[];
  decadeItems: NavCatalogLink[];
  originItems: NavCatalogLink[];
  streamingItems: NavCatalogLink[];
}

function isPathActive(pathname: string, prefixes: string[]) {
  return prefixes.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`));
}

export function TabletQuickNav() {
  const pathname = usePathname();
  const items = [
    { href: '/popular/trending', label: 'Trending', active: pathname === '/popular/trending' },
    { href: '/in-theaters', label: 'Theaters', active: pathname === '/in-theaters' },
    { href: '/streaming', label: 'Streaming', active: isPathActive(pathname, ['/streaming']) },
    { href: '/tonight', label: 'Picker', active: pathname === '/tonight' },
  ];

  return (
    <nav aria-label="Tablet quick navigation" className="hidden min-w-0 items-center gap-0.5 md:flex lg:hidden">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          prefetch={false}
          aria-current={item.active ? 'page' : undefined}
          className="nav-link whitespace-nowrap shrink-0 px-2.5 text-[13px]"
        >
          {item.label}
        </Link>
      ))}
    </nav>
  );
}

interface NavDropdownProps {
  menu: string;
  label: string;
  active: boolean;
  openMenu: string | null;
  panelClassName: string;
  onOpen: (menu: string) => void;
  onToggle: (menu: string) => void;
  onClose: (delay?: number) => void;
  children: React.ReactNode;
}

function NavDropdown({
  menu,
  label,
  active,
  openMenu,
  panelClassName,
  onOpen,
  onToggle,
  onClose,
  children,
}: NavDropdownProps) {
  const isOpen = openMenu === menu;
  const panelId = `browse-${menu}-menu`;

  const closeOnEscape = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'Escape') return;
    onClose(0);
    event.currentTarget.querySelector<HTMLElement>(':focus')?.blur();
  };

  return (
    <div
      className="nav-dropdown relative"
      onKeyDown={closeOnEscape}
      onPointerEnter={(e) => {
        if (e.pointerType !== 'touch') onOpen(menu);
      }}
      onPointerLeave={(e) => {
        if (e.pointerType !== 'touch') onClose(180);
      }}
      data-active={active}
      data-state={isOpen ? 'open' : 'closed'}
    >
      <button
        type="button"
        className="nav-link inline-flex items-center gap-1"
        aria-haspopup="true"
        aria-controls={panelId}
        aria-expanded={isOpen}
        onClick={() => onToggle(menu)}
      >
        {label} <ChevronDown className="nav-dropdown-chevron h-3.5 w-3.5" />
      </button>
      <div
        id={panelId}
        className={`nav-dropdown-panel ${panelClassName}`}
        aria-hidden={!isOpen}
      >
        {children}
      </div>
    </div>
  );
}

export function BrowseNav({
  genres,
  years,
  popularItems,
  decadeItems,
  originItems,
  streamingItems,
}: BrowseNavProps) {
  const pathname = usePathname();
  const navRef = React.useRef<HTMLElement>(null);
  const [openMenu, setOpenMenu] = React.useState<string | null>(null);
  const timeoutRef = React.useRef<NodeJS.Timeout | null>(null);

  const clearTimer = () => {
    if (timeoutRef.current) {
      clearTimeout(timeoutRef.current);
      timeoutRef.current = null;
    }
  };

  const handleOpen = (menu: string) => {
    clearTimer();
    setOpenMenu(menu);
  };

  const handleClose = (delay = 180) => {
    clearTimer();
    if (delay === 0) {
      setOpenMenu(null);
    } else {
      timeoutRef.current = setTimeout(() => {
        setOpenMenu(null);
      }, delay);
    }
  };

  const handleToggle = (menu: string) => {
    clearTimer();
    setOpenMenu((current) => (current === menu ? null : menu));
  };

  const [prevPathname, setPrevPathname] = React.useState(pathname);
  if (prevPathname !== pathname) {
    setPrevPathname(pathname);
    setOpenMenu(null);
  }

  React.useEffect(() => {
    const closeFromOutside = (event: PointerEvent) => {
      if (!navRef.current?.contains(event.target as Node)) {
        clearTimer();
        setOpenMenu(null);
      }
    };
    document.addEventListener('pointerdown', closeFromOutside);
    return () => {
      document.removeEventListener('pointerdown', closeFromOutside);
      clearTimer();
    };
  }, []);

  return (
    <nav
      ref={navRef}
      className="hidden items-center gap-1 lg:flex"
      aria-label="Primary navigation"
      onPointerLeave={() => handleClose(180)}
    >
      <Link
        href="/popular/trending"
        prefetch={false}
        className="nav-link"
        aria-current={pathname === '/popular/trending' ? 'page' : undefined}
        onPointerEnter={() => handleClose(0)}
      >
        Trending
      </Link>

      <Link
        href="/in-theaters"
        prefetch={false}
        className="nav-link"
        aria-current={pathname === '/in-theaters' ? 'page' : undefined}
        onPointerEnter={() => handleClose(0)}
      >
        In Theaters
      </Link>

      <Link
        href="/upcoming"
        prefetch={false}
        className="nav-link"
        aria-current={isPathActive(pathname, ['/upcoming']) ? 'page' : undefined}
        onPointerEnter={() => handleClose(0)}
      >
        Upcoming
      </Link>

      {/* Consolidated Browse Mega-Menu: Genres · Rankings & Eras · Countries */}
      <NavDropdown
        menu="browse"
        label="Browse"
        active={isPathActive(pathname, ['/movies', '/genres', '/genre', '/popular', '/countries', '/origin', '/years', '/year', '/decade'])}
        openMenu={openMenu}
        panelClassName="left-0 lg:-left-24 xl:left-0 w-[min(48rem,calc(100vw-2rem))]"
        onOpen={handleOpen}
        onToggle={handleToggle}
        onClose={handleClose}
      >
        <div className="nav-dropdown-surface grid grid-cols-12 gap-5 p-4">
          <div className="col-span-5">
            <div className="flex items-center justify-between px-2 pb-2">
              <p className="nav-dropdown-label">Genres</p>
              <Link
                href="/genres"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All genres
              </Link>
            </div>
            <div className="grid grid-cols-2 gap-0.5">
              {genres.slice(0, 10).map((genre) => (
                <Link
                  key={genre.id}
                  href={`/genre/${genre.slug}`}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item"
                >
                  {genre.name}
                </Link>
              ))}
            </div>
            <div className="mt-2.5 border-t border-border/60 pt-2.5">
              <Link
                href="/movies"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="nav-dropdown-item font-semibold text-primary"
              >
                Browse all 80,000+ movies →
              </Link>
            </div>
          </div>

          <div className="col-span-4 border-l border-border/65 pl-4">
            <div className="flex items-center justify-between px-2 pb-2">
              <p className="nav-dropdown-label">Rankings</p>
              <Link
                href="/popular"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                Charts
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-0.5">
              {popularItems.map((item) => (
                <Link
                  key={item.slug}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item"
                >
                  {item.label}
                </Link>
              ))}
            </div>

            <div className="mt-3 border-t border-border/60 pt-3">
              <div className="flex items-center justify-between px-2 pb-1.5">
                <p className="nav-dropdown-label">Decades &amp; Years</p>
                <Link
                  href="/years"
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="text-xs font-semibold text-primary hover:underline"
                >
                  All years
                </Link>
              </div>
              <div className="grid grid-cols-3 gap-1">
                {decadeItems.map((decade) => (
                  <Link
                    key={decade.slug}
                    href={decade.href}
                    prefetch={false}
                    onClick={() => handleClose(0)}
                    className="rounded-lg px-2 py-1.5 text-center text-xs font-semibold text-primary transition-colors hover:bg-primary/10"
                  >
                    {decade.label}
                  </Link>
                ))}
              </div>
              <div className="mt-1 grid grid-cols-4 gap-1">
                {years.slice(0, 8).map((year) => (
                  <Link
                    key={year}
                    href={`/year/${year}`}
                    prefetch={false}
                    onClick={() => handleClose(0)}
                    className="rounded-lg px-1.5 py-1 text-center text-xs font-medium tabular-nums text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                  >
                    {year}
                  </Link>
                ))}
              </div>
            </div>
          </div>

          <div className="col-span-3 border-l border-border/65 pl-4">
            <div className="flex items-center justify-between px-2 pb-2">
              <p className="nav-dropdown-label">Countries</p>
              <Link
                href="/countries"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All
              </Link>
            </div>
            <div className="grid grid-cols-1 gap-0.5">
              {originItems.map((item) => (
                <Link
                  key={item.slug}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item truncate"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </NavDropdown>

      {/* Streaming Mega-Menu */}
      <NavDropdown
        menu="streaming"
        label="Streaming"
        active={isPathActive(pathname, ['/streaming'])}
        openMenu={openMenu}
        panelClassName="left-0 lg:-left-28 xl:left-0 w-[min(34rem,calc(100vw-2rem))]"
        onOpen={handleOpen}
        onToggle={handleToggle}
        onClose={handleClose}
      >
        <div className="nav-dropdown-surface space-y-3">
          <div>
            <div className="flex items-center justify-between px-3 pb-2 pt-0.5">
              <p className="nav-dropdown-label">Top Country Streaming Guides</p>
              <Link
                href="/streaming"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All services
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {[
                { href: '/streaming/netflix/in/us', label: 'Netflix US' },
                { href: '/streaming/netflix/in/uk', label: 'Netflix UK' },
                { href: '/streaming/prime-video/in/uk', label: 'Prime Video UK' },
                { href: '/streaming/disney-plus/in/us', label: 'Disney+ US' },
                { href: '/streaming/netflix/in/japan', label: 'Netflix Japan' },
                { href: '/streaming/netflix/in/south-korea', label: 'Netflix Korea' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="rounded-xl border border-primary/20 bg-primary/[0.06] px-3 py-2 text-sm font-semibold text-primary transition-colors hover:border-primary/45 hover:bg-primary/12"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
          <div className="border-t border-border/65 pt-2.5">
            <p className="nav-dropdown-label px-3 pb-1.5">Licensed Streaming Platforms</p>
            <div className="grid grid-cols-3 gap-0.5">
              {streamingItems.map((item) => (
                <Link
                  key={item.slug}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </NavDropdown>

      {/* Explore Mega-Menu: Movie Picker Spotlight + Watch Guides & Themes + Studios */}
      <NavDropdown
        menu="explore"
        label="Explore"
        active={isPathActive(pathname, ['/tonight', '/stats', '/themes', '/theme', '/studios', '/studio', '/collections', '/collection', '/movies/under-90-minutes', '/movies/under-2-hours', '/movies/over-150-minutes', '/movies/pg-13', '/movies/r-rated', '/movies/family-friendly'])}
        openMenu={openMenu}
        panelClassName="right-0 xl:left-0 xl:right-auto w-[min(37rem,calc(100vw-2rem))]"
        onOpen={handleOpen}
        onToggle={handleToggle}
        onClose={handleClose}
      >
        <div className="nav-dropdown-surface space-y-3">
          <Link
            href="/tonight"
            prefetch={false}
            onClick={() => handleClose(0)}
            className="group flex items-center justify-between gap-4 rounded-xl border border-primary/25 bg-primary/[0.07] px-4 py-3 transition-colors hover:border-primary/45 hover:bg-primary/12"
          >
            <div className="flex items-center gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-primary/15 text-primary">
                <Sparkles className="h-4 w-4" aria-hidden="true" />
              </span>
              <div>
                <p className="text-sm font-semibold text-foreground">30-Sec Movie Picker</p>
                <p className="text-xs text-muted-foreground">
                  Pick solo or swipe live with your partner by mood, runtime &amp; platform.
                </p>
              </div>
            </div>
            <ArrowRight
              className="h-4 w-4 shrink-0 text-primary transition-transform group-hover:translate-x-0.5"
              aria-hidden="true"
            />
          </Link>

          <div>
            <div className="flex items-center justify-between px-3 pb-1.5">
              <p className="nav-dropdown-label">Guides, themes &amp; cinema stats</p>
              <Link
                href="/themes"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All themes
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-0.5">
              {[
                { href: '/collections', label: 'Franchises in Order' },
                { href: '/stats', label: 'Cinema Data Report' },
                { href: '/movies/under-90-minutes', label: 'Under 90 Minutes' },
                { href: '/movies/under-2-hours', label: 'Under 2 Hours' },
                { href: '/movies/pg-13', label: 'Best PG-13 Movies' },
                { href: '/movies/family-friendly', label: 'Family (G & PG)' },
                { href: '/theme/halloween', label: 'Halloween Movies' },
                { href: '/theme/christmas', label: 'Christmas Movies' },
                { href: '/theme/time-travel', label: 'Time Travel' },
                { href: '/theme/based-on-true-story', label: 'True Stories' },
                { href: '/theme/plot-twist', label: 'Plot Twist' },
                { href: '/theme/anime', label: 'Anime Movies' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>

          <div className="border-t border-border/65 pt-2.5">
            <div className="flex items-center justify-between px-3 pb-1.5">
              <p className="nav-dropdown-label">Iconic film studios (US · Europe · Asia)</p>
              <Link
                href="/studios"
                prefetch={false}
                onClick={() => handleClose(0)}
                className="text-xs font-semibold text-primary hover:underline"
              >
                All studios
              </Link>
            </div>
            <div className="grid grid-cols-3 gap-0.5">
              {[
                { href: '/studio/a24', label: 'A24' },
                { href: '/studio/studio-ghibli', label: 'Studio Ghibli' },
                { href: '/studio/blumhouse', label: 'Blumhouse' },
                { href: '/studio/pixar', label: 'Pixar' },
                { href: '/studio/syncopy', label: 'Syncopy' },
                { href: '/studio/bbc-film', label: 'BBC Film' },
                { href: '/studio/studiocanal', label: 'StudioCanal' },
                { href: '/studio/toho', label: 'TOHO' },
                { href: '/studio/cj-enm', label: 'CJ ENM' },
              ].map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  prefetch={false}
                  onClick={() => handleClose(0)}
                  className="nav-dropdown-item"
                >
                  {item.label}
                </Link>
              ))}
            </div>
          </div>
        </div>
      </NavDropdown>
    </nav>
  );
}

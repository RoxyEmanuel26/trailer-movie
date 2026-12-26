'use client';

import * as React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/utils';

export interface HorizontalScrollRailProps {
  children: React.ReactNode;
  className?: string;
  trackClassName?: string;
  role?: React.AriaRole;
  ariaLabel?: string;
  tone?: 'dark' | 'surface' | 'background';
  wheelToHorizontal?: boolean;
  showArrowsOnMobile?: boolean;
  scrollRef?: React.RefObject<HTMLDivElement | null>;
}

const FADE_STYLES: Record<NonNullable<HorizontalScrollRailProps['tone']>, { left: string; right: string; button: string }> = {
  dark: {
    left: 'from-[#080908] via-[#080908]/85 to-transparent',
    right: 'from-[#080908] via-[#080908]/85 to-transparent',
    button:
      'border-white/20 bg-[#141512]/95 text-white shadow-lg shadow-black/50 hover:border-primary/70 hover:bg-primary hover:text-white',
  },
  surface: {
    left: 'from-card via-card/90 to-transparent',
    right: 'from-card via-card/90 to-transparent',
    button:
      'border-border/90 bg-background/95 text-foreground shadow-md hover:border-primary/60 hover:bg-primary hover:text-primary-foreground',
  },
  background: {
    left: 'from-background via-background/90 to-transparent',
    right: 'from-background via-background/90 to-transparent',
    button:
      'border-border/90 bg-card/95 text-foreground shadow-md hover:border-primary/60 hover:bg-primary hover:text-primary-foreground',
  },
};

export function HorizontalScrollRail({
  children,
  className,
  trackClassName,
  role,
  ariaLabel,
  tone = 'background',
  wheelToHorizontal = true,
  showArrowsOnMobile = false,
  scrollRef,
}: HorizontalScrollRailProps) {
  const internalRef = React.useRef<HTMLDivElement | null>(null);
  const trackRef = scrollRef ?? internalRef;

  const [canScrollLeft, setCanScrollLeft] = React.useState(false);
  const [canScrollRight, setCanScrollRight] = React.useState(false);
  const [isDragging, setIsDragging] = React.useState(false);
  const suppressClickRef = React.useRef(false);

  const updateScrollState = React.useCallback(() => {
    const el = trackRef.current;
    if (!el) return;
    const maxScrollLeft = el.scrollWidth - el.clientWidth;
    if (maxScrollLeft <= 4) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    setCanScrollLeft(el.scrollLeft > 4);
    setCanScrollRight(el.scrollLeft < maxScrollLeft - 4);
  }, [trackRef]);

  React.useEffect(() => {
    const el = trackRef.current;
    if (!el) return;

    updateScrollState();
    const rafId = window.requestAnimationFrame(updateScrollState);
    const onScroll = () => updateScrollState();
    el.addEventListener('scroll', onScroll, { passive: true });
    window.addEventListener('resize', updateScrollState);

    let resizeObserver: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      resizeObserver = new ResizeObserver(() => updateScrollState());
      resizeObserver.observe(el);
    }

    return () => {
      window.cancelAnimationFrame(rafId);
      el.removeEventListener('scroll', onScroll);
      window.removeEventListener('resize', updateScrollState);
      resizeObserver?.disconnect();
    };
  }, [trackRef, updateScrollState, children]);

  // Attach non-passive wheel listener ONLY while a desktop mouse hovers over the rail
  // so passive vertical scroll compositing stays unobstructed on mobile & idle desktop scrolling.
  React.useEffect(() => {
    if (!wheelToHorizontal) return;
    const el = trackRef.current;
    if (!el) return;

    let wheelAttached = false;
    const onWheel = (event: WheelEvent) => {
      const maxScrollLeft = el.scrollWidth - el.clientWidth;
      if (maxScrollLeft <= 4) return;
      if (Math.abs(event.deltaY) <= Math.abs(event.deltaX)) return;

      const scrollingRight = event.deltaY > 0;
      const canMove = scrollingRight ? el.scrollLeft < maxScrollLeft - 2 : el.scrollLeft > 2;
      if (!canMove) return;

      event.preventDefault();
      el.scrollLeft += event.deltaY;
    };

    const onPointerEnter = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || wheelAttached) return;
      el.addEventListener('wheel', onWheel, { passive: false });
      wheelAttached = true;
    };

    const onPointerLeave = () => {
      if (!wheelAttached) return;
      el.removeEventListener('wheel', onWheel);
      wheelAttached = false;
    };

    el.addEventListener('pointerenter', onPointerEnter);
    el.addEventListener('pointerleave', onPointerLeave);
    return () => {
      el.removeEventListener('pointerenter', onPointerEnter);
      el.removeEventListener('pointerleave', onPointerLeave);
      if (wheelAttached) {
        el.removeEventListener('wheel', onWheel);
      }
    };
  }, [trackRef, wheelToHorizontal]);

  const scrollByDirection = (direction: -1 | 1) => {
    const el = trackRef.current;
    if (!el) return;
    const step = Math.max(220, Math.round(el.clientWidth * 0.72));
    el.scrollBy({ left: direction * step, behavior: 'smooth' });
  };

  // Mouse drag-to-scroll on desktop without breaking native touch swipe or clicks
  const handlePointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if (event.pointerType !== 'mouse' || event.button !== 0) return;
    const el = trackRef.current;
    if (!el || el.scrollWidth <= el.clientWidth + 4) return;

    const startX = event.clientX;
    const startScrollLeft = el.scrollLeft;
    let dragged = false;

    const onPointerMove = (moveEvent: PointerEvent) => {
      const deltaX = moveEvent.clientX - startX;
      if (!dragged && Math.abs(deltaX) > 6) {
        dragged = true;
        setIsDragging(true);
      }
      if (dragged) {
        el.scrollLeft = startScrollLeft - deltaX;
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      if (dragged) {
        suppressClickRef.current = true;
        window.setTimeout(() => {
          suppressClickRef.current = false;
        }, 50);
      }
      setIsDragging(false);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleClickCapture = (event: React.MouseEvent<HTMLDivElement>) => {
    if (suppressClickRef.current) {
      event.preventDefault();
      event.stopPropagation();
    }
  };

  const palette = FADE_STYLES[tone];
  const arrowVisibility = showArrowsOnMobile ? 'flex' : 'hidden sm:flex';

  return (
    <div className={cn('group/rail relative', className)}>
      <div
        ref={trackRef}
        role={role}
        aria-label={ariaLabel}
        onPointerDown={handlePointerDown}
        onClickCapture={handleClickCapture}
        className={cn(
          'flex items-center overflow-x-auto overscroll-x-contain scroll-px-12 no-scrollbar',
          canScrollLeft || canScrollRight ? 'sm:cursor-grab' : '',
          isDragging ? 'select-none sm:cursor-grabbing' : '',
          trackClassName
        )}
      >
        {children}
      </div>

      {/* Left fade & scroll button */}
      {canScrollLeft ? (
        <>
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 left-0 z-10 w-10 bg-gradient-to-r sm:w-14',
              palette.left
            )}
          />
          <button
            type="button"
            onClick={() => scrollByDirection(-1)}
            aria-label={ariaLabel ? `Scroll ${ariaLabel} left` : 'Scroll left'}
            className={cn(
              'absolute left-1.5 top-1/2 z-20 h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              arrowVisibility,
              palette.button
            )}
          >
            <ChevronLeft className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      ) : null}

      {/* Right fade & scroll button */}
      {canScrollRight ? (
        <>
          <div
            aria-hidden="true"
            className={cn(
              'pointer-events-none absolute inset-y-0 right-0 z-10 w-10 bg-gradient-to-l sm:w-14',
              palette.right
            )}
          />
          <button
            type="button"
            onClick={() => scrollByDirection(1)}
            aria-label={ariaLabel ? `Scroll ${ariaLabel} right` : 'Scroll right'}
            className={cn(
              'absolute right-1.5 top-1/2 z-20 h-9 w-9 -translate-y-1/2 cursor-pointer items-center justify-center rounded-full border backdrop-blur-md transition duration-150 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              arrowVisibility,
              palette.button
            )}
          >
            <ChevronRight className="h-4 w-4" aria-hidden="true" />
          </button>
        </>
      ) : null}
    </div>
  );
}

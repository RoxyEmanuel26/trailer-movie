'use client';

import * as React from 'react';

interface HubGridMotionProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Lightweight IntersectionObserver scroll-entry wrapper adhering to minimalist motion rules:
 * - Elements visible in the initial viewport stay visible immediately (0 LCP delay, SSR-safe).
 * - Below-the-fold cards gently reveal with `translateY(12px) -> 0` and staggered cadence.
 * - Automatically disabled under `prefers-reduced-motion: reduce`.
 */
export function HubGridMotion({ children, className = '' }: HubGridMotionProps) {
  const containerRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const root = containerRef.current;
    if (!root || typeof IntersectionObserver === 'undefined') return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;

    const cards = Array.from(root.querySelectorAll<HTMLElement>('[data-hub-card]'));
    if (cards.length === 0) return;

    const viewportBottom = window.innerHeight + 40;
    const pending: HTMLElement[] = [];

    cards.forEach((el, idx) => {
      const rect = el.getBoundingClientRect();
      if (rect.top > viewportBottom) {
        el.style.setProperty('--hub-delay', `${Math.min(idx % 6, 5) * 55}ms`);
        el.classList.add('hub-reveal-pending');
        pending.push(el);
      }
    });

    if (pending.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            const target = entry.target as HTMLElement;
            target.classList.remove('hub-reveal-pending');
            target.classList.add('hub-reveal-visible');
            observer.unobserve(target);
          }
        }
      },
      { rootMargin: '60px 0px', threshold: 0.05 },
    );

    pending.forEach((el) => observer.observe(el));

    return () => {
      observer.disconnect();
      pending.forEach((el) => {
        el.classList.remove('hub-reveal-pending');
      });
    };
  }, []);

  return (
    <div ref={containerRef} className={className}>
      {children}
    </div>
  );
}

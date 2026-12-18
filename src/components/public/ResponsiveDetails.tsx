import * as React from 'react';
import { ChevronDown } from 'lucide-react';

interface ResponsiveDetailsProps {
  children: React.ReactNode;
  label?: string;
  className?: string;
  hideSummaryFrom?: 'md' | 'lg';
}

/**
 * Renders specification details open in SSR HTML (0.000 desktop/mobile CLS and
 * 100% visibility for Googlebot mobile-first indexing & AI accessibility trees),
 * while allowing mobile users to collapse secondary details cleanly without JS.
 */
export function ResponsiveDetails({
  children,
  label = 'More details',
  className = '',
  hideSummaryFrom = 'lg',
}: ResponsiveDetailsProps) {
  const hideSummaryClass = hideSummaryFrom === 'md' ? 'md:hidden' : 'lg:hidden';
  const bodyPadClass = hideSummaryFrom === 'md' ? 'pt-3 md:pt-0' : 'pt-3 lg:pt-0';

  return (
    <details open className={`group/responsive-details ${className}`}>
      <summary
        className={`flex min-h-11 cursor-pointer list-none items-center justify-between rounded-xl border bg-card px-4 py-3 text-sm font-semibold transition-colors hover:bg-muted/60 active:bg-muted ${hideSummaryClass} [&::-webkit-details-marker]:hidden`}
      >
        {label}
        <ChevronDown className="h-4 w-4 transition-transform duration-200 group-open/responsive-details:rotate-180" />
      </summary>
      <div className={bodyPadClass}>{children}</div>
    </details>
  );
}

'use client';

import * as React from 'react';
import { Check, Code2, Copy, X } from 'lucide-react';
import { toast } from 'sonner';
import { buildMovieEmbedSnippet } from '@/lib/embed-snippet';

interface EmbedCodeButtonProps {
  siteUrl: string;
  slug: string;
  title: string;
  year: number | null;
}

export function EmbedCodeButton({ siteUrl, slug, title, year }: EmbedCodeButtonProps) {
  const [open, setOpen] = React.useState(false);
  const [copied, setCopied] = React.useState(false);

  const snippet = React.useMemo(
    () => buildMovieEmbedSnippet({ siteUrl, slug, title, year }),
    [siteUrl, slug, title, year],
  );

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(snippet.html);
      setCopied(true);
      toast.success('Embed HTML copied to clipboard');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy embed snippet');
    }
  };

  React.useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:text-primary active:scale-[.98]"
      >
        <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Embed</span>
      </button>

      {open ? (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-xs"
          onClick={() => setOpen(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={`Embed code for ${title}`}
            onClick={(event) => event.stopPropagation()}
            className="w-full max-w-xl rounded-2xl border bg-card p-5 shadow-2xl"
          >
            <div className="mb-3 flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold uppercase tracking-[0.14em] text-primary">
                  Embed Trailer Card
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Paste into any blog, Substack, WordPress post, or Notion embed block.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close embed dialog"
                className="grid h-11 w-11 shrink-0 cursor-pointer place-items-center rounded-xl text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <pre className="overflow-x-auto rounded-xl border bg-background/90 p-3 text-[11px] leading-relaxed text-foreground">
              <code>{snippet.html}</code>
            </pre>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-2">
              <a
                href={snippet.embedUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex min-h-11 items-center text-xs font-medium text-primary hover:underline"
              >
                Preview card ↗
              </a>
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground transition hover:opacity-90"
              >
                {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                <span>{copied ? 'Copied HTML!' : 'Copy Embed HTML'}</span>
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </>
  );
}

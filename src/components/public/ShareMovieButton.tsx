'use client';

import * as React from 'react';
import { Check, Link2, Share2 } from 'lucide-react';
import { toast } from 'sonner';

interface ShareMovieButtonProps {
  title: string;
  year: number | null;
  url: string;
  variant?: 'default' | 'inline';
}

export function ShareMovieButton({
  title,
  year,
  url,
  variant = 'default',
}: ShareMovieButtonProps) {
  const [copied, setCopied] = React.useState(false);
  const [menuOpen, setMenuOpen] = React.useState(false);
  const menuRef = React.useRef<HTMLDivElement>(null);
  const label = year ? `${title} (${year})` : title;
  const shareText = `Preview the official trailer and check licensed streaming options for ${label} on MovieFlix:`;

  React.useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMenuOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [menuOpen]);

  const handleNativeShare = async () => {
    if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
      try {
        await navigator.share({
          title: `${label} - Official Trailer & Streaming Guide | MovieFlix`,
          text: shareText,
          url,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    if (variant === 'inline') {
      setMenuOpen((prev) => !prev);
      return;
    }
    await handleCopy();
  };

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setMenuOpen(false);
      toast.success('Movie link copied to clipboard');
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error('Could not copy link');
    }
  };

  const whatsappHref = `https://wa.me/?text=${encodeURIComponent(`${shareText} ${url}`)}`;
  const xHref = `https://x.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
  const telegramHref = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;

  if (variant === 'inline') {
    return (
      <div ref={menuRef} className="relative inline-flex items-center gap-2" role="group" aria-label={`Share ${label}`}>
        <button
          type="button"
          onClick={handleNativeShare}
          aria-expanded={menuOpen}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-semibold text-foreground transition hover:border-primary/40 hover:text-primary active:scale-[.98]"
        >
          <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Share</span>
        </button>

        <button
          type="button"
          onClick={handleCopy}
          className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 py-2 text-xs font-medium text-muted-foreground transition hover:border-primary/40 hover:text-foreground active:scale-[.98]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
              <span className="text-foreground">Copied</span>
            </>
          ) : (
            <>
              <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy link</span>
            </>
          )}
        </button>

        {menuOpen ? (
          <div
            role="menu"
            aria-label="Share options"
            className="absolute left-0 top-full z-40 mt-2 flex w-48 flex-col rounded-xl border bg-card p-1.5 shadow-xl"
          >
            <a
              href={whatsappHref}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Share on WhatsApp ↗
            </a>
            <a
              href={xHref}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Share on X / Twitter ↗
            </a>
            <a
              href={telegramHref}
              target="_blank"
              rel="noopener noreferrer"
              role="menuitem"
              onClick={() => setMenuOpen(false)}
              className="flex min-h-10 items-center rounded-lg px-3 text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Share on Telegram ↗
            </a>
            <button
              type="button"
              role="menuitem"
              onClick={handleCopy}
              className="flex min-h-10 cursor-pointer items-center rounded-lg px-3 text-left text-xs font-medium text-foreground transition-colors hover:bg-muted"
            >
              Copy direct URL
            </button>
          </div>
        ) : null}
      </div>
    );
  }

  return (
    <div className="mt-4 flex flex-wrap items-center gap-2" role="group" aria-label={`Share ${label}`}>
      <button
        type="button"
        onClick={handleNativeShare}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3.5 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 active:scale-[.98]"
      >
        <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Share trailer</span>
      </button>

      <a
        href={whatsappHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Share ${label} on WhatsApp`}
        className="inline-flex min-h-11 items-center rounded-xl border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
      >
        WhatsApp
      </a>

      <a
        href={xHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Share ${label} on X`}
        className="inline-flex min-h-11 items-center rounded-xl border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
      >
        X / Twitter
      </a>

      <a
        href={telegramHref}
        target="_blank"
        rel="noopener noreferrer"
        aria-label={`Share ${label} on Telegram`}
        className="inline-flex min-h-11 items-center rounded-xl border bg-card px-3 py-2 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:text-primary"
      >
        Telegram
      </a>

      <button
        type="button"
        onClick={handleCopy}
        className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border bg-card px-3 py-2 text-xs font-medium text-muted-foreground transition-colors hover:border-primary/40 hover:text-foreground"
      >
        {copied ? (
          <>
            <Check className="h-3.5 w-3.5 text-emerald-500" aria-hidden="true" />
            <span className="text-foreground">Copied</span>
          </>
        ) : (
          <>
            <Link2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Copy link</span>
          </>
        )}
      </button>
    </div>
  );
}

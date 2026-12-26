'use client';

import { useState } from 'react';
import { Check, Code2, Copy, Download } from 'lucide-react';

interface StatsCitationBoxProps {
  year: number;
  statsUrl: string;
  datasetApiUrl: string;
  totalCatalogMovies: number;
}

export function StatsCitationBox({
  year,
  statsUrl,
  datasetApiUrl,
  totalCatalogMovies,
}: StatsCitationBoxProps) {
  const [copiedKey, setCopiedKey] = useState<'html' | 'markdown' | 'json' | null>(null);

  const countLabel = totalCatalogMovies.toLocaleString('en-US');
  const htmlSnippet = `<p>Data source: <a href="${statsUrl}" rel="noopener">MovieFlix Global Streaming &amp; Cinema Statistics (${year})</a> (${countLabel} verified films, CC BY 4.0).</p>`;
  const markdownSnippet = `Data source: [MovieFlix Global Streaming & Cinema Statistics (${year})](${statsUrl}) (${countLabel} verified films, CC BY 4.0).`;

  const handleCopy = async (key: 'html' | 'markdown' | 'json', text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((curr) => (curr === key ? null : curr)), 2200);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <section
      aria-labelledby="cite-dataset-heading"
      className="rounded-2xl border border-primary/25 bg-card/65 p-5 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1.5 flex items-center gap-1.5">
            <Code2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Open Data · CC BY 4.0</span>
          </p>
          <h2 id="cite-dataset-heading" className="text-xl font-semibold tracking-[-0.025em]">
            Cite or Embed This Cinema Dataset
          </h2>
          <p className="mt-1.5 max-w-[68ch] text-sm leading-6 text-muted-foreground">
            Journalists, film newsletters, researchers, and creators are welcome to reference these
            live benchmarks with attribution to MovieFlix.
          </p>
        </div>
        <a
          href={datasetApiUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground shadow-xs transition hover:opacity-90 sm:text-sm"
        >
          <Download className="h-4 w-4" aria-hidden="true" />
          <span>Download JSON Snapshot</span>
        </a>
      </div>

      <div className="mt-5 grid gap-3 sm:grid-cols-3">
        {(
          [
            { key: 'html' as const, label: 'Copy HTML Citation', value: htmlSnippet },
            { key: 'markdown' as const, label: 'Copy Markdown Citation', value: markdownSnippet },
            { key: 'json' as const, label: 'Copy JSON API URL', value: datasetApiUrl },
          ] as const
        ).map((item) => {
          const copied = copiedKey === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => void handleCopy(item.key, item.value)}
              className="flex min-h-11 items-center justify-between gap-2 rounded-xl border bg-background/85 px-4 py-2.5 text-left text-xs font-semibold text-foreground transition hover:border-primary/50 hover:text-primary sm:text-sm"
            >
              <span>{copied ? 'Copied to clipboard' : item.label}</span>
              {copied ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-500" aria-hidden="true" />
              ) : (
                <Copy className="h-4 w-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              )}
            </button>
          );
        })}
      </div>
    </section>
  );
}

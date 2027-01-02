'use client';

import { useId } from 'react';
import { PlusIcon } from '@/components/icons';
import { messages } from '@/lib/messages';

// A pie cut in three equal slices, drawn around (0, 0) with radius 100.
// CSS moves each slice outwards along its middle, so the pie "splits".
const SLICES = [
  { key: 'a', path: 'M0 0 0-100A100 100 0 0 0-86.6 50Z', labelX: -50, labelY: -30 },
  { key: 'b', path: 'M0 0 86.6 50A100 100 0 0 0 0-100Z', labelX: 50, labelY: -30 },
  { key: 'c', path: 'M0 0-86.6 50A100 100 0 0 0 86.6 50Z', labelX: 0, labelY: 56 },
] as const;

interface WelcomeBannerProps {
  onCreateEvent: () => void;
}

/** First-run banner for the empty events screen, with the way in to creating an event. */
export function WelcomeBanner({ onCreateEvent }: WelcomeBannerProps) {
  const dotsId = useId();

  return (
    <section className="welcome-banner" aria-label={messages.welcome.ariaLabel}>
      <svg className="welcome-pie" viewBox="-122 -120 250 250" aria-hidden="true" focusable="false">
        <defs>
          <pattern id={dotsId} width="7" height="7" patternUnits="userSpaceOnUse">
            <circle cx="2" cy="2" r="1.3" />
          </pattern>
        </defs>
        <circle className="welcome-pie-shadow" cx="14" cy="18" r="104" fill={`url(#${dotsId})`} />
        {SLICES.map((slice, index) => (
          <g key={slice.key} className={`welcome-slice welcome-slice-${slice.key}`}>
            <path d={slice.path} />
            <text x={slice.labelX} y={slice.labelY} className="welcome-slice-name">
              {messages.welcome.sampleNames[index]}
            </text>
            <text x={slice.labelX} y={slice.labelY + 17} className="welcome-slice-amount">
              {messages.welcome.sampleShare}
            </text>
          </g>
        ))}
      </svg>
      <p className="welcome-headline">
        <span className="welcome-headline-big">{messages.welcome.headline}</span>{' '}
        <span className="welcome-headline-small">{messages.welcome.headlineEnd}</span>
      </p>
      <p className="welcome-text">{messages.welcome.body}</p>
      <button type="button" className="welcome-cta" onClick={onCreateEvent}>
        <PlusIcon className="w-5 h-5" />
        {messages.welcome.cta}
      </button>
    </section>
  );
}

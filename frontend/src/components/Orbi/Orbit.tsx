import { memo } from 'react';

// A stationary light field behind the single live player. Only the small
// orbital glints move, and during voice input and transcription.
export const Orbit = memo(function Orbit() {
  return (
    <svg viewBox="0 0 840 320" aria-hidden="true" className="orbi-orbit" fill="none">
      <defs>
        <linearGradient id="orbi-spectrum">
          <stop stopColor="#8b77ff" stopOpacity="0" />
          <stop offset=".21" stopColor="#7476ff" />
          <stop offset=".42" stopColor="#70dcff" />
          <stop offset=".59" stopColor="#f0a4ff" />
          <stop offset=".79" stopColor="#aa66ff" />
          <stop offset="1" stopColor="#9b68ff" stopOpacity="0" />
        </linearGradient>
        <radialGradient id="orbi-halo">
          <stop stopColor="#ac92ff" stopOpacity=".72" />
          <stop offset="1" stopColor="#8273ff" stopOpacity="0" />
        </radialGradient>
      </defs>
      <ellipse cx="420" cy="160" rx="315" ry="137" fill="url(#orbi-halo)" />
      <g stroke="url(#orbi-spectrum)">
        {Array.from({ length: 23 }, (_, i) => (
          <path key={i} opacity={i === 0 || i === 22 ? 0.62 : 0.17} strokeWidth={i === 0 ? 1.6 : .72}
            d={`M0 ${122+i*3} C185 ${245-i*6} 251 ${88+i*4} 420 160 S668 ${234-i*5} 840 ${126+i*3}`} />
        ))}
        <circle cx="420" cy="160" r="118" opacity=".65" />
        <circle cx="420" cy="160" r="128" strokeDasharray="1 6" opacity=".64" />
        <ellipse cx="420" cy="160" rx="186" ry="69" transform="rotate(-24 420 160)" opacity=".5" />
      </g>
      <g className="orbi-glints" fill="currentColor">
        <circle cx="332" cy="81" r="2.8" />
        <circle cx="508" cy="239" r="2.8" />
        <circle cx="538" cy="160" r="1.8" />
      </g>
      <g fill="currentColor">
        <circle cx="268" cy="237" r="2" />
        <circle cx="592" cy="84" r="2.5" />
        <path d="M238 88l1.4 6.6L246 96l-6.6 1.4L238 104l-1.4-6.6L230 96l6.6-1.4Z" />
        <path d="M628 195l1 5 5 1-5 1-1 5-1-5-5-1 5-1Z" />
      </g>
    </svg>
  );
});

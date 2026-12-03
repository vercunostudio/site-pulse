import type { ReactNode } from 'react';
import styles from './section-heading.module.css';

type SectionHeadingProps = {
  /** Two-digit section index shown in the instrument rule, e.g. "02". */
  index: string;
  /** Uppercase mono section label, e.g. "Diagnostic dimensions". */
  label: string;
  title: ReactNode;
  lede?: ReactNode;
  /** `ivory` retypes the heading for the report field (see DESIGN_DIRECTION.md). */
  tone?: 'dark' | 'ivory';
};

/** One small ECG beat, drawn in the accent that already owns the page. */
function BeatTick({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 34 12" className={className} aria-hidden="true" focusable="false">
      <path
        d="M0 6h10l3.5-5 3.5 10 3.5-5H34"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/**
 * Shared header for the supporting landing sections (WP06D.2): an instrument
 * rule with the section index and label, a serif title, and an optional lede.
 * The beat tick is decorative (`aria-hidden`) and repeats the ECG identity of
 * the hero without animating anything.
 */
export function SectionHeading({ index, label, title, lede, tone = 'dark' }: SectionHeadingProps) {
  return (
    <header className={styles.head} data-tone={tone}>
      <p className={styles.rule}>
        <span className={styles.index}>{index}</span>
        <span className={styles.label}>{label}</span>
        <BeatTick className={styles.tick} />
      </p>
      <h2 className={styles.title}>{title}</h2>
      {lede !== undefined && <p className={styles.lede}>{lede}</p>}
    </header>
  );
}

'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import styles from './reveal.module.css';

type RevealProps = {
  children: ReactNode;
  className?: string;
  /** Optional stagger offset in ms for sibling groups. */
  delay?: number;
};

/**
 * Restrained scroll reveal for the supporting sections (WP06D.2).
 *
 * Fail-open by design: server HTML renders fully visible; the hidden state is
 * only armed after hydration, and only when IntersectionObserver exists and
 * the visitor has not asked for reduced motion. One IntersectionObserver per
 * instance, disconnected after the first reveal and on unmount.
 */
export function Reveal({ children, className, delay }: RevealProps) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const node = ref.current;
    if (!node) return;
    if (!('IntersectionObserver' in window)) return;
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    node.setAttribute('data-reveal-armed', '');
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            node.setAttribute('data-revealed', '');
            observer.disconnect();
          }
        }
      },
      { rootMargin: '0px 0px -10% 0px' },
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  const style: CSSProperties | undefined = delay ? { transitionDelay: `${delay}ms` } : undefined;
  return (
    <div ref={ref} className={className === undefined ? styles.reveal : `${styles.reveal} ${className}`} style={style}>
      {children}
    </div>
  );
}

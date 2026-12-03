import type { Recommendation } from '../../lib/contracts';
import styles from './recommendation-list.module.css';

type RecommendationListProps = {
  /** Up to five catalog recommendations, already ordered by the engine. */
  recommendations: Recommendation[];
};

/**
 * Ordered recommendation list for the report field. The ranking comes from
 * the deterministic engine (`selectRecommendations`); this component only
 * renders it. Each item keeps the SitePulse catalog wording: condition,
 * impact, action.
 */
export function RecommendationList({ recommendations }: RecommendationListProps) {
  if (recommendations.length === 0) {
    return (
      <p className={styles.empty}>
        No catalog recommendation fired for the measured signals. The score still reports what was
        measured, and the scope notes above describe what an audit covers.
      </p>
    );
  }

  return (
    <ol className={styles.list}>
      {recommendations.map((recommendation, index) => (
        <li key={recommendation.signalId} className={styles.item}>
          <span className={styles.order} aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div className={styles.body}>
            <p className={styles.headline}>
              <span className={`${styles.priority} ${styles[recommendation.priority]}`}>
                {recommendation.priority === 'high' ? 'High priority' : 'Medium priority'}
              </span>
              {recommendation.title}
            </p>
            <p className={styles.impact}>{recommendation.impact}</p>
            <p className={styles.action}>
              <span className={styles.actionLabel}>Action</span>
              {recommendation.action}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

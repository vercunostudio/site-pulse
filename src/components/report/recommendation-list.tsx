import type { Recommendation } from '../../lib/contracts';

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
      <p className="report-recommendations-empty">
        No catalog recommendation fired for the measured signals. The score still reports what was
        measured, and the scope notes above describe what an audit covers.
      </p>
    );
  }

  return (
    <ol className="report-recommendations-list">
      {recommendations.map((recommendation, index) => (
        <li key={recommendation.signalId} className="report-recommendations-item">
          <span className="report-recommendations-order" aria-hidden="true">
            {String(index + 1).padStart(2, '0')}
          </span>
          <div className="report-recommendations-body">
            <p className="report-recommendations-headline">
              <span className={`report-recommendations-priority report-recommendations-${recommendation.priority}`}>
                {recommendation.priority === 'high' ? 'High priority' : 'Medium priority'}
              </span>
              {recommendation.title}
            </p>
            <p className="report-recommendations-impact">{recommendation.impact}</p>
            <p className="report-recommendations-action">
              <span className="report-recommendations-actionLabel">Action</span>
              {recommendation.action}
            </p>
          </div>
        </li>
      ))}
    </ol>
  );
}

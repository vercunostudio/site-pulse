export {
  CATEGORY_ORDER,
  CATEGORY_WEIGHTS,
  MIN_CATEGORIES_FOR_HEALTH,
  MIN_COVERAGE_PERCENT,
  availableCategories,
  computeHealth,
  coveragePercentOf,
  displayScore,
  type WeightedCategory,
} from './scoring';
export {
  RECOMMENDATION_LIMIT,
  selectRecommendations,
  type AuditSignalId,
  type RecommendationInput,
} from './recommendations';
export { buildAuditSnapshot, type AuditInput } from './snapshot';

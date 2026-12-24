/**
 * Backwards-compatible facade over the modular audit orchestrator and negotiation service.
 */

export {
  analyzeContract,
  detectContractType,
  streamContractAudit,
  type AuditOrchestratorOptions,
  type GroqAuditClient,
} from './services/audit-orchestrator';
export { generateNegotiationEmail } from './services/negotiation-service';

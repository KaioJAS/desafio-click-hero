// Tipos do domínio da aplicação

export type ViolationType = 'PROHIBITED_TERM' | 'BRAND_VIOLATION' | 'COMPLIANCE_FAIL';
export type Severity = 'LOW' | 'MEDIUM' | 'HIGH' | 'CRITICAL';

export interface ViolationPayload {
  adId: string;
  tenantId: string;
  violationType: ViolationType;
  severity: Severity;
  detectedAt: string; // ISO 8601
}

export interface JobStatusResponse {
  jobId: string;
  status: string;
  attempts: number;
  result: unknown;
  error: string | null;
}

export interface TakedownJobData extends ViolationPayload {}

export interface TakedownJobResult {
  statusCode: number;
  processedAt: string;
}

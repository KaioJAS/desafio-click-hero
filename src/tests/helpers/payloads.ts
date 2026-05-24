import type { Severity, ViolationPayload, ViolationType } from '../../types/index.js';

export type PayloadRecord = Record<string, unknown>;

export const violationTypes: ViolationType[] = [
  'PROHIBITED_TERM',
  'BRAND_VIOLATION',
  'COMPLIANCE_FAIL',
];

export const severities: Severity[] = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'];

export function validPayload(): ViolationPayload {
  return {
    adId: 'ad-test-001',
    tenantId: 'tenant-test-abc',
    violationType: 'PROHIBITED_TERM',
    severity: 'HIGH',
    detectedAt: '2024-01-15T10:30:00.000Z',
  };
}

export function withAllFields(overrides: PayloadRecord = {}): PayloadRecord {
  return {
    ...validPayload(),
    ...overrides,
  };
}

export function withoutAdId(): PayloadRecord {
  const { adId: _adId, ...payload } = validPayload();
  return payload;
}

export function withoutTenantId(): PayloadRecord {
  const { tenantId: _tenantId, ...payload } = validPayload();
  return payload;
}

export function withoutViolationType(): PayloadRecord {
  const { violationType: _violationType, ...payload } = validPayload();
  return payload;
}

export function withoutSeverity(): PayloadRecord {
  const { severity: _severity, ...payload } = validPayload();
  return payload;
}

export function withoutDetectedAt(): PayloadRecord {
  const { detectedAt: _detectedAt, ...payload } = validPayload();
  return payload;
}

export function withEmptyAdId(): PayloadRecord {
  return withAllFields({ adId: '' });
}

export function withEmptyTenantId(): PayloadRecord {
  return withAllFields({ tenantId: '' });
}

export function withInvalidViolationType(value: unknown = 'INVALID'): PayloadRecord {
  return withAllFields({ violationType: value });
}

export function withInvalidSeverity(value: unknown = 'EXTREME'): PayloadRecord {
  return withAllFields({ severity: value });
}

export function withInvalidDetectedAt(value: unknown = 'hoje'): PayloadRecord {
  return withAllFields({ detectedAt: value });
}

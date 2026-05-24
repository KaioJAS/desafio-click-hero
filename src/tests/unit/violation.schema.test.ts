import { describe, expect, it } from 'vitest';
import { violationSchema } from '../../schemas/violation.js';
import {
  severities,
  validPayload,
  violationTypes,
  withAllFields,
  withEmptyAdId,
  withEmptyTenantId,
  withInvalidDetectedAt,
  withInvalidSeverity,
  withInvalidViolationType,
  withoutAdId,
  withoutDetectedAt,
  withoutSeverity,
  withoutTenantId,
  withoutViolationType,
} from '../helpers/payloads.js';

describe('violationSchema', () => {
  describe('payloads válidos', () => {
    it('deve aceitar payload completo e válido', () => {
      expect(violationSchema.safeParse(validPayload()).success).toBe(true);
    });

    it.each(violationTypes)('deve aceitar violationType %s', (violationType) => {
      expect(violationSchema.safeParse(withAllFields({ violationType })).success).toBe(true);
    });

    it.each(severities)('deve aceitar severity %s', (severity) => {
      expect(violationSchema.safeParse(withAllFields({ severity })).success).toBe(true);
    });

    it('deve aceitar detectedAt ISO 8601 com timezone Z', () => {
      expect(
        violationSchema.safeParse(withAllFields({ detectedAt: '2024-01-15T10:30:00.000Z' }))
          .success,
      ).toBe(true);
    });

    it('deve aceitar detectedAt ISO 8601 com offset', () => {
      expect(
        violationSchema.safeParse(withAllFields({ detectedAt: '2024-01-15T10:30:00-03:00' }))
          .success,
      ).toBe(true);
    });
  });

  describe('campos obrigatórios ausentes', () => {
    it.each([
      ['adId', withoutAdId()],
      ['tenantId', withoutTenantId()],
      ['violationType', withoutViolationType()],
      ['severity', withoutSeverity()],
      ['detectedAt', withoutDetectedAt()],
    ])('deve rejeitar payload sem %s', (_field, payload) => {
      expect(violationSchema.safeParse(payload).success).toBe(false);
    });

    it('deve rejeitar payload vazio', () => {
      expect(violationSchema.safeParse({}).success).toBe(false);
    });

    it('deve rejeitar payload null', () => {
      expect(violationSchema.safeParse(null).success).toBe(false);
    });
  });

  describe('valores inválidos', () => {
    it('deve rejeitar adId vazio', () => {
      expect(violationSchema.safeParse(withEmptyAdId()).success).toBe(false);
    });

    it('deve rejeitar tenantId vazio', () => {
      expect(violationSchema.safeParse(withEmptyTenantId()).success).toBe(false);
    });

    it.each(['INVALID', 'prohibited_term', ''])(
      'deve rejeitar violationType inválido %s',
      (violationType) => {
        expect(violationSchema.safeParse(withInvalidViolationType(violationType)).success).toBe(
          false,
        );
      },
    );

    it.each(['EXTREME', 'low', 1, null])('deve rejeitar severity inválido %s', (severity) => {
      expect(violationSchema.safeParse(withInvalidSeverity(severity)).success).toBe(false);
    });

    it.each(['2024-01-15', 'hoje', '15/01/2024', ''])(
      'deve rejeitar detectedAt não ISO 8601 %s',
      (detectedAt) => {
        expect(violationSchema.safeParse(withInvalidDetectedAt(detectedAt)).success).toBe(false);
      },
    );

    it('deve rejeitar detectedAt como número', () => {
      expect(violationSchema.safeParse(withInvalidDetectedAt(1705314600)).success).toBe(false);
    });

    it('deve rejeitar adId como número', () => {
      expect(violationSchema.safeParse(withAllFields({ adId: 123 })).success).toBe(false);
    });

    it('deve ignorar campos extras silenciosamente', () => {
      const result = violationSchema.safeParse(withAllFields({ extra: 'ignored' }));

      expect(result.success).toBe(true);
      if (result.success) {
        expect('extra' in result.data).toBe(false);
      }
    });
  });

  describe('qualidade dos erros', () => {
    it('deve conter path identificando o campo que falhou', () => {
      const result = violationSchema.safeParse(withoutTenantId());

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.path).toEqual(['tenantId']);
      }
    });

    it('deve conter mensagem descritiva', () => {
      const result = violationSchema.safeParse(withInvalidSeverity());

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues[0]?.message).toContain('Invalid enum value');
      }
    });

    it('deve retornar múltiplos erros juntos', () => {
      const result = violationSchema.safeParse({
        adId: '',
        tenantId: '',
        violationType: 'INVALID',
        severity: 'EXTREME',
        detectedAt: 'hoje',
      });

      expect(result.success).toBe(false);
      if (!result.success) {
        expect(result.error.issues).toHaveLength(5);
      }
    });
  });
});

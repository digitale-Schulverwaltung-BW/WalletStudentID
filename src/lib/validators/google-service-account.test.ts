import { describe, it, expect } from 'vitest';
import { validateGoogleServiceAccount } from './google-service-account.js';
import { ValidationError } from '../errors.js';

// ---------------------------------------------------------------------------
// Gap 6: Google service account validator (TENANT-04)
// Pure JSON validation — no network calls, no real credentials required.
// ---------------------------------------------------------------------------

const validServiceAccount = {
  type: 'service_account',
  project_id: 'my-gcp-project',
  private_key_id: 'key-id-abc123',
  private_key: '-----BEGIN PRIVATE KEY-----\nMIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQC...\n-----END PRIVATE KEY-----\n',
  client_email: 'wallet-signer@my-gcp-project.iam.gserviceaccount.com',
  client_id: '123456789',
  auth_uri: 'https://accounts.google.com/o/oauth2/auth',
  token_uri: 'https://oauth2.googleapis.com/token',
};

describe('validateGoogleServiceAccount', () => {
  describe('valid service account JSON', () => {
    it('returns clientEmail and projectId for a valid service account JSON', () => {
      const result = validateGoogleServiceAccount(JSON.stringify(validServiceAccount));
      expect(result.clientEmail).toBe('wallet-signer@my-gcp-project.iam.gserviceaccount.com');
      expect(result.projectId).toBe('my-gcp-project');
    });

    it('also accepts RSA PRIVATE KEY PEM header', () => {
      const withRsa = {
        ...validServiceAccount,
        private_key: '-----BEGIN RSA PRIVATE KEY-----\nMIIEo...\n-----END RSA PRIVATE KEY-----\n',
      };
      const result = validateGoogleServiceAccount(JSON.stringify(withRsa));
      expect(result.clientEmail).toBe(validServiceAccount.client_email);
    });
  });

  describe('invalid JSON', () => {
    it('throws INVALID_JSON for malformed JSON input', () => {
      expect(() => validateGoogleServiceAccount('not json {')).toThrow(ValidationError);
      try {
        validateGoogleServiceAccount('not json {');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        expect((err as ValidationError).code).toBe('INVALID_JSON');
      }
    });
  });

  describe('missing required fields', () => {
    const requiredFields = ['type', 'project_id', 'private_key', 'client_email', 'private_key_id'] as const;

    for (const field of requiredFields) {
      it(`throws MISSING_FIELD when "${field}" is absent`, () => {
        const incomplete = { ...validServiceAccount, [field]: undefined };
        // Remove the key entirely
        const json = JSON.stringify(incomplete).replace(
          new RegExp(`,"${field}":[^,}]*`),
          '',
        ).replace(
          new RegExp(`"${field}":[^,}]*,`),
          '',
        );
        // Fallback: build a clean object
        const cleanIncomplete = Object.fromEntries(
          Object.entries(validServiceAccount).filter(([k]) => k !== field),
        );
        try {
          validateGoogleServiceAccount(JSON.stringify(cleanIncomplete));
          throw new Error('Expected ValidationError to be thrown');
        } catch (err) {
          expect(err instanceof ValidationError).toBe(true);
          expect((err as ValidationError).code).toBe('MISSING_FIELD');
          expect((err as ValidationError).message).toContain(field);
        }
      });
    }
  });

  describe('wrong credential type', () => {
    it('throws INVALID_CREDENTIAL_TYPE when type is not "service_account"', () => {
      const wrongType = { ...validServiceAccount, type: 'oauth_client' };
      try {
        validateGoogleServiceAccount(JSON.stringify(wrongType));
        throw new Error('Expected ValidationError');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        expect((err as ValidationError).code).toBe('INVALID_CREDENTIAL_TYPE');
        expect((err as ValidationError).message).toContain('oauth_client');
      }
    });
  });

  describe('invalid private key format', () => {
    it('throws INVALID_PRIVATE_KEY when private_key lacks a valid PEM header', () => {
      const badKey = { ...validServiceAccount, private_key: 'not-a-pem-key' };
      try {
        validateGoogleServiceAccount(JSON.stringify(badKey));
        throw new Error('Expected ValidationError');
      } catch (err) {
        expect(err instanceof ValidationError).toBe(true);
        expect((err as ValidationError).code).toBe('INVALID_PRIVATE_KEY');
      }
    });
  });
});

import { ValidationError } from '../errors.js';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface GoogleCredMetadata {
  clientEmail: string;  // e.g., "wallet-signer@project.iam.gserviceaccount.com"
  projectId: string;    // Google Cloud project ID
}

// Internal interface for the parsed JSON structure
interface ServiceAccountJson {
  type: string;
  project_id: string;
  private_key_id?: string;
  private_key: string;
  client_email: string;
  client_id?: string;
  auth_uri?: string;
  token_uri?: string;
  [key: string]: unknown;
}

// ---------------------------------------------------------------------------
// Validator
// ---------------------------------------------------------------------------

/**
 * Validate a Google service account JSON credential file.
 *
 * Checks structure, required fields, type, and private key PEM format.
 * Does NOT perform a live Google API auth call -- that is done in the service layer.
 *
 * @param jsonContent - Raw JSON string from the uploaded service account file
 * @returns Extracted credential metadata
 * @throws ValidationError with specific codes for all failure modes
 */
export function validateGoogleServiceAccount(
  jsonContent: string,
): GoogleCredMetadata {
  // Step 1: Parse JSON
  let parsed: ServiceAccountJson;

  try {
    parsed = JSON.parse(jsonContent) as ServiceAccountJson;
  } catch {
    throw new ValidationError(
      'INVALID_JSON',
      'The file is not valid JSON',
    );
  }

  // Step 2: Check required fields
  const requiredFields: Array<keyof ServiceAccountJson> = [
    'type',
    'project_id',
    'private_key',
    'client_email',
    'private_key_id',
  ];

  for (const field of requiredFields) {
    if (!parsed[field]) {
      throw new ValidationError(
        'MISSING_FIELD',
        `Google service account JSON missing required field: ${field}`,
      );
    }
  }

  // Step 3: Verify type === 'service_account'
  if (parsed.type !== 'service_account') {
    throw new ValidationError(
      'INVALID_CREDENTIAL_TYPE',
      `Expected type "service_account", got "${parsed.type}"`,
    );
  }

  // Step 4: Validate private key PEM format
  const privateKey = parsed.private_key;
  const hasValidPemHeader =
    privateKey.includes('-----BEGIN RSA PRIVATE KEY-----') ||
    privateKey.includes('-----BEGIN PRIVATE KEY-----');

  if (!hasValidPemHeader) {
    throw new ValidationError(
      'INVALID_PRIVATE_KEY',
      'The private_key field does not contain a valid PEM-encoded private key',
    );
  }

  // Step 5: Return metadata (non-sensitive fields only)
  return {
    clientEmail: parsed.client_email,
    projectId: parsed.project_id,
  };
}

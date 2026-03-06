import { describe, it, expect } from 'vitest';

describe('POST /google-wallet/v1/callbacks', () => {
  it('GCALL-01: returns 400 when JWT signature is invalid', () => {
    expect.fail('not implemented');
  });
  it('GCALL-01: returns 400 when callback has expired (expTimeMillis in past)', () => {
    expect.fail('not implemented');
  });
  it('GCALL-02: OBJECT_SAVE sets google_installed_at on pass', () => {
    expect.fail('not implemented');
  });
  it('GCALL-02: OBJECT_DELETE sets google_removed_at on pass', () => {
    expect.fail('not implemented');
  });
});

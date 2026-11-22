import assert from 'node:assert/strict';
import { describe, it } from 'node:test';

import { errorMessage } from './error-message.ts';

describe('errorMessage', () => {
  it('reads Errors, Supabase error objects and strings', () => {
    assert.equal(errorMessage(new Error('boom')), 'boom');
    assert.equal(errorMessage({ code: '42501', message: 'permission denied for table trails' }), 'permission denied for table trails');
    assert.equal(errorMessage('offline'), 'offline');
  });

  it('falls back for anything else', () => {
    assert.equal(errorMessage({}), 'Something went wrong. Please try again.');
    assert.equal(errorMessage(null, 'x'), 'x');
  });
});

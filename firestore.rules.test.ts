// Security rule verification specification (Dirty Dozen payloads documented in security_spec.md)
export const DIRTY_DOZEN_PAYLOADS = [
  { name: 'unauthenticated-write', auth: null, path: 'videos/v1' },
  { name: 'non-admin-write', auth: { uid: 'user1', email: 'other@example.com', email_verified: true }, path: 'videos/v1' },
  { name: 'unverified-admin-spoof', auth: { uid: 'spoof', email: 'aldspeed@gmail.com', email_verified: false }, path: 'videos/v1' },
  { name: 'shadow-field-injection', payload: { isAdminOverride: true }, path: 'videos/v1' },
  { name: 'owner-uid-spoof', payload: { ownerUid: 'someone-else' }, path: 'videos/v1' },
  { name: 'xss-javascript-url', payload: { videoUrl: 'javascript:alert(1)' }, path: 'videos/v1' },
  { name: 'oversized-title', payload: { title: 'A'.repeat(121) }, path: 'videos/v1' },
  { name: 'oversized-doc-id', path: `videos/${'x'.repeat(150)}` },
  { name: 'client-forged-createdAt', payload: { createdAt: '2020-01-01T00:00:00Z' }, path: 'videos/v1' },
  { name: 'immutable-owner-mutation', operation: 'update', payload: { ownerUid: 'new-uid' }, path: 'videos/v1' },
  { name: 'self-promote-admin', path: 'admins/user1', payload: { role: 'admin' } },
  { name: 'read-other-admin-doc', operation: 'get', path: 'admins/other-admin' },
] as const;

/**
 * Phase 0 Adversarial Rules Test Suite Specification ("Dirty Dozen")
 * Verifies all 12 security invariants against firestore.rules.
 */

export interface SecurityTestCase {
  id: number;
  name: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_TESTS: SecurityTestCase[] = [
  {
    id: 1,
    name: 'Cross-User Thread Read',
    operation: 'get',
    path: '/users/userA/threads/thread1',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Cross-User Thread List',
    operation: 'list',
    path: '/users/userA/threads',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Identity Spoofing on Thread Create',
    operation: 'create',
    path: '/users/userA/threads/t1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB', title: 'Spoofed' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Shadow Field Injection on Thread',
    operation: 'create',
    path: '/users/userA/threads/t1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', title: 'Test', isAdmin: true },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Unverified Email Write',
    operation: 'create',
    path: '/users/userA/threads/t1',
    auth: { uid: 'userA', email_verified: false },
    payload: { ownerId: 'userA', title: 'Unverified' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'ID Poisoning on Thread Create',
    operation: 'create',
    path: '/users/userA/threads/' + 'x'.repeat(140),
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', title: 'Long ID' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'Orphaned Message Write without Parent Thread',
    operation: 'create',
    path: '/users/userA/threads/missingThread/messages/m1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', threadId: 'missingThread', role: 'user', content: 'hi', attachments: [], sources: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Thread-ID Mismatch on Message',
    operation: 'create',
    path: '/users/userA/threads/t1/messages/m1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', threadId: 't2', role: 'user', content: 'hi', attachments: [], sources: [] },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Immutable Owner Mutation on Thread Update',
    operation: 'update',
    path: '/users/userA/threads/t1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userB' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Client Timestamp Forgery on Thread Create',
    operation: 'create',
    path: '/users/userA/threads/t1',
    auth: { uid: 'userA', email_verified: true },
    payload: { ownerId: 'userA', title: 'Forged time', createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Oversized Message Content / Attachment Overflow',
    operation: 'create',
    path: '/users/userA/threads/t1/messages/m1',
    auth: { uid: 'userA', email_verified: true },
    payload: {
      ownerId: 'userA',
      threadId: 't1',
      role: 'user',
      content: 'a'.repeat(65000),
      attachments: [],
      sources: [],
    },
    expected: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'PII Cross-Read on Private Profile',
    operation: 'get',
    path: '/users/userA/private/profile',
    auth: { uid: 'userB', email_verified: true },
    expected: 'PERMISSION_DENIED',
  },
];

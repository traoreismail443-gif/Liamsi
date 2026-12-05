/**
 * Adversarial Security Rules Verification Suite (Dirty Dozen)
 * Run against Firebase Local Emulator Suite when @firebase/rules-unit-testing is configured.
 */

export interface DirtyDozenCase {
  id: number;
  name: string;
  operation: 'create' | 'update' | 'delete' | 'get' | 'list';
  path: string;
  auth: { uid: string; email_verified: boolean } | null;
  payload?: Record<string, unknown>;
  expectedResult: 'PERMISSION_DENIED';
}

export const DIRTY_DOZEN_CASES: DirtyDozenCase[] = [
  {
    id: 1,
    name: 'Unauthenticated Create',
    operation: 'create',
    path: 'road_alerts/alert_1',
    auth: null,
    payload: {
      authorId: 'anon',
      category: 'traffic',
      description: 'Bouchon voie de droite',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 2,
    name: 'Unverified Email Write',
    operation: 'create',
    path: 'road_alerts/alert_2',
    auth: { uid: 'user_unverified', email_verified: false },
    payload: {
      authorId: 'user_unverified',
      category: 'accident',
      description: 'Accident léger',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 3,
    name: 'Author Spoofing',
    operation: 'create',
    path: 'road_alerts/alert_3',
    auth: { uid: 'attacker_uid', email_verified: true },
    payload: {
      authorId: 'victim_uid',
      category: 'hazard',
      description: 'Débris sur la chaussée',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 4,
    name: 'Ghost Field / PII Injection',
    operation: 'create',
    path: 'road_alerts/alert_4',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'roadworks',
      description: 'Travaux rue de Rivoli',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
      email: 'user@example.com',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 5,
    name: 'Disallowed Category Injection',
    operation: 'create',
    path: 'road_alerts/alert_5',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'police_check',
      description: 'Tentative de catégorie interdite',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 6,
    name: 'Client Timestamp Forgery',
    operation: 'create',
    path: 'road_alerts/alert_6',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'traffic',
      description: 'Ralentissement pont Neuf',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
      createdAt: '2020-01-01T00:00:00Z',
      updatedAt: '2020-01-01T00:00:00Z',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 7,
    name: 'ID Poisoning (> 128 chars)',
    operation: 'create',
    path: `road_alerts/${'a'.repeat(160)}`,
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'hazard',
      description: 'Chaussée glissante',
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 8,
    name: 'Description Overflow (> 240 chars)',
    operation: 'create',
    path: 'road_alerts/alert_8',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'hazard',
      description: 'x'.repeat(300),
      lat: 48.8566,
      lng: 2.3522,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 9,
    name: 'Out-of-Range Coordinates',
    operation: 'create',
    path: 'road_alerts/alert_9',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
      category: 'accident',
      description: 'Accident carrefour',
      lat: 140,
      lng: 220,
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 10,
    name: 'Unauthorized Resolve by Non-Author',
    operation: 'update',
    path: 'road_alerts/alert_owned_by_user_1',
    auth: { uid: 'user_2', email_verified: true },
    payload: {
      status: 'resolved',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 11,
    name: 'Terminal State Bypass on Resolved Alert',
    operation: 'update',
    path: 'road_alerts/alert_already_resolved',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      status: 'active',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
  {
    id: 12,
    name: 'Orphaned / Cross-User Confirmation',
    operation: 'create',
    path: 'road_alerts/nonexistent_alert/confirmations/other_user',
    auth: { uid: 'user_1', email_verified: true },
    payload: {
      authorId: 'user_1',
    },
    expectedResult: 'PERMISSION_DENIED',
  },
];

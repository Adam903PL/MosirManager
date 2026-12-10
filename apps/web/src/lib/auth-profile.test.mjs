import assert from 'node:assert/strict';
import test from 'node:test';
import { readViewer } from './auth-profile.ts';

function fakeClient({ user, profile }) {
  return {
    auth: {
      getUser: async () => ({ data: { user }, error: user ? null : { code: 'session_not_found' } }),
      getClaims: async () => {
        throw new Error(
          'readViewer musi pytać serwer Auth (getUser), nie tylko sprawdzać podpis tokenu',
        );
      },
    },
    from: () => ({
      select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: profile, error: null }) }) }),
    }),
  };
}

test('session rejected by the Auth server gives no viewer, even with a well-signed token', async () => {
  assert.equal(
    await readViewer(fakeClient({ user: null, profile: { role: 'super_admin' } })),
    null,
  );
});

test('blocked or profile-less accounts give no viewer', async () => {
  const user = { id: 'u1', email: 'a@demo.pl' };
  assert.equal(await readViewer(fakeClient({ user, profile: null })), null);
  assert.equal(
    await readViewer(
      fakeClient({ user, profile: { role: 'school_admin', blocked_at: '2026-12-11T00:00:00Z' } }),
    ),
    null,
  );
});

test('confirmed session returns the viewer with role', async () => {
  const viewer = await readViewer(
    fakeClient({
      user: { id: 'u1', email: 'mosir@demo.pl' },
      profile: { role: 'super_admin', display_name: 'Dyspozytor MOSiR', blocked_at: null },
    }),
  );
  assert.deepEqual(viewer, {
    id: 'u1',
    email: 'mosir@demo.pl',
    role: 'super_admin',
    display_name: 'Dyspozytor MOSiR',
    blocked_at: null,
  });
});

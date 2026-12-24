import { afterEach, beforeEach, expect, it } from 'vitest';
import { setBackendForTests } from '../backend/index.ts';
import { BackendUnavailableError } from '../backend/types.ts';
import { fakeBackend } from '../ui/fakes.ts';
import { resetAccountStoreForTests, useAccountStore } from './accountStore.ts';
import { useFriendsStore } from './friendsStore.ts';
import { signOutAndForget } from './signOut.ts';
import { useGameStore } from './store.ts';

const FRIENDS = { friends: [], incoming: [], outgoing: [] };
const USER = { id: 'u1', isGuest: true, email: null };

async function start(signOut: () => Promise<void>): Promise<void> {
  setBackendForTests(fakeBackend({ getUser: async () => USER, signOut }));
  await useAccountStore.getState().init();
  useGameStore.setState({ tab: 'profile' });
  useFriendsStore.setState({ status: 'ready', userId: 'u1', data: FRIENDS });
}

beforeEach(() => resetAccountStoreForTests());
afterEach(() => {
  setBackendForTests(null);
  resetAccountStoreForTests();
  useFriendsStore.getState().reset();
  useGameStore.setState({ tab: 'battle' });
});

it('forgets the friends after signing out', async () => {
  await start(async () => undefined);
  expect(await signOutAndForget()).toBe(true);
  expect(useAccountStore.getState().status).toBe('signedOut');
  expect(useFriendsStore.getState().data).toBeNull();
  expect(useGameStore.getState().tab).toBe('battle');
});

it('keeps everything if signing out fails', async () => {
  await start(async () => {
    throw new BackendUnavailableError();
  });
  expect(await signOutAndForget()).toBe(false);
  expect(useAccountStore.getState()).toMatchObject({
    status: 'ready',
    error: { code: 'unavailable' },
  });
  expect(useFriendsStore.getState().data).toBe(FRIENDS);
  expect(useGameStore.getState().tab).toBe('profile');
});

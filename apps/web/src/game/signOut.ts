import { useAccountStore } from './accountStore.ts';
import { useFriendsStore } from './friendsStore.ts';
import { useOnlineStore } from './onlineStore.ts';
import { useGameStore } from './store.ts';

/**
 * Signs out and then forgets what belonged to the account. If the sign-out fails, everything stays
 * as it is, because the player is still in the game. True if signed out.
 */
export async function signOutAndForget(): Promise<boolean> {
  if (!(await useAccountStore.getState().signOut())) return false;
  useGameStore.getState().setTab('battle');
  useFriendsStore.getState().reset();
  useOnlineStore.getState().reset();
  return true;
}

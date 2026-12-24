import { useCallback, useEffect, useLayoutEffect, type ReactElement } from 'react';
import { getBackend } from './backend/index.ts';
import type { PlayerState } from './backend/types.ts';
import { type AccountStatus, useAccountStore } from './game/accountStore.ts';
import { useBotStore } from './game/botStore.ts';
import { START_DECK } from './game/config.ts';
import { useOnlineStore } from './game/onlineStore.ts';
import { usePackUi } from './game/packUi.ts';
import { signOutAndForget } from './game/signOut.ts';
import { type Screen, type Tab, useGameStore } from './game/store.ts';
import { onlineBusy, tutorialDue, useTutorialStore } from './game/tutorialStore.ts';
import { useLocale } from './i18n/useLocale.ts';
import { t } from './i18n/index.ts';
import { preloadFigures } from './render/figureImages.ts';
import { uiErrorOf, type UiErrorCode } from './ui/accountText.ts';
import { PackButton } from './ui/PackButton.tsx';
import { PackModal, type OpenOutcome } from './ui/PackModal.tsx';
import { welcomeToOpen } from './ui/packLogic.ts';
import { BattleScreen } from './ui/BattleScreen.tsx';
import { DeckScreen } from './ui/DeckScreen.tsx';
import { FriendsScreen } from './ui/FriendsScreen.tsx';
import { MenuHints } from './ui/MenuHints.tsx';
import { OnlineBars, OnlineOverlays, type OnlineUi } from './ui/OnlineDialogs.tsx';
import { ProfileScreen, type ProfileScreenProps } from './ui/ProfileScreen.tsx';
import { StatBar } from './ui/StatBar.tsx';
import { TabBar } from './ui/TabBar.tsx';
import { TabPager } from './ui/TabPager.tsx';
import { UpdateNotice } from './ui/UpdateNotice.tsx';
import { TitleScreen, type TitleScreenProps } from './ui/TitleScreen.tsx';
import { TutorialScreen } from './ui/TutorialScreen.tsx';
import { UsernameScreen, type UsernameScreenProps } from './ui/UsernameScreen.tsx';
import {
  LoadingScreen,
  OfflineScreen,
  WelcomeScreen,
  type WelcomeScreenProps,
} from './ui/WelcomeScreen.tsx';

export interface AppViewProps {
  status: AccountStatus;
  screen: Screen;
  tab: Tab;
  onTab: (tab: Tab) => void;
  /** Set once the player is loaded (status "onboarding" and "ready"). */
  player: PlayerState | null;
  welcome: WelcomeScreenProps;
  /** Status "offline": tries to load again. */
  onRetry: () => void;
  username: UsernameScreenProps;
  title: Omit<TitleScreenProps, 'player'>;
  profile: Omit<ProfileScreenProps, 'player'>;
  /**
   * Online matches (M5b): search, invitations, challenges. Absent or `available: false` in local
   * mode; the menu then looks as it did before.
   */
  online?: OnlineUi;
  /** Reward packs: the dialog and the button that opens it. */
  pack: {
    open: boolean;
    preferId: string | null;
    busy: boolean;
    onShow: () => void;
    onOpen: (packId: string) => Promise<OpenOutcome>;
    onClose: () => void;
  };
  /**
   * Tutorial (D-102). `due`: the practice fight opens in a moment, the menu is not shown before
   * it; `active`: it is on the screen; `hints`: the hints in the menu are shown.
   */
  tutorial?: { due: boolean; active: boolean; hints: boolean; onHintsDone: () => void };
}

function Menu({
  player,
  tab,
  onTab,
  title,
  profile,
  onShowPacks,
  online,
}: Pick<AppViewProps, 'tab' | 'onTab' | 'title' | 'profile' | 'online'> & {
  onShowPacks: () => void;
  player: PlayerState;
}): ReactElement {
  return (
    <div className="menu">
      <StatBar
        username={player.username ?? ''}
        elo={player.elo}
        gold={player.gold}
        jokers={player.jokers}
      />
      {online !== undefined && <OnlineBars online={online} />}
      <UpdateNotice />
      <TabPager
        tab={tab}
        onTab={onTab}
        pages={{
          deck: <DeckScreen player={player} />,
          battle: (
            <TitleScreen
              {...title}
              player={player}
              {...(online !== undefined ? { online } : {})}
              extra={<PackButton count={player.packs.length} onClick={onShowPacks} />}
            />
          ),
          friends: (
            <FriendsScreen
              player={player}
              active={tab === 'friends'}
              {...(online !== undefined ? { online } : {})}
            />
          ),
          profile: <ProfileScreen {...profile} player={player} />,
        }}
      />
      <TabBar tab={tab} onSelect={onTab} />
    </div>
  );
}

/** The whole app for a given state: the screen that fits the account status, then menu tabs or the battle. */
export function AppView({
  status,
  screen,
  tab,
  onTab,
  player,
  welcome,
  onRetry,
  username,
  title,
  profile,
  online,
  pack,
  tutorial,
}: AppViewProps): ReactElement {
  let content: ReactElement;
  if (status === 'loading') content = <LoadingScreen />;
  else if (status === 'offline') content = <OfflineScreen onRetry={onRetry} />;
  else if (status === 'signedOut') content = <WelcomeScreen {...welcome} />;
  else if (status === 'onboarding') content = <UsernameScreen {...username} />;
  else if (screen === 'battle') {
    content = tutorial?.active === true ? <TutorialScreen /> : <BattleScreen />;
  } else if (player === null || tutorial?.due === true) content = <LoadingScreen />;
  else {
    content = (
      <Menu
        player={player}
        tab={tab}
        onTab={onTab}
        title={title}
        profile={profile}
        onShowPacks={pack.onShow}
        {...(online !== undefined ? { online } : {})}
      />
    );
  }
  return (
    <div className="app-shell">
      <div className="app-column">
        {content}
        {status === 'ready' && player !== null && screen === 'menu' && tutorial?.hints === true && (
          <MenuHints player={player} tab={tab} onTab={onTab} onDone={tutorial.onHintsDone} />
        )}
        {status === 'ready' && player !== null && pack.open && (
          <PackModal
            key={pack.preferId ?? 'oldest'}
            packs={player.packs}
            preferId={pack.preferId}
            busy={pack.busy}
            onOpen={pack.onOpen}
            onClose={pack.onClose}
          />
        )}
        {status === 'ready' && player !== null && screen === 'menu' && online !== undefined && (
          <OnlineOverlays online={online} packOpen={pack.open} />
        )}
      </div>
      <div className="rotate-hint" role="alert">
        <span className="rotate-hint__icon" aria-hidden="true">
          ⟳
        </span>
        <span>{t('rotate.hint')}</span>
      </div>
    </div>
  );
}

/** The outcome of an account action for the screen; without a reason another one is still running. */
async function outcome(done: Promise<boolean>): Promise<UiErrorCode | null> {
  return (await done) ? null : (useAccountStore.getState().error?.code ?? 'internal');
}

const checkFree = (name: string): Promise<boolean> => getBackend().isUsernameFree(name);

export function App(): ReactElement {
  useLocale(); // re-render everything when the player switches the language
  useEffect(() => {
    void useAccountStore.getState().init();
  }, []);
  const account = useAccountStore();
  const screen = useGameStore((s) => s.screen);
  const tab = useGameStore((s) => s.tab);
  const setTab = useGameStore((s) => s.setTab);
  const startMatch = useGameStore((s) => s.startMatch);
  const starting = useGameStore((s) => s.starting);
  const startError = useGameStore((s) => s.startError);
  const botLevel = useBotStore((s) => s.level);
  const setBotLevel = useBotStore((s) => s.setLevel);
  const packUi = usePackUi();
  const online = useOnlineStore();
  const { player } = account;
  const inMenu = account.status === 'ready' && screen === 'menu';

  // New players first play the practice fight (SPEC 9.4). An invitation goes before it.
  const inTutorial = useGameStore((s) => s.tutorial);
  const stage = useTutorialStore((s) => (player === null ? undefined : s.stages[player.userId]));
  const inviteOpen = onlineBusy(online);
  const due = inMenu && player !== null && tutorialDue(player, stage, inviteOpen);
  useLayoutEffect(() => {
    if (due && player !== null) useTutorialStore.getState().start(player);
  }, [due, player]);
  // Its first offer comes at once: draw the cards while the player still chooses a name.
  const soonTutorial = account.status === 'onboarding' || due;
  useEffect(() => {
    if (soonTutorial) preloadFigures(START_DECK);
  }, [soonTutorial]);
  // Whoever goes into a real match does not need the tutorial any more.
  const userId = player?.userId ?? null;
  const inRealMatch = screen === 'battle' && !inTutorial;
  useEffect(() => {
    if (inRealMatch && userId !== null) useTutorialStore.getState().finish(userId);
  }, [inRealMatch, userId]);
  const onHintsDone = useCallback(() => {
    if (userId !== null) useTutorialStore.getState().finish(userId);
  }, [userId]);

  // The guaranteed first pack opens by itself once the player is in the menu (SPEC 9.5).
  const welcome = player === null ? null : welcomeToOpen(player.packs, false);
  const welcomeId = welcome === null || welcome.id === packUi.welcomeShown ? null : welcome.id;
  useEffect(() => {
    if (inMenu && !due && welcomeId !== null) usePackUi.getState().showWelcome(welcomeId);
  }, [inMenu, due, welcomeId]);
  const hints = inMenu && stage === 'fight' && welcomeId === null && !packUi.open && !inviteOpen;

  // Open match and challenges are read and followed while the signed-in player is in the menu.
  const lobbyOpen = inMenu && !due;
  useEffect(() => {
    if (!lobbyOpen) return;
    return useOnlineStore.getState().watchLobby();
  }, [lobbyOpen]);
  const backend = getBackend();
  const setName = async (name: string) => uiErrorOf(await account.setUsername(name));
  return (
    <AppView
      status={account.status}
      screen={screen}
      tab={tab}
      onTab={setTab}
      player={account.player}
      welcome={{
        methods: backend.authMethods,
        busy: account.busy,
        error: account.error?.code ?? null,
        onGuest: account.signInAsGuest,
        onGoogle: account.signInWithGoogle,
        onEmail: account.signInWithEmail,
      }}
      onRetry={() => void account.retry()}
      username={{ checkFree, onSubmit: setName, onBack: () => outcome(account.signOut()) }}
      title={{
        botLevel,
        onBotLevel: setBotLevel,
        starting,
        startError,
        onPlay: () => void startMatch(),
        onResume: () => void startMatch('resume'),
        onForfeit: () => void startMatch('forfeit'),
      }}
      online={online}
      tutorial={{ due, active: inTutorial, hints, onHintsDone }}
      pack={{
        open: packUi.open,
        preferId: packUi.preferId,
        busy: account.busy,
        onShow: () => packUi.show(),
        onOpen: async (packId) => {
          const res = await account.openPack(packId);
          if (res.ok) return { ok: true, ...res.data };
          return { ok: false, error: uiErrorOf(res) ?? 'internal' };
        },
        onClose: packUi.close,
      }}
      profile={{
        user: account.user,
        mode: backend.mode,
        methods: backend.authMethods,
        checkFree,
        onRename: setName,
        onLinkGoogle: () => outcome(account.linkGoogle()),
        onLinkEmail: (email) => outcome(account.linkEmail(email)),
        onReplayTutorial: () => {
          if (player !== null) useTutorialStore.getState().start(player, true);
        },
        onSignOut: () => outcome(signOutAndForget()),
      }}
    />
  );
}

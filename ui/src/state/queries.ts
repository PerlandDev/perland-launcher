import { hashKey, QueryClient, useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import i18n from '../i18n';
import { commands } from '../ipc/commands';
import { isLauncherError } from '../ipc/errors';
import { isInviteLink } from '../ipc/inviteLink';
import type { Account, TeamCreateRequest, TeamInstanceRequest, TeamServerType, ArtChoice, ManageListChange, ManageSettingsSave, ManageState, BannerView, ContentKind, FreeServerKind, FreeServerPage, FreeServerSettings, IconChoice, ImageKind, ImportRequest, Instance, InstanceListing, ListQuery, LoaderKind, NewInstance, PerlandStatus, PackAddRequest, SearchRequest, ServerStats, Settings } from '../ipc/schema';
import { nextPoll, pollServerStatus, strikesOf } from './serverPoll';
import { lastInstance, navigate, rememberInstance, routeSnapshot, type Route } from './route';
import { endImport, importWatched } from './importProgress';
import { manageLog } from './manageLog';
import { requireAccount } from './requireAccount';
import { pushError, pushNotice } from './toasts';

export function createQueryClient() {
  const client = new QueryClient({
    defaultOptions: {
      queries: { retry: false, refetchOnWindowFocus: false, staleTime: 30_000 },
      mutations: { retry: false },
    },
  });
  forgetConsolesOnAccountChange(client);
  return client;
}

/** The consoles followed in Manage belong to the signed-in Perland player: a sign-out or another player's sign-in (seen
 *  through `perland_status`) drops their lines. A refresh of the same account keeps them. */
function forgetConsolesOnAccountChange(client: QueryClient) {
  // undefined until the status is first read: nothing was shown for anyone yet.
  let who: string | null | undefined;
  client.getQueryCache().subscribe((event) => {
    if (event.type !== 'updated' || event.query.queryHash !== hashKey(qk.perland)) return;
    const status = event.query.state.data as PerlandStatus | undefined;
    if (status === undefined) return;
    const now = status.account ? `${status.account.name}\n${status.account.email ?? ''}` : null;
    if (who !== undefined && who !== now) manageLog.reset();
    who = now;
  });
}

export const queryClient = createQueryClient();

/** Every account's player figure (`qk.playerSkin`), for asking for them all again. */
export const PLAYER_SKIN_KEY = ['playerSkin'] as const;

export const qk = {
  appInfo: ['appInfo'] as const,
  settings: ['settings'] as const,
  update: ['update'] as const,
  whatsNewSeen: ['whatsNewSeen'] as const,
  instances: ['instances'] as const,
  accounts: ['accounts'] as const,
  accountReady: ['accountReady'] as const,
  accountFace: (uuid: string) => ['accountFace', uuid] as const,
  playerSkin: (uuid: string | null) => [...PLAYER_SKIN_KEY, uuid] as const,
  playtime: ['playtime'] as const,
  continueTarget: (id: string) => ['continue', id] as const,
  mcVersions: ['catalog', 'minecraft'] as const,
  loaders: (kind: LoaderKind, mc: string) => ['catalog', 'loaders', kind, mc] as const,
  mods: (id: string) => ['mods', id] as const,
  contentFiles: (id: string, kind: ContentKind) => ['content', id, kind] as const,
  shaderSupport: (id: string) => ['shaderSupport', id] as const,
  packStatus: (id: string) => ['pack', 'status', id] as const,
  packContents: (id: string) => ['pack', 'contents', id] as const,
  serverPack: (id: string) => ['serverPack', id] as const,
  restorePoint: (id: string) => ['restore', id] as const,
  instanceArt: (id: string) => ['instance', 'art', id] as const,
  instanceScreenshots: (id: string) => ['instance', 'screenshots', id] as const,
  instanceScreenshot: (id: string, name: string) => ['instance', 'screenshots', id, name] as const,
  manual: (id: string) => ['pack', 'manual', id] as const,
  browseSearch: (request: Omit<SearchRequest, 'offset'>) => ['browse', 'search', request] as const,
  browseCategories: (kind: ContentKind) => ['browse', 'categories', kind] as const,
  browseProject: (id: string) => ['browse', 'project', id] as const,
  browseVersions: (id: string) => ['browse', 'versions', id] as const,
  browseInstalled: (id: string) => ['browse', 'installed', id] as const,
  browseImage: (url: string, kind: ImageKind) => ['browse', 'image', kind, url] as const,
  // Apart from qk.mods, so a change to the list doesn't ask every row's icon again.
  modIcon: (id: string, file: string, version: number) => ['modIcon', id, file, version] as const,
  joinPreview: (invite: string) => ['join', 'preview', invite] as const,
  serverStatus: (id: string) => ['server', 'status', id] as const,
  servers: (query: ListQuery) => ['servers', query] as const,
  perland: ['perland'] as const,
  perlandStats: ['perlandStats'] as const,
  medals: ['medals'] as const,
  yourServers: ['yourServers'] as const,
  freeServer: ['freeServer'] as const,
  serverIcon: (token: string, iconVersion: string) => ['serverIcon', token, iconVersion] as const,
  news: (invite: string) => ['news', invite] as const,
  newsAll: (invite: string) => ['newsAll', invite] as const,
  newsImage: (invite: string, postId: string, imageVersion: string) => ['newsImage', invite, postId, imageVersion] as const,
  manageDetail: (tenantId: string, stack: string) => ['manage', tenantId, stack, 'detail'] as const,
  manageDiagnosis: (tenantId: string, stack: string) => ['manage', tenantId, stack, 'diagnosis'] as const,
  managePlayers: (tenantId: string, stack: string) => ['manage', tenantId, stack, 'players'] as const,
  manageSettings: (tenantId: string, stack: string) => ['manage', tenantId, stack, 'settings'] as const,
  creatableTeams: ['teams', 'creatable'] as const,
  teamRoom: (tenantId: string) => ['teams', tenantId, 'room'] as const,
  teamVersions: (tenantId: string, type: TeamServerType, minecraft: string | null) => ['teams', tenantId, 'versions', type, minecraft ?? ''] as const,
};

const TEN_MINUTES = 10 * 60_000;
const THIRTY_MINUTES = 30 * 60_000;

export const useAppInfo = () => useQuery({ queryKey: qk.appInfo, queryFn: commands.appInfo, staleTime: Infinity });
export const useSettings = () => useQuery({ queryKey: qk.settings, queryFn: commands.settingsGet });
export const useUpdate = () => useQuery({ queryKey: qk.update, queryFn: commands.updateStatus });
export const useWhatsNewSeen = () => useQuery({ queryKey: qk.whatsNewSeen, queryFn: commands.whatsNewSeen, staleTime: Infinity });
export const useInstances = () => useQuery({ queryKey: qk.instances, queryFn: commands.instancesList });
export const useAccounts = () => useQuery({ queryKey: qk.accounts, queryFn: commands.accountsList });
/** A Microsoft account's face from its skin (`null`: none of its own, or not fetched yet). The core asks Mojang again after half
 *  an hour, so this does too. An offline account never asks. */
export const useAccountFace = (account: Pick<Account, 'provider' | 'uuid'>) =>
  useQuery({
    queryKey: qk.accountFace(account.uuid),
    queryFn: () => commands.accountFace(account.uuid),
    enabled: account.provider === 'microsoft',
    staleTime: THIRTY_MINUTES,
  });
/** The skin drawn as the player's own figure (the Profile) and how many skins the active account's wardrobe holds. It only
 *  reads, unlike the Skins screen's own listing, so it is safe to ask from anywhere. Disabled until an account is in use. */
export function usePlayerSkin() {
  const uuid = useAccounts().data?.active ?? null;
  return useQuery({ queryKey: qk.playerSkin(uuid), queryFn: () => commands.playerSkin(uuid ?? ''), enabled: uuid !== null });
}
/** Whether Play can start (a Microsoft account in use, signed in), whether Microsoft is still approving this build, and whether
 *  the "offline accounts are gone" notice is due. Every sign-in, remove and dismiss asks for it again. */
export const useAccountReady = () => useQuery({ queryKey: qk.accountReady, queryFn: commands.accountReady });
/** Time played per instance on this computer. Refreshed when a run ends and when an instance moves or goes. */
export const usePlaytime = () => useQuery({ queryKey: qk.playtime, queryFn: commands.playtimeList });
/** Where Continue takes the player in instance `id`. Refreshed when a run ends. */
export const useContinueTarget = (id: string) => useQuery({ queryKey: qk.continueTarget(id), queryFn: () => commands.continueTarget(id) });
/** The active account's name, or null while loading or when there is none. */
export function useActiveAccountName(): string | null {
  const { data } = useAccounts();
  return data?.accounts.find((a) => a.uuid === data.active)?.username ?? null;
}
export const useMcVersions = (enabled = true) =>
  useQuery({ queryKey: qk.mcVersions, queryFn: commands.catalogMinecraft, staleTime: TEN_MINUTES, enabled });
export const useLoaderVersions = (kind: LoaderKind | null, mc: string | null) =>
  useQuery({
    queryKey: qk.loaders(kind ?? 'fabric', mc ?? ''),
    queryFn: () => commands.catalogLoaders(kind as LoaderKind, mc as string),
    enabled: kind !== null && !!mc,
    staleTime: TEN_MINUTES,
  });
export const useMods = (id: string) => useQuery({ queryKey: qk.mods(id), queryFn: () => commands.modsList(id) });
/** A mod's own icon (`null`: it has none). `version` (the jar's size) asks again when a jar is replaced. */
export const useModIcon = (id: string, file: string | null, version: number | undefined, enabled: boolean) =>
  useQuery({
    queryKey: qk.modIcon(id, file ?? '', version ?? 0),
    queryFn: () => commands.modIcon(id, file as string),
    enabled: enabled && file !== null,
    staleTime: Infinity,
  });
export const useContentFiles = (id: string, kind: ContentKind) =>
  useQuery({ queryKey: qk.contentFiles(id, kind), queryFn: () => commands.contentList(id, kind) });
/** Which mod runs shader packs on the instance and whether it is there. Every change to the mods folder asks again. */
export const useShaderSupport = (id: string, enabled = true) =>
  useQuery({ queryKey: qk.shaderSupport(id), queryFn: () => commands.shaderSupport(id), enabled });
export function usePackStatus(id: string, enabled: boolean) {
  const qc = useQueryClient();
  return useQuery({
    queryKey: qk.packStatus(id),
    queryFn: async () => {
      const status = await commands.packStatus(id);
      // The source caught up with the held version and the core lifted the hold: the cached instance still has it.
      if (status.holdLifted) void qc.invalidateQueries({ queryKey: qk.instances });
      return status;
    },
    enabled,
    staleTime: TEN_MINUTES,
  });
}
export const usePackContents = (id: string, enabled: boolean) =>
  useQuery({ queryKey: qk.packContents(id), queryFn: () => commands.packContents(id), enabled });
/** The server's modpack and the player's draft, on the instance of a server the player runs (null for any other instance).
 *  Asked only for server instances; `fresh` reads it each time (the Mods tab), since the panel or a teammate may have moved it. */
export const useServerPack = (id: string, enabled: boolean, { fresh = false }: { fresh?: boolean } = {}) =>
  useQuery({
    queryKey: qk.serverPack(id),
    queryFn: () => commands.serverPack(id),
    enabled,
    // The Mods tab reads it each time it opens; Browse's rows and plate share one read for a while (each costs the
    // Engine a pack read and a draft plan).
    staleTime: fresh ? 0 : 30_000,
    retry: false,
  });

/** Staging, undoing and applying the server's modpack changes: each answers the fresh view, which replaces the cached one. */
export function useServerPackMutations(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  const onSuccess = (view: Awaited<ReturnType<typeof commands.serverPackAdd>>) => qc.setQueryData(qk.serverPack(id), view);
  // A refused write may still have moved the draft (another tab, the panel): read it again.
  const failed = (error: unknown) => {
    void qc.invalidateQueries({ queryKey: qk.serverPack(id) });
    onError(opts)(error);
  };
  return {
    add: useMutation({
      mutationFn: ({ projectId, versionId }: { projectId: string; versionId: string | null }) =>
        commands.serverPackAdd(id, projectId, versionId),
      onSuccess,
      onError: failed,
    }),
    remove: useMutation({ mutationFn: (file: string) => commands.serverPackRemove(id, file), onSuccess, onError: failed }),
    undo: useMutation({ mutationFn: (paths: string[]) => commands.serverPackUndo(id, paths), onSuccess, onError: failed }),
    catchUp: useMutation({ mutationFn: () => commands.serverPackCatchUp(id), onSuccess, onError: failed }),
    apply: useMutation({
      mutationFn: ({ when, head }: { when: 'now' | 'next_restart'; head: string | null }) =>
        commands.serverPackApply(id, when, head),
      // The server's pack changed: the view, and the instance's update offer, are read again.
      onSettled: () => {
        void qc.invalidateQueries({ queryKey: qk.serverPack(id) });
        void qc.invalidateQueries({ queryKey: qk.packStatus(id) });
      },
      onError: onError(opts),
    }),
  };
}

export const useInstanceArt = (id: string) =>
  useQuery({ queryKey: qk.instanceArt(id), queryFn: () => commands.instanceArt(id), staleTime: Infinity });
/** The instance's newest screenshots by name, read each time "Change image…" opens (the game adds more while it runs). */
export const useInstanceScreenshots = (id: string) =>
  useQuery({ queryKey: qk.instanceScreenshots(id), queryFn: () => commands.instanceScreenshots(id), staleTime: 0 });
/** One screenshot as a data: URL, read only when its tile shows. A file never changes under its name. */
export const useInstanceScreenshot = (id: string, name: string) =>
  useQuery({ queryKey: qk.instanceScreenshot(id, name), queryFn: () => commands.instanceScreenshot(id, name), staleTime: Infinity });

/** The public list's page size, fixed by the Engine. */
export const SERVERS_PAGE = 50;
/** The public server list for `query` (its `offset` is the page param). It refetches every 30 s. */
export const useServersList = (query: ListQuery) =>
  useInfiniteQuery({
    queryKey: qk.servers(query),
    queryFn: ({ pageParam }) => commands.serversList({ ...query, offset: pageParam }),
    initialPageParam: 0,
    getNextPageParam: (_last, pages) => {
      const next = pages.length * SERVERS_PAGE;
      return next < (pages.at(-1)?.total ?? 0) ? next : undefined;
    },
    refetchInterval: 30_000,
  });
/** Whether player accounts are on, the ways to sign in, and who is signed in. Changed by the sign-in commands, which set it. */
export const usePerlandStatus = () => useQuery({ queryKey: qk.perland, queryFn: commands.perlandStatus });
/** Stands in for the linked name in the stats' key while signed out. A Minecraft name has no hyphen, so it never clashes. */
const SIGNED_OUT = 'signed-out';
/** The linked player's numbers per server; null while not linked or with the Engine's add-on off, and no data at all (undefined)
 *  until the status says who is signed in. The linked name is in the key, so a link made or removed elsewhere (seen through
 *  `perland_status`) reads again; while signed out the key is one that is never read, so a sign-out the status sees first leaves no
 *  numbers behind. `qk.perlandStats` still matches every key as a prefix. Its error is never toasted: the numbers are a bonus. */
export function usePerlandStats() {
  const account = usePerlandStatus().data?.account;
  return useQuery({
    queryKey: [...qk.perlandStats, account ? account.minecraft : SIGNED_OUT],
    queryFn: commands.perlandStats,
    enabled: Boolean(account),
    staleTime: Infinity,
  });
}
/** Every medal with its tier and date; read again on `medals_changed`. */
export const useMedals = () => useQuery({ queryKey: qk.medals, queryFn: commands.medalsView });
/** The stats of the server with `token`, or undefined while there are none. */
export const useServerStats = (token: string): ServerStats | undefined =>
  usePerlandStats().data?.servers.find((s) => s.token === token);
/** The stats of the server that the instance `id` joins, or undefined. */
export const useInstanceStats = (id: string): ServerStats | undefined => usePerlandStats().data?.servers.find((s) => s.instance === id);
/** The player's servers (null while signed out). Reads only when `enabled` (signed in) and refetches every minute while mounted;
 *  invalidate `qk.yourServers` after a follow, an unfollow or a join. */
export const useYourServers = (enabled: boolean) =>
  useQuery({ queryKey: qk.yourServers, queryFn: commands.yourServers, enabled, refetchInterval: 60_000 });
/** How often the free-server page is read: every 30 s, every 15 s while the server is being created, started or deleted. */
export const freeServerInterval = (page: FreeServerPage | null | undefined): number => {
  const status = page?.server?.freeStatus;
  return status === 'creating' || status === 'starting' || status === 'deleting' ? 15_000 : 30_000;
};
/** The free-server page (null while signed out or when the feature is off). Reads only when `enabled` (signed in, Servers open). */
export const useFreeServer = (enabled: boolean) =>
  useQuery({
    queryKey: qk.freeServer,
    queryFn: commands.freeServer,
    enabled,
    refetchInterval: (query) => freeServerInterval(query.state.data),
  });
/** The teams the player may create a server on (owner or member, not the free team). Reads only when `enabled` (signed in). */
export const useCreatableTeams = (enabled: boolean) =>
  useQuery({ queryKey: qk.creatableTeams, queryFn: commands.creatableTeams, enabled, staleTime: 60_000 });
/** How big a server a team can make now; read fresh each time a form opens on it. */
export const useTeamRoom = (tenantId: string) =>
  useQuery({ queryKey: qk.teamRoom(tenantId), queryFn: () => commands.teamRoom(tenantId), staleTime: 0 });
/** A team's version list for a server type, or with `minecraft` that version's loader versions. Off while `enabled` is false. */
export const useTeamVersions = (tenantId: string, type: TeamServerType, minecraft: string | null, enabled = true) =>
  useQuery({
    queryKey: qk.teamVersions(tenantId, type, minecraft),
    queryFn: () => commands.teamVersions(tenantId, type, minecraft),
    enabled,
    staleTime: TEN_MINUTES,
  });
/** What a team server is made of touches the servers the player runs: Your servers (its managed list). */
const invalidateTeams = (qc: QueryClient) =>
  Promise.all([qc.invalidateQueries({ queryKey: qk.yourServers }), qc.invalidateQueries({ queryKey: ['teams'] })]);
/** Creates a server on a team from a type and a version. The dialog shows the error itself, so pass `inline`. */
export function useTeamCreate(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: (r: TeamCreateRequest) => commands.teamCreate(r), onError: onError(opts), onSettled: () => invalidateTeams(qc) });
}
/** Creates a server on a team from one of the player's instances. */
export function useTeamCreateFromInstance(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: TeamInstanceRequest) => commands.teamCreateFromInstance(r),
    onError: onError(opts),
    onSettled: () => invalidateTeams(qc),
  });
}
/** A card's icon (a data URL), or null. A new `iconVersion` is a new key; it is only asked for when there is one. */
export const useServerIcon = (token: string, iconVersion: string | null) =>
  useQuery({
    queryKey: qk.serverIcon(token, iconVersion ?? ''),
    queryFn: () => commands.serversIcon(token, iconVersion as string),
    staleTime: Infinity,
    enabled: !!iconVersion,
  });

export const BROWSE_PAGE = 20;
const FIVE_MINUTES = 5 * 60_000;

/** A page of server news, for the line on a card or on Home and for the dialog. */
export const NEWS_PAGE = 20;
/** The newest page of a server's news, or null when it has none. Errors render nothing: news is a bonus, never a blocker.
 *  `enabled` is true while the card is on screen or Home is open. Read for 5 minutes. */
export const useServerNews = (invite: string | null, enabled: boolean) =>
  useQuery({ ...serverNewsQuery(invite ?? ''), enabled: invite !== null && enabled });
/** A server's newest news page, as `useServerNews` and the bell read it: one cache for both. */
export const serverNewsQuery = (invite: string) => ({
  queryKey: qk.news(invite),
  queryFn: () => commands.serverNews(invite, null, NEWS_PAGE),
  staleTime: FIVE_MINUTES,
  refetchInterval: FIVE_MINUTES,
  retry: false,
});
/** The news dialog's pages, 20 a page, each continuing from the last page's `nextBefore`. Reads only while `open`. */
export const useServerNewsPages = (invite: string | null, open: boolean) =>
  useInfiniteQuery({
    queryKey: qk.newsAll(invite ?? ''),
    queryFn: ({ pageParam }) => commands.serverNews(invite as string, pageParam, NEWS_PAGE),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last?.nextBefore ?? undefined,
    enabled: invite !== null && open,
    staleTime: FIVE_MINUTES,
    retry: false,
  });
/** A post's picture (a data URL), or null. A new `imageVersion` is a new key; it is only asked for when there is one. */
export const useNewsImage = (invite: string, postId: string, imageVersion: string | null) =>
  useQuery({
    queryKey: qk.newsImage(invite, postId, imageVersion ?? ''),
    queryFn: () => commands.newsImage(invite, postId, imageVersion as string),
    staleTime: Infinity,
    enabled: !!imageVersion,
  });

export const useBrowseSearch = (request: Omit<SearchRequest, 'offset'>) =>
  useInfiniteQuery({
    queryKey: qk.browseSearch(request),
    queryFn: ({ pageParam }) => commands.browseSearch({ ...request, offset: pageParam }),
    initialPageParam: 0,
    // The core drops server-only hits, so a page can be short; step by the page size.
    getNextPageParam: (last) => (last.offset + BROWSE_PAGE < last.total ? last.offset + BROWSE_PAGE : undefined),
    staleTime: FIVE_MINUTES,
  });
export const useBrowseCategories = (kind: ContentKind) =>
  useQuery({ queryKey: qk.browseCategories(kind), queryFn: () => commands.browseCategories(kind), staleTime: Infinity });
export const useBrowseProject = (id: string) =>
  useQuery({ queryKey: qk.browseProject(id), queryFn: () => commands.browseProject(id), staleTime: FIVE_MINUTES });
export const useBrowseVersions = (id: string) =>
  useQuery({ queryKey: qk.browseVersions(id), queryFn: () => commands.browseVersions(id, null), staleTime: FIVE_MINUTES });
export const useBrowseInstalled = (id: string | null) =>
  useQuery({ queryKey: qk.browseInstalled(id ?? ''), queryFn: () => commands.browseInstalled(id as string), enabled: id !== null });
export const useBrowseImage = (url: string | null, kind: ImageKind) =>
  useQuery({
    queryKey: qk.browseImage(url ?? '', kind),
    queryFn: () => commands.browseImage(url as string, kind),
    enabled: url !== null,
    staleTime: Infinity,
  });

export const useJoinPreview = (invite: string) =>
  useQuery({
    queryKey: qk.joinPreview(invite),
    queryFn: () => commands.joinPreview(invite),
    enabled: isInviteLink(invite),
    staleTime: 15_000,
  });

/** The trust step for joining `invite` (for instance `forId` when relinking or linking), or null when none is needed. Asked
 *  once the server is on screen. */
export const useJoinTrust = (invite: string, enabled: boolean, forId?: string) =>
  useQuery({
    queryKey: ['joinTrust', invite, forId ?? null] as const,
    queryFn: () => commands.joinTrust(invite, forId),
    enabled: enabled && isInviteLink(invite),
    staleTime: 15_000,
  });

/** The trust step instance `id`'s server still needs, or null. */
export const useInstanceTrust = (id: string, enabled: boolean) =>
  useQuery({
    queryKey: ['instanceTrust', id] as const,
    queryFn: () => commands.instanceTrust(id),
    enabled,
    staleTime: 15_000,
  });

/** Take back the trust in instance `id`'s server: the next Play asks again. */
export function useInstanceTrustForget(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => commands.instanceTrustForget(id),
    onSuccess: (instance) => {
      qc.setQueryData<InstanceListing>(qk.instances, (old) =>
        old ? { ...old, instances: old.instances.map((i) => (i.id === instance.id ? instance : i)) } : old,
      );
      void qc.invalidateQueries({ queryKey: ['instanceTrust', id] });
    },
    onError: onError(opts),
  });
}

/** Live status, polled every `base` ms (backing off after rate limits) while the window is in front. */
export const useServerStatus = (id: string, enabled: boolean, base: number) =>
  useQuery({
    queryKey: qk.serverStatus(id),
    queryFn: () => pollServerStatus(id),
    enabled,
    staleTime: 10_000,
    refetchInterval: () => nextPoll(base, strikesOf(id)),
    refetchIntervalInBackground: false,
  });

interface Opts {
  /** The caller shows the error itself (forms); otherwise it becomes a toast. */
  inline?: boolean;
}
const onError = (opts: Opts) => (error: unknown) => {
  if (!opts.inline) pushError(error);
};

/** Follow or joined: fire and forget. It never reports or waits (signed out it does nothing), and Your servers reads again after it. */
export function recordYourServer(qc: QueryClient, call: () => Promise<unknown>) {
  void call()
    .catch(() => {})
    .finally(() => void qc.invalidateQueries({ queryKey: qk.yourServers }));
}

/** Unfollow, the one Your servers call that reports: its error is a toast. Your servers reads again either way. */
export function useUnfollow() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invite: string) => commands.yourServersUnfollow(invite),
    onError: pushError,
    onSettled: () => qc.invalidateQueries({ queryKey: qk.yourServers }),
  });
}

/** Take a server off Your servers (the Engine drops its join and its follow). `quiet` leaves errors to the caller. */
export function useForget() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (invite: string) => commands.yourServersForget(invite),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.yourServers }),
  });
}

/** What a free-server change touches: its own page, and Your servers (its card and the owner entry). */
const invalidateFree = (qc: QueryClient) =>
  Promise.all([qc.invalidateQueries({ queryKey: qk.freeServer }), qc.invalidateQueries({ queryKey: qk.yourServers })]);

export interface FreeServerRequest {
  name: string;
  kind: FreeServerKind;
  /** A vanilla server's Minecraft version; null or left out: the Engine's newest release. */
  version?: string | null;
  modrinthVersionId: string | null;
  /** Only what the player changed; null or left out: every default. */
  settings?: FreeServerSettings | null;
  language: string;
}
/** Creates the free server (the call can take a couple of minutes). The dialog shows the error itself, so pass `inline`. */
export function useFreeServerCreate(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: FreeServerRequest) => commands.freeServerCreate(r.name, r.kind, r.version ?? null, r.modrinthVersionId, r.settings ?? null, r.language),
    onError: onError(opts),
    onSettled: () => invalidateFree(qc),
  });
}
/** "Play this with friends": the free server made from instance `id`. */
export function useFriendsCreate(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (r: { id: string; name: string; settings?: FreeServerSettings | null; language: string }) =>
      commands.friendsCreate(r.id, r.name, r.settings ?? null, r.language),
    onError: onError(opts),
    onSettled: () => invalidateFree(qc),
  });
}
export function useFreeServerStart(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: commands.freeServerStart, onError: onError(opts), onSettled: () => invalidateFree(qc) });
}
export function useFreeServerDelete(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: commands.freeServerDelete, onError: onError(opts), onSettled: () => invalidateFree(qc) });
}
/** Starts and joins the free server and answers the instance id. The caller starts the run with `commands.play(id, true)` right after. */
export function useFreeServerPlay(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({ mutationFn: commands.freeServerPlay, onError: onError(opts), onSettled: () => invalidateFree(qc) });
}

export function useSaveSettings(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (settings: Settings) => commands.settingsSet(settings),
    onSuccess: (saved) => qc.setQueryData(qk.settings, saved),
    onError: onError(opts),
  });
}

export function useCreateInstance(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: NewInstance) => commands.instanceCreate(request),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.instances }),
    onError: onError(opts),
  });
}

export function useAddPack(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: PackAddRequest) => commands.packAdd(request),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.instances }),
    onError: onError(opts),
  });
}

/** The invite a pasted link stands for, or null for a pack link. The form shows the error itself. */
export function useInviteFromLink() {
  return useMutation({ mutationFn: (link: string) => commands.inviteFromLink(link) });
}

/** What a folder from another launcher holds. The form shows the error itself. */
export function useImportInspect() {
  return useMutation({ mutationFn: (path: string) => commands.importInspect(path) });
}

/** The import's whole ending lives here, not in the form: the copy goes on when the player leaves
 *  it. A form on screen opens the new instance or shows the failure; otherwise a toast tells. */
export function useImportInstance() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (request: ImportRequest) => commands.importInstance(request),
    onSuccess: (instance) => {
      const watched = importWatched();
      endImport();
      if (watched) navigate({ name: 'home', id: instance.id });
      else pushNotice({ title: i18n.t('import.done', { name: instance.name }) });
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: (error) => {
      // The player's own cancel isn't a failure: nothing to tell.
      const cancelled = isLauncherError(error) && error.code === 'import_cancelled';
      const watched = importWatched();
      endImport(cancelled ? null : error);
      if (!watched && !cancelled) pushError(error);
    },
  });
}

/** Add a server's instance. Without an account that can play it opens the sign-in prompt and adds nothing (answers null). */
export function useJoinAdd(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async ({ link, autoUpdate }: { link: string; autoUpdate?: boolean }) =>
      (await requireAccount()) ? commands.joinAdd(link, autoUpdate) : null,
    onSuccess: (instance) => {
      if (instance) return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

export function useServerRelink(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ link, autoUpdate }: { link: string; autoUpdate?: boolean }) => commands.serverRelink(id, link, autoUpdate),
    onSuccess: () => {
      for (const queryKey of [qk.instances, qk.serverStatus(id), qk.packStatus(id)]) void qc.invalidateQueries({ queryKey });
    },
    onError: onError(opts),
  });
}

/** Unlink: the instance keeps its files and stops following its server. */
export function useServerUnlink(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => commands.serverUnlink(id),
    onSuccess: (instance) => {
      qc.setQueryData<InstanceListing>(qk.instances, (old) =>
        old ? { ...old, instances: old.instances.map((i) => (i.id === instance.id ? instance : i)) } : old,
      );
      for (const queryKey of [qk.instances, qk.packStatus(id)]) void qc.invalidateQueries({ queryKey });
      qc.removeQueries({ queryKey: qk.serverStatus(id) });
    },
    onError: onError(opts),
  });
}

export function useServerLink(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ link, autoUpdate }: { link: string; autoUpdate?: boolean }) => commands.serverLink(id, link, autoUpdate),
    onSuccess: () => {
      for (const queryKey of [qk.instances, qk.serverStatus(id), qk.packStatus(id)]) void qc.invalidateQueries({ queryKey });
    },
    onError: onError(opts),
  });
}

export function usePackOptional(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ path, enabled }: { path: string; enabled: boolean }) => commands.packSetOptional(id, path, enabled),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: qk.packContents(id) });
      // An optional mod may be the shader mod.
      void qc.invalidateQueries({ queryKey: qk.shaderSupport(id) });
      void qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

export function useUpdateInstance(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (instance: Instance) => commands.instanceUpdate(instance),
    onSuccess: () => qc.invalidateQueries({ queryKey: qk.instances }),
    onError: onError(opts),
  });
}

/** The same route, pointed at `to` wherever it named the instance `from`; null when it never did. */
function routeFollowing(route: Route, from: string, to: string): Route | null {
  switch (route.name) {
    case 'home':
    case 'mods':
    case 'instanceSettings':
      return route.id === from ? { ...route, id: to } : null;
    case 'browse':
      return route.instance === from ? { ...route, instance: to } : null;
    case 'joinServer':
      if (route.relinkFor === from) return { ...route, relinkFor: to };
      return route.linkFor === from ? { ...route, linkFor: to } : null;
    default:
      return null;
  }
}

export function useRenameInstance(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => commands.instanceRename(id, name),
    onSuccess: (renamed, { id }) => {
      if (renamed.id !== id) {
        // The folder (and so the id) moved with the name. Put the new id in the cached listing before the route follows, so the screen never falls back to another instance.
        qc.setQueryData<InstanceListing>(qk.instances, (listing) =>
          listing && { ...listing, instances: listing.instances.map((i) => (i.id === id ? renamed : i)) },
        );
        const next = routeFollowing(routeSnapshot(), id, renamed.id);
        if (next) navigate(next);
        else if (lastInstance() === id) rememberInstance(renamed.id);
        forgetInstance(qc, id);
        void qc.invalidateQueries({ queryKey: qk.playtime });
      }
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

/** The background, the icon and the background's position are saved one after another: each rewrites the
 *  instance's file, so two at once could undo each other. */
const PICTURE_SAVES = { id: 'instance-pictures' };

/** Change an instance's picture. The cached listing takes the saved instance at once, so the
 *  picker's lamp moves without waiting; the art and the listing are read again so the rail icon
 *  and the marquee follow. */
export function useSetInstanceArt(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    scope: PICTURE_SAVES,
    mutationFn: ({ id, choice }: { id: string; choice: ArtChoice }) => commands.instanceArtSet(id, choice),
    onSuccess: (saved, { id }) => {
      qc.setQueryData<InstanceListing>(qk.instances, (listing) =>
        listing && { ...listing, instances: listing.instances.map((i) => (i.id === id ? saved : i)) },
      );
      void qc.invalidateQueries({ queryKey: qk.instanceArt(id) });
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

/** Change an instance's icon, apart from its background. Like `useSetInstanceArt`: the cached
 *  listing takes the saved instance at once, then the art and the listing are read again. */
export function useSetInstanceIcon(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    scope: PICTURE_SAVES,
    mutationFn: ({ id, choice }: { id: string; choice: IconChoice }) => commands.instanceIconSet(id, choice),
    onSuccess: (saved, { id }) => {
      qc.setQueryData<InstanceListing>(qk.instances, (listing) =>
        listing && { ...listing, instances: listing.instances.map((i) => (i.id === id ? saved : i)) },
      );
      void qc.invalidateQueries({ queryKey: qk.instanceArt(id) });
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

/** Show a background view (position, zoom, edges) on the marquee before it is saved: the cached listing takes
 *  it at once, so the marquee behind the dialog follows a drag. `useSetBannerView` saves it. */
export function usePreviewBannerView() {
  const qc = useQueryClient();
  return (id: string, view: BannerView) =>
    qc.setQueryData<InstanceListing>(qk.instances, (listing) =>
      listing && {
        ...listing,
        instances: listing.instances.map((i) => (i.id === id ? { ...i, bannerFocus: view.focus, bannerZoom: view.zoom, bannerEdges: view.edges, bannerAspect: view.aspect } : i)),
      },
    );
}

/** Save how a picture background sits in the marquee (null is each setting's default). The marquee already
 *  shows it (`usePreviewBannerView`), so success leaves the cache alone: a newer view may be on screen by
 *  then. A refused save reads the listing again, so the marquee goes back to what is on disk. */
export function useSetBannerView(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    scope: PICTURE_SAVES,
    mutationFn: ({ id, view }: { id: string; view: BannerView }) => commands.instanceBannerViewSet(id, view),
    onError: (error) => {
      onError(opts)(error);
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
  });
}

/** Save the player's rail order. The cached listing takes the new order at once and goes back if
 *  the core refuses it; the core's own listing replaces it on success. Moves run one at a time, so
 *  quick Alt+arrow presses reach the core in the order they were made. */
export function useReorderInstances(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    scope: { id: 'instance-order' },
    mutationFn: (ids: string[]) => commands.instanceReorder(ids),
    onMutate: async (ids) => {
      await qc.cancelQueries({ queryKey: qk.instances });
      const previous = qc.getQueryData<InstanceListing>(qk.instances);
      if (previous) {
        const byId = new Map(previous.instances.map((i) => [i.id, i]));
        const ordered = ids.flatMap((id) => byId.get(id) ?? []);
        // Anything the ids missed (an instance added meanwhile) stays on top, like the core's rule.
        const rest = previous.instances.filter((i) => !ids.includes(i.id));
        qc.setQueryData<InstanceListing>(qk.instances, { ...previous, instances: [...rest, ...ordered] });
      }
      return { previous };
    },
    onSuccess: (listing) => qc.setQueryData(qk.instances, listing),
    onError: (error, _ids, context) => {
      if (context?.previous) qc.setQueryData(qk.instances, context.previous);
      onError(opts)(error);
    },
  });
}

/** Query keys that hold one instance's id, by their leading parts; the id follows them. Kept forever
 *  (`staleTime: Infinity`) in places, so they must go when the id stops naming that instance. */
const PER_INSTANCE: readonly (readonly string[])[] = [
  ['continue'],
  ['mods'],
  ['content'],
  ['pack', 'status'],
  ['pack', 'contents'],
  ['pack', 'manual'],
  ['restore'],
  ['instance', 'art'],
  ['instance', 'screenshots'],
  ['browse', 'installed'],
  ['modIcon'],
  ['server', 'status'],
];

/** Drop every cached query of instance `id`. A deleted instance's id (or a renamed one's old id) is
 *  the next same-named instance's id, which would otherwise show the old instance's icon and files. */
export function forgetInstance(qc: QueryClient, id: string) {
  qc.removeQueries({
    predicate: ({ queryKey }) =>
      PER_INSTANCE.some((prefix) => prefix.every((part, i) => queryKey[i] === part) && queryKey[prefix.length] === id),
  });
}

export function useDeleteInstance(opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => commands.instanceDelete(id),
    onSuccess: (_, id) => {
      forgetInstance(qc, id);
      // The instance's time goes with it, so the Accounts total drops too.
      void qc.invalidateQueries({ queryKey: qk.playtime });
      return qc.invalidateQueries({ queryKey: qk.instances });
    },
    onError: onError(opts),
  });
}

export function useAccountMutations(opts: Opts = {}) {
  const qc = useQueryClient();
  const onSuccess = (file: Awaited<ReturnType<typeof commands.accountsList>>) => {
    qc.setQueryData(qk.accounts, file);
    // Who is in use decides whether Play can start.
    void qc.invalidateQueries({ queryKey: qk.accountReady });
  };
  // A failed change may have been made against a stale list, so the list is asked for again.
  const failed = (error: unknown) => {
    void qc.invalidateQueries({ queryKey: qk.accounts });
    void qc.invalidateQueries({ queryKey: qk.accountReady });
    onError(opts)(error);
  };
  return {
    addOffline: useMutation({ mutationFn: commands.accountAddOffline, onSuccess, onError: failed }),
    renameOffline: useMutation({
      mutationFn: ({ uuid, name }: { uuid: string; name: string }) => commands.accountRenameOffline(uuid, name),
      onSuccess,
      onError: failed,
    }),
    setActive: useMutation({ mutationFn: commands.accountSetActive, onSuccess, onError: failed }),
    remove: useMutation({ mutationFn: commands.accountRemove, onSuccess, onError: failed }),
  };
}


/** Remove a resource pack or shader. The list the core hands back replaces the cached one. */
export function useContentRemove(id: string, kind: ContentKind, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (file: string) => commands.contentRemove(id, kind, file),
    onSuccess: (list) => {
      qc.setQueryData(qk.contentFiles(id, kind), list);
      // A removal takes or joins the restore point.
      void qc.invalidateQueries({ queryKey: qk.restorePoint(id) });
    },
    // A refused removal may still have changed the folder, so the list is asked for again.
    onError: (error) => {
      void qc.invalidateQueries({ queryKey: qk.contentFiles(id, kind) });
      onError(opts)(error);
    },
  });
}

export function useModMutations(id: string, opts: Opts = {}) {
  const qc = useQueryClient();
  const onSuccess = (list: Awaited<ReturnType<typeof commands.modsList>>) => {
    qc.setQueryData(qk.mods(id), list);
    // A pack instance's additions list follows the mods folder, and so does whether it runs shaders.
    void qc.invalidateQueries({ queryKey: qk.packContents(id) });
    void qc.invalidateQueries({ queryKey: qk.shaderSupport(id) });
  };
  // A removal takes or joins the restore point, so the menu's Go back changes.
  const onRemoved = (list: Awaited<ReturnType<typeof commands.modsList>>) => {
    onSuccess(list);
    void qc.invalidateQueries({ queryKey: qk.restorePoint(id) });
  };
  // A failed change may still have touched the folder (a partial add), so the list is asked for again.
  const failed = (error: unknown) => {
    void qc.invalidateQueries({ queryKey: qk.mods(id) });
    void qc.invalidateQueries({ queryKey: qk.packContents(id) });
    onError(opts)(error);
  };
  return {
    toggle: useMutation({
      mutationFn: ({ file, enabled }: { file: string; enabled: boolean }) => commands.modSetEnabled(id, file, enabled),
      onSuccess,
      onError: failed,
    }),
    add: useMutation({ mutationFn: (paths: string[]) => commands.modsAdd(id, paths), onSuccess: (added) => onSuccess(added.mods), onError: failed }),
    remove: useMutation({ mutationFn: (file: string) => commands.modRemove(id, file), onSuccess: onRemoved, onError: failed }),
  };
}

/** States that change on their own soon: the detail is asked every 5 s while one lasts, else every 30 s. */
const MOVING: readonly ManageState[] = ['starting', 'stopping'];

/** A managed server's state and who is on. Mounted only by the Manage screen, so it polls only while that is open. */
export const useManageDetail = (tenantId: string, stack: string) =>
  useQuery({
    queryKey: qk.manageDetail(tenantId, stack),
    queryFn: () => commands.manageDetail(tenantId, stack),
    // The overview and the tabs all read it: a tab opening doesn't ask again inside the fast poll's 5 s.
    staleTime: 4000,
    refetchInterval: (q) => (q.state.data && MOVING.includes(q.state.data.state) ? 5000 : 30000),
  });
/** Why the last run failed: asked once while the server is stopped; an action asks again. */
export const useManageDiagnosis = (tenantId: string, stack: string, enabled: boolean) =>
  useQuery({
    queryKey: qk.manageDiagnosis(tenantId, stack),
    queryFn: () => commands.manageDiagnosis(tenantId, stack),
    staleTime: Infinity,
    enabled,
  });
export const useManagePlayers = (tenantId: string, stack: string) =>
  useQuery({ queryKey: qk.managePlayers(tenantId, stack), queryFn: () => commands.managePlayers(tenantId, stack), staleTime: 0 });
export const useManageSettings = (tenantId: string, stack: string) =>
  useQuery({ queryKey: qk.manageSettings(tenantId, stack), queryFn: () => commands.manageSettings(tenantId, stack), staleTime: 0 });

/** Everything an action can change: the state, the players and why it failed. */
function invalidateManaged(qc: QueryClient, tenantId: string, stack: string) {
  return Promise.all([
    qc.invalidateQueries({ queryKey: qk.manageDetail(tenantId, stack) }),
    qc.invalidateQueries({ queryKey: qk.managePlayers(tenantId, stack) }),
    qc.invalidateQueries({ queryKey: qk.manageDiagnosis(tenantId, stack) }),
    qc.invalidateQueries({ queryKey: qk.yourServers }),
  ]);
}

/** Start, stop or restart. The screen shows a refusal itself, so pass `inline`. */
export function useManageAction(tenantId: string, stack: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (action: 'start' | 'stop' | 'restart') => commands.manageAction(tenantId, stack, action),
    onError: onError(opts),
    onSettled: () => invalidateManaged(qc, tenantId, stack),
  });
}
export function useManagePlayersChange(tenantId: string, stack: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (change: ManageListChange) => commands.managePlayersChange(tenantId, stack, change),
    onError: onError(opts),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.managePlayers(tenantId, stack) }),
  });
}
export function useManageSettingsSave(tenantId: string, stack: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (save: ManageSettingsSave) => commands.manageSettingsSave(tenantId, stack, save),
    onError: onError(opts),
    onSuccess: (saved) => qc.setQueryData(qk.manageSettings(tenantId, stack), saved.settings),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.manageDetail(tenantId, stack) }),
  });
}
/** One console command; `confirm` answers the Engine's question about a command that stops the server. */
export function useManageConsole(tenantId: string, stack: string, opts: Opts = {}) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: ({ command, confirm }: { command: string; confirm: boolean }) => commands.manageConsole(tenantId, stack, command, confirm),
    onError: onError(opts),
    onSettled: () => qc.invalidateQueries({ queryKey: qk.manageDetail(tenantId, stack) }),
  });
}
/** Opens the Perland panel, already signed in, at the server's page (or the plans page with no server). */
export function openManagePanel(tenantId: string, stack: string | null) {
  return commands.manageOpenPanel(tenantId, stack).catch(pushError);
}

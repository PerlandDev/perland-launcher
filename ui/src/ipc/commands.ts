import { invoke } from '@tauri-apps/api/core';
import type {
  AccountReady,
  AccountsFile,
  CatalogAnswer,
  CurrentSkin,
  PlayerSkin,
  SkinLook,
  SkinEntry,
  SkinVersion,
  SkinModel,
  AppInfo,
  ArtChoice,
  BrowsePlanRequest,
  ContentFile,
  ContentKind,
  DropResult,
  DroppedFile,
  DeepLink,
  EmailCodeSent,
  BannerView,
  IconChoice,
  ImageKind,
  ImportPreview,
  ImportRequest,
  InstallPlanView,
  InstallResult,
  Instance,
  InstanceArtData,
  InstanceListing,
  JavaFound,
  JavaOverview,
  JoinPreview,
  LinkCode,
  ListQuery,
  LoaderKind,
  LoaderVersion,
  LocalMod,
  ModsAdded,
  ManageChangeResult,
  ManageConsoleReply,
  ManageDetail,
  ServerPackApplied,
  ServerPackView,
  ManageDiagnosis,
  ManagedServer,
  ManageListChange,
  ManagePlayers,
  ManageSaved,
  ManageSettings,
  ManageSettingsSave,
  ManualProgress,
  McVersion,
  NewInstance,
  OpenTarget,
  PackAddRequest,
  PackContents,
  PackStatus,
  FreeServerCard,
  FreeServerKind,
  FreeServerSettings,
  FreeServerPage,
  PerlandAccount,
  PerlandStats,
  MedalsView,
  PerlandStatus,
  PlaytimeEntry,
  ContinueTarget,
  ProjectDetail,
  PublicServerPage,
  RestorePoint,
  RunSnapshot,
  SearchPage,
  SearchRequest,
  ServerNews,
  ServerStatusView,
  Settings,
  ShaderSupport,
  ShareChoice,
  SharePreview,
  FriendsCheck,
  CreatableTeam,
  TeamCreateRequest,
  TeamInstanceRequest,
  TeamRoom,
  TeamServerCreated,
  TeamServerType,
  TeamVersion,
  UpdateState,
  VersionInfo,
  YourServersPage,
  TrustPrompt,
} from './schema';

/** The only place the UI calls into Rust. A failed call rejects with a `LauncherError` object. */
export const commands = {
  appInfo: () => invoke<AppInfo>('app_info'),
  settingsGet: () => invoke<Settings>('settings_get'),
  settingsSet: (settings: Settings) => invoke<Settings>('settings_set', { settings }),
  updateStatus: () => invoke<UpdateState>('update_status'),
  /** The last launcher version whose release notes this player was shown; null when none. */
  whatsNewSeen: () => invoke<string | null>('whats_new_seen'),
  /** The player has now been shown the running version's notes. */
  whatsNewMark: () => invoke<null>('whats_new_mark'),
  /** An error from the window's own code, for the anonymous error reports (when the player shares them). Rust scrubs it and answers nothing. */
  telemetryReport: (kind: 'exception' | 'unhandled_rejection', message: string, stack: string | null) =>
    invoke<null>('telemetry_report', { kind, message, stack }),
  updateCheck: () => invoke<UpdateState>('update_check'),
  updateRestart: () => invoke<null>('update_restart'),
  diagnosticsExport: (path: string) => invoke<string>('diagnostics_export', { path }),
  diagnosticsReveal: () => invoke<null>('diagnostics_reveal'),
  friendsCheck: (id: string) => invoke<FriendsCheck>('friends_check', { id }),
  /** The path follows the instance: vanilla on its version, a Modrinth modpack by its version id, else the server pack. */
  friendsCreate: (id: string, name: string, settings: FreeServerSettings | null, language: string) =>
    invoke<FreeServerCard>('friends_create', { id, name, settings, language }),
  /** The teams the player may create a server on (owner or member, not the free team). Empty while signed out. */
  creatableTeams: () => invoke<CreatableTeam[]>('creatable_teams'),
  teamRoom: (tenantId: string) => invoke<TeamRoom>('team_room', { tenantId }),
  /** The Minecraft versions a type runs on the team's Engine; with `minecraft`, that version's loader versions. */
  teamVersions: (tenantId: string, serverType: TeamServerType, minecraft: string | null) =>
    invoke<TeamVersion[]>('team_versions', { tenantId, serverType, minecraft }),
  teamCreate: (request: TeamCreateRequest) => invoke<TeamServerCreated>('team_create', { request }),
  /** `friends_check` for a team: against the most memory the team can give the server. */
  teamCheck: (tenantId: string, id: string) => invoke<FriendsCheck>('team_check', { tenantId, id }),
  teamCreateFromInstance: (request: TeamInstanceRequest) =>
    invoke<TeamServerCreated>('team_create_from_instance', { request }),
  sharePreview: (id: string) => invoke<SharePreview>('share_preview', { id }),
  shareExport: (id: string, choice: ShareChoice, path: string) => invoke<string>('share_export', { id, choice, path }),
  shareReveal: () => invoke<null>('share_reveal'),
  instancesList: () => invoke<InstanceListing>('instances_list'),
  instanceCreate: (request: NewInstance) => invoke<Instance>('instance_create', { request }),
  instanceUpdate: (instance: Instance) => invoke<Instance>('instance_update', { instance }),
  instanceRename: (id: string, name: string) => invoke<Instance>('instance_rename', { id, name }),
  instanceReorder: (ids: string[]) => invoke<InstanceListing>('instance_reorder', { ids }),
  instanceDelete: (id: string) => invoke<null>('instance_delete', { id }),
  importInspect: (path: string) => invoke<ImportPreview>('import_inspect', { path }),
  importInstance: (request: ImportRequest) => invoke<Instance>('import_instance', { request }),
  importCancel: () => invoke<null>('import_cancel'),
  playtimeList: () => invoke<PlaytimeEntry[]>('playtime_list'),
  catalogMinecraft: () => invoke<McVersion[]>('catalog_minecraft'),
  catalogLoaders: (kind: LoaderKind, mc: string) => invoke<LoaderVersion[]>('catalog_loaders', { kind, mc }),
  accountsList: () => invoke<AccountsFile>('accounts_list'),
  accountAddOffline: (name: string) => invoke<AccountsFile>('account_add_offline', { name }),
  accountRenameOffline: (uuid: string, name: string) => invoke<AccountsFile>('account_rename_offline', { uuid, name }),
  accountSetActive: (uuid: string) => invoke<AccountsFile>('account_set_active', { uuid }),
  accountRemove: (uuid: string) => invoke<AccountsFile>('account_remove', { uuid }),
  // The Skins screen. Textures cross as PNG `data:` URLs.
  /** The wardrobe of `owner` (an account uuid), or the loose skins for null. `starter` (the launcher's starter as a PNG
   *  data URL) lets the active account recognise an untouched starter among the loose skins and drop it. */
  skinsList: (owner: string | null, starter: string | null = null) => invoke<SkinEntry[]>('skins_list', { owner, starter }),
  skinTexture: (id: string) => invoke<string>('skin_texture', { id }),
  /** `seeded`: the launcher puts this starter in an empty wardrobe by itself (dropped, not adopted, if never changed). */
  skinCreate: (name: string, model: SkinModel, texture: string, owner: string | null, seeded = false) =>
    invoke<SkinEntry>('skin_create', { name, model, texture, owner, seeded }),
  skinImport: (path: string, owner: string | null) => invoke<SkinEntry>('skin_import', { path, owner }),
  skinSave: (id: string, texture: string) => invoke<SkinEntry>('skin_save', { id, texture }),
  skinUpdate: (id: string, change: { name?: string; model?: SkinModel }) =>
    invoke<SkinEntry>('skin_update', { id, name: change.name ?? null, model: change.model ?? null }),
  skinDuplicate: (id: string, name: string) => invoke<SkinEntry>('skin_duplicate', { id, name }),
  skinDelete: (id: string) => invoke<null>('skin_delete', { id }),
  /** Puts `owner`'s wardrobe in the order of `ids`; answers the wardrobe as it now stands. */
  skinReorder: (owner: string | null, ids: string[]) => invoke<SkinEntry[]>('skin_reorder', { owner, ids }),
  skinExport: (id: string, path: string) => invoke<string>('skin_export', { id, path }),
  /** A skin's kept versions, newest first. */
  skinVersions: (id: string) => invoke<SkinVersion[]>('skin_versions', { id }),
  skinVersionTexture: (id: string, version: string) => invoke<string>('skin_version_texture', { id, version }),
  /** Makes a version the skin's texture; the texture it replaces is kept as a version first. */
  skinRestore: (id: string, version: string) => invoke<SkinEntry>('skin_restore', { id, version }),
  skinVersionCopy: (id: string, version: string, name: string) => invoke<SkinEntry>('skin_version_copy', { id, version, name }),
  /** Keeps the skin's texture now as a version (the player left a skin they changed). */
  skinCheckpoint: (id: string) => invoke<null>('skin_checkpoint', { id }),
  /** Forgets every kept version of a skin; the skin stays as it is. */
  skinVersionsClear: (id: string) => invoke<null>('skin_versions_clear', { id }),
  /** The skin a Microsoft account wears now; null for an offline account or no skin. */
  skinCurrent: (uuid: string) => invoke<CurrentSkin | null>('skin_current', { uuid }),
  /** The skin to draw as the account's figure. It only reads: nothing is adopted, synced or fetched for it. */
  playerSkin: (uuid: string) => invoke<PlayerSkin>('player_skin', { uuid }),
  /** Puts the skin a Microsoft account wears in its wardrobe (reusing a matching entry, else a new one named `name`) and
   *  marks it worn; null for an offline account or one wearing Minecraft's default. */
  skinSyncCurrent: (uuid: string, name: string) => invoke<SkinEntry | null>('skin_sync_current', { uuid, name }),
  skinWear: (id: string, uuid: string) => invoke<SkinEntry[]>('skin_wear', { id, uuid }),
  /** Perland's skin catalog: the Engine's manifest, else the cached one (see `status`). */
  skinCatalog: () => invoke<CatalogAnswer>('skin_catalog'),
  /** A catalog PNG (thumbnail, art, mask, or a thumbnail sheet: `manifest.sheets.pieces.file` / `.looks.file`) by its
   *  SHA-256, as a `data:` URL. */
  skinCatalogFile: (sha256: string) => invoke<string>('skin_catalog_file', { sha256 }),
  /** The player's own painting on a skin as a `data:` URL; null without one. */
  skinPainting: (id: string) => invoke<string | null>('skin_painting', { id }),
  /** Saves a skin's look: its pieces, the player's painting (null for none) and the finished texture, all PNG `data:` URLs. */
  skinLookSave: (id: string, look: SkinLook, painting: string | null, texture: string) =>
    invoke<SkinEntry>('skin_look_save', { id, look, painting, texture }),
  /** Drops a skin's look and painting; its texture stays as a plain skin. */
  skinLookClear: (id: string) => invoke<SkinEntry>('skin_look_clear', { id }),
  /** Sign in with Microsoft in the browser. Null when it was canceled (here or in the browser). */
  accountSignInMicrosoft: (language: string) => invoke<AccountsFile | null>('account_sign_in_microsoft', { language }),
  accountSignInCancel: () => invoke<null>('account_sign_in_cancel'),
  /** A Microsoft account's face from the skin it wears, as a `data:` URL; null draws the generated face. */
  accountFace: (uuid: string) => invoke<string | null>('account_face', { uuid }),
  /** Whether Play can start now, read without a network call. */
  accountReady: () => invoke<AccountReady>('account_ready'),
  play: (id: string, join = false) => invoke<null>('play', { id, join }),
  /** Where Continue would take the player in this instance, or null (no Continue key). */
  continueTarget: (id: string) => invoke<ContinueTarget | null>('continue_target', { id }),
  /** Play straight into that world or server; a plain Play when it no longer holds. */
  playContinue: (id: string) => invoke<null>('play_continue', { id }),
  playRepair: (id: string) => invoke<null>('play_repair', { id }),
  stop: (id: string) => invoke<null>('stop', { id }),
  runStates: () => invoke<RunSnapshot[]>('run_states'),
  logTail: (id: string) => invoke<string[]>('log_tail', { id }),
  modsList: (id: string) => invoke<LocalMod[]>('mods_list', { id }),
  modIcon: (id: string, file: string) => invoke<string | null>('mod_icon', { id, file }),
  modSetEnabled: (id: string, file: string, enabled: boolean) =>
    invoke<LocalMod[]>('mod_set_enabled', { id, file, enabled }),
  /** Adds the jars that fit and names the ones it skipped (already there, from the pack), as a drop does. */
  modsAdd: (id: string, paths: string[]) => invoke<ModsAdded>('mods_add', { id, paths }),
  modRemove: (id: string, file: string) => invoke<LocalMod[]>('mod_remove', { id, file }),
  /** What each file dragged over the window is (a zip by what is inside), for the drop overlay. */
  dropInspect: (paths: string[]) => invoke<DroppedFile[]>('drop_inspect', { paths }),
  /** Mods and packs dropped on the window go into the instance; the rest come back skipped, with why. */
  dropAdd: (id: string, paths: string[]) => invoke<DropResult>('drop_add', { id, paths }),
  contentList: (id: string, kind: ContentKind) => invoke<ContentFile[]>('content_list', { id, kind }),
  /** Which mod runs shader packs on the instance, and whether it is there. */
  shaderSupport: (id: string) => invoke<ShaderSupport>('shader_support', { id }),
  contentRemove: (id: string, kind: ContentKind, file: string) =>
    invoke<ContentFile[]>('content_remove', { id, kind, file }),
  openFolder: (target: OpenTarget) => invoke<null>('open_folder', { target }),
  javaTest: (path: string, minecraft: string | null) => invoke<JavaFound>('java_test', { path, minecraft }),
  javaOverview: (minecraft: string) => invoke<JavaOverview>('java_overview', { minecraft }),
  packAdd: (request: PackAddRequest) => invoke<Instance>('pack_add', { request }),
  playAnswer: (id: string, update: boolean) => invoke<null>('play_answer', { id, update }),
  packUpdate: (id: string) => invoke<null>('pack_update', { id }),
  /** Clears the update hold left by going back, then runs the update like `packUpdate`. */
  packUpdateAgain: (id: string) => invoke<null>('pack_update_again', { id }),
  /** The instance's one restore point, or null when there is none to use. */
  restorePoint: (id: string) => invoke<RestorePoint | null>('restore_point', { id }),
  /** Puts the instance back to its restore point; returns the new point that undoes this, or null when none could be kept. */
  restoreGoBack: (id: string) => invoke<RestorePoint | null>('restore_go_back', { id }),
  packStatus: (id: string) => invoke<PackStatus>('pack_status', { id }),
  packContents: (id: string) => invoke<PackContents>('pack_contents', { id }),
  packSetOptional: (id: string, path: string, enabled: boolean) =>
    invoke<Instance>('pack_set_optional', { id, path, enabled }),
  manualImport: (id: string) => invoke<ManualProgress>('manual_import', { id }),
  instanceArt: (id: string) => invoke<InstanceArtData>('instance_art', { id }),
  instanceArtSet: (id: string, choice: ArtChoice) => invoke<Instance>('instance_art_set', { id, choice }),
  instanceScreenshots: (id: string) => invoke<string[]>('instance_screenshots', { id }),
  instanceScreenshot: (id: string, name: string) => invoke<string | null>('instance_screenshot', { id, name }),
  instanceIconSet: (id: string, choice: IconChoice) => invoke<Instance>('instance_icon_set', { id, choice }),
  instanceBannerViewSet: (id: string, view: BannerView) => invoke<Instance>('instance_banner_view_set', { id, view }),
  deepLinkTake: () => invoke<DeepLink | null>('deep_link_take'),
  /** The canonical invite a pasted link stands for (an invite, or a server's copied modpack link), or null for a pack link. */
  inviteFromLink: (link: string) => invoke<string | null>('invite_from_link', { link }),
  joinPreview: (link: string) => invoke<JoinPreview>('join_preview', { link }),
  /** `autoUpdate` is the trust step's answer; leave it out when no step was shown. */
  joinAdd: (link: string, autoUpdate?: boolean) => invoke<Instance>('join_add', { link, autoUpdate: autoUpdate ?? null }),
  /** The trust step before joining `link`, or null when none is needed. `instance` is the instance the link is for (a
   *  relink or a link), whose trust counts when the link reaches the same server. */
  joinTrust: (link: string, instance?: string) => invoke<TrustPrompt | null>('join_trust', { link, instance: instance ?? null }),
  /** The trust step for instance `id`'s server, or null when none is needed. */
  instanceTrust: (id: string) => invoke<TrustPrompt | null>('instance_trust', { id }),
  instanceTrustSet: (id: string, autoUpdate: boolean) => invoke<Instance>('instance_trust_set', { id, autoUpdate }),
  instanceTrustForget: (id: string) => invoke<Instance>('instance_trust_forget', { id }),
  serverStatus: (id: string) => invoke<ServerStatusView>('server_status', { id }),
  serversList: (query: ListQuery) => invoke<PublicServerPage>('servers_list', { query }),
  serversIcon: (token: string, iconVersion: string) => invoke<string | null>('servers_icon', { token, iconVersion }),
  serverNews: (invite: string, before: string | null, limit: number) =>
    invoke<ServerNews | null>('server_news', { invite, before, limit }),
  serverNewsOpened: (invite: string, newest: string) => invoke<null>('server_news_opened', { invite, newest }),
  newsImage: (invite: string, postId: string, imageVersion: string) =>
    invoke<string | null>('news_image', { invite, postId, imageVersion }),
  serverRelink: (id: string, link: string, autoUpdate?: boolean) =>
    invoke<Instance>('server_relink', { id, link, autoUpdate: autoUpdate ?? null }),
  serverLink: (id: string, link: string, autoUpdate?: boolean) => invoke<Instance>('server_link', { id, link, autoUpdate: autoUpdate ?? null }),
  serverUnlink: (id: string) => invoke<Instance>('server_unlink', { id }),
  perlandStatus: () => invoke<PerlandStatus>('perland_status'),
  /** Signs in on the Perland page in the browser (OAuth), where the player picks GitHub, Discord or an email code. Null when canceled here. */
  perlandSignIn: (language: string) => invoke<PerlandAccount | null>('perland_sign_in', { language }),
  perlandSignInReopen: () => invoke<null>('perland_sign_in_reopen'),
  perlandSignInCancel: () => invoke<null>('perland_sign_in_cancel'),
  /** Sends a code to `email` to put it on the signed-in account (a free server needs one). */
  perlandAccountEmailStart: (email: string, language: string) =>
    invoke<EmailCodeSent>('perland_account_email_start', { email, language }),
  /** Checks the code; answers the account with the email on it. */
  perlandAccountEmailVerify: (email: string, code: string) => invoke<PerlandAccount>('perland_account_email_verify', { email, code }),
  perlandSignOut: () => invoke<null>('perland_sign_out'),
  /** Manage in Perland: the panel's page for a server the player owns, in the browser. */
  perlandManage: (stack: string) => invoke<null>('perland_manage', { stack }),
  /** A fresh code for the player to type in game, and how long it lasts. */
  perlandLinkCode: () => invoke<LinkCode>('perland_link_code'),
  /** The linked Minecraft name once the player has typed the code, else null. */
  perlandLinkPoll: () => invoke<string | null>('perland_link_poll'),
  perlandUnlink: () => invoke<null>('perland_unlink'),
  /** The linked player's numbers per server, or null while the Engine's add-on is off. */
  perlandStats: () => invoke<PerlandStats | null>('perland_stats'),
  medalsView: () => invoke<MedalsView>('medals_view'),
  /** The player's servers, or null while signed out or when accounts are off. */
  yourServers: () => invoke<YourServersPage | null>('your_servers'),
  /** `invite` is the canonical invite URL of the card or Join screen. Follow and joined never fail. */
  yourServersFollow: (invite: string) => invoke<null>('your_servers_follow', { invite }),
  yourServersUnfollow: (invite: string) => invoke<null>('your_servers_unfollow', { invite }),
  yourServersJoined: (invite: string) => invoke<null>('your_servers_joined', { invite }),
  /** Takes the server off Your servers (its join and its follow); an owned one stays. */
  yourServersForget: (invite: string) => invoke<null>('your_servers_forget', { invite }),
  /** The free-server page (limits, whether the player may create one, theirs), or null while signed out or when it's off. */
  freeServer: () => invoke<FreeServerPage | null>('free_server'),
  /** Takes up to 150 s. A timeout or a network failure may still have created it: read `freeServer` after. */
  /** `version` is a vanilla server's Minecraft version (null: the Engine's newest release); a modpack decides its own. */
  freeServerCreate: (
    name: string,
    kind: FreeServerKind,
    version: string | null,
    modrinthVersionId: string | null,
    settings: FreeServerSettings | null,
    language: string,
  ) => invoke<FreeServerCard>('free_server_create', { name, kind, version, modrinthVersionId, settings, language }),
  freeServerStart: () => invoke<FreeServerCard>('free_server_start'),
  freeServerDelete: () => invoke<boolean>('free_server_delete'),
  /** Starts the server if it's off and joins it; answers the instance id. The caller starts the run (`play(id, true)`). */
  freeServerPlay: () => invoke<string>('free_server_play'),
  /** A server's modpack and the player's draft of it, for the instance of a server the player runs; null for any other instance. */
  serverPack: (id: string) => invoke<ServerPackView | null>('server_pack', { id }),
  /** Stages a Modrinth project for the server (version null: the newest that runs). Answers the fresh view. */
  serverPackAdd: (id: string, projectId: string, versionId: string | null) =>
    invoke<ServerPackView>('server_pack_add', { id, projectId, versionId }),
  /** Stages removing one of the server's mods by its `file`. */
  serverPackRemove: (id: string, file: string) => invoke<ServerPackView>('server_pack_remove', { id, file }),
  /** Takes a staged change back. */
  serverPackUndo: (id: string, paths: string[]) => invoke<ServerPackView>('server_pack_undo', { id, paths }),
  /** Brings the draft up to date with the server's newer changes. */
  serverPackCatchUp: (id: string) => invoke<ServerPackView>('server_pack_catch_up', { id }),
  /** Applies the draft: the server runs it now (restarting it) or at its next start. Takes up to 150 s. */
  /** `head` is the draft's head the player saw: the app refuses a draft that changed since. */
  serverPackApply: (id: string, when: 'now' | 'next_restart', head: string | null) =>
    invoke<ServerPackApplied>('server_pack_apply', { id, when, head }),
  /** Every server the player owns or helps run, free server first. Empty while signed out. */
  managedServers: () => invoke<ManagedServer[]>('managed_servers'),
  manageDetail: (tenantId: string, stack: string) => invoke<ManageDetail>('manage_detail', { tenantId, stack }),
  manageAction: (tenantId: string, stack: string, action: 'start' | 'stop' | 'restart') =>
    invoke<null>('manage_action', { tenantId, stack, action }),
  manageDiagnosis: (tenantId: string, stack: string) => invoke<ManageDiagnosis>('manage_diagnosis', { tenantId, stack }),
  managePlayers: (tenantId: string, stack: string) => invoke<ManagePlayers>('manage_players', { tenantId, stack }),
  managePlayersChange: (tenantId: string, stack: string, change: ManageListChange) =>
    invoke<ManageChangeResult[]>('manage_players_change', { tenantId, stack, change }),
  manageSettings: (tenantId: string, stack: string) => invoke<ManageSettings>('manage_settings', { tenantId, stack }),
  /** Rejects with `settings_changed` when someone saved since `save.revision` was read. */
  manageSettingsSave: (tenantId: string, stack: string, save: ManageSettingsSave) =>
    invoke<ManageSaved>('manage_settings_save', { tenantId, stack, save }),
  /** Rejects with `command_needs_confirmation` for a command that stops the server, unless `confirm`. */
  manageConsole: (tenantId: string, stack: string, command: string, confirm: boolean) =>
    invoke<ManageConsoleReply>('manage_console', { tenantId, stack, command, confirm }),
  /** Follows the server's console as `server_log` events (one server at a time) until closed. */
  manageConsoleOpen: (tenantId: string, stack: string) => invoke<null>('manage_console_open', { tenantId, stack }),
  manageConsoleClose: (tenantId: string, stack: string) => invoke<null>('manage_console_close', { tenantId, stack }),
  /** The panel in the browser at a server's page, or the team's upgrade page with `stack` null. */
  manageOpenPanel: (tenantId: string, stack: string | null) => invoke<null>('manage_open_panel', { tenantId, stack }),
  perlandOpenAccount: () => invoke<null>('perland_open_account'),
  quit: (stopGames: boolean) => invoke<null>('quit', { stopGames }),
  browseSearch: (request: SearchRequest) => invoke<SearchPage>('browse_search', { request }),
  browseCategories: (kind: ContentKind) => invoke<string[]>('browse_categories', { kind }),
  browseProject: (id: string) => invoke<ProjectDetail>('browse_project', { id }),
  browseVersions: (project: string, instance: string | null) =>
    invoke<VersionInfo[]>('browse_versions', { project, instance }),
  browseImage: (url: string, kind: ImageKind) => invoke<string>('browse_image', { url, kind }),
  browseInstalled: (id: string) => invoke<string[]>('browse_installed', { id }),
  browsePlan: (request: BrowsePlanRequest) => invoke<InstallPlanView>('browse_plan', { request }),
  browseInstall: (planId: string) => invoke<InstallResult>('browse_install', { planId }),
  openLink: (url: string) => invoke<null>('open_link', { url }),
};

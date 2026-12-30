// Browser-only backend for `pnpm --filter ui dev:mock` and tests: seeded from the Rust contract
// fixtures, with a scripted Play. main.tsx only imports it in mock mode, so the Tauri build
// never runs it.
import { manyInstances } from './mockMany';
import { emit } from '@tauri-apps/api/event';
import { mockIPC, mockWindows } from '@tauri-apps/api/mocks';
import accountsFx from './contract/accounts.json';
import appInfoFx from './contract/app_info.json';
import listingFx from './contract/instance_listing.json';
import loaderVersionsFx from './contract/loader_versions.json';
import localModsFx from './contract/local_mods.json';
import { longLocalMods, longResourcePacks, withLongPack } from './mockLongLists';
import manualProgressFx from './contract/manual_progress.json';
import mcVersionsFx from './contract/mc_versions.json';
import packContentsFx from './contract/pack_contents.json';
import packStatusFx from './contract/pack_status.json';
import projectDetailFx from './contract/project_detail.json';
import settingsFx from './contract/settings.json';
import versionsFx from './contract/versions.json';
import { fitFor, fitsVersion, pickDefault } from '../features/browse/compat';
import { APP_EVENT } from './events';
import { inviteCanonical } from './inviteLink';
import { handleFree, modrinthInstances, NOT_FREE, repeatsFreeServer, seedFree, type FreeScenario, type FreeEngine } from './mockFree';
import { closeConsole, freeManageRef, handleManage, managedForYourServers, MOCK_TEAM_TENANT, NOT_MANAGE, seedManage, type ManageScenario } from './mockManage';
import { handlePerland, mockPerlandStats, NOT_PERLAND, seedPerland, type PerlandScenario, type PerlandSignInOutcome } from './mockPerland';
import { mockCrash, type CrashScenario } from './mockCrash';
import { handleTeams, NOT_TEAMS, type TeamsScenario } from './mockTeams';
import { handleSkins, NOT_SKINS, seedSkins, type SkinsScenario } from './mockSkins';
import { handleServer, instanceTrustPrompt, MOCK_SERVER_ID, NOT_MINE, seedServers, wakesOnPlay, type ServerScenario } from './mockServers';
import { handleServerPack, lengthenServerPack, linkServerPack, NOT_SERVER_PACK, seedServerPack, type ServerPackScenario, type ServerPackState } from './mockServerPack';
import { MSA_STEPS, type MsaStep } from './schema';
import { mockMedalsView } from './mockMedals';
import type {
  FriendsCheck,
  AccountsFile,
  ArtChoice,
  AppEvent,
  AppInfo,
  BrowsePlanRequest,
  ContentFile,
  ContentKind,
  DroppedKind,
  DropResult,
  DropSkipped,
  DropSkipReason,
  DataSharing,
  DeepLink,
  ExitInfo,
  BannerView,
  IconChoice,
  InstallPlanView,
  InstallResult,
  Instance,
  InstanceListing,
  LauncherError,
  LocalMod,
  ModsAdded,
  ManualFile,
  ImportPreview,
  ImportRequest,
  ManualProgress,
  NewInstance,
  PackAddRequest,
  InstanceArtData,
  PackContents,
  PackStatus,
  PackUpdate,
  PlanItemView,
  PlanSkip,
  PlaytimeEntry,
  ContinueTarget,
  ProjectDetail,
  RestoreChange,
  RestorePoint,
  RunStateKind,
  SearchHit,
  SearchPage,
  SearchRequest,
  Settings,
  ShaderMod,
  ShaderSupport,
  Theme,
  Transitions,
  UiFont,
  SyncSummary,
  UpdateState,
  VersionInfo,
  FreeServerCard,
  TeamServerCreated,
} from './schema';

/** The computer's graphics cards: `two` (default, an integrated and a dedicated one), `one`, `dedicated` (two, neither integrated),
 *  `unsupported` (a system where the launcher can't choose) or `unknown` (they couldn't be read). */
export type GraphicsScenario = 'two' | 'one' | 'dedicated' | 'unsupported' | 'unknown';
export const GRAPHICS_SCENARIOS: GraphicsScenario[] = ['two', 'one', 'dedicated', 'unsupported', 'unknown'];

const MOCK_GRAPHICS: Record<Exclude<GraphicsScenario, 'two'>, AppInfo['graphics']> = {
  one: { status: 'singleCard', cards: ['NVIDIA GeForce RTX 4060'], integrated: false },
  dedicated: { status: 'choose', cards: ['NVIDIA GeForce RTX 4090', 'AMD Radeon RX 580'], integrated: false },
  unsupported: { status: 'unsupported', cards: [], integrated: false },
  unknown: { status: 'choose', cards: [], integrated: false },
};

export interface MockOptions {
  firstRun?: boolean;
  /** The computer's graphics cards (`?graphics=`). */
  graphics?: GraphicsScenario;
  /** The game crashes a few seconds into its first run, with this cause. */
  crash?: CrashScenario;
  release?: boolean;
  /** An optimized beta build: About says so. */
  beta?: boolean;
  /** A build whose offline accounts are locked, as every shipped build's were before 2026-11-07 (the core's `offline_allowed`
   *  can lock them again): they are hidden as the real app hides them, Accounts and First run offer Microsoft sign-in only, and
   *  `account_ready` asks for the "offline accounts are gone" notice. Every build allows them now. */
  offlineLocked?: boolean;
  /** Microsoft sign-in: `signedOut` (default), `signedIn` (Alex, a Microsoft account, is in use), `awaiting` (every sign-in runs the
   *  chain and Minecraft's login refuses it with `microsoft_awaiting_approval`), `notConfigured` (a build without a client id) or
   *  `notOwned` (the account doesn't own Minecraft). A sign-in waits 1.5 s, as if in the browser, then runs each step of the chain
   *  and signs in as Alex. */
  microsoft?: MicrosoftScenario;
  /** How long each step of the mock Microsoft sign-in takes, in ms (default 450): slow it down to watch or capture a step. */
  microsoftStepMs?: number;
  /** The launcher's own update state; defaults to idle on release and beta builds, off in dev. */
  update?: UpdateState;
  /** The last version whose release notes the player was shown. Defaults to the running version (nothing new); null is a player
   *  who has not seen any. */
  whatsNewSeen?: string | null;
  /** The pack's first sync ends with two files the player has to download by hand. */
  manual?: boolean;
  /** The pack has no update on offer. */
  noUpdate?: boolean;
  /** `?gallery=many`: every project page has six gallery images of different sizes, each with a 350px thumbnail. */
  gallery?: 'many';
  /** A pending perland:// or pack link, handed over once by deep_link_take. */
  link?: string;
  /** Seeds the `survival` Perland server and picks how its invite answers. */
  server?: ServerScenario;
  /** Perland account: `off` closes accounts; `signedOut` (default), `signedIn`, `empty` (signed in, no servers), `linked` (Minecraft linked, with stats) and `noAddon` (stats off). */
  perland?: PerlandScenario;
  /** How the Perland page sign-in ends (`?perlandSignIn=`): `ok` (default), `cancel`, `timeout`, `fail` or `expired`. */
  perlandSignIn?: PerlandSignInOutcome;
  /** Free server (only while `perland` is signed in): `none` (default, may create), `has`, `warned`, `overDisk`, `creating`, `exists`,
   *  `emailRequired`, `rateLimited`, `full` or `off`. Setting it, or signing in, adds a Cozy Pack and a Mega Pack (too heavy) Modrinth instance. */
  free?: FreeScenario;
  /** Manage (only while `perland` is signed in): the state every managed server starts in, `running` by default; `none`
   *  manages nothing. The servers are the free server (when there is one) and the team server "Team survival". */
  manage?: ManageScenario;
  /** Teams the player may create a server on (only while `perland` is signed in): `none` (the default here; dev:mock starts
   *  on `some`) or `some` (Builders with room, Night Shift with none, Starter Club whose plan has no modded servers). */
  teams?: TeamsScenario;
  /** The skin wardrobe: `seeded` (default: two skins), `empty`, or `rejected` (every upload is refused). */
  skins?: SkinsScenario;
  /** What Share… finds: `some` (default: two mods not on Modrinth), `all` (every mod on Modrinth) or `error` (Modrinth unreachable). */
  share?: 'some' | 'all' | 'error';
  /** What Play this with friends finds: `ok` (default: every mod on Modrinth, fits), `missing` (two mods aren't on Modrinth) or
   *  `heavy` (the mods need more memory than a free server has). */
  friends?: 'ok' | 'missing' | 'heavy';
  /** The Engine behind the free server: `current` (default) or `older`, from before free-server settings (no
   *  `limits.settings`: no version picker or Options, and a vanilla instance can't become a server). */
  freeEngine?: FreeEngine;
  /** What the save dialog returns; null means the player cancelled. Defaults to the suggested name in Downloads. */
  savePath?: string | null;
  /** The rail starts wide, with names. */
  railExpanded?: boolean;
  /** `?longLists`: long mod, pack and resource-pack lists (see `mockLongLists.ts`), so Mods & packs shows its filter. */
  longLists?: boolean;
  /** About two dozen more instances, played at different times: the rail caps itself and All instances has a list. */
  many?: boolean;
  /** The rail draws round instance icons. */
  iconShape?: 'square' | 'round';
  /** The colour theme the settings start with. */
  theme?: Theme;
  /** The text font the settings start with. */
  font?: UiFont;
  /** How screens come in: `smooth` (default), `stepped` or `off`. */
  transitions?: Transitions;
  /** Personalize's glass, for demos and screenshots. */
  glass?: boolean;
  /** Personalize's scanlines, for demos and screenshots. */
  scanlines?: boolean;
  /** The anonymous data answer the settings start with: `share` (default, so no flow opens a consent dialog), `ask` or `dontShare`. */
  dataSharing?: DataSharing;
  /** Seconds played per instance id. Defaults to 12 h in Asalith Fields (none on first run). */
  playtime?: Record<string, number>;
  /** Where Continue takes the player, per instance id. Defaults to the Asalith Fields server and a Creative Flat world. */
  continueTargets?: Record<string, ContinueTarget>;
  /** Adds Castle Keep, an instance with the player's own background picture (dev:mock turns it on). */
  pictureBackground?: boolean;
  /** A Perland panel is configured (default), so owned servers offer Manage in Perland. */
  panel?: boolean;
  /** The `survival` server instance went back to its earlier mods, so its updates are on hold. */
  held?: boolean;
  /** Whether the player runs the `survival` server (only with `server`), and what its modpack holds: see `ServerPackScenario`. */
  serverPack?: ServerPackScenario;
}

interface MockRun {
  state: RunStateKind;
  cancelled: boolean;
  /** The banner's Update: sync only, no game. */
  updateOnly: boolean;
  /** Set while asking: resolves with the player's answer. */
  answer: ((update: boolean) => void) | null;
  /** When the game came up (ms), for the time played. */
  startedAt?: number;
}

interface MockPack {
  installed: string | null;
  update: PackUpdate | null;
  contents: PackContents;
  /** The pack's own pictures, as its `.perland/art/` holds them. */
  art: Pick<InstanceArtData, 'icon' | 'banner'>;
  manual: ManualFile[];
  found: number;
}

const svg = (body: string) => `data:image/svg+xml;base64,${btoa(body)}`;
const SKY_ART: Pick<InstanceArtData, 'icon' | 'banner'> = {
  icon: svg(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" fill="#7cc4ff"/><rect y="9" width="16" height="7" fill="#3f8f4f"/><rect y="12" width="16" height="4" fill="#6b4a2b"/></svg>',
  ),
  banner: svg(
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 480 270" shape-rendering="crispEdges"><defs><linearGradient id="s" x2="0" y2="1"><stop offset="0" stop-color="#9fd8ff"/><stop offset="1" stop-color="#e9c46a"/></linearGradient></defs><rect width="480" height="270" fill="url(#s)"/><rect x="60" y="120" width="140" height="40" fill="#3f8f4f"/><rect x="80" y="160" width="100" height="24" fill="#6b4a2b"/><rect x="290" y="90" width="120" height="36" fill="#3f8f4f"/><rect x="306" y="126" width="88" height="20" fill="#6b4a2b"/></svg>',
  ),
};

/** A mod's icon (its jar's or its Modrinth project's): a small block for most mods, none (the placeholder) for those named with a z. */
function mockModIcon(file: string): string | null {
  if (/z/i.test(file)) return null;
  let hue = 0;
  for (const c of file) hue = (hue * 31 + c.charCodeAt(0)) % 360;
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 16 16" shape-rendering="crispEdges"><rect width="16" height="16" fill="hsl(${hue} 45% 35%)"/><rect x="4" y="4" width="8" height="8" fill="hsl(${hue} 60% 65%)"/></svg>`,
  );
}

/** A Microsoft account's face as the core sends it: an 8×8 picture (an original one here, never a Mojang skin). */
export const MOCK_SKIN_FACE = svg(
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges"><rect width="8" height="8" fill="#c98f63"/><rect width="8" height="2" fill="#2f5d8a"/><rect y="2" width="1" height="2" fill="#2f5d8a"/><rect x="7" y="2" width="1" height="2" fill="#2f5d8a"/><rect x="1" y="4" width="2" height="1" fill="#f4f1ea"/><rect x="2" y="4" width="1" height="1" fill="#1d2b3a"/><rect x="5" y="4" width="2" height="1" fill="#f4f1ea"/><rect x="5" y="4" width="1" height="1" fill="#1d2b3a"/><rect x="3" y="6" width="2" height="1" fill="#8a5a3c"/></svg>`,
);

/** A player's uploaded background: a 4:3 picture taller than the marquee, so its position matters. */
const CASTLE_PICTURE = svg(
  '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600" viewBox="0 0 800 600" shape-rendering="crispEdges"><rect width="800" height="600" fill="#2b3a67"/><rect y="360" width="800" height="240" fill="#3f6b3a"/><rect y="480" width="800" height="120" fill="#5a4030"/><rect x="120" y="80" width="120" height="300" fill="#8a8f98"/><rect x="100" y="60" width="40" height="40" fill="#8a8f98"/><rect x="160" y="60" width="40" height="40" fill="#8a8f98"/><rect x="220" y="60" width="40" height="40" fill="#8a8f98"/><rect x="160" y="160" width="40" height="60" fill="#181410"/><rect x="240" y="240" width="320" height="140" fill="#6f747d"/><rect x="560" y="200" width="100" height="180" fill="#8a8f98"/><rect x="380" y="300" width="60" height="80" fill="#181410"/><rect x="600" y="80" width="40" height="40" fill="#ffc233"/></svg>',
);

/** The folder the directory picker returns, and what the mock import finds in it. */
export const MOCK_IMPORT_PATH = 'C:/Users/player/Games/instances/Skyblock Adventures';
const IMPORT_SIZE = 1_234_000_000;

/** A 1x1 PNG, the stand-in for a picked image. */
const TINY_PNG = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export type MicrosoftScenario = 'signedOut' | 'signedIn' | 'awaiting' | 'notConfigured' | 'notOwned';

/** The Microsoft account the mock signs in as. */
export const MOCK_MICROSOFT_ACCOUNT = { provider: 'microsoft', username: 'Alex', uuid: '853c80ef-3c37-49fd-aa49-938b674adae6' } as const;
/** How long the mock's Microsoft sign-in waits on "the browser". */
export const MOCK_MICROSOFT_WAIT_MS = 1500;
/** How long each call of the mock's Microsoft sign-in chain takes. */
export const MOCK_MICROSOFT_STEP_MS = 450;

const clone = <T>(value: T): T => structuredClone(value);
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function fail(category: LauncherError['category'], code: string, message: string, params = {}): never {
  throw { category, code, message, fix: null, detail: null, params } satisfies LauncherError;
}

const WINDOWS_RESERVED = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])$/;

/** The core's slugify: lowercase ASCII letters and digits joined by single dashes, at most 48 long. */
function slug(name: string) {
  const s = name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+/, '').slice(0, 48).replace(/-+$/, '');
  if (!s) return 'instance';
  return WINDOWS_RESERVED.test(s) ? `${s}-instance` : s;
}

/** True when `id` is `base` or `base-N` (N >= 2), the ids create makes for one slug. */
function sameFamily(id: string, base: string) {
  if (id === base) return true;
  const rest = id.startsWith(`${base}-`) ? id.slice(base.length + 1) : null;
  return rest !== null && /^\d+$/.test(rest) && Number(rest) >= 2;
}

/** The icon's mode with a never-chosen icon resolved, like `Instance::icon_mode` in the core. */
function iconModeOf(instance: Instance): 'auto' | 'generated' | 'custom' {
  return instance.icon ?? (instance.art === 'custom' ? 'custom' : 'auto');
}

/** A picked file as the data URL the core would send, or null when the core would refuse it (by name
 *  here: the mock has no bytes, and a name containing "invalid" stands for a bad file). */
const MOCK_SCREENSHOTS = [
  '2026-10-17_19.42.03.png',
  '2026-10-17_19.40.55.png',
  '2026-10-17_18.12.30.png',
  '2026-10-16_22.15.48.png',
  '2026-10-16_21.30.02.png',
  '2026-10-16_21.20.17.png',
  '2026-10-16_21.04.11.png',
  '2026-10-15_17.58.09.png',
];

/** A stand-in screenshot: a block landscape, its sky and ground picked by its place in the list. */
function screenshotPicture(name: string): string | null {
  const at = MOCK_SCREENSHOTS.indexOf(name);
  if (at < 0) return null;
  const skies = ['#7cc4ff', '#f2a65a', '#2b3a67', '#9ad0c2', '#d9775b', '#5b6fb5', '#c9e3f5', '#3d2f5a'];
  const grounds = ['#3f8f4f', '#6b8f3f', '#1f3b2f', '#e8d9a8', '#8f6b3f', '#f4f7fb', '#3f8f4f', '#4a3f6b'];
  const hill = 300 + (at % 3) * 60;
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080" viewBox="0 0 16 9" shape-rendering="crispEdges"><rect width="16" height="9" fill="${skies[at]}"/><rect x="${(at * 3) % 13}" y="1" width="2" height="2" fill="#fff4c2"/><rect y="${hill / 100}" width="16" height="9" fill="${grounds[at]}"/><rect x="${(at * 5) % 11}" y="${hill / 100 - 2}" width="5" height="2" fill="${grounds[at]}"/><rect y="7.5" width="16" height="2" fill="#6b4a2b"/></svg>`,
  );
}

function uploadUrl(path: string): string | null {
  const ext = /\.(png|jpe?g|webp)$/i.exec(path)?.[1]?.toLowerCase();
  if (!ext || /invalid/i.test(path)) return null;
  return `data:image/${ext === 'jpg' ? 'jpeg' : ext};base64,${TINY_PNG}`;
}

/** Every id-keyed map of mock state: what lives in an instance's folder or is recorded for it. */
function idMaps(state: MockState): Map<string, unknown>[] {
  return [state.mods, state.packs, state.custom, state.customIcon, state.screenshots, state.browse.installed, state.playtime, state.lastPlayed, state.continueTargets] as Map<string, unknown>[];
}

/** Move every id-keyed piece of mock state to a renamed instance's new id. */
function moveId(state: MockState, from: string, to: string) {
  state.order = state.order.map((id) => (id === from ? to : id));
  for (const map of idMaps(state)) {
    if (map.has(from)) {
      map.set(to, map.get(from));
      map.delete(from);
    }
  }
  for (const [key, files] of [...state.content]) {
    if (!key.startsWith(`${from}:`)) continue;
    state.content.delete(key);
    state.content.set(`${to}:${key.slice(from.length + 1)}`, files);
  }
}

/** `?gallery=many`: six pictures of different sizes (a wide screenshot, a small one, a tall one…). Each `url` is the
 *  350px thumbnail Modrinth serves and `full` the original, both drawn here at their size. */
let galleryMany = false;
const GALLERY_SIZES: [number, number, string | null][] = [
  [1920, 1080, 'Sunrise behind a hill'],
  [2560, 1440, 'Title screen'],
  [480, 270, 'Mod menu'],
  [1280, 720, null],
  [1080, 1350, 'A tall tower'],
  [1600, 900, 'FPS in high render distance'],
];
const MOCK_GALLERY = GALLERY_SIZES.map(([w, h, title], i) => ({
  url: `https://cdn.modrinth.com/data/mock/images/shot-${i}-${w}x${h}_350.webp`,
  full: `https://cdn.modrinth.com/data/mock/images/shot-${i}-${w}x${h}.png`,
  title,
  featured: i === 0,
}));
/** A landscape drawn at the picture's own size, its size written on it, so the viewer's scaling shows. In the browser it
 *  is a PNG, pixels like a real screenshot, so a picture blown up blurs as it would; tests (no canvas) get an SVG. */
function galleryPicture(url: string): string | null {
  const m = /shot-(\d)-(\d+)x(\d+)(_350)?/.exec(url);
  if (!m) return null;
  const [i, w, h] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const [tw, th] = m[4] ? [350, Math.round((350 * h) / w)] : [w, h];
  const hues = ['#3b6fb0', '#b0603b', '#3bb07a', '#7a3bb0', '#b03b6f', '#b0a03b'];
  const sky = hues[i % hues.length]!;
  const cell = Math.max(8, Math.round(w / 60));
  const tops = Array.from({ length: Math.ceil(w / cell) }, (_, x) => {
    const top = Math.round(h * 0.55 + Math.sin(x / 4 + i) * h * 0.08);
    return top - (top % cell);
  });
  const canvas = typeof document === 'undefined' ? null : document.createElement('canvas');
  const ctx = canvas?.getContext?.('2d') ?? null;
  if (canvas && ctx) {
    canvas.width = tw;
    canvas.height = th;
    ctx.scale(tw / w, th / h);
    ctx.fillStyle = sky;
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = '#ffe9a8';
    ctx.beginPath();
    ctx.arc(w * 0.7, h * 0.35, h * 0.09, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#2f4a2a';
    tops.forEach((top, x) => ctx.fillRect(x * cell, top, cell, h));
    ctx.fillStyle = '#fff';
    ctx.font = `700 ${Math.round(h / 12)}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.fillText(`${w} x ${h}`, w / 2, h * 0.85);
    return canvas.toDataURL('image/png');
  }
  const hills = tops.map((top, x) => `<rect x="${x * cell}" y="${top}" width="${cell}" height="${h}" fill="#2f4a2a"/>`).join('');
  return svg(
    `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}" viewBox="0 0 ${w} ${h}"><rect width="${w}" height="${h}" fill="${sky}"/>${hills}</svg>`,
  );
}

// A tiny Modrinth for the browser build and the tests. Icons are one inline SVG.
const MOCK_ICON = svg('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="#c9cc2a"/></svg>');

interface MockProject {
  detail: ProjectDetail;
  versions: VersionInfo[];
  /** Project ids every version requires. */
  deps: string[];
}

function mockProject(
  projectId: string,
  title: string,
  kind: ContentKind,
  loaders: string[],
  deps: string[] = [],
  extra: Partial<ProjectDetail> = {},
): MockProject {
  const base = clone(projectDetailFx) as ProjectDetail;
  const version = (clone(versionsFx) as VersionInfo[])[0]!;
  return {
    detail: { ...base, projectId, slug: title.toLowerCase().replace(/\s+/g, '-'), title, kind, categories: [], gallery: [], ...extra },
    versions: [{ ...version, id: `${projectId}-v1`, name: `${title} 1.0`, number: '1.0', loaders, gameVersions: ['1.20.1', '1.21.1'] }],
    deps,
  };
}

const CATALOG: MockProject[] = [
  { ...mockProject('AANobbMI', 'Sodium', 'mod', ['fabric', 'quilt'], ['P7dR8mSH']), detail: clone(projectDetailFx) as ProjectDetail },
  mockProject('P7dR8mSH', 'Fabric API', 'mod', ['fabric'], [], { categories: ['library'] }),
  mockProject('YL57xq9U', 'Iris', 'mod', ['fabric', 'quilt', 'neoforge'], ['AANobbMI']),
  mockProject('HVnmMxH1', 'Complementary', 'shader', ['iris']),
  mockProject('FAITHFUL', 'Faithful', 'resource_pack', ['minecraft']),
  mockProject('1KVo5zza', 'Fabulously Optimized', 'modpack', ['fabric']),
  // Two mods a server runs too, for an owned server's Add to server (every other mod here is client-only, like Sodium).
  mockProject('LNytGWDc', 'Create', 'mod', ['fabric', 'forge', 'neoforge'], [], { serverSide: 'required' }),
  mockProject('fFEIiSDQ', 'Supplementaries', 'mod', ['fabric', 'forge'], [], { serverSide: 'required' }),
  ...Array.from({ length: 24 }, (_, i) =>
    mockProject(`FILL${String(i + 1).padStart(4, '0')}`, `Mod ${i + 1}`, 'mod', ['fabric', 'forge']),
  ),
];
// Sodium's fixture versions only list 1.20.1; keep its id matching the catalog's.
CATALOG[0]!.versions = (clone(versionsFx) as VersionInfo[]).map((v) => ({ ...v, id: 'AANobbMI-v1' }));

/** Sky Islands' pack brings its shader mod, so the Shaders tab shows both states: Asalith Fields (Fabric) lacks Iris. */
const withOculus = (contents: PackContents): PackContents => ({
  ...contents,
  managed: [...contents.managed, { path: 'mods/oculus.jar', name: 'Oculus', optional: null }],
});

/** The core's `shader_mods::wanted`: Iris on Fabric, Quilt and NeoForge, Oculus on Forge and on NeoForge 1.20.1. */
function wantedShaderMod(instance: Instance): ShaderMod | null {
  const loader = instance.game.loader?.kind;
  if (!loader) return null;
  if (loader === 'forge' || (loader === 'neoforge' && instance.game.minecraft === '1.20.1')) return 'oculus';
  return 'iris';
}

/** Iris and Oculus by Modrinth id, as Browse installs them. */
const SHADER_MOD_PROJECTS = ['YL57xq9U', 'GchcoXML'];
/** The mock has no jars to read, so a shader mod is known by its name, the way the core falls back for a jar without metadata. */
const namedShaderMod = (name: string) => name.toLowerCase().split(/[^a-z0-9]+/).some((w) => w === 'iris' || w === 'oculus' || w === 'optifine');

function shaderSupportOf(state: MockState, instance: Instance): ShaderSupport {
  const wanted = wantedShaderMod(instance);
  if (!wanted) return { wanted: null, installed: false };
  const pack = state.packs.get(instance.id);
  const jars = [...(state.mods.get(instance.id) ?? []), ...(pack?.contents.additions ?? [])].filter((m) => m.enabled).map((m) => m.fileName);
  const packMods = (pack?.contents.managed ?? []).filter((m) => m.optional === null || m.optional.enabled).map((m) => m.path);
  const fromBrowse = [...(state.browse.installed.get(instance.id) ?? [])].some((p) => SHADER_MOD_PROJECTS.includes(p));
  return { wanted, installed: fromBrowse || [...jars, ...packMods].some(namedShaderMod) };
}

const findProject = (ref: string) => CATALOG.find((p) => p.detail.projectId === ref || p.detail.slug === ref);

const contentKey = (id: string, kind: ContentKind) => `${id}:${kind}`;

const baseName = (path: string) => path.split(/[\\/]/).pop() ?? path;

/** The core reads inside a zip; the mock goes by its name: "shader" in it is a shader pack, "photos" no pack at all. */
function mockDropKind(path: string): DroppedKind {
  const name = baseName(path).toLowerCase();
  if (name.endsWith('.jar')) return 'mod';
  if (name.endsWith('.mrpack')) return 'modpack';
  if (!name.endsWith('.zip')) return 'other';
  if (/shader|bsl|complementary|sildur/.test(name)) return 'shader_pack';
  return /photos/.test(name) ? 'unknown_zip' : 'resource_pack';
}

/** `drop_add`, as the core does it: mods to `mods/`, packs to their folders, the rest skipped with why. */
/** Add mods: like the core, a jar already there or from the pack is skipped and the rest still go in. A vanilla
 *  instance takes none. */
function mockModsAdd(state: MockState, instance: Instance, paths: string[]): ModsAdded {
  const skipped: DropSkipped[] = [];
  for (const path of paths) {
    const name = baseName(path);
    const reason = instance.game.loader === null ? 'needs_loader' : mockModTaken(state, instance.id, name);
    if (reason) skipped.push({ name, kind: 'mod', reason });
    else editMods(state, instance.id, (list) => [...list, { fileName: name, enabled: true, size: 1_200_000 }].sort((a, b) => a.fileName.localeCompare(b.fileName)));
  }
  return { mods: state.mods.get(instance.id) ?? [], skipped };
}

/** Why a jar named `name` can't go in an instance's mods folder, or null when it can. */
function mockModTaken(state: MockState, id: string, name: string): 'managed' | 'exists' | null {
  const taken = (f: string) => f.replace(/\.disabled$/, '').toLowerCase() === name.toLowerCase();
  if (state.packs.get(id)?.contents.managed.some((m) => taken(baseName(m.path)))) return 'managed';
  return (state.mods.get(id) ?? []).some((m) => taken(m.fileName)) ? 'exists' : null;
}

function mockDropAdd(state: MockState, instance: Instance, paths: string[]): DropResult {
  const result: DropResult = { added: [], skipped: [] };
  const modded = instance.game.loader !== null;
  const reasons: Partial<Record<DroppedKind, DropSkipReason>> = { modpack: 'modpack', unknown_zip: 'not_a_pack', other: 'not_content' };
  for (const path of paths) {
    const name = baseName(path);
    const kind = mockDropKind(path);
    const skip = (reason: DropSkipReason) => result.skipped.push({ name, kind, reason });
    const reason = reasons[kind];
    if (reason) skip(reason);
    else if (!modded && kind !== 'resource_pack') skip('needs_loader');
    else if (kind === 'mod') {
      const taken = mockModTaken(state, instance.id, name);
      if (taken) skip(taken);
      else {
        editMods(state, instance.id, (list) => [...list, { fileName: name, enabled: true, size: 1_200_000 }].sort((a, b) => a.fileName.localeCompare(b.fileName)));
        result.added.push({ name, kind });
      }
    } else {
      const key = contentKey(instance.id, kind === 'shader_pack' ? 'shader' : 'resource_pack');
      const files = state.content.get(key) ?? [];
      const there = files.find((f) => f.fileName.toLowerCase() === name.toLowerCase());
      if (there) skip(there.managed ? 'managed' : 'exists');
      else {
        state.content.set(key, [...files, { fileName: name, size: 2_400_000, folder: false, managed: false }].sort((a, b) => a.fileName.localeCompare(b.fileName)));
        result.added.push({ name, kind });
      }
    }
  }
  return result;
}

function seed(options: MockOptions) {
  const listing = clone(listingFx) as InstanceListing;
  const accounts = clone(accountsFx) as AccountsFile;
  const settings: Settings = { ...(clone(settingsFx) as Settings), firstRunDone: true, railExpanded: options.railExpanded ?? false, iconShape: options.iconShape ?? 'square', theme: options.theme ?? 'laminate', accent: 'room', customRoom: { background: '#101820', buttons: '#ff6ad5' }, font: options.font ?? 'hyperlegible', transitions: options.transitions ?? 'smooth', glass: options.glass ?? false, scanlines: options.scanlines ?? true, anonymousData: options.dataSharing ?? (options.firstRun ? 'ask' : 'share'), language: null, pinnedInstances: null };
  if (options.firstRun) {
    listing.instances = [];
    listing.damaged = [];
    accounts.accounts = [];
    accounts.active = null;
    settings.firstRunDone = false;
  }
  if (options.microsoft === 'signedIn') {
    accounts.accounts = [...accounts.accounts, { ...MOCK_MICROSOFT_ACCOUNT }];
    accounts.active = MOCK_MICROSOFT_ACCOUNT.uuid;
  }
  const appInfo: AppInfo = {
    ...(clone(appInfoFx) as AppInfo),
    build: options.release ? 'release' : options.beta ? 'beta' : 'dev',
    // Every build allows offline accounts unless a test locks them.
    offlineAllowed: !options.offlineLocked,
    panel: options.panel ?? true,
  };
  if (options.graphics && options.graphics !== 'two') appInfo.graphics = clone(MOCK_GRAPHICS[options.graphics]);
  // Like the core's `visible`: a build with offline accounts locked never lists one, and one in use reads as none. The real file
  // keeps them for a dev build on the same computer; the mock has no dev build to keep them for.
  if (!appInfo.offlineAllowed) {
    accounts.accounts = accounts.accounts.filter((a) => a.provider !== 'offline');
    if (!accounts.accounts.some((a) => a.uuid === accounts.active)) accounts.active = null;
  }
  const update: UpdateState = options.update ?? { state: options.release || options.beta ? 'idle' : 'off' };
  const mods = new Map<string, LocalMod[]>([
    ['asalith-fields', [...(clone(localModsFx) as LocalMod[]), ...(options.longLists ? longLocalMods() : [])].sort((a, b) => a.fileName.localeCompare(b.fileName))],
  ]);
  const packs = new Map<string, MockPack>();
  // Resource packs and shaders per instance and kind, like the real folders. Mods have their own list.
  const content = new Map<string, ContentFile[]>();
  if (!options.firstRun) {
    content.set(contentKey('asalith-fields', 'resource_pack'), [
      { fileName: 'Faithful 32x.zip', size: 3_000_000, folder: false, managed: false },
      { fileName: 'My Pack', size: 0, folder: true, managed: false },
      ...(options.longLists ? longResourcePacks() : []),
    ]);
    content.set(contentKey('asalith-fields', 'shader'), [
      { fileName: 'ComplementaryReimagined.zip', size: 1_500_000, folder: false, managed: false },
    ]);
  }
  if (!options.firstRun) {
    const sky: Instance = {
      id: 'sky-islands',
      name: 'Sky Islands',
      source: { kind: 'packwiz', url: 'https://packs.example/sky-islands/pack.toml' },
      game: { minecraft: '1.20.1', loader: { kind: 'forge', version: '47.4.22' } },
      updatePolicy: 'ask',
      optionalChoices: {},
      java: { path: null, memoryMb: 6144, args: '' },
      window: { mode: 'default' },
      server: null,
      artSeed: null,
      art: 'auto',
      icon: null,
      bannerFocus: null,
      bannerZoom: null,
      bannerEdges: null,
      bannerAspect: null,
    };
    listing.instances = [...listing.instances, sky];
    const fixture = (clone(packStatusFx) as PackStatus[])[0]?.update ?? null;
    // Not a server's pack: nothing is "uploaded by the server's owner", and nothing waits on its own.
    const offer = fixture && { ...fixture, held: false, files: fixture.files.filter((f) => f.origin !== 'uploaded') };
    const blocked = (clone(manualProgressFx) as ManualProgress).remaining;
    content.set(contentKey(sky.id, 'resource_pack'), [{ fileName: 'Pack Textures.zip', size: 2_000_000, folder: false, managed: true }]);
    packs.set(sky.id, {
      installed: '1.0.3',
      update: options.noUpdate ? null : offer,
      contents: ((c: PackContents) => (options.longLists ? withLongPack(c) : c))(withOculus(clone(packContentsFx) as PackContents)),
      art: SKY_ART,
      manual: options.manual
        ? [
            ...blocked,
            {
              ...blocked[0]!,
              path: 'mods/sodium-extra.jar',
              name: 'Sodium Extra',
              fileName: 'sodium-extra-0.5.4.jar',
              pageUrl: 'https://www.curseforge.com/projects/447673',
            },
          ]
        : [],
      found: 0,
    });
  }
  // An instance with the player's own background, so "Change image…" shows the Position control.
  const custom = new Map<string, string>();
  if (options.pictureBackground && !options.firstRun) {
    const castle: Instance = {
      id: 'castle-keep',
      name: 'Castle Keep',
      source: { kind: 'none' },
      game: { minecraft: '1.21.1', loader: null },
      updatePolicy: 'ask',
      optionalChoices: {},
      java: { path: null, memoryMb: 4096, args: '' },
      window: { mode: 'default' },
      server: null,
      artSeed: null,
      art: 'custom',
      icon: 'generated',
      bannerFocus: null,
      bannerZoom: null,
      bannerEdges: null,
      bannerAspect: null,
    };
    listing.instances = [...listing.instances, castle];
    custom.set(castle.id, CASTLE_PICTURE);
  }
  const many = options.many && !options.firstRun ? manyInstances(Math.floor(Date.now() / 1000)) : null;
  if (many) listing.instances = [...listing.instances, ...many.instances];
  // The create dialog picks a Modrinth modpack instance; only a free-server preview or a signed-in player has them.
  const perland = seedPerland(options.perland, options.perlandSignIn);
  if (!options.firstRun && options.free !== 'off' && (options.free !== undefined || perland.account !== null)) {
    listing.instances = [...listing.instances, ...modrinthInstances()];
  }
  const servers = seedServers(options.server, listing);
  if (options.server === 'update-held') {
    // The server's pack changed, with a file its owner uploaded: the run waits on "Update ready" although it updates on its own.
    const update = (clone(packStatusFx) as PackStatus[])[0]?.update ?? null;
    packs.set(MOCK_SERVER_ID, { installed: '1.0.3', update, contents: clone(packContentsFx) as PackContents, art: { icon: null, banner: null }, manual: [], found: 0 });
  }
  // Each instance's one restore point (the real one is .perland/restore/point/point.json).
  const restorePoints = new Map<string, RestorePoint>();
  if (!options.firstRun) {
    // Sky Islands took its 1.0.3 update and some Browse changes since the last Play.
    restorePoints.set('sky-islands', {
      kind: 'beforeChange',
      createdAt: Math.floor(Date.now() / 1000) - 3600,
      changes: [
        { kind: 'packUpdate', from: '1.0.2', to: '1.0.3' },
        { kind: 'installed', name: 'Sodium' },
        { kind: 'installed', name: 'Lithium' },
        { kind: 'removed', name: 'JEI' },
      ],
      sizeBytes: 12_000_000,
      server: null,
    });
  }
  if (options.held && servers) {
    const server = listing.instances.find((i) => i.id === MOCK_SERVER_ID);
    if (server) {
      server.updateHold = { since: Math.floor(Date.now() / 1000) - 600, version: '1.0.3' };
      restorePoints.set(server.id, {
        kind: 'beforeGoingBack',
        createdAt: Math.floor(Date.now() / 1000) - 600,
        changes: [],
        sizeBytes: 18_000_000,
        server: server.server?.name || server.name,
      });
    }
  }
  // The player runs the `survival` server: its link names the team, and its modpack can be edited from the Mods tab.
  const serverPack: ServerPackState = new Map();
  const ownedServer = servers ? listing.instances.find((i) => i.id === MOCK_SERVER_ID) : undefined;
  if (ownedServer?.server && options.serverPack && options.serverPack !== 'none') {
    ownedServer.server = { ...ownedServer.server, manage: { tenantId: MOCK_TEAM_TENANT, stack: 'survival' } };
    seedServerPack(serverPack, MOCK_SERVER_ID, MOCK_TEAM_TENANT, 'survival', options.serverPack);
    if (options.longLists) lengthenServerPack(serverPack, MOCK_SERVER_ID);
    // As in the app, a server instance installed its pack: its Mods tab reads the pack's contents (and the player's own jars).
    if (!packs.has(MOCK_SERVER_ID)) {
      const contents = clone(packContentsFx) as PackContents;
      packs.set(MOCK_SERVER_ID, { installed: '1.0.3', update: null, contents, art: { icon: null, banner: null }, manual: [], found: 0 });
    }
  }
  return {
    listing,
    perland,
    serverPack,
    free: seedFree(options.free, options.freeEngine),
    // `empty` is a player with no servers at all, so none to manage either.
    manage: seedManage(options.manage ?? (options.perland === 'empty' ? 'none' : undefined), event),
    teams: options.teams ?? 'none',
    skins: seedSkins(options.skins),
    // The player's own order, like instance-order.json. Existing instances start A-Z, so a new one lands above them.
    order: [...listing.instances].sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase())).map((i) => i.id),
    servers,
    restorePoints,
    accounts,
    microsoft: { scenario: options.microsoft ?? 'signedOut', cancel: null as (() => void) | null },
    settings,
    appInfo,
    update,
    whatsNewSeen: options.whatsNewSeen === undefined ? appInfo.version : options.whatsNewSeen,
    mods,
    packs,
    // The player's own background per instance, as a data URL (the real one is .perland/custom/image.*).
    custom,
    // The player's own icon per instance (.perland/custom/icon.*).
    customIcon: new Map<string, string>(),
    // Each instance's screenshots by file name, newest first (the real ones are minecraft/screenshots/*).
    screenshots: new Map<string, string[]>(options.firstRun ? [] : [['asalith-fields', MOCK_SCREENSHOTS]]),
    content,
    browse: {
      installed: new Map<string, Set<string>>([['asalith-fields', new Set(['P7dR8mSH'])]]),
      plans: new Map<string, { view: InstallPlanView; kind: ContentKind }>(),
      nextPlan: 1,
      opened: [] as string[],
    },
    pendingLink: options.link ?? null,
    // Seconds played per instance (the real one is .perland/playtime.json), and when each last ended.
    playtime: new Map<string, number>([...Object.entries(options.playtime ?? (options.firstRun ? {} : { 'asalith-fields': 12 * 3600 })), ...(many?.playtime ?? [])]),
    lastPlayed: new Map<string, number>(many?.lastPlayed ?? []),
    // Where each instance's game was last (the real one is .perland/last-place.json).
    continueTargets: new Map<string, ContinueTarget>(
      Object.entries(
        options.continueTargets ??
          (options.firstRun
            ? {}
            : { 'asalith-fields': { kind: 'server', name: 'Asalith Fields' }, 'creative-flat': { kind: 'world', name: 'Castle build' } }),
      ),
    ),
    runs: new Map<string, MockRun>(),
    // Instances whose game already crashed once for `options.crash`.
    crashed: new Set<string>(),
    // The running import from another launcher: Cancel sets `cancelled`.
    importRun: null as { cancelled: boolean } | null,
    options,
  };
}

export type MockState = ReturnType<typeof seed>;

/** Wait on "the browser" for `ms`; false when the sign-in was canceled meanwhile. */
function microsoftWait(state: MockState, ms: number) {
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => {
      state.microsoft.cancel = null;
      resolve(true);
    }, ms);
    state.microsoft.cancel = () => {
      clearTimeout(timer);
      state.microsoft.cancel = null;
      resolve(false);
    };
  });
}

/** The core's `account_sign_in_microsoft`: the browser step, then each call of the chain in turn, as the core reports them, and the
 *  account in use, or the scenario's refusal on the step the real service gives it (Minecraft's login for `awaiting`, the profile
 *  and ownership check for `notOwned`). */
async function signInMicrosoft(state: MockState) {
  // A new sign-in cancels the one before, as the core's slot does.
  state.microsoft.cancel?.();
  const { scenario } = state.microsoft;
  if (scenario === 'notConfigured') fail('auth', 'microsoft_not_configured', "Microsoft sign-in isn't set up in this build.");
  // Builds without an Azure app sign in in the launcher's own Microsoft window.
  event({ type: 'microsoft_sign_in', phase: 'window' });
  if (!(await microsoftWait(state, MOCK_MICROSOFT_WAIT_MS))) return null;
  event({ type: 'microsoft_sign_in', phase: 'exchanging' });
  const stopAt: MsaStep | null = scenario === 'awaiting' ? 'minecraft' : scenario === 'notOwned' ? 'profile' : null;
  for (const step of MSA_STEPS) {
    event({ type: 'microsoft_sign_in_step', step });
    if (!(await microsoftWait(state, state.options.microsoftStepMs ?? MOCK_MICROSOFT_STEP_MS))) return null;
    if (step === stopAt) break;
  }
  if (scenario === 'awaiting') fail('auth', 'microsoft_awaiting_approval', 'Minecraft turned down this app: it is still waiting on approval.');
  if (scenario === 'notOwned') fail('auth', 'minecraft_not_owned', "This Microsoft account doesn't own Minecraft: Java Edition.");
  const alex = { ...MOCK_MICROSOFT_ACCOUNT };
  state.accounts.accounts = [...state.accounts.accounts.filter((a) => a.uuid !== alex.uuid), alex];
  state.accounts.active = alex.uuid;
  return state.accounts;
}

/** Like the core: a game that ran adds its time before the run goes idle. */
function addPlaytime(state: MockState, id: string, run: MockRun) {
  if (run.startedAt === undefined) return;
  const seconds = Math.floor((Date.now() - run.startedAt) / 1000);
  state.playtime.set(id, (state.playtime.get(id) ?? 0) + seconds);
  state.lastPlayed.set(id, Math.floor(Date.now() / 1000));
  // The core remembers where a game was; a mock game that never said so leaves a world to continue in.
  if (!state.continueTargets.has(id)) state.continueTargets.set(id, { kind: 'world', name: 'New World' });
}

function event(e: AppEvent) {
  // Tests that call handle() directly have no IPC mock installed; an event nobody hears is fine.
  emit(APP_EVENT, e).catch(() => {});
}

export const exitOf = (partial: Partial<ExitInfo>): ExitInfo => ({
  code: null,
  killed: false,
  cancelled: false,
  cause: null,
  fixes: [],
  error: null,
  synced: null,
  manual: [],
  updateOnly: false,
  restore: false,
  ...partial,
});

function setState(state: MockState, id: string, next: RunStateKind) {
  const run = state.runs.get(id);
  if (run) run.state = next;
  event({ type: 'run_state', instance: id, state: next, exit: null, update: null });
}

/** Check, ask, sync, like the real run. Returns the sync summary, or null when the run was
 *  stopped or ended early (update only, or blocked files). */
async function packPrelude(
  state: MockState,
  instance: Instance,
  run: MockRun,
  updateOnly: boolean,
): Promise<{ synced: SyncSummary | null } | null> {
  const id = instance.id;
  const pack = state.packs.get(id);
  if (!pack) return { synced: null };
  const checks = pack.installed !== null && instance.updatePolicy !== 'pinned' && !instance.updateHold;
  let take = false;
  if (checks) {
    await wait(400);
    if (run.cancelled) return null;
    if (pack.update) {
      // As the core: code from outside Modrinth and CurseForge waits for the player even when updates are automatic.
      if ((updateOnly || instance.updatePolicy === 'auto') && !pack.update.held) take = true;
      else {
        run.state = 'asking';
        event({ type: 'run_state', instance: id, state: 'asking', exit: null, update: pack.update });
        take = await new Promise<boolean>((resolve) => (run.answer = resolve));
        if (run.cancelled) return null;
      }
    }
    setState(state, id, 'queued');
  }
  await wait(200);
  if (run.cancelled) return null;
  setState(state, id, 'syncing');
  if (pack.installed) {
    // A pack that is already installed gets its files checked first (hashing takes a while).
    const files = 6;
    for (let done = 0; done <= files; done++) {
      if (run.cancelled) return null;
      event({
        type: 'progress',
        instance: id,
        task: { key: 'check_pack', params: { name: instance.name } },
        done,
        total: files,
        bytes: 0,
      });
      await wait(40);
    }
  }
  const total = 24;
  for (let done = 0; done <= total; done++) {
    if (run.cancelled) return null;
    event({
      type: 'progress',
      instance: id,
      task: { key: pack.installed ? 'sync_pack' : 'install_pack', params: { name: instance.name } },
      done,
      total,
      bytes: done * 2_400_000,
    });
    await wait(50);
  }
  if (run.cancelled) return null;
  if (pack.found < pack.manual.length) {
    state.runs.delete(id);
    const error: LauncherError = {
      category: 'pack',
      code: 'manual_downloads_needed',
      message: `${pack.manual.length} files have to be downloaded by hand`,
      fix: null,
      detail: null,
      params: { count: String(pack.manual.length) },
    };
    event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ error, manual: pack.manual, updateOnly }), update: null });
    return null;
  }
  let synced: SyncSummary | null = null;
  if (take && pack.update) {
    const u = pack.update;
    synced = {
      fromVersion: u.fromVersion,
      toVersion: u.toVersion,
      added: u.added.length,
      updated: u.updated.length,
      removed: u.removed.length,
      keptModified: u.kept,
      setAside: [],
    };
    pack.installed = u.toVersion;
    pack.update = null;
    if (u.fromVersion) takePoint(state, instance, { kind: 'packUpdate', from: u.fromVersion, to: u.toVersion });
  } else if (!pack.installed) {
    pack.installed = '1.0.3';
  }
  if (updateOnly) {
    state.runs.delete(id);
    event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ synced, updateOnly: true }), update: null });
    return null;
  }
  return { synced };
}

async function scriptRun(state: MockState, instance: Instance, updateOnly = false) {
  const id = instance.id;
  const pack = state.packs.get(id);
  const first: RunStateKind = pack && pack.installed !== null && instance.updatePolicy !== 'pinned' && !instance.updateHold ? 'checking' : 'queued';
  const run: MockRun = { state: first, cancelled: false, updateOnly, answer: null };
  state.runs.set(id, run);
  event({ type: 'run_state', instance: id, state: first, exit: null, update: null });
  let synced: SyncSummary | null = null;
  if (pack) {
    const outcome = await packPrelude(state, instance, run, updateOnly);
    if (!outcome || run.cancelled) return;
    synced = outcome.synced;
  } else {
    await wait(300);
    if (run.cancelled) return;
  }
  setState(state, id, 'preparing');
  for (let done = 0; done <= 40; done++) {
    if (run.cancelled) return;
    event({
      type: 'progress',
      instance: id,
      task: { key: 'install_minecraft', params: { version: instance.game.minecraft } },
      done,
      total: 40,
      bytes: done * 7_800_000,
    });
    await wait(40);
  }
  if (wakesOnPlay(instance)) {
    // A sleeping server: the game waits for its waker to start it, after the install.
    setState(state, id, 'waking');
    for (let n = 0; n < 6; n++) {
      await wait(250);
      if (run.cancelled) return;
    }
  }
  setState(state, id, 'running');
  const started = Date.now();
  run.startedAt = started;
  let n = 0;
  while (state.runs.get(id) === run && run.state === 'running') {
    event({ type: 'log', instance: id, lines: [`[12:00:${String(n % 60).padStart(2, '0')}] [Render thread/INFO]: Tick ${n}`] });
    n += 1;
    if (state.options.crash && !state.crashed.has(id) && Date.now() - started > 2500) {
      const crash = mockCrash(state.options.crash);
      state.crashed.add(id);
      event({ type: 'log', instance: id, lines: [crash.line] });
      state.runs.delete(id);
      addPlaytime(state, id, run);
      event({
        type: 'run_state',
        instance: id,
        state: 'idle',
        // Like the core: a crash before the change ran cleanly once offers going back.
        exit: exitOf({ code: 1, cause: crash.cause, fixes: crash.fixes, synced, restore: state.restorePoints.get(id)?.kind === 'beforeChange' }),
        update: null,
      });
      return;
    }
    await wait(400);
  }
}

const nowSecs = () => Math.floor(Date.now() / 1000);

/** A change takes a `beforeChange` point, like the core's `restore::before_change` (sealing aside). */
function takePoint(state: MockState, instance: Instance, change: RestoreChange) {
  const current = state.restorePoints.get(instance.id);
  const changes = current?.kind === 'beforeChange' ? [...current.changes, change] : [change];
  state.restorePoints.set(instance.id, {
    kind: 'beforeChange',
    createdAt: current?.kind === 'beforeChange' ? current.createdAt : nowSecs(),
    changes,
    sizeBytes: 8_400_000,
    server: instance.source.kind === 'perland' ? instance.server?.name || instance.name : null,
  });
}

/** Update again on a server instance (no `MockPack`): a short update-only sync to the server's pack. */
async function scriptServerUpdate(state: MockState, instance: Instance, from: string) {
  const id = instance.id;
  const run: MockRun = { state: 'syncing', cancelled: false, updateOnly: true, answer: null };
  state.runs.set(id, run);
  event({ type: 'run_state', instance: id, state: 'syncing', exit: null, update: null });
  for (let done = 0; done <= 12; done++) {
    if (run.cancelled) return;
    event({ type: 'progress', instance: id, task: { key: 'sync_pack', params: { name: instance.name } }, done, total: 12, bytes: done * 2_400_000 });
    await wait(50);
  }
  if (run.cancelled || state.runs.get(id) !== run) return;
  state.runs.delete(id);
  takePoint(state, instance, { kind: 'packUpdate', from, to: '1.0.4' });
  const synced: SyncSummary = { fromVersion: from, toVersion: '1.0.4', added: 3, updated: 2, removed: 1, keptModified: [], setAside: [] };
  event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ synced, updateOnly: true }), update: null });
}

/** A server whose pack is still building: Play waits in `checking` with "Server is preparing
 *  the modpack…", then runs like any instance. */
async function scriptServerWait(state: MockState, instance: Instance) {
  const id = instance.id;
  const run: MockRun = { state: 'checking', cancelled: false, updateOnly: false, answer: null };
  state.runs.set(id, run);
  event({ type: 'run_state', instance: id, state: 'checking', exit: null, update: null });
  for (let n = 0; n < 5; n++) {
    if (run.cancelled) return;
    event({ type: 'progress', instance: id, task: { key: 'server_pack_wait', params: { name: instance.name } }, done: 0, total: 0, bytes: 0 });
    await wait(400);
  }
  if (run.cancelled || state.runs.get(id) !== run) return;
  state.runs.delete(id);
  // No `MockPack` for a server instance, so the plain script runs it: queued, preparing, running.
  void scriptRun(state, instance);
}

/** Change an instance's mods folder. A pack's "Your additions" are jars in that folder, so they follow. */
function editMods(state: MockState, id: string, change: (list: LocalMod[]) => LocalMod[]): LocalMod[] {
  const list = change(state.mods.get(id) ?? []);
  state.mods.set(id, list);
  const pack = state.packs.get(id);
  if (pack) pack.contents.additions = change(pack.contents.additions);
  return list;
}

function planFor(state: MockState, request: BrowsePlanRequest): InstallPlanView {
  const project = findProject(request.project);
  if (!project) fail('pack', 'content_not_found', "That project wasn't found");
  const { detail } = project;
  if (detail.kind === 'modpack') fail('pack', 'content_incompatible', 'Modpacks become instances', { name: detail.title });
  const targetId = request.target.kind === 'instance' ? request.target.id : null;
  const instance = targetId ? state.listing.instances.find((i) => i.id === targetId) : undefined;
  if (targetId && !instance) fail('disk', 'instance_not_found', 'No such instance');
  if (instance) {
    const fit = fitFor(project.versions, detail.kind, instance);
    if (!fit.ok)
      fail('pack', fit.reason === 'needsLoader' ? 'content_needs_loader' : 'content_incompatible', 'Not for this instance', {
        name: detail.title,
      });
  }
  const have = instance ? (state.browse.installed.get(instance.id) ?? new Set<string>()) : new Set<string>();
  if (have.has(detail.projectId)) fail('pack', 'content_already_installed', 'Already there', { name: detail.title });
  const item = (p: MockProject, reason: PlanItemView['reason']): PlanItemView => ({
    projectId: p.detail.projectId,
    title: p.detail.title,
    kind: p.detail.kind,
    versionNumber: p.versions[0]!.number,
    fileName: `${p.detail.slug}.${p.detail.kind === 'mod' ? 'jar' : 'zip'}`,
    size: p.versions[0]!.size ?? 0,
    reason,
  });
  const items = [item(project, { kind: 'requested' })];
  const skipped: PlanSkip[] = [];
  const queue = [...project.deps.map((id) => ({ id, of: detail.title }))];
  if (detail.kind === 'shader') queue.push({ id: 'YL57xq9U', of: '' });
  const seen = new Set([detail.projectId]);
  while (queue.length > 0) {
    const next = queue.shift()!;
    if (seen.has(next.id)) continue;
    seen.add(next.id);
    const dep = findProject(next.id)!;
    if (have.has(next.id)) {
      skipped.push({ projectId: next.id, title: dep.detail.title, reason: 'installed' });
      continue;
    }
    items.push(item(dep, next.of === '' ? { kind: 'shader_mod' } : { kind: 'dependency', of: next.of }));
    queue.push(...dep.deps.map((id) => ({ id, of: dep.detail.title })));
  }
  const version = request.version ? project.versions.find((v) => v.id === request.version) : pickDefault(project.versions);
  const minecraft = instance?.game.minecraft ?? version?.gameVersions.at(-1) ?? '1.21.1';
  const target: InstallPlanView['target'] = instance
    ? { kind: 'instance', id: instance.id, name: instance.name, minecraft, loader: instance.game.loader?.kind ?? null }
    : { kind: 'new', name: detail.title, minecraft, loader: detail.kind === 'resource_pack' ? null : 'fabric' };
  const planId = `plan-${state.browse.nextPlan++}`;
  const view: InstallPlanView = { planId, target, items, skipped, totalSize: items.reduce((sum, i) => sum + i.size, 0) };
  state.browse.plans.set(planId, { view, kind: detail.kind });
  return view;
}

/** The core's rule: instances not in the stored order first (A-Z), then the stored order. Damaged ones are a separate list, so they stay last. */
function applyOrder(state: MockState): InstanceListing {
  const rank = (id: string) => state.order.indexOf(id);
  state.listing.instances = [...state.listing.instances].sort((a, b) => {
    const [x, y] = [rank(a.id), rank(b.id)];
    if (x < 0 && y < 0) return a.name.toLowerCase().localeCompare(b.name.toLowerCase()) || a.id.localeCompare(b.id);
    if (x < 0) return -1;
    if (y < 0) return 1;
    return x - y;
  });
  state.order = state.listing.instances.map((i) => i.id);
  return state.listing;
}

/** The instance a server was just made from becomes that server's instance, as `link_made_server` does: its files stay, and
 *  its mods follow the server's pack from now on, editable from its Mods tab. */
function linkMade(state: MockState, id: string, invite: string, tenantId: string, stack: string, name: string) {
  state.listing.instances = state.listing.instances.map((i) =>
    i.id === id
      ? {
          ...i,
          source: { kind: 'perland', invite, engine: 'https://api.example.com/' },
          updatePolicy: 'auto',
          // As the core: the player made this server, so it is trusted and its modpack installs without asking.
          serverTrust: { server: 'address:play.example.com:25570', at: Math.floor(Date.now() / 1000) },
          server: {
            address: { host: 'play.example.com', port: 25570 },
            name,
            accent: null,
            whitelisted: false,
            lastStatus: 'online',
            lastSeen: null,
            gone: false,
            join: null,
            manage: { tenantId, stack },
          },
        }
      : i,
  );
  linkServerPack(state.serverPack, id, tenantId, stack);
}

async function handle(state: MockState, cmd: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const find = (id: unknown) => state.listing.instances.find((i) => i.id === id);
  switch (cmd) {
    case 'app_info':
      return state.appInfo;
    case 'settings_get':
      return state.settings;
    case 'settings_set':
      state.settings = args.settings as Settings;
      return state.settings;
    case 'whats_new_seen':
      return state.whatsNewSeen;
    case 'whats_new_mark':
      state.whatsNewSeen = state.appInfo.version;
      return null;
    case 'telemetry_report':
      return null;
    case 'update_status':
      return state.update;
    case 'update_check':
      if (state.update.state === 'off' || state.update.state === 'ready') return state.update;
      state.update = { state: 'up_to_date' };
      event({ type: 'update', state: state.update });
      return state.update;
    case 'update_restart':
      if (state.runs.size > 0) fail('game', 'launcher_update_busy', 'Wait for games and installs to finish before restarting to update');
      return null;
    case 'instances_list':
      return applyOrder(state);
    case 'instance_reorder': {
      state.order = args.ids as string[];
      return applyOrder(state);
    }
    case 'instance_create': {
      const request = args.request as NewInstance;
      let id = slug(request.name);
      for (let n = 2; find(id); n++) id = `${slug(request.name)}-${n}`;
      const created: Instance = {
        id,
        name: request.name.trim(),
        source: { kind: 'none' },
        game: { minecraft: request.minecraft, loader: request.loader },
        updatePolicy: 'ask',
        optionalChoices: {},
        java: { path: null, memoryMb: state.settings.defaultMemoryMb, args: '' },
        window: { mode: 'default' },
        server: null,
        artSeed: null,
        art: 'auto',
        icon: null,
        bannerFocus: null,
        bannerZoom: null,
        bannerEdges: null,
        bannerAspect: null,
      };
      state.listing.instances = [created, ...state.listing.instances];
      return created;
    }
    case 'instance_update': {
      const sent = args.instance as Instance;
      // Like the core: the pictures change only through their own commands.
      const stored = find(sent.id);
      const updated: Instance = stored
        ? {
            ...sent,
            art: stored.art,
            artSeed: stored.artSeed,
            icon: stored.icon,
            bannerFocus: stored.bannerFocus,
            bannerZoom: stored.bannerZoom,
            bannerEdges: stored.bannerEdges,
            bannerAspect: stored.bannerAspect,
          }
        : sent;
      // Like the core: memory comes from the slider, never from the Java arguments.
      if (updated.java.args.split(/\s+/).some((token) => token.startsWith('-Xmx'))) fail('java', 'jvm_args_memory', 'Memory is set with the slider, not in the Java arguments');
      state.listing.instances = state.listing.instances.map((i) => (i.id === updated.id ? updated : i));
      return updated;
    }
    case 'instance_rename': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'Stop the game before changing this instance', { id: target.id });
      const name = String(args.name).trim();
      const base = slug(name);
      let id = target.id;
      if (!sameFamily(id, base)) {
        const taken = new Set([...state.listing.instances.map((i) => i.id), ...state.listing.damaged.map((d) => d.id)]);
        id = base;
        for (let n = 2; taken.has(id); n++) id = `${base}-${n}`;
      }
      // Like the core: a moved instance keeps its generated look by pinning the old id as its seed.
      const renamed: Instance = { ...target, id, name, artSeed: id === target.id ? target.artSeed : (target.artSeed ?? target.id) };
      if (id !== target.id) moveId(state, target.id, id);
      state.listing.instances = state.listing.instances.map((i) => (i.id === target.id ? renamed : i));
      return renamed;
    }
    case 'instance_delete': {
      const id = String(args.id);
      state.listing.instances = state.listing.instances.filter((i) => i.id !== id);
      state.listing.damaged = state.listing.damaged.filter((d) => d.id !== id);
      // Like the core, which removes the whole folder: its pictures, files and records go with it.
      for (const map of idMaps(state)) map.delete(id);
      for (const key of [...state.content.keys()]) if (key.startsWith(`${id}:`)) state.content.delete(key);
      return null;
    }
    case 'import_inspect':
      return {
        path: args.path as string,
        name: 'Skyblock Adventures',
        minecraft: '1.20.1',
        loader: { kind: 'fabric', version: '0.19.4' },
        sizeBytes: IMPORT_SIZE,
        memoryMb: 6144,
        memoryWantedMb: null,
        javaArgs: '-XX:+UseG1GC',
        playtimeSeconds: 45_000,
      } satisfies ImportPreview;
    case 'import_instance': {
      if (state.importRun) fail('disk', 'import_busy', 'Another import is still running.');
      const request = args.request as ImportRequest;
      if (!request.name.trim()) fail('disk', 'name_invalid', 'Instance names must be 1–64 characters', { max: 64 });
      const run = { cancelled: false };
      state.importRun = run;
      try {
        // About two seconds of copying, like a big instance on a fast disk.
        const steps = 20;
        for (let i = 0; i <= steps; i++) {
          if (run.cancelled) fail('disk', 'import_cancelled', 'The import was cancelled.');
          const done = Math.round((IMPORT_SIZE * i) / steps);
          event({ type: 'progress', instance: null, task: { key: 'import_instance', params: {} }, done, total: IMPORT_SIZE, bytes: done });
          if (i < steps) await wait(100);
        }
        if (run.cancelled) fail('disk', 'import_cancelled', 'The import was cancelled.');
        return await handle(state, 'instance_create', { request: { name: request.name, minecraft: request.minecraft, loader: request.loader } });
      } finally {
        state.importRun = null;
      }
    }
    case 'import_cancel':
      if (state.importRun) state.importRun.cancelled = true;
      return null;
    case 'medals_view':
      return mockMedalsView({
        playtime: state.listing.instances.map((i) => state.playtime.get(i.id) ?? 0),
        instances: state.listing.instances.length,
        stats: mockPerlandStats(state.perland, state.listing),
        signedIn: Boolean(state.perland.account) && state.perland.scenario !== 'off',
      });
    case 'playtime_list':
      return state.listing.instances.map(
        (i): PlaytimeEntry => ({
          id: i.id,
          seconds: state.playtime.get(i.id) ?? 0,
          // Seeded time counts as ended a while ago (2026-10-14); a mock game stamps its real end.
          lastPlayed: state.lastPlayed.get(i.id) ?? (state.playtime.has(i.id) ? 1_791_878_400 : 0),
        }),
      );
    case 'catalog_minecraft':
      return mcVersionsFx;
    case 'catalog_loaders': {
      const kind = String(args.kind);
      if (kind === 'forge') {
        return [
          { version: '47.4.22', stable: true },
          { version: '47.4.20', stable: true },
        ];
      }
      if (kind === 'neoforge') return [{ version: '21.1.209', stable: true }];
      return loaderVersionsFx;
    }
    case 'accounts_list':
      return state.accounts;
    case 'account_add_offline': {
      if (!state.appInfo.offlineAllowed) fail('auth', 'offline_locked', 'Offline accounts are locked');
      const name = String(args.name);
      if (!/^\w{3,16}$/.test(name)) fail('auth', 'offline_name_invalid', 'bad name');
      const uuid = `mock-${name.toLowerCase()}`;
      state.accounts.accounts = [...state.accounts.accounts.filter((a) => a.uuid !== uuid), { provider: 'offline', username: name, uuid }];
      state.accounts.active = uuid;
      return state.accounts;
    }
    case 'account_rename_offline': {
      const name = String(args.name);
      if (!/^\w{3,16}$/.test(name)) fail('auth', 'offline_name_invalid', 'bad name');
      if (state.accounts.accounts.some((a) => a.uuid !== args.uuid && a.username.toLowerCase() === name.toLowerCase()))
        fail('auth', 'offline_name_taken', 'name taken');
      const account = state.accounts.accounts.find((a) => a.uuid === args.uuid && a.provider === 'offline');
      if (!account) fail('auth', 'no_account', 'no offline account');
      state.accounts.accounts = state.accounts.accounts.map((a) => (a.uuid === args.uuid ? { ...a, username: name } : a));
      return state.accounts;
    }
    case 'account_set_active':
      state.accounts.active = String(args.uuid);
      return state.accounts;
    case 'account_remove': {
      state.accounts.accounts = state.accounts.accounts.filter((a) => a.uuid !== args.uuid);
      if (state.accounts.active === args.uuid) state.accounts.active = state.accounts.accounts[0]?.uuid ?? null;
      return state.accounts;
    }
    case 'account_sign_in_microsoft':
      return signInMicrosoft(state);
    case 'account_sign_in_cancel':
      state.microsoft.cancel?.();
      return null;
    case 'account_face': {
      const account = state.accounts.accounts.find((a) => a.uuid === String(args.uuid));
      return account?.provider === 'microsoft' ? MOCK_SKIN_FACE : null;
    }
    case 'account_ready': {
      const active = state.accounts.accounts.find((a) => a.uuid === state.accounts.active);
      return {
        // As the core: a Microsoft account, or an offline one in a dev build.
        ready: active?.provider === 'microsoft' || (active?.provider === 'offline' && state.appInfo.offlineAllowed),
      };
    }
    case 'play': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (!state.accounts.active) fail('auth', 'no_account', 'Add an account before playing');
      if (state.runs.has(target.id)) fail('game', 'already_running', 'already running');
      // As the core: nothing from a server the player hasn't trusted installs.
      if (instanceTrustPrompt(target)) {
        fail('pack', 'server_trust_needed', 'Confirm you trust this server before its modpack installs', args.join ? { id: target.id, join: 'true' } : { id: target.id });
      }
      if (state.servers?.scenario === 'pending' && target.id === MOCK_SERVER_ID) {
        void scriptServerWait(state, target);
        return null;
      }
      void scriptRun(state, target);
      return null;
    }
    case 'continue_target':
      return state.continueTargets.get(String(args.id)) ?? null;
    case 'play_repair':
    case 'play_continue': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (!state.accounts.active) fail('auth', 'no_account', 'Add an account before playing');
      if (state.runs.has(target.id)) fail('game', 'already_running', 'already running');
      void scriptRun(state, target);
      return null;
    }
    case 'play_answer': {
      const run = state.runs.get(String(args.id));
      if (run?.state === 'asking' && run.answer) {
        run.answer(Boolean(args.update));
        run.answer = null;
      }
      return null;
    }
    case 'pack_update': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (!state.packs.has(target.id)) fail('pack', 'no_pack', "This instance doesn't come from a pack");
      if (state.runs.has(target.id)) fail('game', 'already_running', 'already running');
      void scriptRun(state, target, true);
      return null;
    }
    case 'restore_point':
      return state.restorePoints.get(String(args.id)) ?? null;
    case 'restore_go_back': {
      // `?slowRemove`: putting a big pack back takes a while, so the dialog's busy state shows.
      if (typeof location !== 'undefined' && location.search.includes('slowRemove')) await new Promise((r) => setTimeout(r, 3000));
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'in use', { id: target.id });
      const point = state.restorePoints.get(target.id) ?? fail('disk', 'restore_point_gone', 'There is nothing to go back to.');
      const pack = state.packs.get(target.id);
      const update = point.changes.find((c) => c.kind === 'packUpdate');
      // Like the core: a hold stays; an instance that checks for updates is held when going back undoes a pack
      // update, at the version it went back to.
      const checks = (pack ? pack.installed !== null : target.source.kind === 'perland') && target.updatePolicy !== 'pinned';
      const version = update?.from ?? pack?.installed ?? target.updateHold?.version ?? null;
      if (pack && update) {
        pack.installed = update.from;
        pack.update = { fromVersion: update.from, toVersion: update.to, added: [], updated: [], removed: [], kept: [], files: [], held: false };
      }
      const updated: Instance = { ...target };
      if (target.updateHold) updated.updateHold = target.updateHold;
      else if (checks && update && version && point.kind === 'beforeChange') updated.updateHold = { since: nowSecs(), version };
      else delete updated.updateHold;
      state.listing.instances = state.listing.instances.map((i) => (i.id === target.id ? updated : i));
      const next: RestorePoint = { kind: 'beforeGoingBack', createdAt: nowSecs(), changes: [], sizeBytes: point.sizeBytes, server: point.server };
      state.restorePoints.set(target.id, next);
      return next;
    }
    case 'pack_update_again': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      const pack = state.packs.get(target.id);
      if (!pack && target.source.kind !== 'perland') fail('pack', 'no_pack', "This instance doesn't come from a pack");
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'in use', { id: target.id });
      const { updateHold, ...rest } = target;
      state.listing.instances = state.listing.instances.map((i) => (i.id === target.id ? rest : i));
      if (pack) void scriptRun(state, rest, true);
      else void scriptServerUpdate(state, rest, updateHold?.version ?? '1.0.3');
      return null;
    }
    case 'pack_status': {
      const pack = state.packs.get(String(args.id)) ?? fail('pack', 'no_pack', "This instance doesn't come from a pack");
      return { installedVersion: pack.installed, update: pack.installed ? pack.update : null, checkError: null, holdLifted: false } satisfies PackStatus;
    }
    case 'pack_contents':
      return (state.packs.get(String(args.id)) ?? fail('pack', 'no_pack', 'no pack')).contents;
    case 'pack_set_optional': {
      const id = String(args.id);
      const pack = state.packs.get(id) ?? fail('pack', 'no_pack', 'no pack');
      const target = find(id) ?? fail('disk', 'instance_not_found', 'gone');
      const mod = pack.contents.managed.find((m) => m.path === args.path && m.optional);
      if (!mod?.optional) fail('disk', 'mod_not_found', 'not optional', { file: String(args.path) });
      mod.optional.enabled = Boolean(args.enabled);
      const updated: Instance = { ...target, optionalChoices: { ...target.optionalChoices, [String(args.path)]: Boolean(args.enabled) } };
      state.listing.instances = state.listing.instances.map((i) => (i.id === id ? updated : i));
      return updated;
    }
    case 'manual_import': {
      const pack = state.packs.get(String(args.id));
      if (!pack || pack.manual.length === 0) return { found: 0, total: 0, remaining: [] } satisfies ManualProgress;
      pack.found = Math.min(pack.found + 1, pack.manual.length);
      return { found: pack.found, total: pack.manual.length, remaining: pack.manual.slice(pack.found) } satisfies ManualProgress;
    }
    case 'instance_art': {
      // Icon and background apart, like the core; a round-1 upload with no icon chosen fills both.
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      const pack = state.packs.get(target.id)?.art;
      const iconMode = iconModeOf(target);
      const icon =
        iconMode === 'generated'
          ? null
          : iconMode === 'custom'
            ? ((target.icon === null ? state.custom : state.customIcon).get(target.id) ?? null)
            : (pack?.icon ?? null);
      const banner =
        target.art === 'generated' ? null : target.art === 'custom' ? (state.custom.get(target.id) ?? null) : (pack?.banner ?? null);
      return { icon, banner, packBanner: Boolean(pack?.banner), packIcon: Boolean(pack?.icon) } satisfies InstanceArtData;
    }
    case 'instance_art_set': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'Stop the game before changing this instance', { id: target.id });
      const choice = args.choice as ArtChoice;
      const invalid = () => fail('disk', 'art_file_invalid', "That file can't be used as an instance image");
      if (choice.kind === 'generated' && (choice.seed.length === 0 || choice.seed.length > 64)) invalid();
      if (choice.kind === 'pack' && target.source.kind === 'none') fail('pack', 'no_pack', "This instance doesn't come from a pack");
      const shot = choice.kind === 'screenshot' && state.screenshots.get(target.id)?.includes(choice.name) ? screenshotPicture(choice.name) : null;
      const upload = choice.kind === 'upload' ? (uploadUrl(choice.path) ?? invalid()) : choice.kind === 'screenshot' ? (shot ?? invalid()) : null;
      // A never-chosen icon is pinned first, so the icon never changes with the background.
      const icon = iconModeOf(target);
      if (target.icon === null && icon === 'custom') {
        const legacy = state.custom.get(target.id);
        if (legacy) state.customIcon.set(target.id, legacy);
      }
      let updated: Instance;
      if (choice.kind === 'generated') {
        state.custom.delete(target.id);
        updated = { ...target, art: 'generated', artSeed: choice.seed, icon, bannerFocus: null, bannerZoom: null, bannerEdges: null, bannerAspect: null };
      } else if (choice.kind === 'pack') {
        state.custom.delete(target.id);
        updated = { ...target, art: 'auto', icon, bannerFocus: null, bannerZoom: null, bannerEdges: null, bannerAspect: null };
      } else {
        state.custom.set(target.id, upload ?? invalid());
        updated = { ...target, art: 'custom', icon, bannerFocus: null, bannerZoom: null, bannerEdges: null, bannerAspect: null };
      }
      state.listing.instances = state.listing.instances.map((i) => (i.id === updated.id ? updated : i));
      return updated;
    }
    case 'instance_screenshots': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      return state.screenshots.get(target.id) ?? [];
    }
    case 'instance_screenshot': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      const name = String(args.name);
      return state.screenshots.get(target.id)?.includes(name) ? screenshotPicture(name) : null;
    }
    case 'instance_icon_set': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'Stop the game before changing this instance', { id: target.id });
      const choice = args.choice as IconChoice;
      let updated: Instance;
      if (choice.kind === 'upload') {
        const url = uploadUrl(choice.path) ?? fail('disk', 'art_file_invalid', "That file can't be used as an instance image");
        state.customIcon.set(target.id, url);
        updated = { ...target, icon: 'custom' };
      } else {
        if (choice.kind === 'pack' && target.source.kind === 'none') fail('pack', 'no_pack', "This instance doesn't come from a pack");
        state.customIcon.delete(target.id);
        updated = { ...target, icon: choice.kind === 'pack' ? 'auto' : 'generated' };
      }
      state.listing.instances = state.listing.instances.map((i) => (i.id === updated.id ? updated : i));
      return updated;
    }
    case 'instance_banner_view_set': {
      const target = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (state.runs.has(target.id)) fail('game', 'instance_busy', 'Stop the game before changing this instance', { id: target.id });
      const view = args.view as BannerView;
      const focus = view.focus ?? null;
      if (focus && [focus.x, focus.y].some((n) => !Number.isInteger(n) || n < 0 || n > 100)) {
        fail('disk', 'banner_focus_invalid', 'That position is outside the picture');
      }
      const zoom = view.zoom ?? null;
      if (zoom !== null && (!Number.isInteger(zoom) || zoom < 25 || zoom > 500)) fail('disk', 'banner_zoom_invalid', 'That zoom is out of range');
      const aspect = view.aspect ?? null;
      if (aspect !== null && (!Number.isInteger(aspect) || aspect < 500 || aspect > 5000)) fail('disk', 'banner_aspect_invalid', 'That background shape is out of range');
      const updated: Instance = { ...target, bannerFocus: focus, bannerZoom: zoom, bannerEdges: view.edges ?? null, bannerAspect: aspect };
      state.listing.instances = state.listing.instances.map((i) => (i.id === updated.id ? updated : i));
      return updated;
    }
    case 'pack_add': {
      const request = args.request as PackAddRequest;
      if (request.kind === 'link' && !/^(https:\/\/|modrinth:)/.test(request.url.trim())) {
        fail('pack', 'pack_link_invalid', "That doesn't look like a pack link");
      }
      // `modrinth:<project>@<version>` links name the catalog's project.
      const modrinth = request.kind === 'link' ? /^modrinth:([^@\s]+)/.exec(request.url.trim()) : null;
      const catalogName = modrinth ? findProject(modrinth[1]!)?.detail.title : undefined;
      const name =
        request.kind === 'file' ? (request.path.split(/[\\/]/).pop() ?? 'Pack').replace(/\.mrpack$/i, '') : (catalogName ?? 'Asalith');
      let id = slug(name);
      for (let n = 2; find(id); n++) id = `${slug(name)}-${n}`;
      const created: Instance = {
        id,
        name,
        source:
          request.kind === 'file'
            ? { kind: 'mrpack', name: `${name}.mrpack`, sha1: '0'.repeat(40) }
            : { kind: 'packwiz', url: request.url.trim() },
        game: { minecraft: '1.20.1', loader: { kind: 'forge', version: '47.4.22' } },
        updatePolicy: 'ask',
        optionalChoices: {},
        java: { path: null, memoryMb: state.settings.defaultMemoryMb, args: '' },
        window: { mode: 'default' },
        server: null,
        artSeed: null,
        art: 'auto',
        icon: null,
        bannerFocus: null,
        bannerZoom: null,
        bannerEdges: null,
        bannerAspect: null,
      };
      state.listing.instances = [created, ...state.listing.instances];
      state.packs.set(id, { installed: null, update: null, contents: { managed: [], additions: [] }, art: SKY_ART, manual: [], found: 0 });
      return created;
    }
    case 'browse_search': {
      const request = args.request as SearchRequest;
      if (request.query === 'offline') fail('network', 'host_unreachable', "Couldn't reach api.modrinth.com", { host: 'api.modrinth.com' });
      if (request.query === 'busy') fail('network', 'browse_rate_limited', 'Too many searches', { seconds: '3' });
      const scoped = request.instance ? find(request.instance) : undefined;
      const matches = CATALOG.filter(
        (p) =>
          p.detail.kind === request.kind &&
          p.detail.title.toLowerCase().includes(request.query.trim().toLowerCase()) &&
          request.categories.every((c) => p.detail.categories.includes(c)) &&
          (!scoped || p.versions.some((v) => fitsVersion(v, p.detail.kind, scoped))),
      );
      const hits: SearchHit[] = matches.slice(request.offset, request.offset + 20).map((p) => ({
        projectId: p.detail.projectId,
        slug: p.detail.slug,
        title: p.detail.title,
        author: p.detail.author ?? '',
        summary: p.detail.summary,
        iconUrl: p.detail.iconUrl,
        downloads: p.detail.downloads,
        follows: p.detail.follows,
        categories: p.detail.categories,
        kind: p.detail.kind,
      }));
      return { hits, total: matches.length, offset: request.offset } satisfies SearchPage;
    }
    case 'browse_categories':
      return args.kind === 'mod' ? ['library', 'optimization', 'technology'] : ['adventure'];
    case 'browse_project': {
      const project = findProject(args.id as string);
      if (!project) fail('pack', 'content_not_found', "That project wasn't found");
      return galleryMany ? { ...project.detail, gallery: MOCK_GALLERY } : project.detail;
    }
    case 'browse_versions':
      return findProject(args.project as string)?.versions ?? [];
    case 'browse_image':
      return galleryPicture(args.url as string) ?? MOCK_ICON;
    case 'browse_installed':
      return [...(state.browse.installed.get(args.id as string) ?? [])].sort();
    case 'browse_plan':
      return planFor(state, args.request as BrowsePlanRequest);
    case 'browse_install': {
      const stored = state.browse.plans.get(args.planId as string);
      if (!stored) fail('pack', 'content_plan_expired', 'That took too long');
      state.browse.plans.delete(args.planId as string);
      const { view } = stored;
      let instance: Instance;
      if (view.target.kind === 'instance') {
        instance = find(view.target.id) ?? fail('disk', 'instance_not_found', 'gone');
      } else {
        instance = (await handle(state, 'instance_create', {
          request: {
            name: view.target.name,
            minecraft: view.target.minecraft,
            loader: view.target.loader ? { kind: view.target.loader, version: '0.16.14' } : null,
          },
        })) as Instance;
      }
      const have = state.browse.installed.get(instance.id) ?? new Set<string>();
      view.items.forEach((item) => have.add(item.projectId));
      for (const item of view.items) {
        if (item.kind !== 'resource_pack' && item.kind !== 'shader') continue;
        const key = contentKey(instance.id, item.kind);
        const files = state.content.get(key) ?? [];
        if (!files.some((f) => f.fileName === item.fileName)) {
          state.content.set(key, [...files, { fileName: item.fileName, size: item.size, folder: false, managed: false }]);
        }
      }
      state.browse.installed.set(instance.id, have);
      const task = { key: 'install_content', params: { name: view.items[0]!.title } };
      event({ type: 'progress', instance: instance.id, task, done: view.items.length, total: view.items.length, bytes: view.totalSize });
      return { instance, added: view.items.map((i) => i.fileName) } satisfies InstallResult;
    }
    case 'open_link':
      state.browse.opened.push(args.url as string);
      return null;
    case 'perland_open_account':
      if (!state.appInfo.panel) fail('pack', 'link_refused', "That link can't be opened");
      state.browse.opened.push('https://panel.example.com/account');
      return null;
    case 'perland_manage':
      if (!state.appInfo.panel) fail('pack', 'link_refused', "That link can't be opened");
      state.browse.opened.push(`https://panel.example.com/stacks/${encodeURIComponent(args.stack as string)}`);
      return null;
    case 'deep_link_take': {
      const link = state.pendingLink;
      state.pendingLink = null;
      const invite = link ? inviteCanonical(link) : null;
      const taken: DeepLink | null = invite ? { kind: 'join', invite } : link ? { kind: 'pack', url: link } : null;
      return taken;
    }
    case 'stop': {
      const id = String(args.id);
      const run = state.runs.get(id);
      if (!run) return null;
      if (['checking', 'asking', 'queued', 'preparing', 'waking'].includes(run.state)) {
        run.cancelled = true;
        run.answer?.(false);
        state.runs.delete(id);
        event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ cancelled: true }), update: null });
      } else if (run.state === 'syncing') {
        // Like the real sync: it stops at its next safe point, then the run ends cancelled.
        run.cancelled = true;
        setState(state, id, 'stopping');
        setTimeout(() => {
          if (state.runs.get(id) !== run) return;
          state.runs.delete(id);
          event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ cancelled: true, updateOnly: run.updateOnly }), update: null });
        }, 300);
      } else if (run.state === 'running') {
        setState(state, id, 'stopping');
        setTimeout(() => {
          if (state.runs.get(id) !== run) return;
          state.runs.delete(id);
          addPlaytime(state, id, run);
          event({ type: 'run_state', instance: id, state: 'idle', exit: exitOf({ killed: true }), update: null });
        }, 400);
      }
      return null;
    }
    case 'run_states':
      return [...state.runs].map(([instance, run]) => ({
        instance,
        state: run.state,
        update: run.state === 'asking' ? (state.packs.get(instance)?.update ?? null) : null,
      }));
    case 'log_tail':
      return [];
    case 'mods_list':
      return state.mods.get(String(args.id)) ?? [];
    case 'mod_icon':
      return mockModIcon(String(args.file));
    case 'mod_set_enabled': {
      const file = String(args.file);
      const base = file.replace(/\.disabled$/, '');
      return editMods(state, String(args.id), (list) =>
        list.map((m) => (m.fileName === file ? { ...m, fileName: args.enabled ? base : `${base}.disabled`, enabled: Boolean(args.enabled) } : m)),
      );
    }
    case 'mods_add':
      return mockModsAdd(state, find(args.id) ?? fail('disk', 'instance_not_found', 'gone', { id: String(args.id) }), args.paths as string[]);
    case 'mod_remove':
      // `?slowRemove`: removing takes a while, as it can on a slow disk, so the dialog's busy state shows.
      if (typeof location !== 'undefined' && location.search.includes('slowRemove')) await new Promise((r) => setTimeout(r, 3000));
      return editMods(state, String(args.id), (list) => list.filter((m) => m.fileName !== args.file));
    case 'drop_inspect':
      return (args.paths as string[]).map((path) => ({ path, name: baseName(path), kind: mockDropKind(path) }));
    case 'drop_add':
      return mockDropAdd(state, find(args.id) ?? fail('disk', 'instance_not_found', 'gone', { id: String(args.id) }), args.paths as string[]);
    case 'content_list':
      return clone(state.content.get(contentKey(String(args.id), args.kind as ContentKind)) ?? []);
    case 'shader_support':
      return shaderSupportOf(state, find(args.id) ?? fail('disk', 'instance_not_found', 'No such instance'));
    case 'content_remove': {
      const key = contentKey(String(args.id), args.kind as ContentKind);
      const files = state.content.get(key) ?? [];
      const file = files.find((f) => f.fileName === args.file);
      if (file?.managed) fail('disk', 'mod_managed', 'That file comes with the pack', { file: file.fileName });
      if (file?.folder) fail('disk', 'mod_name_invalid', "That isn't a pack file name");
      const left = files.filter((f) => f.fileName !== args.file);
      state.content.set(key, left);
      return clone(left);
    }
    case 'friends_check': {
      const name = (find(args.id) ?? fail('disk', 'instance_not_found', 'gone')).name;
      const heavy = state.options.friends === 'heavy';
      return {
        name,
        mods: heavy ? 214 : 14,
        serverMods: heavy ? 210 : 12,
        requiredMb: heavy ? 7680 : 2560,
        limitMb: 6144,
        notOnModrinth: state.options.friends === 'missing' ? ['create-tweaks-1.2.jar', 'my-own-mod.jar'] : [],
        settings: 52,
      } satisfies FriendsCheck;
    }
    case 'friends_create': {
      // As the app: vanilla on the instance's version, a Modrinth modpack by its version id, else the server pack.
      const instance = find(args.id) ?? fail('disk', 'instance_not_found', 'gone');
      if (instance.source.kind === 'perland' || instance.server !== null) {
        fail('network', 'invalid_free_server', "This instance belongs to a server, so it can't become another one.");
      }
      const vanilla = instance.game.loader === null;
      // An older Engine doesn't check the version: it would run the newest release, not the instance's.
      if (vanilla && state.free.limits.settings === null) {
        fail('network', 'invalid_free_server', "This Perland server can't make a server on your instance's version yet.");
      }
      const modrinth = !vanilla && instance.source.kind === 'modrinth' ? instance.source.versionId : null;
      if (!vanilla && modrinth === null && state.options.friends === 'missing') {
        fail('pack', 'free_server_mods_not_on_modrinth', 'Free servers only run mods from Modrinth');
      }
      // The player's own server: trusted, as the core joins it.
      const join = (invite: string) => handleServer(state.servers, state.listing, 'join_add', { link: invite, autoUpdate: true }, []) as Instance;
      const card = (await handleFree(
        state.free,
        state.perland.account,
        state.listing,
        'free_server_create',
        {
          name: args.name,
          kind: modrinth === null ? 'vanilla' : 'modrinth',
          version: vanilla ? instance.game.minecraft : null,
          modrinthVersionId: modrinth,
          settings: args.settings ?? null,
          language: args.language,
        },
        join,
      )) as FreeServerCard;
      // As the app: the instance the server was made from becomes the server's instance, so Play now plays it.
      if (card.invite) {
        linkMade(state, instance.id, card.invite, card.manage?.tenantId ?? 'player-free', card.manage?.stack ?? card.name, card.name);
        return { ...card, instance: instance.id, joinable: true } satisfies FreeServerCard;
      }
      return card;
    }
    case 'share_preview': {
      if (state.options.share === 'error') fail('network', 'host_unreachable', "Couldn't reach api.modrinth.com", { host: 'api.modrinth.com' });
      const name = (find(args.id) ?? fail('disk', 'instance_not_found', 'gone')).name;
      const embedded = state.options.share === 'all' ? 0 : 2;
      return {
        name,
        fileName: `${name.replace(/[<>:"/\\|?*]/g, '-')}.mrpack`,
        counts: [
          { category: 'mods', files: 14, linked: 14 - embedded, embeddedBytes: embedded * 1_350_000 },
          { category: 'settings', files: 52, linked: 0, embeddedBytes: 420_000 },
          { category: 'resourcePacks', files: 2, linked: 1, embeddedBytes: 6_800_000 },
          { category: 'shaderPacks', files: 1, linked: 1, embeddedBytes: 0 },
          { category: 'worlds', files: 2, linked: 0, embeddedBytes: 340_000_000 },
        ],
      };
    }
    case 'share_export':
      if (state.runs.has(String(args.id))) fail('game', 'instance_busy', 'Stop the game before changing this instance', { id: args.id });
      return (args as { path: string }).path;
    case 'share_reveal':
    case 'diagnostics_reveal':
    case 'open_folder':
    case 'quit':
      return null;
    case 'java_overview': {
      const required = mockRequiredJava(args.minecraft as string);
      return {
        required,
        installs: MOCK_JAVAS.map((j) => ({ ...j, fit: javaFit(required, j.major), recommended: j.vendor === 'Eclipse Temurin' })).sort(
          (a, b) =>
            Number(a.fit !== 'matches') - Number(b.fit !== 'matches') ||
            Number(!a.recommended) - Number(!b.recommended) ||
            b.major - a.major,
        ),
      };
    }
    case 'java_test': {
      const path = args.path as string;
      const major = /21/.test(path) ? 21 : /(^|\D)8(\D|$)|1\.8/.test(path) ? 8 : 17;
      const minecraft = args.minecraft as string | null;
      return {
        path,
        major,
        version: major === 8 ? '1.8.0_421' : `${major}.0.4`,
        vendor: null,
        fit: minecraft ? javaFit(mockRequiredJava(minecraft), major) : null,
        recommended: false,
      };
    }
    case 'plugin:dialog|open': {
      // Mirrors the real dialog: an array when `multiple` is set, otherwise one path.
      const options = args.options as { multiple?: boolean; directory?: boolean; filters?: { extensions?: string[] }[] } | undefined;
      if (options?.directory) return MOCK_IMPORT_PATH;
      if (options?.filters?.[0]?.extensions?.includes('mrpack')) return 'C:/Users/player/Downloads/Sky Islands 1.0.4.mrpack';
      if (options?.filters?.[0]?.extensions?.includes('png')) return 'C:/Users/player/Pictures/castle.png';
      const path = 'C:/Users/player/Downloads/lithium-fabric-0.11.2.jar';
      return options?.multiple ? [path] : path;
    }
    case 'diagnostics_export':
      return (args as { path: string }).path;
    case 'plugin:dialog|save':
      if (state.options.savePath !== undefined) return state.options.savePath;
      return (args.options as { defaultPath?: string } | undefined)?.defaultPath ?? 'C:/Users/player/Downloads/perland-diagnostics.zip';
    case 'plugin:path|resolve_directory':
      return 'C:/Users/player/Downloads';
    case 'plugin:path|join':
      return ((args.paths as string[]) ?? []).join('/');
    case 'plugin:window|is_maximized':
      return false;
    default: {
      const packServed = await handleServerPack(state.serverPack, (id) => findProject(id)?.detail.title ?? null, cmd, args);
      if (packServed !== NOT_SERVER_PACK) return packServed;
      const skinsServed = handleSkins(state.skins, state.accounts, cmd, args);
      if (skinsServed !== NOT_SKINS) return skinsServed;
      const extra = [...state.perland.servers, ...(state.free.server ? [state.free.server] : [])];
      const join = (invite: string) => handleServer(state.servers, state.listing, 'join_add', { link: invite, autoUpdate: true }, extra) as Instance;
      const freeServed = await handleFree(state.free, state.perland.account, state.listing, cmd, args, join, (card) =>
        freeManageRef(state.manage, card),
      );
      if (freeServed !== NOT_FREE) return freeServed;
      const perlandServed = await handlePerland(
        state.perland,
        state.listing,
        cmd,
        args,
        event,
        (c) => repeatsFreeServer(state.free, c),
        () => managedForYourServers(state.manage, state.perland.account, state.free.server),
      );
      if (perlandServed !== NOT_PERLAND) {
        // The account has a verified email now, so the Engine lets it make a free server.
        if (cmd === 'perland_account_email_verify' && state.free.scenario === 'emailRequired') state.free.scenario = 'none';
        return perlandServed;
      }
      const teamsServed = await handleTeams(state.teams, state.manage, state.perland.account, find, cmd, args);
      if (teamsServed !== NOT_TEAMS) {
        if (cmd === 'team_create_from_instance') {
          // As the app: the team server's invite is turned on and the instance it was made from becomes its instance.
          const made = teamsServed as TeamServerCreated;
          const id = (args.request as { id: string }).id;
          const invite = `https://play.example.com/${made.stack.replace(/[^A-Za-z0-9]/g, '').padEnd(43, 'T').slice(0, 43)}`;
          linkMade(state, id, invite, made.tenantId, made.stack, made.stack);
          return { ...made, invite, instanceId: id } satisfies TeamServerCreated;
        }
        return teamsServed;
      }
      const manageServed = handleManage(state.manage, state.perland.account, state.free.server, cmd, args);
      if (manageServed !== NOT_MANAGE) return manageServed;
      const served = handleServer(state.servers, state.listing, cmd, args, extra);
      if (served !== NOT_MINE) return served;
      if (cmd.startsWith('plugin:')) return null;
      return fail('game', 'internal', `mock has no command ${cmd}`);
    }
  }
}

/** Every backend created so far, so tests can stop their scripted runs at teardown. */
const backends = new Set<MockState>();

/** Stop every scripted run. A run left going outlives its test and emits after the IPC mocks are gone. */
export function stopMockRuns() {
  for (const state of backends) {
    for (const run of state.runs.values()) {
      run.cancelled = true;
      run.answer?.(false);
    }
    state.runs.clear();
    if (state.importRun) state.importRun.cancelled = true;
    closeConsole(state.manage);
  }
  backends.clear();
}

export function createMockBackend(options: MockOptions = {}) {
  galleryMany = options.gallery === 'many';
  const state = seed(options);
  backends.add(state);
  return {
    state,
    // Real IPC hands back fresh objects; a shared reference would make TanStack Query see "no change".
    handle: async (cmd: string, args?: unknown) => clone(await handle(state, cmd, (args ?? {}) as Record<string, unknown>)),
  };
}

export function installMock(options: MockOptions = {}) {
  const backend = createMockBackend(options);
  mockWindows('main');
  mockIPC((cmd, args) => backend.handle(cmd, args), { shouldMockEvents: true });
  // A browser never hands files to Tauri's drag-and-drop, so dev:mock drives the window's drop target from the
  // console (or a screenshot script) with the events Tauri sends: `__mockDrag('enter', ['C:/d/sodium.jar'])`, then
  // 'over' (with a point, in physical pixels), 'drop' or 'leave'. Only installMock sets it: never a real build.
  (window as unknown as { __mockDrag: MockDrag }).__mockDrag = mockDrag;
  return backend;
}

type MockDrag = (type: 'enter' | 'over' | 'drop' | 'leave', paths?: string[], position?: { x: number; y: number }) => Promise<void>;
const mockDrag: MockDrag = (type, paths = [], position = { x: 0, y: 0 }) =>
  emit(`tauri://drag-${type}`, type === 'leave' ? null : { paths, position });

/** The `?update=` preview param: a launcher update state by name (dev:mock only). */
export function mockUpdateState(name: string | null): UpdateState | undefined {
  switch (name) {
    case 'idle':
    case 'checking':
    case 'up_to_date':
      return { state: name };
    case 'downloading':
      return { state: 'downloading', percent: 40 };
    case 'ready':
      return { state: 'ready', version: '0.2.0-beta.2' };
    case 'failed':
      return {
        state: 'failed',
        error: { category: 'network', code: 'launcher_update_failed', message: "Couldn't check for launcher updates.", fix: null, detail: null, params: {} },
      };
    default:
      return undefined;
  }
}

/** Javas "found" on the mock computer, as the real detection reports them. */
const MOCK_JAVAS = [
  { path: 'C:/Program Files/Eclipse Adoptium/jdk-21.0.4.7-hotspot/bin/javaw.exe', major: 21, version: '21.0.4', vendor: 'Eclipse Temurin' },
  { path: 'C:/Program Files/Eclipse Adoptium/jdk-17.0.12.7-hotspot/bin/javaw.exe', major: 17, version: '17.0.12', vendor: 'Eclipse Temurin' },
  { path: 'C:/Program Files/Java/jre1.8.0_421/bin/javaw.exe', major: 8, version: '1.8.0_421', vendor: 'Oracle' },
];

/** Roughly what Mojang's version JSONs say; the real launcher reads them. */
function mockRequiredJava(minecraft: string): number {
  const [major = 0, minor = 0, patch = 0] = minecraft.split('.').map((n) => parseInt(n, 10) || 0);
  if (major > 1) return 25;
  if (minor > 20 || (minor === 20 && patch >= 5)) return 21;
  if (minor >= 18) return 17;
  return minor === 17 ? 16 : 8;
}

function javaFit(required: number, major: number): 'matches' | 'too_old' | 'newer' {
  return major === required ? 'matches' : major < required ? 'too_old' : 'newer';
}

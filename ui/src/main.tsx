import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./i18n";
import { onAppEvent } from "./ipc/events";
import type { ServerScenario } from "./ipc/mockServers";
import { dataSharing, theme, transitions, uiFont } from "./ipc/schema";
import { applyAppearance, readMirror } from "./state/appearance";
import { installUiScale } from "./state/uiScale";
import { handleEvent } from "./state/handleEvent";
import { hydrateRuns } from "./state/hydrateRuns";
import { queryClient } from "./state/queries";
import { installBrowserGuard } from "./shell/browserGuard";
import { RevealWindow } from "./shell/revealWindow";
import { installErrorReporting } from "./state/reportErrors";
import { pushError } from "./state/toasts";
import { installNotchFocusRing } from "./ui/notchFocusRing";
import "./styles/app.css";
// WebKitGTK's notched corners (generated beside app.css, then the hand-written rest).
import "./styles/app.notch.css";
import "./styles/app.notch.manual.css";

// The last look, before anything renders, so the window never opens in the wrong theme. The settings
// confirm or correct it once they load (App).
applyAppearance(readMirror());
// Glass dialogs blur what lies behind them live where the webview paints that reliably: WebView2 on Windows. WebKitGTK
// left blurred surfaces unpainted on Linux without a GPU, so there a dialog carries a still copy of the art instead.
if (/Windows/.test(navigator.userAgent)) document.documentElement.dataset.liveBlur = "";
// Past 1920 × 1080 the whole interface grows a little with the window, so a large screen never shows a small launcher.
installUiScale();

async function bootstrap() {
  // The Vite dev server (tauri dev, dev:mock) keeps the browser's menu and Inspect for developers.
  if (!import.meta.env.DEV) installBrowserGuard(document);
  if (import.meta.env.MODE === "mock") {
    const { installMock, mockUpdateState, GRAPHICS_SCENARIOS } = await import("./ipc/mock");
    const { perlandScenario, perlandSignInOutcome } = await import(
      "./ipc/mockPerland"
    );
    const { freeScenario } = await import("./ipc/mockFree");
    const { manageScenario } = await import("./ipc/mockManage");
    const { teamsScenario } = await import("./ipc/mockTeams");
    const { crashScenario } = await import("./ipc/mockCrash");
    const params = new URLSearchParams(window.location.search);
    // `?season=christmas`, `halloween` or `none`, whatever the date.
    const { forceSeason } = await import("./features/season/season");
    const season = params.get("season");
    if (season === "christmas" || season === "halloween") forceSeason(season);
    else if (season === "none") forceSeason(null);
    const dataSharingParam = dataSharing.safeParse(params.get("dataSharing"));
    const themeParam = theme.safeParse(params.get("theme"));
    const fontParam = uiFont.safeParse(params.get("font"));
    const transitionsParam = transitions.safeParse(params.get("transitions"));
    installMock({
      firstRun: params.has("firstRun"),
      crash: crashScenario(params.get("crash")),
      release: params.has("release"),
      beta: params.has("beta"),
      microsoft: (
        ["signedOut", "signedIn", "awaiting", "notConfigured", "notOwned"] as const
      ).find((v) => v === params.get("microsoft")),
      microsoftStepMs: Number(params.get("microsoftStepMs")) || undefined,
      update: mockUpdateState(params.get("update")),
      manual: params.has("manual"),
      noUpdate: params.has("noUpdate"),
      gallery: params.get("gallery") === "many" ? "many" : undefined,
      dataSharing: dataSharingParam.success ? dataSharingParam.data : undefined,
      link: params.get("link") ?? undefined,
      perland: perlandScenario(params.get("perland")),
      perlandSignIn: perlandSignInOutcome(params.get("perlandSignIn")),
      free: freeScenario(params.get("free")),
      manage: manageScenario(params.get("manage")),
      teams: teamsScenario(params.get("teams")) ?? "some",
      skins: (["seeded", "empty", "rejected", "loose", "default", "nocatalog"] as const).find(
        (v) => v === params.get("skins"),
      ),
      server: (params.get("server") as ServerScenario | null) ?? undefined,
      graphics: GRAPHICS_SCENARIOS.find((v) => v === params.get("graphics")),
      railExpanded: params.has("railExpanded"),
      // A static demo build sets VITE_MOCK_MANY, so the link opens on a player with many instances.
      many: params.has("many") || import.meta.env.VITE_MOCK_MANY === "1",
      longLists: params.has("longLists"),
      iconShape: params.get("iconShape") === "round" ? "round" : undefined,
      theme: themeParam.success ? themeParam.data : undefined,
      font: fontParam.success ? fontParam.data : undefined,
      transitions: transitionsParam.success ? transitionsParam.data : undefined,
      glass: params.has("glass"),
      scanlines: !params.has("noScanlines"),
      pictureBackground: !params.has("noPicture"),
      held: params.has("held"),
      share: (["some", "all", "error"] as const).find(
        (v) => v === params.get("share"),
      ),
      friends: (["ok", "missing", "heavy"] as const).find(
        (v) => v === params.get("friends"),
      ),
      freeEngine: (["older", "noOnlineMode"] as const).find((v) => v === params.get("freeEngine")),
      serverPack: (["owned", "clean", "behind", "notEditable", "undeployed", "stale", "none"] as const).find(
        (v) => v === params.get("serverPack"),
      ),
    });
  }
  // The window's own uncaught errors go to Rust, which keeps them only if the player shares anonymous data.
  installErrorReporting();
  // Whatever fails here, the window still opens; the failure shows up as a toast.
  try {
    await onAppEvent(handleEvent);
  } catch (error) {
    pushError(error);
  }
  await hydrateRuns();

  // WebKitGTK: notched focus rings, as WebView2 draws them (nothing where corner-shape is drawn).
  installNotchFocusRing();
  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
        <RevealWindow />
      </QueryClientProvider>
    </StrictMode>,
  );
}

void bootstrap();

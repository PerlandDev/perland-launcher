import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import "./i18n";
import { onAppEvent } from "./ipc/events";
import type { ServerScenario } from "./ipc/mockServers";
import { dataSharing, theme, transitions, uiFont } from "./ipc/schema";
import { applyAppearance, readMirror } from "./state/appearance";
import { handleEvent } from "./state/handleEvent";
import { hydrateRuns } from "./state/hydrateRuns";
import { queryClient } from "./state/queries";
import { installBrowserGuard } from "./shell/browserGuard";
import { installErrorReporting } from "./state/reportErrors";
import { pushError } from "./state/toasts";
import "./styles/app.css";

// The last look, before anything renders, so the window never opens in the wrong theme. The settings
// confirm or correct it once they load (App).
applyAppearance(readMirror());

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
      serverRooms: params.has("myRoom") ? false : undefined,
      iconShape: params.get("iconShape") === "round" ? "round" : undefined,
      theme: themeParam.success ? themeParam.data : undefined,
      font: fontParam.success ? fontParam.data : undefined,
      transitions: transitionsParam.success ? transitionsParam.data : undefined,
      pictureBackground: !params.has("noPicture"),
      held: params.has("held"),
      share: (["some", "all", "error"] as const).find(
        (v) => v === params.get("share"),
      ),
      friends: (["ok", "missing", "heavy"] as const).find(
        (v) => v === params.get("friends"),
      ),
      freeEngine: params.get("freeEngine") === "older" ? "older" : undefined,
    });
    // `?room=M`: open the mock server of that letter in the Server Room (Emberfall is M, Greenhollow N).
    const roomLetter = params.get("room");
    if (roomLetter && /^[A-Z]$/.test(roomLetter)) {
      const { inviteOf } = await import("./ipc/mockServers");
      const { navigate } = await import("./state/route");
      navigate({ name: "server-room", invite: inviteOf(roomLetter), tab: "home" });
    }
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

  createRoot(document.getElementById("root")!).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <App />
      </QueryClientProvider>
    </StrictMode>,
  );
}

void bootstrap();

//! Every word the setup shows: English, Spanish (neutral Latin American, informal "tú"), Catalan,
//! French, German, Brazilian Portuguese and Italian, each informal as the launcher is. Russian is
//! not here yet: the bundled fonts have no Cyrillic, so a Russian Windows gets English.

use crate::model::{ErrorCode, Offer, Screen, Step};
use crate::options::FolderProblem;
use crate::uninstall::{UScreen, UStep};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Lang {
    En,
    Es,
    Ca,
    Fr,
    De,
    Pt,
    It,
}

impl Lang {
    /// Every language the setup speaks.
    pub const ALL: [Lang; 7] = [
        Lang::En,
        Lang::Es,
        Lang::Ca,
        Lang::Fr,
        Lang::De,
        Lang::Pt,
        Lang::It,
    ];

    /// The language's tag, for file names.
    pub fn tag(self) -> &'static str {
        match self {
            Lang::En => "en",
            Lang::Es => "es",
            Lang::Ca => "ca",
            Lang::Fr => "fr",
            Lang::De => "de",
            Lang::Pt => "pt",
            Lang::It => "it",
        }
    }
}

/// The language for a Windows UI language id (`GetUserDefaultUILanguage`), by its primary language:
/// any Spanish is Spanish, any Portuguese is Portuguese; a language the setup lacks is English.
pub fn lang_from_langid(langid: u16) -> Lang {
    match langid & 0x3ff {
        0x0a => Lang::Es,
        0x03 => Lang::Ca,
        0x0c => Lang::Fr,
        0x07 => Lang::De,
        0x16 => Lang::Pt,
        0x10 => Lang::It,
        _ => Lang::En,
    }
}

pub struct Strings {
    pub brand: &'static str,
    pub tagline: &'static str,
    pub installing: &'static str,
    pub stop_title: &'static str,
    pub stop_detail: &'static str,
    pub cant_stop: &'static str,
    pub all_set: &'static str,
    pub opening: &'static str,
    pub installed_title: &'static str,
    pub installed_detail: &'static str,
    pub already_installed: &'static str,
    pub running_title: &'static str,
    pub running_detail: &'static str,
    pub error_title: &'static str,
    pub install: &'static str,
    pub update: &'static str,
    pub open: &'static str,
    pub reinstall: &'static str,
    pub try_again: &'static str,
    pub copy_details: &'static str,
    pub stop: &'static str,
    pub keep_installing: &'static str,
    pub close: &'static str,
    pub window_title: &'static str,
}

static EN: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Play Minecraft on Perland servers, in one click.",
    installing: "INSTALLING…",
    stop_title: "STOP THE INSTALL?",
    stop_detail: "Nothing has been installed yet.",
    cant_stop: "Almost there, this can't be stopped now",
    all_set: "ALL SET",
    opening: "Opening Perland Launcher…",
    installed_title: "INSTALLED",
    installed_detail: "Perland Launcher is installed. Open it to start playing.",
    already_installed: "Perland Launcher is installed.",
    running_title: "CLOSE THE LAUNCHER",
    running_detail: "Close Perland Launcher to continue. If a game is running, quit it first.",
    error_title: "SOMETHING WENT WRONG",
    install: "INSTALL",
    update: "UPDATE",
    open: "OPEN",
    reinstall: "Reinstall",
    try_again: "TRY AGAIN",
    copy_details: "Copy details",
    stop: "STOP",
    keep_installing: "Keep installing",
    close: "Close",
    window_title: "Perland Launcher Setup",
};

static ES: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Juega Minecraft en servidores de Perland, con un clic.",
    installing: "INSTALANDO…",
    stop_title: "¿DETENER LA INSTALACIÓN?",
    stop_detail: "Todavía no se instaló nada.",
    cant_stop: "Ya casi, esto no se puede detener ahora",
    all_set: "¡LISTO!",
    opening: "Abriendo Perland Launcher…",
    installed_title: "INSTALADO",
    installed_detail: "Perland Launcher está instalado. Ábrelo para empezar a jugar.",
    already_installed: "Perland Launcher ya está instalado.",
    running_title: "CIERRA EL LAUNCHER",
    running_detail:
        "Cierra Perland Launcher para continuar. Si hay un juego abierto, ciérralo primero.",
    error_title: "ALGO SALIÓ MAL",
    install: "INSTALAR",
    update: "ACTUALIZAR",
    open: "ABRIR",
    reinstall: "Reinstalar",
    try_again: "REINTENTAR",
    copy_details: "Copiar detalles",
    stop: "DETENER",
    keep_installing: "Seguir instalando",
    close: "Cerrar",
    window_title: "Instalador de Perland Launcher",
};

static CA: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Juga a Minecraft als servidors de Perland, amb un clic.",
    installing: "INSTAL·LANT…",
    stop_title: "VOLS ATURAR LA INSTAL·LACIÓ?",
    stop_detail: "Encara no s’ha instal·lat res.",
    cant_stop: "Gairebé hi som, ara això no es pot aturar",
    all_set: "TOT A PUNT",
    opening: "Obrint Perland Launcher…",
    installed_title: "INSTAL·LAT",
    installed_detail: "Perland Launcher està instal·lat. Obre’l per començar a jugar.",
    already_installed: "Perland Launcher ja està instal·lat.",
    running_title: "TANCA EL LAUNCHER",
    running_detail: "Tanca Perland Launcher per continuar. Si hi ha un joc obert, tanca’l primer.",
    error_title: "ALGUNA COSA HA FALLAT",
    install: "INSTAL·LA",
    update: "ACTUALITZA",
    open: "OBRE",
    reinstall: "Reinstal·la",
    try_again: "REINTENTA",
    copy_details: "Copia els detalls",
    stop: "ATURA",
    keep_installing: "Continua instal·lant",
    close: "Tanca",
    window_title: "Instal·lador de Perland Launcher",
};

static FR: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Joue à Minecraft sur les serveurs Perland, en un clic.",
    installing: "INSTALLATION…",
    stop_title: "ARRÊTER L’INSTALLATION\u{a0}?",
    stop_detail: "Rien n’a encore été installé.",
    cant_stop: "Presque fini, ça ne peut plus être arrêté",
    all_set: "C’EST PRÊT",
    opening: "Ouverture de Perland Launcher…",
    installed_title: "INSTALLÉ",
    installed_detail: "Perland Launcher est installé. Ouvre-le pour commencer à jouer.",
    already_installed: "Perland Launcher est déjà installé.",
    running_title: "FERME LE LAUNCHER",
    running_detail:
        "Ferme Perland Launcher pour continuer. Si un jeu est lancé, quitte-le d’abord.",
    error_title: "UN PROBLÈME EST SURVENU",
    install: "INSTALLER",
    update: "METTRE À JOUR",
    open: "OUVRIR",
    reinstall: "Réinstaller",
    try_again: "RÉESSAYER",
    copy_details: "Copier les détails",
    stop: "ARRÊTER",
    keep_installing: "Continuer l’installation",
    close: "Fermer",
    window_title: "Installation de Perland Launcher",
};

static DE: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Spiele Minecraft auf Perland-Servern, mit einem Klick.",
    installing: "INSTALLATION…",
    stop_title: "INSTALLATION ABBRECHEN?",
    stop_detail: "Es wurde noch nichts installiert.",
    cant_stop: "Fast fertig, das lässt sich jetzt nicht mehr abbrechen",
    all_set: "FERTIG",
    opening: "Perland Launcher wird geöffnet…",
    installed_title: "INSTALLIERT",
    installed_detail: "Perland Launcher ist installiert. Öffne ihn und leg los.",
    already_installed: "Perland Launcher ist installiert.",
    running_title: "LAUNCHER SCHLIESSEN",
    running_detail:
        "Schließe Perland Launcher, um fortzufahren. Läuft ein Spiel, beende es zuerst.",
    error_title: "ETWAS IST SCHIEFGELAUFEN",
    install: "INSTALLIEREN",
    update: "AKTUALISIEREN",
    open: "ÖFFNEN",
    reinstall: "Neu installieren",
    try_again: "WIEDERHOLEN",
    copy_details: "Details kopieren",
    stop: "ABBRECHEN",
    keep_installing: "Weiter installieren",
    close: "Schließen",
    window_title: "Perland Launcher – Installation",
};

static PT: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Jogue Minecraft nos servidores Perland, com um clique.",
    installing: "INSTALANDO…",
    stop_title: "PARAR A INSTALAÇÃO?",
    stop_detail: "Nada foi instalado ainda.",
    cant_stop: "Quase lá, isso não pode ser interrompido agora",
    all_set: "PRONTO!",
    opening: "Abrindo o Perland Launcher…",
    installed_title: "INSTALADO",
    installed_detail: "O Perland Launcher está instalado. Abra para começar a jogar.",
    already_installed: "O Perland Launcher já está instalado.",
    running_title: "FECHE O LAUNCHER",
    running_detail:
        "Feche o Perland Launcher para continuar. Se tiver um jogo aberto, feche-o primeiro.",
    error_title: "ALGO DEU ERRADO",
    install: "INSTALAR",
    update: "ATUALIZAR",
    open: "ABRIR",
    reinstall: "Reinstalar",
    try_again: "TENTAR DE NOVO",
    copy_details: "Copiar detalhes",
    stop: "PARAR",
    keep_installing: "Continuar instalando",
    close: "Fechar",
    window_title: "Instalador do Perland Launcher",
};

static IT: Strings = Strings {
    brand: "PERLAND LAUNCHER",
    tagline: "Gioca a Minecraft sui server Perland, con un clic.",
    installing: "INSTALLAZIONE…",
    stop_title: "INTERROMPERE L’INSTALLAZIONE?",
    stop_detail: "Non è stato ancora installato nulla.",
    cant_stop: "Quasi fatto, ora non si può più interrompere",
    all_set: "TUTTO PRONTO",
    opening: "Apertura di Perland Launcher…",
    installed_title: "INSTALLATO",
    installed_detail: "Perland Launcher è installato. Aprilo per iniziare a giocare.",
    already_installed: "Perland Launcher è già installato.",
    running_title: "CHIUDI IL LAUNCHER",
    running_detail: "Chiudi Perland Launcher per continuare. Se un gioco è aperto, chiudilo prima.",
    error_title: "QUALCOSA È ANDATO STORTO",
    install: "INSTALLA",
    update: "AGGIORNA",
    open: "APRI",
    reinstall: "Reinstalla",
    try_again: "RIPROVA",
    copy_details: "Copia i dettagli",
    stop: "INTERROMPI",
    keep_installing: "Continua l’installazione",
    close: "Chiudi",
    window_title: "Installazione di Perland Launcher",
};

pub fn strings(lang: Lang) -> &'static Strings {
    match lang {
        Lang::En => &EN,
        Lang::Es => &ES,
        Lang::Ca => &CA,
        Lang::Fr => &FR,
        Lang::De => &DE,
        Lang::Pt => &PT,
        Lang::It => &IT,
    }
}

pub fn step_text(lang: Lang, step: Step) -> &'static str {
    match (lang, step) {
        (Lang::En, Step::GettingReady) => "Getting ready",
        (Lang::En, Step::Installing) => "Copying files",
        (Lang::En, Step::FinishingUp) => "Finishing up",
        (Lang::Es, Step::GettingReady) => "Preparando",
        (Lang::Es, Step::Installing) => "Copiando archivos",
        (Lang::Es, Step::FinishingUp) => "Terminando",
        (Lang::Ca, Step::GettingReady) => "Preparant",
        (Lang::Ca, Step::Installing) => "Copiant fitxers",
        (Lang::Ca, Step::FinishingUp) => "Acabant",
        (Lang::Fr, Step::GettingReady) => "Préparation",
        (Lang::Fr, Step::Installing) => "Copie des fichiers",
        (Lang::Fr, Step::FinishingUp) => "Finalisation",
        (Lang::De, Step::GettingReady) => "Vorbereitung",
        (Lang::De, Step::Installing) => "Dateien werden kopiert",
        (Lang::De, Step::FinishingUp) => "Abschluss",
        (Lang::Pt, Step::GettingReady) => "Preparando",
        (Lang::Pt, Step::Installing) => "Copiando arquivos",
        (Lang::Pt, Step::FinishingUp) => "Finalizando",
        (Lang::It, Step::GettingReady) => "Preparazione",
        (Lang::It, Step::Installing) => "Copia dei file",
        (Lang::It, Step::FinishingUp) => "Completamento",
    }
}

pub fn error_text(lang: Lang, code: &ErrorCode) -> String {
    match (lang, code) {
        (Lang::En, ErrorCode::PayloadMissing) => {
            "This setup has no installer inside. Download it again from perland.online/launcher.".into()
        }
        (Lang::En, ErrorCode::TempUnwritable) => {
            "Couldn't prepare the install. Check there's free space on your drive and try again.".into()
        }
        (Lang::En, ErrorCode::InstallerFailed(n)) => format!("The install didn't finish (code {n}). Try again."),
        (Lang::En, ErrorCode::InstallNotFound) => {
            "The install finished, but Perland Launcher wasn't found. Try again.".into()
        }
        (Lang::En, ErrorCode::Unknown) => "Something went wrong. Copy the details and send them to us.".into(),
        (Lang::Es, ErrorCode::PayloadMissing) => {
            "Este instalador no trae nada dentro. Descárgalo de nuevo desde perland.online/launcher.".into()
        }
        (Lang::Es, ErrorCode::TempUnwritable) => {
            "No se pudo preparar la instalación. Revisa que haya espacio libre en tu disco y vuelve a intentarlo."
                .into()
        }
        (Lang::Es, ErrorCode::InstallerFailed(n)) => {
            format!("La instalación no terminó (código {n}). Vuelve a intentarlo.")
        }
        (Lang::Es, ErrorCode::InstallNotFound) => {
            "La instalación terminó, pero no se encontró Perland Launcher. Vuelve a intentarlo.".into()
        }
        (Lang::Es, ErrorCode::Unknown) => "Algo salió mal. Copia los detalles y envíanoslos.".into(),
        (Lang::Ca, ErrorCode::PayloadMissing) => "Aquest instal·lador no porta res a dins. Torna’l a baixar de perland.online/launcher.".into(),
        (Lang::Ca, ErrorCode::TempUnwritable) => "No s’ha pogut preparar la instal·lació. Comprova que hi hagi espai lliure al disc i torna-ho a provar.".into(),
        (Lang::Ca, ErrorCode::InstallerFailed(n)) => format!("La instal·lació no s’ha acabat (codi {n}). Torna-ho a provar."),
        (Lang::Ca, ErrorCode::InstallNotFound) => "La instal·lació s’ha acabat, però no s’ha trobat Perland Launcher. Torna-ho a provar.".into(),
        (Lang::Ca, ErrorCode::Unknown) => "Alguna cosa ha fallat. Copia els detalls i envia’ns-els.".into(),
        (Lang::Fr, ErrorCode::PayloadMissing) => "Ce programme d’installation est vide. Retélécharge-le depuis perland.online/launcher.".into(),
        (Lang::Fr, ErrorCode::TempUnwritable) => "Impossible de préparer l’installation. Vérifie qu’il reste de la place sur ton disque et réessaie.".into(),
        (Lang::Fr, ErrorCode::InstallerFailed(n)) => format!("L’installation n’est pas allée au bout (code {n}). Réessaie."),
        (Lang::Fr, ErrorCode::InstallNotFound) => "L’installation est terminée, mais Perland Launcher est introuvable. Réessaie.".into(),
        (Lang::Fr, ErrorCode::Unknown) => "Un problème est survenu. Copie les détails et envoie-les-nous.".into(),
        (Lang::De, ErrorCode::PayloadMissing) => "In diesem Setup fehlt der Installer. Lade es neu von perland.online/launcher herunter.".into(),
        (Lang::De, ErrorCode::TempUnwritable) => "Die Installation konnte nicht vorbereitet werden. Prüfe, ob auf deinem Laufwerk Platz frei ist, und versuche es noch einmal.".into(),
        (Lang::De, ErrorCode::InstallerFailed(n)) => format!("Die Installation wurde nicht abgeschlossen (Code {n}). Versuche es noch einmal."),
        (Lang::De, ErrorCode::InstallNotFound) => "Die Installation ist fertig, aber Perland Launcher wurde nicht gefunden. Versuche es noch einmal.".into(),
        (Lang::De, ErrorCode::Unknown) => "Etwas ist schiefgelaufen. Kopiere die Details und schick sie uns.".into(),
        (Lang::Pt, ErrorCode::PayloadMissing) => "Este instalador está vazio. Baixe de novo em perland.online/launcher.".into(),
        (Lang::Pt, ErrorCode::TempUnwritable) => "Não foi possível preparar a instalação. Veja se há espaço livre no disco e tente de novo.".into(),
        (Lang::Pt, ErrorCode::InstallerFailed(n)) => format!("A instalação não terminou (código {n}). Tente de novo."),
        (Lang::Pt, ErrorCode::InstallNotFound) => "A instalação terminou, mas o Perland Launcher não foi encontrado. Tente de novo.".into(),
        (Lang::Pt, ErrorCode::Unknown) => "Algo deu errado. Copie os detalhes e envie para a gente.".into(),
        (Lang::It, ErrorCode::PayloadMissing) => "Questo programma di installazione è vuoto. Scaricalo di nuovo da perland.online/launcher.".into(),
        (Lang::It, ErrorCode::TempUnwritable) => "Impossibile preparare l’installazione. Controlla che ci sia spazio libero sul disco e riprova.".into(),
        (Lang::It, ErrorCode::InstallerFailed(n)) => format!("L’installazione non è stata completata (codice {n}). Riprova."),
        (Lang::It, ErrorCode::InstallNotFound) => "L’installazione è finita, ma Perland Launcher non è stato trovato. Riprova.".into(),
        (Lang::It, ErrorCode::Unknown) => "Qualcosa è andato storto. Copia i dettagli e inviaceli.".into(),
    }
}

/// The small line at the bottom of the Ready screens.
pub fn version_line(lang: Lang, offer: &Offer, payload: &str) -> String {
    match (lang, offer) {
        (Lang::En, Offer::Install) => {
            format!("Version {payload} · Installs for you only, no admin needed")
        }
        (Lang::En, Offer::Update { from }) => format!("Updates version {from} to {payload}"),
        (Lang::En, Offer::Reinstall) => format!("Version {payload} is installed"),
        (Lang::En, Offer::Newer) => format!("A version newer than {payload} is installed"),
        (Lang::Es, Offer::Install) => {
            format!("Versión {payload} · Se instala solo para ti, sin permisos de administrador")
        }
        (Lang::Es, Offer::Update { from }) => format!("Actualiza la versión {from} a la {payload}"),
        (Lang::Es, Offer::Reinstall) => format!("La versión {payload} está instalada"),
        (Lang::Es, Offer::Newer) => format!("Hay instalada una versión más nueva que la {payload}"),
        (Lang::Ca, Offer::Install) => {
            format!("Versió {payload} · S’instal·la només per a tu, sense permisos d’administrador")
        }
        (Lang::Ca, Offer::Update { from }) => format!("Actualitza la versió {from} a la {payload}"),
        (Lang::Ca, Offer::Reinstall) => format!("La versió {payload} està instal·lada"),
        (Lang::Ca, Offer::Newer) => {
            format!("Hi ha instal·lada una versió més nova que la {payload}")
        }
        (Lang::Fr, Offer::Install) => format!(
            "Version {payload} · S’installe pour toi uniquement, sans droits d’administrateur"
        ),
        (Lang::Fr, Offer::Update { from }) => {
            format!("Met à jour la version {from} vers la {payload}")
        }
        (Lang::Fr, Offer::Reinstall) => format!("La version {payload} est installée"),
        (Lang::Fr, Offer::Newer) => {
            format!("Une version plus récente que la {payload} est installée")
        }
        (Lang::De, Offer::Install) => {
            format!("Version {payload} · Nur für dich, keine Adminrechte nötig")
        }
        (Lang::De, Offer::Update { from }) => format!("Aktualisiert Version {from} auf {payload}"),
        (Lang::De, Offer::Reinstall) => format!("Version {payload} ist installiert"),
        (Lang::De, Offer::Newer) => format!("Eine neuere Version als {payload} ist installiert"),
        (Lang::Pt, Offer::Install) => {
            format!("Versão {payload} · Instala só para você, sem precisar de administrador")
        }
        (Lang::Pt, Offer::Update { from }) => format!("Atualiza a versão {from} para a {payload}"),
        (Lang::Pt, Offer::Reinstall) => format!("A versão {payload} está instalada"),
        (Lang::Pt, Offer::Newer) => format!("Há uma versão mais nova que a {payload} instalada"),
        (Lang::It, Offer::Install) => format!(
            "Versione {payload} · Si installa solo per te, senza permessi di amministratore"
        ),
        (Lang::It, Offer::Update { from }) => format!("Aggiorna la versione {from} alla {payload}"),
        (Lang::It, Offer::Reinstall) => format!("La versione {payload} è installata"),
        (Lang::It, Offer::Newer) => {
            format!("È installata una versione più recente della {payload}")
        }
    }
}

/// The big line of a screen.
pub fn headline(lang: Lang, screen: &Screen) -> &'static str {
    let s = strings(lang);
    match screen {
        Screen::Ready(_) => s.brand,
        Screen::Options { .. } => options_words(lang).title,
        Screen::Uninstall(u) => {
            let w = uninstall_words(lang);
            match u {
                UScreen::Confirm => w.title,
                UScreen::Removing { .. } => w.uninstalling,
                UScreen::Done { .. } => w.uninstalled,
                UScreen::Failed { .. } => s.error_title,
            }
        }
        Screen::LauncherRunning => s.running_title,
        Screen::Installing {
            confirm_stop: true, ..
        } => s.stop_title,
        Screen::Installing { .. } => s.installing,
        Screen::Opening => s.all_set,
        Screen::Installed => s.installed_title,
        Screen::Error(_) => s.error_title,
    }
}

/// The sentence under the headline (may be wrapped by the drawing).
pub fn detail(lang: Lang, screen: &Screen) -> String {
    let s = strings(lang);
    match screen {
        Screen::Ready(Offer::Install | Offer::Update { .. }) => s.tagline.into(),
        Screen::Ready(Offer::Reinstall | Offer::Newer) => s.already_installed.into(),
        Screen::Options { .. } => options_words(lang).install_to.into(),
        Screen::Uninstall(u) => {
            let w = uninstall_words(lang);
            match u {
                UScreen::Confirm => w.removes_from.into(),
                UScreen::Removing { step: UStep::RemovingApp, .. } => w.removing_app.into(),
                UScreen::Removing { step: UStep::DeletingData, .. } => w.deleting_data.into(),
                UScreen::Done { kept_data: true } => w.done_kept.into(),
                UScreen::Done { kept_data: false } => w.done_deleted.into(),
                UScreen::Failed { not_deleted, .. } if !not_deleted.is_empty() => w.partly.into(),
                UScreen::Failed { code, .. } => match lang {
                    Lang::En => format!("The uninstall didn't finish (code {code}). Try again from Settings > Apps."),
                    Lang::Es => format!(
                        "La desinstalación no terminó (código {code}). Vuelve a intentarlo desde Configuración > Aplicaciones."
                    ),
                    Lang::Ca => format!("La desinstal·lació no s’ha acabat (codi {code}). Torna-ho a provar des de Configuració > Aplicacions."),
                    Lang::Fr => format!("La désinstallation n’est pas allée au bout (code {code}). Réessaie depuis Paramètres > Applications."),
                    Lang::De => format!("Die Deinstallation wurde nicht abgeschlossen (Code {code}). Versuche es noch einmal unter Einstellungen > Apps."),
                    Lang::Pt => format!("A desinstalação não terminou (código {code}). Tente de novo em Configurações > Aplicativos."),
                    Lang::It => format!("La disinstallazione non è stata completata (codice {code}). Riprova da Impostazioni > App."),
                },
            }
        }
        Screen::LauncherRunning => s.running_detail.into(),
        Screen::Installing {
            confirm_stop: true, ..
        } => s.stop_detail.into(),
        Screen::Installing { step, .. } => step_text(lang, *step).into(),
        Screen::Opening => s.opening.into(),
        Screen::Installed => s.installed_detail.into(),
        Screen::Error(code) => error_text(lang, code),
    }
}

/// The footer line: the version on the Ready screens, the can't-stop hint while installing.
pub fn footer(lang: Lang, screen: &Screen, payload: &str) -> Option<String> {
    match screen {
        Screen::Ready(offer) => Some(version_line(lang, offer, payload)),
        Screen::Installing {
            step: Step::Installing | Step::FinishingUp,
            ..
        } => Some(strings(lang).cant_stop.into()),
        _ => None,
    }
}

/// (primary, secondary) button labels for a screen.
pub fn button_labels(lang: Lang, screen: &Screen) -> (Option<&'static str>, Option<&'static str>) {
    let s = strings(lang);
    match screen {
        Screen::Ready(Offer::Install) => (Some(s.install), None),
        Screen::Options { offer, .. } => {
            let primary = match offer {
                Offer::Install => s.install,
                Offer::Update { .. } => s.update,
                Offer::Reinstall | Offer::Newer => options_words(lang).reinstall,
            };
            (Some(primary), Some(options_words(lang).back))
        }
        Screen::Uninstall(u) => {
            let w = uninstall_words(lang);
            match u {
                UScreen::Confirm => (Some(w.uninstall), Some(w.cancel)),
                UScreen::Removing { .. } => (None, None),
                UScreen::Done { .. } => (Some(w.close), None),
                UScreen::Failed { .. } => (Some(w.close), Some(s.copy_details)),
            }
        }
        Screen::Ready(Offer::Update { .. }) => (Some(s.update), None),
        Screen::Ready(Offer::Reinstall) => (Some(s.open), Some(s.reinstall)),
        Screen::Ready(Offer::Newer) | Screen::Installed => (Some(s.open), None),
        Screen::LauncherRunning => (Some(s.try_again), None),
        Screen::Installing {
            confirm_stop: true, ..
        } => (Some(s.stop), Some(s.keep_installing)),
        Screen::Installing { .. } | Screen::Opening => (None, None),
        Screen::Error(_) => (Some(s.try_again), Some(s.copy_details)),
    }
}

/// Words of the install options view (spec §4a).
pub struct OptionWords {
    pub link: &'static str,
    pub title: &'static str,
    pub install_to: &'static str,
    pub change: &'static str,
    pub for_you: &'static str,
    pub about: &'static str,
    pub update_folder: &'static str,
    pub data_stays: &'static str,
    pub what: &'static str,
    pub items: [&'static str; 4],
    pub start_menu: &'static str,
    pub desktop: &'static str,
    pub shortcuts_stay: &'static str,
    pub back: &'static str,
    pub reinstall: &'static str,
}

static OPTIONS_EN: OptionWords = OptionWords {
    link: "Options",
    title: "INSTALL OPTIONS",
    install_to: "Install to",
    change: "Change…",
    for_you: "For you only, no admin needed",
    about: "About",
    update_folder: "Updates keep the folder it's in",
    data_stays: "Your games, worlds and settings stay in",
    what: "What gets installed",
    items: [
        "Perland Launcher, and its uninstaller",
        "Microsoft WebView2, only if Windows doesn't have it",
        "perland:// links, so invite pages open the launcher",
        "An entry in Settings > Apps",
    ],
    start_menu: "Start menu shortcut",
    desktop: "Desktop shortcut",
    shortcuts_stay: "Shortcuts stay as they are",
    back: "Back",
    reinstall: "REINSTALL",
};

static OPTIONS_ES: OptionWords = OptionWords {
    link: "Opciones",
    title: "OPCIONES DE INSTALACIÓN",
    install_to: "Instalar en",
    change: "Cambiar…",
    for_you: "Solo para ti, sin permisos de administrador",
    about: "Unos",
    update_folder: "Las actualizaciones usan la carpeta actual",
    data_stays: "Tus juegos, mundos y ajustes se quedan en",
    what: "Qué se instala",
    items: [
        "Perland Launcher y su desinstalador",
        "Microsoft WebView2, solo si Windows no lo tiene",
        "Enlaces perland://, para que las invitaciones abran el launcher",
        "Una entrada en Configuración > Aplicaciones",
    ],
    start_menu: "Acceso en el menú Inicio",
    desktop: "Acceso en el escritorio",
    shortcuts_stay: "Los accesos directos se quedan como están",
    back: "Volver",
    reinstall: "REINSTALAR",
};

static OPTIONS_CA: OptionWords = OptionWords {
    link: "Opcions",
    title: "OPCIONS D’INSTAL·LACIÓ",
    install_to: "Instal·la a",
    change: "Canvia…",
    for_you: "Només per a tu, sense permisos d’administrador",
    about: "Uns",
    update_folder: "Les actualitzacions fan servir la carpeta actual",
    data_stays: "Els teus jocs, mons i ajustos es queden a",
    what: "Què s’instal·la",
    items: [
        "Perland Launcher i el seu desinstal·lador",
        "Microsoft WebView2, només si Windows no el té",
        "Enllaços perland://, perquè les invitacions obrin el launcher",
        "Una entrada a Configuració > Aplicacions",
    ],
    start_menu: "Drecera al menú Inicia",
    desktop: "Drecera a l’escriptori",
    shortcuts_stay: "Les dreceres es queden com estan",
    back: "Enrere",
    reinstall: "REINSTAL·LA",
};

static OPTIONS_FR: OptionWords = OptionWords {
    link: "Options",
    title: "OPTIONS D’INSTALLATION",
    install_to: "Installer dans",
    change: "Modifier…",
    for_you: "Pour toi uniquement, sans droits d’administrateur",
    about: "Environ",
    update_folder: "Les mises à jour gardent le même dossier",
    data_stays: "Tes jeux, mondes et réglages restent dans",
    what: "Ce qui est installé",
    items: [
        "Perland Launcher et son programme de désinstallation",
        "Microsoft WebView2, seulement s’il manque à Windows",
        "Les liens perland://, pour que les invitations ouvrent le launcher",
        "Une entrée dans Paramètres > Applications",
    ],
    start_menu: "Raccourci dans le menu Démarrer",
    desktop: "Raccourci sur le Bureau",
    shortcuts_stay: "Les raccourcis restent tels quels",
    back: "Retour",
    reinstall: "RÉINSTALLER",
};

static OPTIONS_DE: OptionWords = OptionWords {
    link: "Optionen",
    title: "INSTALLATIONSOPTIONEN",
    install_to: "Installieren in",
    change: "Ändern…",
    for_you: "Nur für dich, keine Adminrechte nötig",
    about: "Etwa",
    update_folder: "Updates bleiben im bisherigen Ordner",
    data_stays: "Deine Spiele, Welten und Einstellungen bleiben in",
    what: "Was installiert wird",
    items: [
        "Perland Launcher und sein Deinstallationsprogramm",
        "Microsoft WebView2, nur wenn es Windows fehlt",
        "perland://-Links, damit Einladungen den Launcher öffnen",
        "Ein Eintrag unter Einstellungen > Apps",
    ],
    start_menu: "Verknüpfung im Startmenü",
    desktop: "Verknüpfung auf dem Desktop",
    shortcuts_stay: "Verknüpfungen bleiben, wie sie sind",
    back: "Zurück",
    reinstall: "INSTALLIEREN",
};

static OPTIONS_PT: OptionWords = OptionWords {
    link: "Opções",
    title: "OPÇÕES DE INSTALAÇÃO",
    install_to: "Instalar em",
    change: "Alterar…",
    for_you: "Só para você, sem precisar de administrador",
    about: "Cerca de",
    update_folder: "As atualizações usam a pasta atual",
    data_stays: "Seus jogos, mundos e configurações ficam em",
    what: "O que é instalado",
    items: [
        "Perland Launcher e seu desinstalador",
        "Microsoft WebView2, só se o Windows não tiver",
        "Links perland://, para os convites abrirem o launcher",
        "Uma entrada em Configurações > Aplicativos",
    ],
    start_menu: "Atalho no menu Iniciar",
    desktop: "Atalho na área de trabalho",
    shortcuts_stay: "Os atalhos ficam como estão",
    back: "Voltar",
    reinstall: "REINSTALAR",
};

static OPTIONS_IT: OptionWords = OptionWords {
    link: "Opzioni",
    title: "OPZIONI DI INSTALLAZIONE",
    install_to: "Installa in",
    change: "Cambia…",
    for_you: "Solo per te, senza permessi di amministratore",
    about: "Circa",
    update_folder: "Gli aggiornamenti usano la cartella attuale",
    data_stays: "I tuoi giochi, mondi e impostazioni restano in",
    what: "Cosa viene installato",
    items: [
        "Perland Launcher e il suo programma di disinstallazione",
        "Microsoft WebView2, solo se Windows non ce l’ha",
        "Link perland://, così gli inviti aprono il launcher",
        "Una voce in Impostazioni > App",
    ],
    start_menu: "Collegamento nel menu Start",
    desktop: "Collegamento sul desktop",
    shortcuts_stay: "I collegamenti restano come sono",
    back: "Indietro",
    reinstall: "REINSTALLA",
};

pub fn options_words(lang: Lang) -> &'static OptionWords {
    match lang {
        Lang::En => &OPTIONS_EN,
        Lang::Es => &OPTIONS_ES,
        Lang::Ca => &OPTIONS_CA,
        Lang::Fr => &OPTIONS_FR,
        Lang::De => &OPTIONS_DE,
        Lang::Pt => &OPTIONS_PT,
        Lang::It => &OPTIONS_IT,
    }
}

/// Words of the uninstaller (spec §4b).
pub struct UninstallWords {
    pub window_title: &'static str,
    pub title: &'static str,
    pub removes_from: &'static str,
    pub removes_also: &'static str,
    pub delete_box: &'static str,
    pub uninstall: &'static str,
    pub uninstall_delete: &'static str,
    pub cancel: &'static str,
    pub uninstalling: &'static str,
    pub removing_app: &'static str,
    pub deleting_data: &'static str,
    pub uninstalled: &'static str,
    pub done_kept: &'static str,
    pub done_deleted: &'static str,
    pub partly: &'static str,
    pub close: &'static str,
    pub sign_ins: &'static str,
}

static UNINSTALL_EN: UninstallWords = UninstallWords {
    window_title: "Uninstall Perland Launcher",
    title: "UNINSTALL PERLAND LAUNCHER",
    removes_from: "Removes the app from",
    removes_also: "and its shortcuts, perland:// links and Settings entry.",
    delete_box: "Also delete my games, worlds, settings and sign-ins",
    uninstall: "UNINSTALL",
    uninstall_delete: "UNINSTALL AND DELETE",
    cancel: "Cancel",
    uninstalling: "UNINSTALLING…",
    removing_app: "Removing the app",
    deleting_data: "Deleting your data",
    uninstalled: "UNINSTALLED",
    done_kept: "Perland Launcher is uninstalled. Your games and worlds were kept in:",
    done_deleted:
        "Perland Launcher is uninstalled, and your games, worlds and sign-ins are deleted.",
    partly: "The app is uninstalled, but some of your data couldn't be deleted:",
    close: "CLOSE",
    sign_ins: "Saved sign-ins",
};

static UNINSTALL_ES: UninstallWords = UninstallWords {
    window_title: "Desinstalar Perland Launcher",
    title: "DESINSTALAR PERLAND LAUNCHER",
    removes_from: "Quita la app de",
    removes_also: "y sus accesos directos, enlaces perland:// y su entrada en Configuración.",
    delete_box: "También borrar mis juegos, mundos, ajustes e inicios de sesión",
    uninstall: "DESINSTALAR",
    uninstall_delete: "DESINSTALAR Y BORRAR",
    cancel: "Cancelar",
    uninstalling: "DESINSTALANDO…",
    removing_app: "Quitando la app",
    deleting_data: "Borrando tus datos",
    uninstalled: "DESINSTALADO",
    done_kept: "Perland Launcher está desinstalado. Tus juegos y mundos se conservaron en:",
    done_deleted:
        "Perland Launcher está desinstalado y se borraron tus juegos, mundos e inicios de sesión.",
    partly: "La app está desinstalada, pero no se pudo borrar parte de tus datos:",
    close: "CERRAR",
    sign_ins: "Inicios de sesión guardados",
};

static UNINSTALL_CA: UninstallWords = UninstallWords {
    window_title: "Desinstal·la Perland Launcher",
    title: "DESINSTAL·LA PERLAND LAUNCHER",
    removes_from: "Treu l’aplicació de",
    removes_also: "i les seves dreceres, els enllaços perland:// i l’entrada a Configuració.",
    delete_box: "Esborra també els meus jocs, mons, ajustos i inicis de sessió",
    uninstall: "DESINSTAL·LA",
    uninstall_delete: "DESINSTAL·LA I ESBORRA",
    cancel: "Cancel·la",
    uninstalling: "DESINSTAL·LANT…",
    removing_app: "Traient l’aplicació",
    deleting_data: "Esborrant les teves dades",
    uninstalled: "DESINSTAL·LAT",
    done_kept: "Perland Launcher s’ha desinstal·lat. Els teus jocs i mons s’han conservat a:",
    done_deleted: "Perland Launcher s’ha desinstal·lat i s’han esborrat els teus jocs, mons i inicis de sessió.",
    partly: "L’aplicació s’ha desinstal·lat, però no s’ha pogut esborrar tot:",
    close: "TANCA",
    sign_ins: "Inicis de sessió desats",
};

static UNINSTALL_FR: UninstallWords = UninstallWords {
    window_title: "Désinstaller Perland Launcher",
    title: "DÉSINSTALLER PERLAND LAUNCHER",
    removes_from: "Supprime l’application de",
    removes_also: "ainsi que ses raccourcis, les liens perland:// et son entrée dans Paramètres.",
    delete_box: "Supprimer aussi mes jeux, mondes, réglages et connexions",
    uninstall: "DÉSINSTALLER",
    uninstall_delete: "TOUT SUPPRIMER",
    cancel: "Annuler",
    uninstalling: "DÉSINSTALLATION…",
    removing_app: "Suppression de l’application",
    deleting_data: "Suppression de tes données",
    uninstalled: "DÉSINSTALLÉ",
    done_kept: "Perland Launcher est désinstallé. Tes jeux et mondes ont été gardés dans\u{a0}:",
    done_deleted:
        "Perland Launcher est désinstallé, et tes jeux, mondes et connexions sont supprimés.",
    partly: "L’appli est désinstallée, mais tout n’a pas pu être supprimé\u{a0}:",
    close: "FERMER",
    sign_ins: "Connexions enregistrées",
};

static UNINSTALL_DE: UninstallWords = UninstallWords {
    window_title: "Perland Launcher deinstallieren",
    title: "PERLAND LAUNCHER DEINSTALLIEREN",
    removes_from: "Entfernt die App aus",
    removes_also: "samt Verknüpfungen, perland://-Links und dem Eintrag in den Einstellungen.",
    delete_box: "Auch meine Spiele, Welten, Einstellungen und Anmeldungen löschen",
    uninstall: "DEINSTALLIEREN",
    uninstall_delete: "ALLES LÖSCHEN",
    cancel: "Abbrechen",
    uninstalling: "DEINSTALLATION…",
    removing_app: "App wird entfernt",
    deleting_data: "Deine Daten werden gelöscht",
    uninstalled: "DEINSTALLIERT",
    done_kept: "Perland Launcher ist deinstalliert. Deine Spiele und Welten sind noch hier:",
    done_deleted: "Perland Launcher ist deinstalliert, und deine Spiele, Welten und Anmeldungen sind gelöscht.",
    partly: "Die App ist deinstalliert, aber nicht alles wurde gelöscht:",
    close: "SCHLIESSEN",
    sign_ins: "Gespeicherte Anmeldungen",
};

static UNINSTALL_PT: UninstallWords = UninstallWords {
    window_title: "Desinstalar o Perland Launcher",
    title: "DESINSTALAR O PERLAND LAUNCHER",
    removes_from: "Remove o app de",
    removes_also: "e seus atalhos, links perland:// e a entrada em Configurações.",
    delete_box: "Apagar também meus jogos, mundos, configurações e logins",
    uninstall: "DESINSTALAR",
    uninstall_delete: "DESINSTALAR E APAGAR",
    cancel: "Cancelar",
    uninstalling: "DESINSTALANDO…",
    removing_app: "Removendo o app",
    deleting_data: "Apagando seus dados",
    uninstalled: "DESINSTALADO",
    done_kept: "O Perland Launcher foi desinstalado. Seus jogos e mundos ficaram em:",
    done_deleted:
        "O Perland Launcher foi desinstalado, e seus jogos, mundos e logins foram apagados.",
    partly: "O app foi desinstalado, mas parte dos seus dados não pôde ser apagada:",
    close: "FECHAR",
    sign_ins: "Logins salvos",
};

static UNINSTALL_IT: UninstallWords = UninstallWords {
    window_title: "Disinstalla Perland Launcher",
    title: "DISINSTALLA PERLAND LAUNCHER",
    removes_from: "Rimuove l’app da",
    removes_also: "insieme ai collegamenti, ai link perland:// e alla voce in Impostazioni.",
    delete_box: "Elimina anche giochi, mondi, impostazioni e accessi salvati",
    uninstall: "DISINSTALLA",
    uninstall_delete: "DISINSTALLA ED ELIMINA",
    cancel: "Annulla",
    uninstalling: "DISINSTALLAZIONE…",
    removing_app: "Rimozione dell’app",
    deleting_data: "Eliminazione dei tuoi dati",
    uninstalled: "DISINSTALLATO",
    done_kept: "Perland Launcher è stato disinstallato. I tuoi giochi e mondi sono rimasti in:",
    done_deleted: "Perland Launcher è stato disinstallato, e i tuoi giochi, mondi e accessi sono stati eliminati.",
    partly: "L’app è stata disinstallata, ma alcuni dei tuoi dati non sono stati eliminati:",
    close: "CHIUDI",
    sign_ins: "Accessi salvati",
};

pub fn uninstall_words(lang: Lang) -> &'static UninstallWords {
    match lang {
        Lang::En => &UNINSTALL_EN,
        Lang::Es => &UNINSTALL_ES,
        Lang::Ca => &UNINSTALL_CA,
        Lang::Fr => &UNINSTALL_FR,
        Lang::De => &UNINSTALL_DE,
        Lang::Pt => &UNINSTALL_PT,
        Lang::It => &UNINSTALL_IT,
    }
}

/// "850 MB", "3.2 GB" ("3,2 GB" with a decimal comma, "3,2 Go" in French): MB under a GB, else
/// GB to one decimal.
pub fn bytes_text(lang: Lang, bytes: u64) -> String {
    if bytes < 1_000_000_000 {
        return units(lang, format!("{} MB", bytes / 1_000_000));
    }
    let gb = format!("{:.1}", bytes as f64 / 1e9);
    match lang {
        Lang::En => format!("{gb} GB"),
        _ => units(lang, format!("{} GB", gb.replace('.', ","))),
    }
}

/// French writes octets: "Mo", "Go".
fn units(lang: Lang, text: String) -> String {
    match lang {
        Lang::Fr => text.replace(" MB", "\u{a0}Mo").replace(" GB", "\u{a0}Go"),
        _ => text,
    }
}

/// The options view's size line: "About 25 MB · For you only, no admin needed".
pub fn size_line(lang: Lang, installed_bytes: Option<u64>) -> String {
    let w = options_words(lang);
    match installed_bytes {
        Some(bytes) => format!(
            "{} {} · {}",
            w.about,
            units(lang, crate::options::size_text(bytes)),
            w.for_you
        ),
        None => w.for_you.into(),
    }
}

pub fn folder_problem_text(lang: Lang, problem: FolderProblem) -> &'static str {
    match (lang, problem) {
        (Lang::En, FolderProblem::NotWritable) => "You can't write to this folder. Pick another one.",
        (Lang::En, FolderProblem::NeedsAdmin) => {
            "This folder needs administrator rights. Pick one in your user folder or another drive."
        }
        (Lang::En, FolderProblem::NotEmpty) => {
            "There's already a Perland Launcher folder here with other files. Pick another folder."
        }
        (Lang::Es, FolderProblem::NotWritable) => "No puedes escribir en esta carpeta. Elige otra.",
        (Lang::Es, FolderProblem::NeedsAdmin) => {
            "Esta carpeta necesita permisos de administrador. Elige una en tu carpeta de usuario o en otro disco."
        }
        (Lang::Es, FolderProblem::NotEmpty) => {
            "Ya hay una carpeta Perland Launcher aquí con otros archivos. Elige otra carpeta."
        }
        (Lang::Ca, FolderProblem::NotWritable) => "No pots escriure en aquesta carpeta. Tria’n una altra.",
        (Lang::Ca, FolderProblem::NeedsAdmin) => "Aquesta carpeta necessita permisos d’administrador. Tria’n una a la teva carpeta d’usuari o en un altre disc.",
        (Lang::Ca, FolderProblem::NotEmpty) => "Aquí ja hi ha una carpeta Perland Launcher amb altres fitxers. Tria una altra carpeta.",
        (Lang::Fr, FolderProblem::NotWritable) => "Tu ne peux pas écrire dans ce dossier. Choisis-en un autre.",
        (Lang::Fr, FolderProblem::NeedsAdmin) => "Ce dossier demande des droits d’administrateur. Choisis-en un dans ton dossier utilisateur ou sur un autre disque.",
        (Lang::Fr, FolderProblem::NotEmpty) => "Il y a déjà ici un dossier Perland Launcher avec d’autres fichiers. Choisis un autre dossier.",
        (Lang::De, FolderProblem::NotWritable) => "In diesen Ordner kannst du nicht schreiben. Wähle einen anderen.",
        (Lang::De, FolderProblem::NeedsAdmin) => "Dieser Ordner braucht Administratorrechte. Wähle einen in deinem Benutzerordner oder auf einem anderen Laufwerk.",
        (Lang::De, FolderProblem::NotEmpty) => "Hier gibt es schon einen Ordner Perland Launcher mit anderen Dateien. Wähle einen anderen Ordner.",
        (Lang::Pt, FolderProblem::NotWritable) => "Você não pode gravar nesta pasta. Escolha outra.",
        (Lang::Pt, FolderProblem::NeedsAdmin) => "Esta pasta precisa de permissão de administrador. Escolha uma na sua pasta de usuário ou em outro disco.",
        (Lang::Pt, FolderProblem::NotEmpty) => "Já existe uma pasta Perland Launcher aqui com outros arquivos. Escolha outra pasta.",
        (Lang::It, FolderProblem::NotWritable) => "Non puoi scrivere in questa cartella. Scegline un’altra.",
        (Lang::It, FolderProblem::NeedsAdmin) => "Questa cartella richiede i permessi di amministratore. Scegline una nella tua cartella utente o su un altro disco.",
        (Lang::It, FolderProblem::NotEmpty) => "C’è già una cartella Perland Launcher qui con altri file. Scegli un’altra cartella.",
    }
}

#[cfg(test)]
pub(crate) fn all_screens() -> Vec<Screen> {
    let installing = |step, confirm_stop| Screen::Installing {
        step,
        progress: 0.5,
        confirm_stop,
    };
    vec![
        Screen::Ready(Offer::Install),
        Screen::Ready(Offer::Update {
            from: "0.1.0".into(),
        }),
        Screen::Ready(Offer::Reinstall),
        Screen::Ready(Offer::Newer),
        Screen::LauncherRunning,
        installing(Step::GettingReady, false),
        installing(Step::GettingReady, true),
        installing(Step::Installing, false),
        installing(Step::FinishingUp, false),
        Screen::Opening,
        Screen::Installed,
        Screen::Error(ErrorCode::PayloadMissing),
        Screen::Error(ErrorCode::TempUnwritable),
        Screen::Error(ErrorCode::InstallerFailed(2)),
        Screen::Error(ErrorCode::InstallNotFound),
        Screen::Error(ErrorCode::Unknown),
        Screen::Options {
            offer: Offer::Install,
            problem: None,
        },
        Screen::Options {
            offer: Offer::Install,
            problem: Some(FolderProblem::NotEmpty),
        },
        Screen::Options {
            offer: Offer::Install,
            problem: Some(FolderProblem::NeedsAdmin),
        },
        Screen::Options {
            offer: Offer::Install,
            problem: Some(FolderProblem::NotWritable),
        },
        Screen::Options {
            offer: Offer::Update {
                from: "0.1.0".into(),
            },
            problem: None,
        },
        Screen::Options {
            offer: Offer::Reinstall,
            problem: None,
        },
        Screen::Uninstall(UScreen::Confirm),
        Screen::Uninstall(UScreen::Removing {
            step: UStep::RemovingApp,
            progress: 0.3,
        }),
        Screen::Uninstall(UScreen::Removing {
            step: UStep::DeletingData,
            progress: 0.7,
        }),
        Screen::Uninstall(UScreen::Done { kept_data: true }),
        Screen::Uninstall(UScreen::Done { kept_data: false }),
        Screen::Uninstall(UScreen::Failed {
            code: 2,
            not_deleted: vec![],
        }),
        Screen::Uninstall(UScreen::Failed {
            code: 0,
            not_deleted: vec![
                "C:\\Users\\ana\\AppData\\Roaming\\PerlandLauncher".into(),
                "Saved sign-ins".into(),
            ],
        }),
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn langid_spanish_variants() {
        for id in [0x0c0a, 0x080a, 0x2c0a, 0x540a] {
            assert_eq!(lang_from_langid(id), Lang::Es, "{id:#x}");
        }
        for id in [0x0409, 0x0809, 0x0419, 0x0413, 0] {
            assert_eq!(lang_from_langid(id), Lang::En, "{id:#x}");
        }
        for (id, lang) in [
            (0x0403, Lang::Ca),
            (0x040c, Lang::Fr),
            (0x0c0c, Lang::Fr),
            (0x0407, Lang::De),
            (0x0807, Lang::De),
            (0x0416, Lang::Pt),
            (0x0816, Lang::Pt),
            (0x0410, Lang::It),
        ] {
            assert_eq!(lang_from_langid(id), lang, "{id:#x}");
        }
    }

    #[test]
    fn every_screen_has_words_in_every_language() {
        for lang in Lang::ALL {
            for screen in all_screens() {
                assert!(!headline(lang, &screen).is_empty(), "{lang:?} {screen:?}");
                assert!(!detail(lang, &screen).is_empty(), "{lang:?} {screen:?}");
                let (primary, secondary) = button_labels(lang, &screen);
                for label in [primary, secondary].into_iter().flatten() {
                    assert!(!label.is_empty());
                }
            }
        }
    }

    #[test]
    fn buttons_per_screen() {
        let en = Lang::En;
        assert_eq!(
            button_labels(en, &Screen::Ready(Offer::Install)),
            (Some("INSTALL"), None)
        );
        assert_eq!(
            button_labels(
                en,
                &Screen::Ready(Offer::Update {
                    from: "0.1.0".into()
                })
            ),
            (Some("UPDATE"), None)
        );
        assert_eq!(
            button_labels(en, &Screen::Ready(Offer::Reinstall)),
            (Some("OPEN"), Some("Reinstall"))
        );
        assert_eq!(
            button_labels(en, &Screen::Ready(Offer::Newer)),
            (Some("OPEN"), None)
        );
        let installing = Screen::Installing {
            step: Step::Installing,
            progress: 0.4,
            confirm_stop: false,
        };
        assert_eq!(button_labels(en, &installing), (None, None));
        let stop = Screen::Installing {
            step: Step::GettingReady,
            progress: 0.0,
            confirm_stop: true,
        };
        assert_eq!(
            button_labels(en, &stop),
            (Some("STOP"), Some("Keep installing"))
        );
        assert_eq!(
            button_labels(Lang::Es, &Screen::Ready(Offer::Install)),
            (Some("INSTALAR"), None)
        );
        assert_eq!(
            button_labels(en, &Screen::Error(ErrorCode::Unknown)),
            (Some("TRY AGAIN"), Some("Copy details"))
        );
    }

    #[test]
    fn error_text_names_code() {
        assert!(error_text(Lang::En, &ErrorCode::InstallerFailed(2)).contains("(code 2)"));
        for lang in Lang::ALL {
            assert!(error_text(lang, &ErrorCode::InstallerFailed(1603)).contains("1603"));
            let failed = Screen::Uninstall(UScreen::Failed {
                code: 1603,
                not_deleted: vec![],
            });
            assert!(detail(lang, &failed).contains("1603"), "{lang:?}");
        }
    }

    #[test]
    fn version_lines() {
        assert_eq!(
            version_line(Lang::En, &Offer::Install, "0.2.0"),
            "Version 0.2.0 · Installs for you only, no admin needed"
        );
        let update = version_line(
            Lang::En,
            &Offer::Update {
                from: "0.1.0".into(),
            },
            "0.2.0",
        );
        assert!(
            update.contains("0.1.0") && update.contains("0.2.0"),
            "{update}"
        );
        assert!(version_line(Lang::Es, &Offer::Reinstall, "0.2.0").contains("0.2.0"));
    }

    #[test]
    fn sizes_read_naturally() {
        assert_eq!(bytes_text(Lang::En, 850_000_000), "850 MB");
        assert_eq!(bytes_text(Lang::En, 3_240_000_000), "3.2 GB");
        assert_eq!(bytes_text(Lang::Es, 3_240_000_000), "3,2 GB");
        assert_eq!(bytes_text(Lang::En, 0), "0 MB");
        assert_eq!(bytes_text(Lang::De, 3_240_000_000), "3,2 GB");
        assert_eq!(bytes_text(Lang::Fr, 3_240_000_000), "3,2\u{a0}Go");
        assert_eq!(bytes_text(Lang::Fr, 850_000_000), "850\u{a0}Mo");
        assert_eq!(
            size_line(Lang::En, Some(25_000_000)),
            "About 25 MB · For you only, no admin needed"
        );
        assert_eq!(size_line(Lang::En, None), "For you only, no admin needed");
    }

    #[test]
    fn folder_problems_have_words() {
        for lang in Lang::ALL {
            for p in [
                FolderProblem::NotWritable,
                FolderProblem::NeedsAdmin,
                FolderProblem::NotEmpty,
            ] {
                assert!(!folder_problem_text(lang, p).is_empty());
            }
        }
        assert!(folder_problem_text(Lang::En, FolderProblem::NeedsAdmin).contains("administrator"));
    }

    #[test]
    fn options_words_complete() {
        for lang in Lang::ALL {
            let w = options_words(lang);
            assert_eq!(w.items.len(), 4);
            assert!(w.items.iter().all(|i| !i.is_empty()));
        }
    }

    #[test]
    fn uninstall_buttons() {
        let en = Lang::En;
        assert_eq!(
            button_labels(en, &Screen::Uninstall(UScreen::Confirm)),
            (Some("UNINSTALL"), Some("Cancel"))
        );
        assert_eq!(uninstall_words(en).uninstall_delete, "UNINSTALL AND DELETE");
        assert_eq!(
            button_labels(en, &Screen::Uninstall(UScreen::Done { kept_data: true })),
            (Some("CLOSE"), None)
        );
        assert_eq!(
            button_labels(
                en,
                &Screen::Uninstall(UScreen::Failed {
                    code: 2,
                    not_deleted: vec![]
                })
            ),
            (Some("CLOSE"), Some("Copy details"))
        );
        let removing = Screen::Uninstall(UScreen::Removing {
            step: UStep::RemovingApp,
            progress: 0.1,
        });
        assert_eq!(button_labels(en, &removing), (None, None));
        assert_eq!(
            button_labels(Lang::Es, &Screen::Uninstall(UScreen::Confirm)),
            (Some("DESINSTALAR"), Some("Cancelar"))
        );
    }

    #[test]
    fn options_buttons_follow_the_offer() {
        let opt = |offer| Screen::Options {
            offer,
            problem: None,
        };
        assert_eq!(
            button_labels(Lang::En, &opt(Offer::Install)),
            (Some("INSTALL"), Some("Back"))
        );
        assert_eq!(
            button_labels(
                Lang::En,
                &opt(Offer::Update {
                    from: "0.1.0".into()
                })
            ),
            (Some("UPDATE"), Some("Back"))
        );
        assert_eq!(
            button_labels(Lang::En, &opt(Offer::Reinstall)),
            (Some("REINSTALL"), Some("Back"))
        );
    }

    #[test]
    fn uninstall_failure_names_the_code() {
        let failed = Screen::Uninstall(UScreen::Failed {
            code: 1603,
            not_deleted: vec![],
        });
        assert!(detail(Lang::En, &failed).contains("1603"));
        let partial = Screen::Uninstall(UScreen::Failed {
            code: 0,
            not_deleted: vec!["X".into()],
        });
        assert!(!detail(Lang::En, &partial).contains("code"));
    }

    #[test]
    fn footer_while_installing_says_it_cant_stop() {
        let screen = Screen::Installing {
            step: Step::Installing,
            progress: 0.4,
            confirm_stop: false,
        };
        assert_eq!(
            footer(Lang::En, &screen, "0.2.0").as_deref(),
            Some("Almost there, this can't be stopped now")
        );
        let ready = Screen::Installing {
            step: Step::GettingReady,
            progress: 0.0,
            confirm_stop: false,
        };
        assert_eq!(footer(Lang::En, &ready, "0.2.0"), None);
    }
}

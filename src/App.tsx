import { useCallback, useEffect, useRef, useState } from "react";
import { useLibrary } from "./hooks/useLibrary";
import { AppModals } from "./components/Modals";
import { RetroTerminal } from "./themes/RetroTerminal";
import { TERMINAL_SCHEMES, type TerminalScheme } from "./lib/vimCommands";

const SCHEME_STORAGE_KEY = "bettertab-tui-scheme";

function loadSavedScheme(): TerminalScheme | null {
  try {
    const saved = localStorage.getItem(SCHEME_STORAGE_KEY);
    if (TERMINAL_SCHEMES.some((s) => s.id === saved)) {
      return saved as TerminalScheme;
    }
  } catch {
    /* ignore storage failures */
  }
  return null;
}

export default function App() {
  const lib = useLibrary();
  const initialScheme = useRef<TerminalScheme | null | undefined>(undefined);
  if (initialScheme.current === undefined) {
    initialScheme.current = loadSavedScheme();
  }
  const [scheme, setSchemeState] = useState<TerminalScheme>(
    () => initialScheme.current ?? "tokyonight",
  );
  const lastDarkSchemeRef = useRef<TerminalScheme>(
    initialScheme.current && initialScheme.current !== "alabaster"
      ? initialScheme.current
      : "tokyonight",
  );

  // Apply colorscheme to root element & persist locally
  useEffect(() => {
    document.documentElement.dataset.scheme = scheme;
    if (scheme !== "alabaster") lastDarkSchemeRef.current = scheme;
    try {
      localStorage.setItem(SCHEME_STORAGE_KEY, scheme);
    } catch {
      /* ignore storage failures */
    }
  }, [scheme]);

  // Keep scheme aligned with persisted settings.theme (light / dark / system)
  useEffect(() => {
    if (lib.loading) return;
    const mode = lib.data.settings.theme;
    if (mode === "light") {
      setSchemeState("alabaster");
      return;
    }
    if (mode === "dark") {
      setSchemeState((cur) =>
        cur === "alabaster" ? lastDarkSchemeRef.current : cur,
      );
      return;
    }
    const media = matchMedia("(prefers-color-scheme: dark)");
    const syncSystem = () => {
      setSchemeState(media.matches ? lastDarkSchemeRef.current : "alabaster");
    };
    syncSystem();
    media.addEventListener("change", syncSystem);
    return () => media.removeEventListener("change", syncSystem);
  }, [lib.loading, lib.data.settings.theme]);

  const setScheme = useCallback(
    (next: TerminalScheme) => {
      setSchemeState(next);
      const spec = TERMINAL_SCHEMES.find((s) => s.id === next);
      const targetTheme = spec?.isLight ? "light" : "dark";
      if (lib.data.settings.theme !== targetTheme) {
        void lib.updateSettings({ theme: targetTheme });
      }
    },
    [lib],
  );

  const setThemeMode = useCallback(
    (mode: "light" | "dark" | "system") => {
      if (mode === "light") {
        setSchemeState("alabaster");
      } else if (mode === "dark") {
        setSchemeState(lastDarkSchemeRef.current);
      } else {
        const isDark = matchMedia("(prefers-color-scheme: dark)").matches;
        setSchemeState(isDark ? lastDarkSchemeRef.current : "alabaster");
      }
      void lib.updateSettings({ theme: mode });
    },
    [lib],
  );

  return (
    <>
      <RetroTerminal
        lib={lib}
        scheme={scheme}
        onSchemeChange={setScheme}
        onThemeModeChange={setThemeMode}
      />
      <AppModals
        lib={lib}
        scheme={scheme}
        onSchemeChange={setScheme}
        onThemeModeChange={setThemeMode}
      />
    </>
  );
}

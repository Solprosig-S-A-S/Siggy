import { useCallback, useState } from "react";
import { appStorage } from "../lib/accountStorage";

export type ThemeMode = "light" | "dark";

const THEME_STORAGE_KEY = "siggy_v45_theme";

export function useThemePreference() {
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try {
      return appStorage.getItem(THEME_STORAGE_KEY) === "dark" ? "dark" : "light";
    } catch {
      return "light";
    }
  });

  const handleToggleTheme = useCallback(() => {
    setThemeMode((current) => {
      const next: ThemeMode = current === "light" ? "dark" : "light";
      try {
        appStorage.setItem(THEME_STORAGE_KEY, next);
      } catch {
        // Ignore storage error
      }
      return next;
    });
  }, []);

  return { themeMode, handleToggleTheme };
}

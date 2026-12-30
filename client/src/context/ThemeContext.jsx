// client/src/context/ThemeContext.jsx
import React, { createContext, useContext, useEffect, useState } from "react";

// `from`/`to` make the gradient on sent messages, main buttons and the active tab.
// All of them keep white text readable.
export const PRESET_THEMES = [
  {
    id: "slate",
    name: "Dusk",
    primary: "#6A4FE0", primaryHover: "#5A40CC", primaryDark: "#8169F5",
    secondary: "#DCD5F7", secondaryDark: "#C3B6FF",
    from: "#6A4FE0", to: "#BE4482",
    bgLight: "#F4F1FA", surfaceLight: "#FFFFFF",
    badge: "Default"
  },
  {
    id: "violet",
    name: "Midnight Violet",
    primary: "#6B4DF0", primaryHover: "#5B3EDB", primaryDark: "#8169F5",
    secondary: "#A78BFA", secondaryDark: "#B9A6FF",
    from: "#7657F6", to: "#3A66DC",
    bgLight: "#F7F6FC", surfaceLight: "#FFFFFF"
  },
  {
    id: "emerald",
    name: "Forest Mint",
    primary: "#0B8563", primaryHover: "#096E52", primaryDark: "#149A75",
    secondary: "#A7F3D0", secondaryDark: "#7FE3BB",
    from: "#0B8563", to: "#0F6E8C",
    bgLight: "#F0FAF5", surfaceLight: "#FFFFFF"
  },
  {
    id: "rose",
    name: "Ember Rose",
    primary: "#CF2F75", primaryHover: "#B52465", primaryDark: "#DB4486",
    secondary: "#FBCFE8", secondaryDark: "#FFABCF",
    from: "#CF2F75", to: "#C4482F",
    bgLight: "#FDF3F7", surfaceLight: "#FFFFFF"
  },
  {
    id: "ocean",
    name: "Deep Lagoon",
    primary: "#0B76B8", primaryHover: "#09639B", primaryDark: "#1E88CC",
    secondary: "#BAE6FD", secondaryDark: "#8FD3FB",
    from: "#0B76B8", to: "#5457DE",
    bgLight: "#F1F8FD", surfaceLight: "#FFFFFF"
  },
  {
    id: "amber",
    name: "Lantern Amber",
    primary: "#AD5E08", primaryHover: "#934F06", primaryDark: "#C06F14",
    secondary: "#FDE68A", secondaryDark: "#FFCB7A",
    from: "#B0620A", to: "#B83A4B",
    bgLight: "#FDF8EF", surfaceLight: "#FFFFFF"
  }
];

export const ThemeContext = createContext();

export const ThemeProvider = ({ children }) => {
  // 1. Dark vs Light Mode (defaults to dark)
  const [theme, setTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("murmur-theme-mode");
      if (saved === "light" || saved === "dark") return saved;
      return "dark";
    } catch {
      return "dark";
    }
  });

  // 2. Color Theme (defaults to Dusk)
  const [activeTheme, setActiveTheme] = useState(() => {
    try {
      const saved = localStorage.getItem("murmur-active-theme");
      if (saved) {
        const parsed = JSON.parse(saved);
        // Presets are looked up again so saved choices pick up new colours
        const preset = PRESET_THEMES.find((t) => t.id === parsed?.id);
        if (preset) return preset;
        if (parsed?.primary) return parsed;
      }
      return PRESET_THEMES[0];
    } catch {
      return PRESET_THEMES[0];
    }
  });

  // Apply dark class, theme-color meta tag, and theme mode persistence
  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute("content", theme === "dark" ? "#0A0913" : activeTheme.bgLight || "#F4F1FA");
    }
    try {
      localStorage.setItem("murmur-theme-mode", theme);
    } catch (e) {
      console.warn("Could not save theme mode", e);
    }
  }, [theme, activeTheme.bgLight]);

  // Apply CSS custom variables whenever activeTheme or theme mode changes
  useEffect(() => {
    const root = document.documentElement;
    const isDarkMode = theme === "dark";
    const primary = (isDarkMode && activeTheme.primaryDark) || activeTheme.primary;
    root.style.setProperty("--color-primary", primary);
    root.style.setProperty("--color-primary-hover", activeTheme.primaryHover || activeTheme.primary);
    root.style.setProperty("--color-secondary", (isDarkMode && activeTheme.secondaryDark) || activeTheme.secondary);
    root.style.setProperty("--grad-from", activeTheme.from || activeTheme.primary);
    root.style.setProperty("--grad-to", activeTheme.to || activeTheme.primaryHover || activeTheme.primary);
    if (activeTheme.bgLight) {
      root.style.setProperty("--color-bg-light", activeTheme.bgLight);
    }
    if (activeTheme.surfaceLight) {
      root.style.setProperty("--color-surface-light", activeTheme.surfaceLight);
    }

    try {
      localStorage.setItem("murmur-active-theme", JSON.stringify(activeTheme));
    } catch (e) {
      console.warn("Could not save active theme", e);
    }
  }, [activeTheme, theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  };

  const selectPresetTheme = (themeId) => {
    const found = PRESET_THEMES.find((t) => t.id === themeId);
    if (found) {
      setActiveTheme(found);
    }
  };

  const setCustomTheme = ({ primary, secondary, bgLight }) => {
    const newTheme = {
      id: "custom",
      name: "Custom Theme",
      primary,
      primaryHover: primary,
      secondary: secondary || "#DCD5F7",
      bgLight: bgLight || "#F1F0F6",
      surfaceLight: "#FFFFFF"
    };
    setActiveTheme(newTheme);
  };

  const resetToDefaultTheme = () => {
    setActiveTheme(PRESET_THEMES[0]);
    setTheme("dark");
  };

  return (
    <ThemeContext.Provider
      value={{
        theme,
        toggleTheme,
        isDark: theme === "dark",
        activeTheme,
        selectPresetTheme,
        setCustomTheme,
        resetToDefaultTheme,
        presetThemes: PRESET_THEMES
      }}
    >
      {children}
    </ThemeContext.Provider>
  );
};

export const useTheme = () => {
  const context = useContext(ThemeContext);
  if (!context) throw new Error("useTheme must be used within ThemeProvider");
  return context;
};

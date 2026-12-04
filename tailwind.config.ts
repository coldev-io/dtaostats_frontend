import type { Config } from "tailwindcss";

// Colours come from the CSS tokens in globals.css, so dark and light share one set of class names.
const config: Config = {
  content: ["./src/**/*.{ts,tsx}"],
  darkMode: ["selector", '[data-theme="dark"]'],
  theme: {
    extend: {
      colors: {
        bg: "color-mix(in srgb, var(--bg) calc(<alpha-value> * 100%), transparent)",
        panel: "color-mix(in srgb, var(--panel) calc(<alpha-value> * 100%), transparent)",
        panel2: "color-mix(in srgb, var(--panel-2) calc(<alpha-value> * 100%), transparent)",
        line: "color-mix(in srgb, var(--line) calc(<alpha-value> * 100%), transparent)",
        ink: "color-mix(in srgb, var(--ink) calc(<alpha-value> * 100%), transparent)",
        muted: "color-mix(in srgb, var(--muted) calc(<alpha-value> * 100%), transparent)",
        accent: "color-mix(in srgb, var(--accent) calc(<alpha-value> * 100%), transparent)",
        "accent-ink": "color-mix(in srgb, var(--accent-ink) calc(<alpha-value> * 100%), transparent)",
        up: "color-mix(in srgb, var(--up) calc(<alpha-value> * 100%), transparent)",
        down: "color-mix(in srgb, var(--down) calc(<alpha-value> * 100%), transparent)",
        focus: "color-mix(in srgb, var(--focus) calc(<alpha-value> * 100%), transparent)",
      },
      fontFamily: {
        sans: ["Inter", "system-ui", "-apple-system", "Segoe UI", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "monospace"],
      },
      borderRadius: { DEFAULT: "10px", card: "10px" },
      maxWidth: { page: "1320px" },
    },
  },
  plugins: [],
};

export default config;

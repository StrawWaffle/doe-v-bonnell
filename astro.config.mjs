import { defineConfig } from "astro/config";
import { satteri } from "@astrojs/markdown-satteri";
import { transcriptLinks } from "./src/lib/transcript-links.mjs";

const base = "/doe-v-bonnell";

// Served at https://strawwaffle.dev/doe-v-bonnell/ (GitHub Pages).
export default defineConfig({
  site: "https://strawwaffle.dev",
  base,
  markdown: {
    syntaxHighlight: false,
    // No smart punctuation: the review's quotes keep their exact characters.
    processor: satteri({ features: { smartPunctuation: false }, hastPlugins: [transcriptLinks(`${base}/`)] }),
  },
});

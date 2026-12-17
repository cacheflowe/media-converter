// Shared UI markup — single source of truth for both the standalone site
// (src/main.ts) and the web component (src/component.ts). The page shell lives here;
// each workspace's markup lives in its own fragment under src/templates/.
import { ENTRY_MARKUP } from "./templates/entry";
import { ORGANIZER_MARKUP } from "./templates/organizer";
import { BROWSE_BAR_MARKUP, BROWSE_MARKUP } from "./templates/browse";
import { VIDEO_MARKUP } from "./templates/video";
import { IMAGE_MARKUP } from "./templates/image";
import { AUDIO_MARKUP } from "./templates/audio";
import { IMAGE_BATCH_MARKUP } from "./templates/imageBatch";
import { VIDEO_BATCH_MARKUP } from "./templates/videoBatch";
import { AUDIO_BATCH_MARKUP } from "./templates/audioBatch";
import { VIDEO_SEQUENCE_MARKUP } from "./templates/videoSequence";

export const TOOLKIT_MARKUP = /*html*/ `
<nav class="brand-nav">
      <ul>
        <li>
          <a href="#" id="home-link" class="home-link" title="Back to start"
            ><strong><code>&lt;media-converter&gt;</code></strong></a
          >
        </li>
      </ul>
      <ul>
        <li>
          <button id="theme-toggle" class="theme-toggle-btn" aria-label="Toggle theme">
            <!-- Moon Icon (Dark Mode active, click to light) -->
            <svg
              id="theme-icon-moon"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="2"
              stroke="currentColor"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M21.752 15.002A9.718 9.718 0 0118 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 003 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 009.002-5.998z"
              />
            </svg>
            <!-- Sun Icon (Light Mode active, click to dark, hidden by default in JS) -->
            <svg
              id="theme-icon-sun"
              xmlns="http://www.w3.org/2000/svg"
              fill="none"
              viewBox="0 0 24 24"
              stroke-width="2"
              stroke="currentColor"
              style="display: none"
            >
              <path
                stroke-linecap="round"
                stroke-linejoin="round"
                d="M12 3v2.25M12 18.75V21M3 12h2.25M18.75 12H21M5.636 5.636l1.591 1.591M18.364 5.636l-1.591 1.591M5.636 18.364l1.591-1.591M18.364 18.364l-1.591-1.591M16.5 12a4.5 4.5 0 1 1-9 0 4.5 4.5 0 0 1 9 0z"
              />
            </svg>
          </button>
        </li>
      </ul>
    </nav>

    <main class="toolkit-main">
      <!-- Starting points: convert, capture, record, or organize media -->
${ENTRY_MARKUP}

      <!-- Loaded media: 3-column workflow (info | settings | output) -->
      <section id="loaded-file-section" style="display: none">
${BROWSE_BAR_MARKUP}

${BROWSE_MARKUP}

${ORGANIZER_MARKUP}

${VIDEO_MARKUP}

${IMAGE_MARKUP}

${AUDIO_MARKUP}

${IMAGE_BATCH_MARKUP}

${VIDEO_BATCH_MARKUP}

${AUDIO_BATCH_MARKUP}
${VIDEO_SEQUENCE_MARKUP}
      </section>
    </main>

    <footer
      style="
        margin-top: 4rem;
        padding: 1.5rem 0;
        border-top: 1px solid var(--pico-muted-border-color);
        text-align: center;
        font-size: 0.85rem;
        color: var(--pico-muted-color);
      "
    >
      <p>Powered by <strong>WebCodecs</strong> & <strong>MediaBunny</strong>. Built by Cacheflowe 👋</p>
    </footer>
`;

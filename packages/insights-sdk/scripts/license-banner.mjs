/**
 * The licence comment at the top of every `<script>` file this package builds (the CDN files and the
 * `.global.js` snippets). Those are copied without the LICENSE beside them, so the copyright notice
 * travels inside. tsup.config.ts prepends it as esbuild's `banner`, which minification leaves alone;
 * check-cdn-layout.mjs fails a build whose files lost it.
 */
export const LICENSE_BANNER =
  '/*! @seanhogg/builderforce-insights | MIT License | Copyright (c) 2026 Sean Hogg | https://github.com/SeanHogg/Builderforce.ai/blob/main/LICENSE */';

/**
 * The message-catalog namespaces the Model Studio reads through `useStudioT`. The VS Code webview
 * bundle trims the web catalogs to the namespaces it uses (`clients/vscode/webview/vite.config.ts`
 * `bf-canvas-messages`); the Studio's keys reach it through this list, so a namespace added here is
 * shipped to the editor without a second edit there. `modelExport.hub` is the host's Hugging Face slot.
 * `common` carries the shared role sentence (`common.requiresDeveloperRole`) every role gate shows.
 */
export const MODEL_STUDIO_NAMESPACES: readonly string[] = ['aiTraining', 'finetuneStudio', 'benchmark', 'modelExport', 'modelStudio', 'errors', 'common'];

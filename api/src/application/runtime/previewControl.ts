/**
 * The DO control path that stops a container holding only a preview. Handled by
 * `AgentContainerDO.fetch` BEFORE the container proxy, so it never reaches the image.
 *
 * A leaf module on purpose: the container Durable Objects are exported from the Worker entry and
 * need only this constant, while `previewSessions.ts` reaches the database schema — importing it
 * from the DOs put the whole schema into Worker startup (Cloudflare's 10021 startup CPU limit).
 */
export const PREVIEW_CONTROL_STOP_PATH = '/__preview_control__/stop';

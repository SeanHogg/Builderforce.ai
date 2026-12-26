export type AgentMediaPayload = {
  MediaPath?: string;
  MediaType?: string;
  MediaUrl?: string;
  MediaPaths?: string[];
  MediaUrls?: string[];
  MediaTypes?: string[];
};

export function buildAgentMediaPayload(
  mediaList: Array<{ path: string; contentType?: string | null }>,
  /** `alignMediaTypes` keeps MediaTypes parallel to MediaPaths, with "" for an unknown type. */
  opts?: { alignMediaTypes?: boolean },
): AgentMediaPayload {
  const first = mediaList[0];
  const mediaPaths = mediaList.map((media) => media.path);
  const paddedTypes = mediaList.map((media) => media.contentType ?? "");
  const mediaTypes = opts?.alignMediaTypes ? paddedTypes : paddedTypes.filter(Boolean);
  return {
    MediaPath: first?.path,
    MediaType: first?.contentType ?? undefined,
    MediaUrl: first?.path,
    MediaPaths: mediaPaths.length > 0 ? mediaPaths : undefined,
    MediaUrls: mediaPaths.length > 0 ? mediaPaths : undefined,
    MediaTypes: mediaTypes.length > 0 ? mediaTypes : undefined,
  };
}

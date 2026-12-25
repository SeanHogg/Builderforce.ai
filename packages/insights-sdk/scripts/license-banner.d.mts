/** The licence comment every `<script>` bundle starts with. */
export const LICENSE_BANNER: string;
/** sha256 of THIRD_PARTY_NOTICES with LF line endings. */
export const NOTICES_SHA256: string;
/** Path of the notices on the CDN. */
export const NOTICES_KEY: string;
/** The bundles that contain third-party code. */
export const THIRD_PARTY_BUNDLES: string[];
/** LICENSE_BANNER, then a comment naming the notices. */
export const THIRD_PARTY_BANNER: string;
/** The notices of the package at `root`, with LF line endings. */
export function readNotices(root: string): string;
/** What is wrong with a copy of the notices, `null` when it is the pinned text. */
export function noticesProblem(text: string): string | null;

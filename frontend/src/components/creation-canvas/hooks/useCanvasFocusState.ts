import { useEffect, useState } from 'react';

/** The board's publish DEEP LINK: `?publish=<objectId>` opens the publish panel on that card (the VS Code World's Sell lands here). */
export const PUBLISH_DEEP_LINK_PARAM = 'publish';

/** The card a `?publish=` link asks to list, or null: only an object id's characters, so the link cannot carry anything else. */
export function publishFocusFromSearch(search: string): string | null {
  const id = new URLSearchParams(search).get(PUBLISH_DEEP_LINK_PARAM);
  return id && /^[\w-]{1,64}$/.test(id) ? id : null;
}

/** The address without its `?publish=` param (every other param and the hash kept), or null when it has none. */
export function hrefWithoutPublishLink(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(PUBLISH_DEEP_LINK_PARAM)) return null;
  url.searchParams.delete(PUBLISH_DEEP_LINK_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

/**
 * Which object each focused panel or mode is ABOUT — one value each, because each is a
 * different question about a different object:
 *
 *  - `frameFocus`: the section being worked on alone, a canvas within a canvas. It replaced
 *    a modal that mounted a SECOND workflow canvas over the board; focusing a frame is the
 *    same board showing one section, so the palette, Brain, undo and presence all still work.
 *  - `trainingFocus`: the object whose model is being trained.
 *  - `gameShipFocus`: the game whose SHIP panel is open — distribution, not play (playing is
 *    the `play` surface; a build in a drawer is a build nobody can judge).
 *  - `publishFocus`: the object being listed for sale — `''` publishes the whole board.
 *  - `releaseFocus`: Build → Stage → Live for one card. Held apart from `publishFocus`: "what
 *    is this and what does it cost" is a form, "which version is on sale and is the next one
 *    fit to be" is a lifecycle. `''` means the whole board.
 */
export function useCanvasFocusState() {
  const [frameFocus, setFrameFocus] = useState<string | null>(null);
  const [trainingFocus, setTrainingFocus] = useState<{ nodeId: string; projectId: number | string; localOnly: boolean } | null>(null);
  const [gameShipFocus, setGameShipFocus] = useState<string | null>(null);
  const [publishFocus, setPublishFocus] = useState<string | null>(null);
  // Read after mount, never during render, so the server's HTML and the first client render agree.
  useEffect(() => {
    const linked = publishFocusFromSearch(window.location.search);
    if (linked) setPublishFocus(linked);
    // The link is consumed: a reload, a shared URL or Back must not open the publish panel again.
    const cleaned = hrefWithoutPublishLink(window.location.href);
    if (cleaned !== null) window.history.replaceState(window.history.state, '', cleaned);
  }, []);
  const [releaseFocus, setReleaseFocus] = useState<string | null>(null);
  const [talktrackOpen, setTalktrackOpen] = useState(false);
  // Set while a walkthrough is being recorded, its panel open or shut: what ends it. The recorder itself stays in its panel.
  const [stopTalktrack, setStopTalktrack] = useState<(() => void) | null>(null);
  return {
    frameFocus, setFrameFocus, trainingFocus, setTrainingFocus, gameShipFocus, setGameShipFocus,
    publishFocus, setPublishFocus, releaseFocus, setReleaseFocus, talktrackOpen, setTalktrackOpen,
    stopTalktrack, setStopTalktrack,
  };
}

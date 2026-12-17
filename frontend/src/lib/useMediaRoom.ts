import { useCallback, useEffect, useRef, useState } from 'react';
import { getStoredTenantToken } from './auth';
import { apiSocketUrl } from './apiSocket';
import { createReconnector, openSocket, type Reconnector } from './polling/reconnectPolicy';
import { acquireUserMedia, stopStream } from './mediaCapture';
import type { PeerNegotiation } from './peerNegotiation';
import { useErrorMessage } from '@/i18n/useErrorMessage';

/**
 * The perfect-negotiation module, loaded on the first frame of a room (this hook is in the
 * root closure through the live-session provider; the negotiation code is only needed once
 * a call exists). Every frame handler awaits it before touching a peer.
 */
let negotiationModule: typeof import('./peerNegotiation') | null = null;
async function loadNegotiation(): Promise<typeof import('./peerNegotiation')> {
  negotiationModule ??= await import('./peerNegotiation');
  return negotiationModule;
}
function negotiationApi(): typeof import('./peerNegotiation') {
  if (!negotiationModule) throw new Error('peer negotiation used before a room frame arrived');
  return negotiationModule;
}
/**
 * useMediaRoom — mesh-P2P WebRTC for a live meeting / ceremony.
 *
 * Every participant opens ONE WebSocket to the media relay
 * (`/api/meetings/rooms/<roomKey>/ws`) — the same CeremonyRoomDO fan-out used for
 * presence, keyed `media:<roomKey>`. SDP offers/answers and ICE candidates ride
 * that socket peer-to-peer (each frame carries `to`/`from`); the media itself
 * normally flows directly between browsers. In relay-fallback mode WebRTC may
 * use configured TURN for encrypted media when NAT traversal cannot go direct;
 * direct-only mode strips TURN from the ICE configuration.
 *
 * Glare-free negotiation: for any pair, the peer with the lexicographically
 * greater assigned id is the offerer, so exactly one side initiates regardless of
 * join ordering.
 *
 * The `transport` option is the ONLY thing that differs between surfaces. Standup,
 * Planning and ad-hoc meetings use the default (tenant token → the meetings relay);
 * a free logged-out guest room supplies its own (guest token → the room DO's
 * `media` channel). Everything below — negotiation, tiles, captions, ICE stats — is
 * one implementation, because a second WebRTC stack is how two surfaces start
 * disagreeing about what "on camera" means.
 *
 * NOTE: mesh scales to a handful of simultaneous cameras (bandwidth is ~N²). For
 * a whole-team broadcast an SFU would be swapped in behind this same hook.
 */
export interface RemoteTile {
  peerId: string;
  name: string;
  ref: string;
  stream: MediaStream;
  camOn: boolean;
  micOn: boolean;
  /** This peer's video track is their SCREEN, not their camera. */
  sharing: boolean;
}

export interface MediaPathEvidence {
  peerId: string;
  localCandidateType: string;
  remoteCandidateType: string;
  protocol?: string;
  relayed: boolean;
  observedAt: string;
}

interface PeerState {
  pc: RTCPeerConnection;
  /** Perfect-negotiation flags for this pair (see `peerNegotiation`). */
  negotiation: PeerNegotiation;
  name: string;
  ref: string;
  stream: MediaStream;
  camOn: boolean;
  micOn: boolean;
  sharing: boolean;
}

interface RoomPeer { id: string; name: string; kind: string; ref: string; }

/**
 * How a surface authenticates and reaches its signaling relay + ICE config.
 * Swappable so the guest room can reuse this hook verbatim; omit for the tenant
 * meetings relay (the default).
 */
export interface MediaRoomTransport {
  /** Credential for the signaling socket; null means "not ready yet, don't connect". */
  getToken: () => string | null;
  /** Signaling WebSocket URL for this room. */
  signalingUrl: (roomKey: string, token: string) => string;
  /** ICE servers for this surface, honouring the privacy mode. */
  ice: (mode: 'direct-only' | 'relay-fallback', roomKey: string) => Promise<{ iceServers?: unknown[] }>;
}

/** The tenant meetings relay — what Standup, Planning and ad-hoc calls use. */
// The default transport; exported for tests.
export const meetingsTransport: MediaRoomTransport = {
  getToken: getStoredTenantToken,
  signalingUrl: (roomKey, token) =>
    apiSocketUrl(`/api/meetings/rooms/${encodeURIComponent(roomKey)}/ws`, { token }),
  // On demand: the meetings client is not part of the root layout's static closure (check:root-closure).
  ice: async (mode, roomKey) => (await import('./meetingsApi')).meetingsApi.ice(mode, roomKey),
};

/**
 * What the signaling socket is DOING — the one thing a permanent "Connecting…" could
 * never say.
 *
 * The hook used to report a single `connected` boolean and bail out of its connect
 * effect entirely when the transport had no credential (`if (!token) return`). Both
 * failures — "there is no token for this room" and "the relay refused or dropped the
 * upgrade" — then looked exactly like the half-second before a healthy call: a bar that
 * says "Connecting…" and never stops, with nothing to press and nothing to read. That is
 * the state a person reports as "it never connects", and it was unreachable by any
 * diagnosis short of a network tab.
 *
 *  `idle`            — no room; nothing is being attempted.
 *  `connecting`      — first attempt at the socket is in flight.
 *  `connected`       — the relay accepted us; frames are flowing.
 *  `retrying`        — it opened and dropped, or the upgrade was refused. The loop keeps
 *                      trying (every 2s) and the surface can finally SAY so.
 *  `unauthenticated` — the transport has no credential right now. Also retried, because
 *                      a token that is minted a moment later (a guest room being opened,
 *                      a session being refreshed) must heal the call rather than leave it
 *                      stuck behind an effect that already gave up.
 */
export type MediaRoomConnection = 'idle' | 'connecting' | 'connected' | 'retrying' | 'unauthenticated';

export interface UseMediaRoom {
  localStream: MediaStream | null;
  tiles: RemoteTile[];
  camOn: boolean;
  micOn: boolean;
  /** True only in `connected`. Kept because most callers only ask "is it up". */
  connected: boolean;
  /** Why it is not up, when it is not. */
  connection: MediaRoomConnection;
  /** getUserMedia failed / was denied (null = fine). */
  mediaError: string | null;
  /** Live caption text keyed by member ref (STT lines + agent spoken lines). */
  captions: Record<string, string>;
  /** Member refs currently speaking (drives the tile accent ring). */
  speaking: Set<string>;
  /** Direct-only excludes TURN; relay-fallback may use TURN for encrypted media. */
  privacyMode: 'direct-only' | 'relay-fallback';
  /** Runtime evidence from the selected ICE candidate pair for each peer. */
  mediaPaths: MediaPathEvidence[];
  toggleCam: () => void;
  toggleMic: () => void;
  /**
   * Broadcast a screen capture in place of the camera to every peer.
   *
   * The stream is ACQUIRED by `useDisplayCapture` and merely published here —
   * this hook owns the transport, not the device. Uses `replaceTrack` on the
   * existing video sender so no renegotiation is needed and the switch is
   * seamless for receivers.
   */
  publishDisplay: (stream: MediaStream) => void;
  /** Put the camera back on the wire. */
  unpublishDisplay: () => void;
  /** This participant is currently publishing a screen. */
  sharing: boolean;
}

const EMPTY: RemoteTile[] = [];

/** Extract the selected ICE path from standard WebRTC stats. */
export function selectedMediaPath(stats: RTCStatsReport, peerId: string): MediaPathEvidence | null {
  const rows = new Map<string, Record<string, unknown>>();
  stats.forEach((value) => rows.set(value.id, value as unknown as Record<string, unknown>));
  const transport = [...rows.values()].find((row) => row.type === 'transport' && typeof row.selectedCandidatePairId === 'string');
  const pair = (transport ? rows.get(String(transport.selectedCandidatePairId)) : undefined)
    ?? [...rows.values()].find((row) => row.type === 'candidate-pair' && row.state === 'succeeded' && (row.nominated === true || row.selected === true));
  if (!pair) return null;
  const local = rows.get(String(pair.localCandidateId || '')), remote = rows.get(String(pair.remoteCandidateId || ''));
  const localCandidateType = String(local?.candidateType || 'unknown'), remoteCandidateType = String(remote?.candidateType || 'unknown');
  return { peerId, localCandidateType, remoteCandidateType, protocol: typeof local?.protocol === 'string' ? local.protocol : undefined, relayed: localCandidateType === 'relay' || remoteCandidateType === 'relay', observedAt: new Date().toISOString() };
}

export function useMediaRoom(
  roomKey: string | null,
  me: { name: string; ref: string },
  opts: {
    enabled: boolean;
    audioOnly?: boolean;
    privacyMode?: 'direct-only' | 'relay-fallback';
    /** Override auth + signaling endpoint (e.g. a free guest room). */
    transport?: MediaRoomTransport;
  },
): UseMediaRoom {
  const { enabled, audioOnly = false, privacyMode = 'relay-fallback', transport = meetingsTransport } = opts;
  const [tiles, setTiles] = useState<RemoteTile[]>(EMPTY);
  const [connection, setConnection] = useState<MediaRoomConnection>('idle');
  const [camOn, setCamOn] = useState(!audioOnly);
  const [micOn, setMicOn] = useState(true);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [captions, setCaptions] = useState<Record<string, string>>({});
  const [speaking, setSpeaking] = useState<Set<string>>(() => new Set());
  const [mediaPaths, setMediaPaths] = useState<MediaPathEvidence[]>([]);
  const [sharing, setSharing] = useState(false);
  /** The display stream currently on the wire, replacing the camera track. */
  const publishedRef = useRef<MediaStream | null>(null);

  const captionTimers = useRef<Map<string, ReturnType<typeof setTimeout>>>(new Map());
  const wsRef = useRef<WebSocket | null>(null);
  const myIdRef = useRef<string>('');
  const peersRef = useRef<Map<string, PeerState>>(new Map());
  const localRef = useRef<MediaStream | null>(null);
  const iceRef = useRef<RTCIceServer[]>([{ urls: 'stun:stun.l.google.com:19302' }]);
  const meRef = useRef(me);
  useEffect(() => { meRef.current = me; }, [me]);
  // Read through a ref so a locale change never tears down the live room effect.
  const errorMessage = useErrorMessage();
  const errorMessageRef = useRef(errorMessage);
  useEffect(() => { errorMessageRef.current = errorMessage; }, [errorMessage]);

  // Re-render tiles from the peer map.
  const syncTiles = useCallback(() => {
    setTiles([...peersRef.current.entries()].map(([peerId, p]) => ({
      peerId, name: p.name, ref: p.ref, stream: p.stream, camOn: p.camOn, micOn: p.micOn, sharing: p.sharing,
    })));
  }, []);

  // A caption arrived for `ref` (a human STT line, or an agent's spoken line). Show
  // it on that tile, flag them speaking, and — for agent lines — voice it aloud via
  // the browser's speech synthesis (agents have no media track). Auto-clears after a
  // hold proportional to the line length.
  const markCaption = useCallback((ref: string, text: string, speak: boolean) => {
    if (!ref || !text) return;
    setCaptions((prev) => ({ ...prev, [ref]: text }));
    setSpeaking((prev) => { const n = new Set(prev); n.add(ref); return n; });
    const timers = captionTimers.current;
    const existing = timers.get(ref);
    if (existing) clearTimeout(existing);
    const holdMs = Math.min(14_000, 2_800 + text.length * 55);
    timers.set(ref, setTimeout(() => {
      setCaptions((prev) => { const n = { ...prev }; delete n[ref]; return n; });
      setSpeaking((prev) => { const n = new Set(prev); n.delete(ref); return n; });
      timers.delete(ref);
    }, holdMs));
    if (speak && typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try { window.speechSynthesis.speak(new SpeechSynthesisUtterance(text)); } catch {
        // error-logging: voicing is best-effort
      }
    }
  }, []);

  const send = useCallback((frame: Record<string, unknown>) => {
    const ws = wsRef.current;
    if (ws && ws.readyState === WebSocket.OPEN) {
      try { ws.send(JSON.stringify(frame)); } catch {
        // error-logging: socket may have closed between the readyState check and send
      }
    }
  }, []);

  // Create (or return) the RTCPeerConnection for a peer, wired for tracks + ICE.
  const ensurePeer = useCallback((peer: RoomPeer): PeerState => {
    const existing = peersRef.current.get(peer.id);
    if (existing) return existing;
    const pc = new RTCPeerConnection({ iceServers: iceRef.current });
    const stream = new MediaStream();
    // The relay stamps the authenticated seat as `u:<userId>`; every consumer of a tile's
    // ref (roster merge, captions, speaking ring) keys on the bare user id.
    const state: PeerState = { pc, negotiation: negotiationApi().newNegotiation(myIdRef.current, peer.id), name: peer.name || 'Guest', ref: (peer.ref ?? '').replace(/^u:/, ''), stream, camOn: true, micOn: true, sharing: false };
    peersRef.current.set(peer.id, state);

    // Publish my local tracks to this peer. Someone joining WHILE I am sharing
    // must receive the screen, not the camera — otherwise a late joiner is the
    // only person in the room looking at the wrong thing.
    const local = localRef.current;
    const shared = publishedRef.current?.getVideoTracks()[0] ?? null;
    if (local) {
      for (const track of local.getTracks()) {
        if (track.kind === 'video' && shared) continue;
        pc.addTrack(track, local);
      }
    }
    if (shared) pc.addTrack(shared, publishedRef.current!);

    pc.onicecandidate = (e) => {
      if (e.candidate) send({ type: 'rtc-ice', to: peer.id, candidate: e.candidate.toJSON() });
    };
    pc.ontrack = (e) => {
      for (const track of e.streams[0]?.getTracks() ?? [e.track]) {
        if (!state.stream.getTracks().some((t) => t.id === track.id)) state.stream.addTrack(track);
      }
      syncTiles();
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') {
        void pc.getStats().then((stats) => {
          const path = selectedMediaPath(stats, peer.id);
          if (path) setMediaPaths((current) => [path, ...current.filter((item) => item.peerId !== peer.id)]);
        }).catch(() => undefined);
      }
      if (['failed', 'closed', 'disconnected'].includes(pc.connectionState)) {
        // Leave teardown to the presence-leave frame; a transient disconnect may recover.
      }
    };
    return state;
  }, [send, syncTiles]);

  const closePeer = useCallback((peerId: string) => {
    const p = peersRef.current.get(peerId);
    if (!p) return;
    try { p.pc.close(); } catch {
      // error-logging: peer connection may already be closed
    }
    peersRef.current.delete(peerId);
    setMediaPaths((current) => current.filter((item) => item.peerId !== peerId));
    syncTiles();
  }, [syncTiles]);

  const makeOffer = useCallback(async (peer: RoomPeer) => {
    const { pc, negotiation } = ensurePeer(peer);
    await (await loadNegotiation()).offerTo(pc, negotiation, peer.id, send);
  }, [ensurePeer, send]);

  // Deterministic offerer: greater id initiates.
  const shouldOffer = useCallback((peerId: string) => myIdRef.current > peerId, []);

  const handleFrame = useCallback(async (msg: Record<string, unknown>) => {
    // Only waits the first time; frames that queue behind the load resume in arrival order.
    if (!negotiationModule) await loadNegotiation();
    const type = msg.type as string;
    const from = msg.from as string | undefined;

    if (type === 'hello') { myIdRef.current = String(msg.id ?? ''); return; }

    // Caption / agent-voice frames are broadcast server-side (agents have no socket)
    // so they carry no `from` — handle them before the peer-frame guard below.
    // A relayed CLIENT frame carries `from`; server broadcasts never do. Only the latter
    // may speak for a ref.
    if ((type === 'caption' || type === 'agent-say') && from) return;
    if (type === 'caption') { markCaption(String(msg.ref ?? ''), String(msg.text ?? ''), false); return; }
    if (type === 'agent-say') { markCaption(String(msg.ref ?? ''), String(msg.text ?? ''), true); return; }

    if (type === 'roster') {
      const peers = (msg.peers as RoomPeer[] | undefined) ?? [];
      for (const p of peers) {
        if (p.id === myIdRef.current) continue;
        ensurePeer(p);
        if (shouldOffer(p.id)) makeOffer(p);
      }
      syncTiles();
      return;
    }

    if (type === 'presence') {
      const action = msg.action as string;
      const peer = msg.peer as RoomPeer | undefined;
      if (!peer) return;
      if (action === 'join') {
        ensurePeer(peer);
        if (shouldOffer(peer.id)) makeOffer(peer);
        syncTiles();
      } else if (action === 'leave') {
        closePeer(peer.id);
      }
      return;
    }

    if (!from || (msg.to && msg.to !== myIdRef.current)) return;

    if (type === 'rtc-offer') {
      const state = ensurePeer({ id: from, name: String(msg.name ?? ''), kind: 'human', ref: String(msg.ref ?? '') });
      await negotiationApi().onOffer(state.pc, state.negotiation, from, msg.sdp as RTCSessionDescriptionInit, send);
    } else if (type === 'rtc-answer') {
      const p = peersRef.current.get(from);
      if (p) await negotiationApi().onAnswer(p.pc, msg.sdp as RTCSessionDescriptionInit);
    } else if (type === 'rtc-ice') {
      const p = peersRef.current.get(from);
      if (p && msg.candidate) await negotiationApi().onCandidate(p.pc, p.negotiation, msg.candidate as RTCIceCandidateInit);
    } else if (type === 'm-state') {
      const p = peersRef.current.get(from);
      if (p) { p.camOn = !!msg.camOn; p.micOn = !!msg.micOn; syncTiles(); }
    } else if (type === 'm-share') {
      // `replaceTrack` is deliberately invisible to the receiver, so the only way
      // a peer knows the video they are watching became a SCREEN is being told.
      const p = peersRef.current.get(from);
      if (p) { p.sharing = !!msg.on; syncTiles(); }
    }
  }, [ensurePeer, makeOffer, shouldOffer, closePeer, send, syncTiles, markCaption]);

  // Acquire media + open the socket while enabled.
  useEffect(() => {
    if (!enabled || !roomKey) { setConnection('idle'); return; }
    setConnection('connecting');
    let cancelled = false;
    let ws: WebSocket | null = null;
    let reconnector: Reconnector | null = null;

    const start = async () => {
      // 1) Local media — acquisition + error classification belong to
      //    `mediaCapture`, the one layer every sink attaches to.
      try {
        const stream = await acquireUserMedia({ video: !audioOnly, audio: true });
        if (cancelled) { stopStream(stream); return; }
        localRef.current = stream;
        setLocalStream(stream);
        stream.getVideoTracks().forEach((t) => { t.enabled = !audioOnly; });
        setCamOn(!audioOnly && stream.getVideoTracks().length > 0);
        setMicOn(true);
      } catch (e) {
        setMediaError(errorMessageRef.current(e));
      }
      // 2) ICE config (best-effort; STUN default already set).
      try {
        const cfg = await transport.ice(privacyMode, roomKey);
        if (!cancelled && cfg.iceServers?.length) iceRef.current = cfg.iceServers as RTCIceServer[];
      } catch {
        // error-logging: keep default STUN servers when ICE config cannot be fetched
      }

      // 3) Signaling socket.
      //
      // THE CREDENTIAL IS READ PER ATTEMPT, not once outside the effect. Reading it
      // once meant a room opened a beat before its token existed — a guest room being
      // minted, a session being refreshed — could never connect at all: the effect
      // returned, nothing in its dependency list ever changed again, and the surface sat
      // on "Connecting…" until the page was reloaded. Now the same retry loop that
      // survives a dropped socket also survives a late token, and says which of the two
      // it is waiting on. WHEN to retry is the shared reconnect policy (backoff, a cap on
      // attempts that never open, no retry while the tab is hidden), not a fixed 2 s loop.
      if (cancelled) return;
      reconnector = createReconnector({
        connect: () => {
          const token = transport.getToken();
          if (!token) {
            setConnection('unauthenticated');
            reconnector?.closed();
            return;
          }
          const socket = openSocket(transport.signalingUrl(roomKey, token));
          if (!socket) {
            setConnection('retrying');
            reconnector?.closed();
            return;
          }
          ws = socket;
          wsRef.current = socket;
          socket.onopen = () => {
            reconnector?.opened();
            setConnection('connected');
            send({ type: 'join', name: meRef.current.name, kind: 'human', ref: meRef.current.ref });
          };
          socket.onmessage = (ev) => {
            let msg: Record<string, unknown>;
            try { msg = JSON.parse(typeof ev.data === 'string' ? ev.data : ''); } catch { return; }
            if (msg && typeof msg.type === 'string') handleFrame(msg);
          };
          // A refused upgrade and a dropped call both land here — the relay closes the
          // socket either way — so both are `retrying`, which is the honest word for what
          // the reconnector is about to do.
          socket.onclose = (ev) => {
            if (cancelled) return;
            setConnection('retrying');
            reconnector?.closed(ev?.code);
          };
          socket.onerror = () => { try { socket.close(); } catch {
            // error-logging: socket may already be closed
          } };
        },
      });
      reconnector.start();
    };
    start();

    return () => {
      cancelled = true;
      reconnector?.stop();
      try { ws?.close(); } catch {
        // error-logging: socket may already be closed during teardown
      }
      wsRef.current = null;
      for (const [id] of peersRef.current) { try { peersRef.current.get(id)?.pc.close(); } catch {
        // error-logging: peer connection may already be closed during teardown
      } }
      peersRef.current.clear();
      stopStream(localRef.current);
      localRef.current = null;
      publishedRef.current = null;
      setLocalStream(null);
      setTiles(EMPTY);
      setConnection('idle');
      setSharing(false);
      myIdRef.current = '';
      for (const [, timer] of captionTimers.current) clearTimeout(timer);
      captionTimers.current.clear();
      setCaptions({});
      setSpeaking(new Set());
      setMediaPaths([]);
      if (typeof window !== 'undefined' && 'speechSynthesis' in window) { try { window.speechSynthesis.cancel(); } catch {
        // error-logging: cancelling speech is best-effort during teardown
      } }
    };
  }, [enabled, roomKey, audioOnly, privacyMode, transport, send, handleFrame]);

  const toggleCam = useCallback(() => {
    const stream = localRef.current;
    if (!stream) return;
    const next = !camOn;
    // Joined audio-only: there is no video track to enable. Turning the camera ON means
    // ACQUIRING one, adding it to every peer connection and renegotiating — and camOn is
    // claimed only once a track exists, so the tile never shows a camera that isn't there.
    if (next && stream.getVideoTracks().length === 0) {
      void acquireUserMedia({ video: true, audio: false }).then((video) => {
        const track = video.getVideoTracks()[0];
        if (!track || localRef.current !== stream) { stopStream(video); return; }
        stream.addTrack(track);
        for (const [id, peer] of peersRef.current) {
          peer.pc.addTrack(track, stream);
          void makeOffer({ id, name: peer.name, kind: 'human', ref: peer.ref });
        }
        setLocalStream(new MediaStream(stream.getTracks()));
        setCamOn(true);
        send({ type: 'm-state', camOn: true, micOn });
      }).catch((e) => setMediaError(errorMessageRef.current(e)));
      return;
    }
    stream.getVideoTracks().forEach((t) => { t.enabled = next; });
    setCamOn(next);
    send({ type: 'm-state', camOn: next, micOn });
  }, [camOn, micOn, send, makeOffer]);

  const toggleMic = useCallback(() => {
    const stream = localRef.current;
    if (!stream) return;
    const next = !micOn;
    stream.getAudioTracks().forEach((t) => { t.enabled = next; });
    setMicOn(next);
    send({ type: 'm-state', camOn, micOn: next });
  }, [camOn, micOn, send]);

  /**
   * Swap the outbound video track for a screen capture on every peer.
   *
   * `replaceTrack` rather than add/remove: it needs no renegotiation, so the
   * switch cannot race a glare-resolution round and leave half the room on the
   * camera. Peers are told separately (`m-share`) because the swap is otherwise
   * indistinguishable from the camera pointing at a monitor.
   */
  const publishDisplay = useCallback((stream: MediaStream) => {
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    publishedRef.current = stream;
    for (const [, peer] of peersRef.current) {
      const sender = peer.pc.getSenders().find((candidate) => candidate.track?.kind === 'video');
      if (sender) void sender.replaceTrack(track).catch(() => undefined);
      else peer.pc.addTrack(track, stream);
    }
    setSharing(true);
    send({ type: 'm-share', on: true });
  }, [send]);

  const unpublishDisplay = useCallback(() => {
    if (!publishedRef.current) return;
    publishedRef.current = null;
    const camera = localRef.current?.getVideoTracks()[0] ?? null;
    for (const [, peer] of peersRef.current) {
      const sender = peer.pc.getSenders().find((candidate) => candidate.track?.kind === 'video');
      // A null track keeps the transceiver in place and simply sends nothing —
      // the correct end state when the room was joined audio-only.
      if (sender) void sender.replaceTrack(camera).catch(() => undefined);
    }
    setSharing(false);
    send({ type: 'm-share', on: false });
  }, [send]);

  return { localStream, tiles, camOn, micOn, connected: connection === 'connected', connection, mediaError, captions, speaking, privacyMode, mediaPaths, toggleCam, toggleMic, publishDisplay, unpublishDisplay, sharing };
}

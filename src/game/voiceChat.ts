import type { ClientMessage, PlayerSnapshot, RtcIceCandidate, RtcSessionDesc } from '../shared/protocol';
import { getHouseFloorIndex } from '../shared/houseFloors';

export type VoicePeerState = 'connecting' | 'connected' | 'failed';

const FALLBACK_ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const MAX_HEAR_DIST = 18;
const FULL_VOL_DIST = 2.6;

interface PeerEntry {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  transceiver: RTCRtpTransceiver | null;
  polite: boolean;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  pendingIce: RTCIceCandidateInit[];
  state: VoicePeerState;
  retryTimer: number | null;
  retries: number;
  remoteSource: MediaStreamAudioSourceNode | null;
  remoteGain: GainNode | null;
  remoteStreamId: string | null;
}

/**
 * Friends-only WebRTC proximity voice chat manager using Perfect Negotiation.
 * - Fetches STUN + optional server-side TURN servers from /api/ice (zero keys in client).
 * - Uses bidirectional sendrecv audio transceivers so late mic-enable renegotiates cleanly.
 * - Queues ICE candidates until remoteDescription is set.
 * - Handles offer collisions cleanly via polite/impolite Perfect Negotiation pattern.
 * - Plays remote audio in <audio autoplay playsInline> elements and unlocks on user gesture.
 * - Reports per-peer connection state: 'connecting' | 'connected' | 'failed'.
 */
export class VoiceChatManager {
  private peers = new Map<string, PeerEntry>();
  private localStream: MediaStream | null = null;
  private iceServers: RTCIceServer[] = FALLBACK_ICE_SERVERS;
  private iceLoaded = false;
  private iceLoadPromise: Promise<void> | null = null;
  private cachedPlayers: PlayerSnapshot[] = [];

  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private levelRaf = 0;

  // Separate playback-only context for remote voice echo/reverb (never touches mic analyser)
  private playbackCtx: AudioContext | null = null;
  private playbackConvolver: ConvolverNode | null = null;
  private playbackWetGain: GainNode | null = null;
  private reverbZone: 'room' | 'corridor' | 'outdoor' = 'room';

  private selfId: string | null = null;
  private micEnabled = false;
  private deafened = false;
  private lastWaveSendAt = 0;
  private unlockAttached = false;

  private sendSignal: (msg: ClientMessage) => void;
  private onMicLevel: (level: number) => void;
  private onVoiceWaveLevel: (level: number) => void;
  private onPeerStatesChange: (states: Record<string, VoicePeerState>) => void;

  private readonly onGestureUnlock = () => {
    this.unlockPlayback();
  };

  constructor(
    sendSignal: (msg: ClientMessage) => void,
    onMicLevel: (level: number) => void,
    onVoiceWaveLevel: (level: number) => void,
    onPeerStatesChange: (states: Record<string, VoicePeerState>) => void,
  ) {
    this.sendSignal = sendSignal;
    this.onMicLevel = onMicLevel;
    this.onVoiceWaveLevel = onVoiceWaveLevel;
    this.onPeerStatesChange = onPeerStatesChange;
    this.attachUnlockListeners();
    void this.ensureIceServers();
  }

  private attachUnlockListeners(): void {
    if (this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = true;
    window.addEventListener('pointerdown', this.onGestureUnlock, { passive: true });
    window.addEventListener('touchstart', this.onGestureUnlock, { passive: true });
    window.addEventListener('keydown', this.onGestureUnlock, { passive: true });
  }

  private detachUnlockListeners(): void {
    if (!this.unlockAttached || typeof window === 'undefined') return;
    this.unlockAttached = false;
    window.removeEventListener('pointerdown', this.onGestureUnlock);
    window.removeEventListener('touchstart', this.onGestureUnlock);
    window.removeEventListener('keydown', this.onGestureUnlock);
  }

  private async ensureIceServers(): Promise<void> {
    if (this.iceLoaded) return;
    if (this.iceLoadPromise) {
      await this.iceLoadPromise;
      return;
    }
    this.iceLoadPromise = (async () => {
      try {
        const res = await fetch('/api/ice', { cache: 'no-store' });
        if (res.ok) {
          const data = (await res.json()) as { iceServers?: RTCIceServer[] };
          if (Array.isArray(data.iceServers) && data.iceServers.length > 0) {
            this.iceServers = data.iceServers;
          }
        }
      } catch {
        // Keep STUN fallback cleanly
      } finally {
        this.iceLoaded = true;
      }
    })();
    await this.iceLoadPromise;
  }

  private emitPeerStates(): void {
    const out: Record<string, VoicePeerState> = {};
    for (const [id, entry] of this.peers.entries()) {
      out[id] = entry.state;
    }
    this.onPeerStatesChange(out);
  }

  private setPeerState(peerId: string, entry: PeerEntry, next: VoicePeerState): void {
    if (entry.state === next) return;
    entry.state = next;
    this.emitPeerStates();

    if (next === 'connected') {
      entry.retries = 0;
      if (entry.retryTimer !== null) {
        window.clearTimeout(entry.retryTimer);
        entry.retryTimer = null;
      }
      this.unlockPlayback();
    } else if (next === 'failed' && entry.retries < 2 && entry.retryTimer === null) {
      entry.retries += 1;
      entry.retryTimer = window.setTimeout(() => {
        entry.retryTimer = null;
        if (this.peers.get(peerId) === entry && entry.state === 'failed') {
          void this.startOffer(peerId, entry, true);
        }
      }, 1500);
    }
  }

  setSelfId(selfId: string | null): void {
    this.selfId = selfId;
  }

  setDeafened(deafened: boolean): void {
    this.deafened = deafened;
    for (const peer of this.peers.values()) {
      peer.audio.muted = deafened;
      if (deafened) {
        peer.audio.volume = 0;
        if (peer.remoteGain && this.playbackCtx) {
          peer.remoteGain.gain.setTargetAtTime(0, this.playbackCtx.currentTime, 0.04);
        }
      }
    }
    if (!deafened) {
      this.unlockPlayback();
    }
  }

  private ensurePlaybackReverb(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.playbackCtx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      const ctx = new AudioCtx();
      const convolver = ctx.createConvolver();
      const len = Math.floor(ctx.sampleRate * 1.6);
      const impulse = ctx.createBuffer(2, len, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = impulse.getChannelData(ch);
        for (let i = 0; i < len; i++) {
          d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.7);
        }
      }
      convolver.buffer = impulse;

      const wet = ctx.createGain();
      wet.gain.value =
        this.reverbZone === 'corridor' ? 0.48 : this.reverbZone === 'outdoor' ? 0.06 : 0.16;
      convolver.connect(wet);
      wet.connect(ctx.destination);

      this.playbackCtx = ctx;
      this.playbackConvolver = convolver;
      this.playbackWetGain = wet;
    }
    return this.playbackCtx;
  }

  setReverbZone(zone: 'room' | 'corridor' | 'outdoor'): void {
    if (this.reverbZone === zone) return;
    this.reverbZone = zone;
    if (this.playbackCtx && this.playbackWetGain) {
      const wet = zone === 'corridor' ? 0.48 : zone === 'outdoor' ? 0.06 : 0.16;
      this.playbackWetGain.gain.setTargetAtTime(wet, this.playbackCtx.currentTime, 0.25);
    }
  }

  async enableMic(): Promise<{ ok: boolean; error?: string }> {
    if (!navigator.mediaDevices?.getUserMedia) {
      return { ok: false, error: 'المتصفح لا يدعم المايك.' };
    }

    if (!this.localStream) {
      try {
        this.localStream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          },
          video: false,
        });
      } catch {
        return { ok: false, error: 'اسمح باستخدام المايك من المتصفح عشان تتكلم مع أصحابك.' };
      }
      this.startLevelMeter(this.localStream);
    }

    this.micEnabled = true;
    const track = this.localStream.getAudioTracks()[0] ?? null;
    if (track) {
      track.enabled = true;
      for (const [peerId, entry] of this.peers.entries()) {
        const hadSenderTrack = Boolean(entry.transceiver?.sender.track);
        try {
          if (entry.transceiver) {
            entry.transceiver.direction = 'sendrecv';
            await entry.transceiver.sender.replaceTrack(track);
          } else {
            entry.transceiver = entry.pc.addTransceiver(track, {
              direction: 'sendrecv',
              streams: [this.localStream],
            });
          }
        } catch {
          // Fallback addTrack if transceiver wasn't writable
          try {
            entry.pc.addTrack(track, this.localStream);
          } catch {
            // Ignore duplicate track
          }
        }
        // Always renegotiate cleanly when mic track is attached for the first time
        if (!hadSenderTrack) {
          void this.startOffer(peerId, entry);
        }
      }
    }
    this.unlockPlayback();
    return { ok: true };
  }

  disableMic(): void {
    this.micEnabled = false;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = false;
      }
    }
    this.onMicLevel(0);
  }

  private startLevelMeter(stream: MediaStream): void {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    this.audioCtx = new AudioCtx();
    if (this.audioCtx.state === 'suspended') {
      void this.audioCtx.resume();
    }
    this.sourceNode = this.audioCtx.createMediaStreamSource(stream);
    this.analyser = this.audioCtx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.55;
    this.timeData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.sourceNode.connect(this.analyser);

    const sample = () => {
      if (!this.analyser || !this.timeData) return;
      if (!this.micEnabled) {
        this.onMicLevel(0);
        this.levelRaf = requestAnimationFrame(sample);
        return;
      }

      this.analyser.getByteTimeDomainData(this.timeData);
      let sum = 0;
      for (let i = 0; i < this.timeData.length; i++) {
        const v = (this.timeData[i] - 128) / 128;
        sum += v * v;
      }
      const rms = Math.sqrt(sum / this.timeData.length);
      const level = Math.min(1, Math.max(0, (rms - 0.015) * 6.5));
      this.onMicLevel(level);

      const now = performance.now();
      if (level > 0.06 && now - this.lastWaveSendAt >= 260) {
        this.lastWaveSendAt = now;
        this.onVoiceWaveLevel(level);
      }

      this.levelRaf = requestAnimationFrame(sample);
    };
    this.levelRaf = requestAnimationFrame(sample);
  }

  syncPeers(players: PlayerSnapshot[]): void {
    this.cachedPlayers = players;
    if (!this.selfId) return;

    // Wait for /api/ice TURN config before creating initial peers
    if (!this.iceLoaded) {
      void this.ensureIceServers().then(() => {
        if (this.selfId) this.applySyncPeers(this.cachedPlayers);
      });
      return;
    }
    this.applySyncPeers(players);
  }

  private applySyncPeers(players: PlayerSnapshot[]): void {
    if (!this.selfId) return;
    const validIds = new Set<string>();
    let changed = false;

    for (const p of players) {
      if (p.id === this.selfId) continue;
      validIds.add(p.id);
      if (!this.peers.has(p.id)) {
        const isPolite = this.selfId > p.id;
        // Impolite peer kicks off initial offer; polite handles glare cleanly via rollback
        this.createPeer(p.id, isPolite, !isPolite);
        changed = true;
      }
    }

    for (const peerId of Array.from(this.peers.keys())) {
      if (!validIds.has(peerId)) {
        this.removePeer(peerId, false);
        changed = true;
      }
    }

    if (changed) {
      this.emitPeerStates();
    }
  }

  private createPeer(peerId: string, polite: boolean, createInitialOffer: boolean): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: this.iceServers });

    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.setAttribute('webkit-playsinline', '');
    audio.muted = this.deafened;
    audio.volume = this.deafened ? 0 : 1;
    audio.style.display = 'none';
    document.body.appendChild(audio);

    const entry: PeerEntry = {
      pc,
      audio,
      transceiver: null,
      polite,
      makingOffer: false,
      ignoreOffer: false,
      isSettingRemoteAnswerPending: false,
      pendingIce: [],
      state: 'connecting',
      retryTimer: null,
      retries: 0,
      remoteSource: null,
      remoteGain: null,
      remoteStreamId: null,
    };
    this.peers.set(peerId, entry);

    // Bidirectional sendrecv transceiver guarantees audio can be sent even when mic opens late
    const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
    if (localTrack && this.localStream) {
      localTrack.enabled = this.micEnabled;
      entry.transceiver = pc.addTransceiver(localTrack, {
        direction: 'sendrecv',
        streams: [this.localStream],
      });
    } else {
      entry.transceiver = pc.addTransceiver('audio', { direction: 'sendrecv' });
    }

    pc.ontrack = (ev) => {
      const stream = ev.streams[0] ?? new MediaStream([ev.track]);
      if (audio.srcObject !== stream) {
        audio.srcObject = stream;
      }
      audio.muted = this.deafened;
      void audio.play().catch(() => {
        // Unlocked on next user gesture via onGestureUnlock
      });

      // Route a playback-only reverb tail for remote voice (audio element handles direct dry signal cleanly)
      const pCtx = this.ensurePlaybackReverb();
      if (pCtx && this.playbackConvolver && entry.remoteStreamId !== stream.id) {
        try {
          entry.remoteSource?.disconnect();
          entry.remoteGain?.disconnect();
          const src = pCtx.createMediaStreamSource(stream);
          const g = pCtx.createGain();
          g.gain.value = this.deafened ? 0 : 0.7;
          src.connect(g);
          g.connect(this.playbackConvolver);
          entry.remoteSource = src;
          entry.remoteGain = g;
          entry.remoteStreamId = stream.id;
        } catch {
          // Keep clean dry <audio> playback if browser restricts WebAudio stream routing
        }
      }
    };

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        this.sendSignal({
          type: 'rtc:ice',
          targetId: peerId,
          candidate: ev.candidate.toJSON() as RtcIceCandidate,
        });
      }
    };

    const syncConnectionState = () => {
      const conn = pc.connectionState;
      const ice = pc.iceConnectionState;
      if (conn === 'connected' || ice === 'connected' || ice === 'completed') {
        this.setPeerState(peerId, entry, 'connected');
      } else if (conn === 'failed' || ice === 'failed') {
        this.setPeerState(peerId, entry, 'failed');
      } else if (
        conn === 'connecting' ||
        conn === 'new' ||
        ice === 'checking' ||
        ice === 'new' ||
        ice === 'disconnected'
      ) {
        this.setPeerState(peerId, entry, 'connecting');
      }
    };

    pc.onconnectionstatechange = syncConnectionState;
    pc.oniceconnectionstatechange = syncConnectionState;

    if (createInitialOffer) {
      void this.startOffer(peerId, entry);
    }

    return entry;
  }

  private async startOffer(peerId: string, entry: PeerEntry, iceRestart = false): Promise<void> {
    if (entry.makingOffer || entry.pc.signalingState === 'closed') return;
    try {
      entry.makingOffer = true;
      this.setPeerState(peerId, entry, 'connecting');
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        iceRestart,
      });
      if ((entry.pc.signalingState as RTCSignalingState) === 'closed') return;
      await entry.pc.setLocalDescription(offer);
      if (entry.pc.localDescription) {
        this.sendSignal({
          type: 'rtc:offer',
          targetId: peerId,
          sdp: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      }
    } catch {
      // Glare or closed peer handled cleanly by Perfect Negotiation
    } finally {
      entry.makingOffer = false;
    }
  }

  private async flushPendingIce(entry: PeerEntry): Promise<void> {
    while (entry.pendingIce.length > 0 && entry.pc.remoteDescription?.type) {
      const cand = entry.pendingIce.shift()!;
      try {
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand));
      } catch {
        // Ignore stale candidate
      }
    }
  }

  async handleOffer(fromId: string, sdp: RtcSessionDesc): Promise<void> {
    await this.ensureIceServers();
    const isPolite = Boolean(this.selfId && this.selfId > fromId);
    let entry = this.peers.get(fromId);
    if (!entry) {
      entry = this.createPeer(fromId, isPolite, false);
      this.emitPeerStates();
    }

    const pc = entry.pc;
    if (pc.signalingState === 'closed') return;

    try {
      const readyForOffer =
        !entry.makingOffer &&
        (pc.signalingState === 'stable' || entry.isSettingRemoteAnswerPending);
      const offerCollision = !readyForOffer;

      entry.ignoreOffer = !entry.polite && offerCollision;
      if (entry.ignoreOffer) {
        return;
      }

      if (offerCollision && entry.polite && pc.signalingState !== 'stable') {
        await pc.setLocalDescription({ type: 'rollback' }).catch(() => {});
      }

      await pc.setRemoteDescription(
        new RTCSessionDescription(sdp as RTCSessionDescriptionInit),
      );
      await this.flushPendingIce(entry);

      // Attach local mic track on the transceiver if already open
      const localTrack = this.localStream?.getAudioTracks()[0] ?? null;
      if (localTrack) {
        localTrack.enabled = this.micEnabled;
        if (entry.transceiver) {
          entry.transceiver.direction = 'sendrecv';
          await entry.transceiver.sender.replaceTrack(localTrack);
        }
      }

      const answer = await pc.createAnswer();
      await pc.setLocalDescription(answer);
      if (pc.localDescription) {
        this.sendSignal({
          type: 'rtc:answer',
          targetId: fromId,
          sdp: {
            type: pc.localDescription.type,
            sdp: pc.localDescription.sdp,
          },
        });
      }
    } catch {
      this.setPeerState(fromId, entry, 'failed');
    }
  }

  async handleAnswer(fromId: string, sdp: RtcSessionDesc): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry || entry.pc.signalingState === 'closed') return;
    if (entry.pc.signalingState !== 'have-local-offer') return;

    try {
      entry.isSettingRemoteAnswerPending = true;
      await entry.pc.setRemoteDescription(
        new RTCSessionDescription(sdp as RTCSessionDescriptionInit),
      );
      entry.isSettingRemoteAnswerPending = false;
      await this.flushPendingIce(entry);
    } catch {
      entry.isSettingRemoteAnswerPending = false;
    }
  }

  async handleIce(fromId: string, candidate: RtcIceCandidate): Promise<void> {
    await this.ensureIceServers();
    const isPolite = Boolean(this.selfId && this.selfId > fromId);
    let entry = this.peers.get(fromId);
    if (!entry) {
      entry = this.createPeer(fromId, isPolite, false);
      this.emitPeerStates();
    }

    const init = candidate as RTCIceCandidateInit;
    if (!entry.pc.remoteDescription || !entry.pc.remoteDescription.type) {
      entry.pendingIce.push(init);
      return;
    }
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(init));
    } catch {
      if (!entry.ignoreOffer) {
        // Benign late candidate after restart
      }
    }
  }

  updateProximity(players: PlayerSnapshot[], inLobby: boolean): void {
    this.cachedPlayers = players;
    if (this.deafened) {
      for (const peer of this.peers.values()) {
        peer.audio.muted = true;
        peer.audio.volume = 0;
      }
      return;
    }

    const me = this.selfId ? players.find((p) => p.id === this.selfId) : undefined;
    for (const [peerId, peer] of this.peers.entries()) {
      peer.audio.muted = false;
      let vol = 1;
      if (inLobby || !me) {
        vol = 1;
      } else {
        const other = players.find((p) => p.id === peerId);
        if (!other) {
          vol = 0;
        } else {
          const dist = Math.hypot(me.x - other.x, me.z - other.z);
          if (dist <= FULL_VOL_DIST) {
            vol = 1;
          } else if (dist >= MAX_HEAR_DIST) {
            vol = 0;
          } else {
            const t = 1 - (dist - FULL_VOL_DIST) / (MAX_HEAR_DIST - FULL_VOL_DIST);
            vol = Math.max(0, Math.min(1, t * t));
          }
          // Muffle/attenuate voice chat across floors in multi-floor maps
          const vertDiff = Math.abs((me.y ?? 0) - (other.y ?? 0));
          if (vertDiff >= 2.0) {
            const floorDiff = Math.abs(getHouseFloorIndex(me.y ?? 0) - getHouseFloorIndex(other.y ?? 0));
            const floorMul = floorDiff <= 0 ? 1 : floorDiff === 1 ? 0.36 : 0.1;
            vol *= floorMul;
          }
        }
      }
      peer.audio.volume = vol;
      if (peer.remoteGain && this.playbackCtx) {
        peer.remoteGain.gain.setTargetAtTime(vol * 0.72, this.playbackCtx.currentTime, 0.08);
      }
    }
  }

  unlockPlayback(): void {
    if (this.playbackCtx && this.playbackCtx.state === 'suspended') {
      void this.playbackCtx.resume().catch(() => {});
    }
    for (const peer of this.peers.values()) {
      if (peer.audio.srcObject && peer.audio.paused) {
        void peer.audio.play().catch(() => {});
      }
    }
  }

  removePeer(peerId: string, emit = true): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    if (entry.retryTimer !== null) {
      window.clearTimeout(entry.retryTimer);
      entry.retryTimer = null;
    }
    try {
      entry.remoteSource?.disconnect();
      entry.remoteGain?.disconnect();
      entry.pc.close();
    } catch {
      // ignore
    }
    entry.audio.srcObject = null;
    entry.audio.remove();
    if (emit) {
      this.emitPeerStates();
    }
  }

  leaveRoom(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId, false);
    }
    this.selfId = null;
    this.cachedPlayers = [];
    this.emitPeerStates();
  }

  dispose(): void {
    this.detachUnlockListeners();
    this.leaveRoom();
    if (this.levelRaf) {
      cancelAnimationFrame(this.levelRaf);
      this.levelRaf = 0;
    }
    this.micEnabled = false;
    this.sourceNode?.disconnect();
    this.analyser?.disconnect();
    this.sourceNode = null;
    this.analyser = null;
    this.timeData = null;
    if (this.audioCtx) {
      void this.audioCtx.close();
      this.audioCtx = null;
    }
    if (this.playbackCtx) {
      void this.playbackCtx.close();
      this.playbackCtx = null;
    }
    this.playbackConvolver = null;
    this.playbackWetGain = null;
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        t.stop();
      }
      this.localStream = null;
    }
  }
}

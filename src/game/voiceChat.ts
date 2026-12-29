import type { ClientMessage, PlayerSnapshot, RtcIceCandidate, RtcSessionDesc } from '../shared/protocol';

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

const MAX_HEAR_DIST = 18;
const FULL_VOL_DIST = 2.6;

interface PeerEntry {
  pc: RTCPeerConnection;
  audio: HTMLAudioElement;
  sender: RTCRtpSender | null;
  makingOffer: boolean;
  pendingIce: RTCIceCandidateInit[];
}

/**
 * Friends-only WebRTC proximity voice chat manager.
 * - Uses existing room WebSocket for room-scoped SDP/ICE signaling.
 * - Provides independent Mic (talk/mute) and Headphones/Speaker (deafen) controls.
 * - Attenuates remote friends' volume smoothly by 3D distance while exploring.
 * - Feeds live RMS mic level back for UI indicator and Blind Monster sound waves.
 */
export class VoiceChatManager {
  private peers = new Map<string, PeerEntry>();
  private localStream: MediaStream | null = null;
  private audioCtx: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private timeData: Uint8Array<ArrayBuffer> | null = null;
  private levelRaf = 0;

  private selfId: string | null = null;
  private micEnabled = false;
  private deafened = false;
  private lastWaveSendAt = 0;

  private sendSignal: (msg: ClientMessage) => void;
  private onMicLevel: (level: number) => void;
  private onVoiceWaveLevel: (level: number) => void;

  constructor(
    sendSignal: (msg: ClientMessage) => void,
    onMicLevel: (level: number) => void,
    onVoiceWaveLevel: (level: number) => void,
  ) {
    this.sendSignal = sendSignal;
    this.onMicLevel = onMicLevel;
    this.onVoiceWaveLevel = onVoiceWaveLevel;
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
      }
    }
  }

  isMicEnabled(): boolean {
    return this.micEnabled;
  }

  isDeafened(): boolean {
    return this.deafened;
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
      for (const [peerId, peer] of this.peers.entries()) {
        if (peer.sender) {
          void peer.sender.replaceTrack(track);
        } else {
          peer.sender = peer.pc.addTrack(track, this.localStream);
          void this.renegotiate(peerId, peer);
        }
      }
    }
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
    if (!this.selfId) return;
    const validIds = new Set<string>();
    for (const p of players) {
      if (p.id === this.selfId) continue;
      validIds.add(p.id);
      if (!this.peers.has(p.id)) {
        const shouldOffer = this.selfId < p.id;
        this.createPeer(p.id, shouldOffer);
      }
    }
    for (const peerId of Array.from(this.peers.keys())) {
      if (!validIds.has(peerId)) {
        this.removePeer(peerId);
      }
    }
  }

  private createPeer(peerId: string, createInitialOffer: boolean): PeerEntry {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });

    const audio = document.createElement('audio');
    audio.autoplay = true;
    audio.setAttribute('playsinline', '');
    audio.muted = this.deafened;
    audio.volume = this.deafened ? 0 : 1;
    audio.style.display = 'none';
    document.body.appendChild(audio);

    const entry: PeerEntry = {
      pc,
      audio,
      sender: null,
      makingOffer: false,
      pendingIce: [],
    };
    this.peers.set(peerId, entry);

    // Ensure peer always negotiates an audio channel so either player can unmute later
    if (this.localStream) {
      const track = this.localStream.getAudioTracks()[0];
      if (track) {
        track.enabled = this.micEnabled;
        entry.sender = pc.addTrack(track, this.localStream);
      }
    } else if (createInitialOffer) {
      pc.addTransceiver('audio', { direction: 'recvonly' });
    }

    pc.ontrack = (ev) => {
      if (ev.streams[0]) {
        audio.srcObject = ev.streams[0];
      } else {
        const stream = new MediaStream([ev.track]);
        audio.srcObject = stream;
      }
      audio.muted = this.deafened;
      void audio.play().catch(() => {
        // Will play cleanly after user interaction
      });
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

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' && this.selfId && this.selfId < peerId) {
        void this.renegotiate(peerId, entry, true);
      }
    };

    if (createInitialOffer) {
      void this.renegotiate(peerId, entry);
    }

    return entry;
  }

  private async renegotiate(peerId: string, entry: PeerEntry, iceRestart = false): Promise<void> {
    if (entry.makingOffer) return;
    try {
      entry.makingOffer = true;
      const offer = await entry.pc.createOffer({
        offerToReceiveAudio: true,
        iceRestart,
      });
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
      // Ignore transient WebRTC negotiation errors
    } finally {
      entry.makingOffer = false;
    }
  }

  async handleOffer(fromId: string, sdp: RtcSessionDesc): Promise<void> {
    const entry = this.peers.get(fromId) ?? this.createPeer(fromId, false);
    try {
      await entry.pc.setRemoteDescription(
        new RTCSessionDescription(sdp as RTCSessionDescriptionInit),
      );
      while (entry.pendingIce.length > 0) {
        const cand = entry.pendingIce.shift()!;
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
      if (this.localStream && !entry.sender) {
        const track = this.localStream.getAudioTracks()[0];
        if (track) {
          track.enabled = this.micEnabled;
          entry.sender = entry.pc.addTrack(track, this.localStream);
        }
      }
      const answer = await entry.pc.createAnswer();
      await entry.pc.setLocalDescription(answer);
      if (entry.pc.localDescription) {
        this.sendSignal({
          type: 'rtc:answer',
          targetId: fromId,
          sdp: {
            type: entry.pc.localDescription.type,
            sdp: entry.pc.localDescription.sdp,
          },
        });
      }
    } catch {
      // Ignore invalid/stale offer
    }
  }

  async handleAnswer(fromId: string, sdp: RtcSessionDesc): Promise<void> {
    const entry = this.peers.get(fromId);
    if (!entry) return;
    try {
      await entry.pc.setRemoteDescription(
        new RTCSessionDescription(sdp as RTCSessionDescriptionInit),
      );
      while (entry.pendingIce.length > 0) {
        const cand = entry.pendingIce.shift()!;
        await entry.pc.addIceCandidate(new RTCIceCandidate(cand)).catch(() => {});
      }
    } catch {
      // Ignore stale answer
    }
  }

  async handleIce(fromId: string, candidate: RtcIceCandidate): Promise<void> {
    const entry = this.peers.get(fromId) ?? this.createPeer(fromId, false);
    const init = candidate as RTCIceCandidateInit;
    if (!entry.pc.remoteDescription) {
      entry.pendingIce.push(init);
      return;
    }
    try {
      await entry.pc.addIceCandidate(new RTCIceCandidate(init));
    } catch {
      // Ignore malformed candidate
    }
  }

  /**
   * Adjusts each friend's voice volume smoothly based on 3D proximity.
   * In the lobby everyone hears each other at full volume.
   */
  updateProximity(players: PlayerSnapshot[], inLobby: boolean): void {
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
      if (inLobby || !me) {
        peer.audio.volume = 1;
        continue;
      }
      const other = players.find((p) => p.id === peerId);
      if (!other) {
        peer.audio.volume = 0;
        continue;
      }
      const dist = Math.hypot(me.x - other.x, me.z - other.z);
      if (dist <= FULL_VOL_DIST) {
        peer.audio.volume = 1;
      } else if (dist >= MAX_HEAR_DIST) {
        peer.audio.volume = 0;
      } else {
        const t = 1 - (dist - FULL_VOL_DIST) / (MAX_HEAR_DIST - FULL_VOL_DIST);
        peer.audio.volume = Math.max(0, Math.min(1, t * t));
      }
    }
  }

  unlockPlayback(): void {
    for (const peer of this.peers.values()) {
      if (peer.audio.srcObject && peer.audio.paused) {
        void peer.audio.play().catch(() => {});
      }
    }
  }

  removePeer(peerId: string): void {
    const entry = this.peers.get(peerId);
    if (!entry) return;
    this.peers.delete(peerId);
    try {
      entry.pc.close();
    } catch {
      // ignore
    }
    entry.audio.srcObject = null;
    entry.audio.remove();
  }

  leaveRoom(): void {
    for (const peerId of Array.from(this.peers.keys())) {
      this.removePeer(peerId);
    }
    this.selfId = null;
  }

  dispose(): void {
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
    if (this.localStream) {
      for (const t of this.localStream.getTracks()) {
        t.stop();
      }
      this.localStream = null;
    }
  }
}

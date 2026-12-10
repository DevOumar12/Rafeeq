import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'local_preview' | 'error';

export interface VoiceCallbacks {
  onStatusChange: (status: VoiceStatus, error?: string | null) => void;
  onDetailChange?: (detail: string) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onLocalSpeaking: (speaking: boolean) => void;
  onRemoteSpeaking: (speaking: boolean) => void;
  onPartnerMuted: (muted: boolean) => void;
}

interface SignalPayload {
  senderId: string;
  offerId?: string;
  kind: 'join' | 'offer' | 'answer' | 'ice' | 'ice_batch' | 'leave' | 'mute';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  candidates?: RTCIceCandidateInit[];
  muted?: boolean;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
    { urls: 'stun:stun2.l.google.com:19302' },
    { urls: 'stun:stun.cloudflare.com:3478' },
  ];

  // Optional custom TURN server from environment variables
  const customTurnUrl = import.meta.env.VITE_TURN_URL as string | undefined;
  const customTurnUser = import.meta.env.VITE_TURN_USERNAME as string | undefined;
  const customTurnPass = import.meta.env.VITE_TURN_CREDENTIAL as string | undefined;

  if (customTurnUrl) {
    servers.push({
      urls: customTurnUrl,
      ...(customTurnUser ? { username: customTurnUser } : {}),
      ...(customTurnPass ? { credential: customTurnPass } : {}),
    });
  } else {
    // Public OpenRelay TURN fallback (UDP + TCP + TLS) for 4G/5G cellular & strict NAT
    servers.push(
      {
        urls: 'turn:openrelay.metered.ca:80',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turn:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      },
      {
        urls: 'turns:openrelay.metered.ca:443?transport=tcp',
        username: 'openrelayproject',
        credential: 'openrelayproject',
      }
    );
  }

  return servers;
}

const ICE_SERVERS = buildIceServers();

/**
 * Peer-to-Peer WebRTC Voice Session over Supabase Realtime (Broadcast + Presence).
 * - Deterministic initiator election from live Presence (eliminates double-offer collisions)
 * - Batched ICE candidate signaling (prevents Supabase Realtime rate-limiting of TURN relay candidates)
 * - Safe remote volume detection via RTCPeerConnection.getStats() (never breaks iOS/Android <audio> playback)
 */
export class CoupleVoiceSession {
  private coupleId: string;
  private userId: string;
  private isInitiator: boolean;
  private callbacks: VoiceCallbacks;

  private pc: RTCPeerConnection | null = null;
  private channel: RealtimeChannel | null = null;
  private localStream: MediaStream | null = null;
  private isMuted = false;
  private stopped = false;

  private activeOfferId: string | null = null;
  private pendingRemoteIce: { offerId?: string; candidate: RTCIceCandidateInit }[] = [];
  private outgoingIceQueue: RTCIceCandidateInit[] = [];
  private outgoingIceTimer: number | null = null;

  private makingOffer = false;
  private lastOfferAt = 0;
  private partnerPresent = false;
  private currentStatus: VoiceStatus = 'idle';
  private retryTimer: number | null = null;
  private remoteStatsTimer: number | null = null;

  private audioCtx: AudioContext | null = null;
  private meterIntervals: number[] = [];

  constructor(params: {
    coupleId: string;
    userId: string;
    isInitiator: boolean;
    callbacks: VoiceCallbacks;
  }) {
    this.coupleId = params.coupleId;
    this.userId = params.userId;
    this.isInitiator = params.isInitiator;
    this.callbacks = params.callbacks;
  }

  private setStatus(status: VoiceStatus, error?: string | null, detail?: string): void {
    this.currentStatus = status;
    this.callbacks.onStatusChange(status, error);
    if (detail !== undefined) {
      this.callbacks.onDetailChange?.(detail);
    }
  }

  async start(cloudEnabled: boolean): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.setStatus(
        'error',
        'المتصفح لا يدعم الوصول للميكروفون (تأكد من فتح التطبيق عبر HTTPS).'
      );
      return;
    }

    this.stopped = false;
    this.setStatus('connecting', null, 'جاري فتح المايك...');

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
      this.setStatus(
        'error',
        'تعذر الوصول للميكروفون — يرجى السماح بصلاحية المايك من إعدادات المتصفح.'
      );
      return;
    }

    if (this.stopped) {
      this.stop();
      return;
    }

    this.startLocalVolumeMeter(this.localStream, (speaking) => {
      this.callbacks.onLocalSpeaking(!this.isMuted && speaking);
    });

    if (!cloudEnabled || !supabase) {
      this.setStatus('local_preview', null, 'معاينة محلية');
      return;
    }

    this.setStatus('connecting', null, 'بانتظار فتح الشريك للمايك...');
    this.setupSignalingChannel();
  }

  private setupPeerConnection(offerId: string): RTCPeerConnection {
    this.clearOutgoingIceTimer();
    this.outgoingIceQueue = [];
    if (this.remoteStatsTimer !== null) {
      window.clearInterval(this.remoteStatsTimer);
      this.remoteStatsTimer = null;
    }

    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }

    this.activeOfferId = offerId;

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      iceCandidatePoolSize: 2,
    });
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.isMuted;
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && !this.stopped && this.pc === pc) {
        this.queueOutgoingIce(event.candidate.toJSON(), offerId);
      }
    };

    pc.ontrack = (event) => {
      if (this.stopped || this.pc !== pc) return;
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      event.track.enabled = true;
      this.callbacks.onRemoteStream(remoteStream);
      this.startRemoteStatsMeter(pc);
    };

    const handleStateSync = () => {
      if (!this.pc || this.pc !== pc || this.stopped) return;
      const connState = pc.connectionState;
      const iceState = pc.iceConnectionState;

      if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
        this.clearRetryTimer();
        this.setStatus('connected', null, 'متصل صوتياً 🟢');
      } else if (connState === 'failed' || iceState === 'failed') {
        if (this.isInitiator && this.partnerPresent) {
          this.setStatus('connecting', null, 'إعادة محاولة الربط الصوتي...');
          this.scheduleNegotiationRetry(1500);
        } else {
          this.setStatus('connecting', null, 'إعادة الاتصال بالشريك...');
        }
      } else if (connState === 'disconnected' || iceState === 'disconnected') {
        if (this.currentStatus === 'connected') {
          this.setStatus('connecting', null, 'انقطع الاتصال — جاري الإعادة...');
          if (this.isInitiator && this.partnerPresent) {
            this.scheduleNegotiationRetry(3500);
          }
        }
      }
    };

    pc.onconnectionstatechange = handleStateSync;
    pc.oniceconnectionstatechange = handleStateSync;

    return pc;
  }

  /** Batch outgoing ICE candidates every 180ms so Supabase Realtime never rate-limits TURN relay candidates */
  private queueOutgoingIce(candidate: RTCIceCandidateInit, offerId: string): void {
    this.outgoingIceQueue.push(candidate);
    if (this.outgoingIceTimer !== null) return;
    this.outgoingIceTimer = window.setTimeout(() => {
      this.outgoingIceTimer = null;
      if (this.stopped || this.outgoingIceQueue.length === 0) return;
      const batch = this.outgoingIceQueue;
      this.outgoingIceQueue = [];
      this.sendSignal({
        senderId: this.userId,
        offerId,
        kind: 'ice_batch',
        candidates: batch,
      });
    }, 180);
  }

  private clearOutgoingIceTimer(): void {
    if (this.outgoingIceTimer !== null) {
      window.clearTimeout(this.outgoingIceTimer);
      this.outgoingIceTimer = null;
    }
  }

  private async flushPendingRemoteIce(offerId: string): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const matching = this.pendingRemoteIce.filter(
      (item) => !item.offerId || item.offerId === offerId
    );
    this.pendingRemoteIce = [];
    for (const item of matching) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(item.candidate));
      } catch {
        // Ignore stale candidates
      }
    }
  }

  private clearRetryTimer(): void {
    if (this.retryTimer !== null) {
      window.clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private scheduleNegotiationRetry(delayMs: number): void {
    this.clearRetryTimer();
    this.retryTimer = window.setTimeout(() => {
      this.retryTimer = null;
      if (this.stopped || !this.partnerPresent || this.currentStatus === 'connected') return;
      if (this.isInitiator) {
        void this.initiateFreshOffer(true);
      } else {
        this.sendSignal({ senderId: this.userId, kind: 'join' });
      }
    }, delayMs);
  }

  private async initiateFreshOffer(force = false): Promise<void> {
    if (this.stopped || this.makingOffer) return;
    // Prevent double-offer race when presence sync and join broadcast arrive milliseconds apart
    if (!force && Date.now() - this.lastOfferAt < 4000) return;

    this.makingOffer = true;
    this.lastOfferAt = Date.now();
    this.setStatus('connecting', null, 'جاري ربط الصوت مع الشريك...');

    try {
      const offerId = `${this.userId.slice(0, 6)}-${Date.now()}`;
      const pc = this.setupPeerConnection(offerId);
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      if (this.stopped || this.pc !== pc) return;
      await pc.setLocalDescription(offer);
      this.sendSignal({
        senderId: this.userId,
        offerId,
        kind: 'offer',
        sdp: pc.localDescription?.toJSON() ?? offer,
      });
      // Safety net: if still not connected after 10s while partner is present, retry once
      this.scheduleNegotiationRetry(10000);
    } catch {
      // Ignore transient signaling errors
    } finally {
      this.makingOffer = false;
    }
  }

  private setupSignalingChannel(): void {
    const client = supabase;
    if (!client) return;

    const channel = client.channel(`rafeek-voice-${this.coupleId}`, {
      config: {
        broadcast: { self: false },
        presence: { key: this.userId },
      },
    });

    this.channel = channel;

    channel
      .on('presence', { event: 'sync' }, () => {
        if (this.stopped) return;
        const state = channel.presenceState();
        const presentIds = Object.keys(state).sort();
        const partnerNowPresent = presentIds.some((id) => id !== this.userId);
        const wasPresent = this.partnerPresent;
        this.partnerPresent = partnerNowPresent;

        // Deterministic initiator election from live Presence so BOTH sides always agree!
        if (presentIds.length >= 2) {
          this.isInitiator = presentIds[0] === this.userId;
        }

        if (partnerNowPresent && !wasPresent) {
          this.setStatus('connecting', null, 'تم إيجاد الشريك — جاري الربط...');
          if (this.isInitiator && this.currentStatus !== 'connected') {
            void this.initiateFreshOffer(false);
          } else if (!this.isInitiator && this.currentStatus !== 'connected') {
            this.scheduleNegotiationRetry(6500);
          }
        } else if (!partnerNowPresent && wasPresent) {
          this.clearRetryTimer();
          this.callbacks.onRemoteStream(null);
          this.callbacks.onRemoteSpeaking(false);
          this.callbacks.onPartnerMuted(false);
          this.setStatus('connecting', null, 'بانتظار فتح الشريك للمايك...');
        }
      })
      .on('broadcast', { event: 'webrtc' }, async ({ payload }) => {
        if (this.stopped) return;
        const msg = payload as SignalPayload | null;
        if (!msg || msg.senderId === this.userId) return;

        try {
          if (msg.kind === 'join') {
            this.partnerPresent = true;
            if (this.isInitiator && this.currentStatus !== 'connected') {
              await this.initiateFreshOffer(false);
            }
          } else if (msg.kind === 'offer' && msg.sdp) {
            this.partnerPresent = true;
            this.setStatus('connecting', null, 'جاري ربط الصوت مع الشريك...');
            const offerId = msg.offerId ?? `offer-${Date.now()}`;
            const pc = this.setupPeerConnection(offerId);
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await this.flushPendingRemoteIce(offerId);
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            this.sendSignal({
              senderId: this.userId,
              offerId,
              kind: 'answer',
              sdp: pc.localDescription?.toJSON() ?? answer,
            });
            if (this.isMuted) {
              this.sendSignal({ senderId: this.userId, kind: 'mute', muted: true });
            }
          } else if (msg.kind === 'answer' && msg.sdp && this.pc) {
            if (
              this.pc.signalingState === 'have-local-offer' &&
              (!msg.offerId || msg.offerId === this.activeOfferId)
            ) {
              await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              await this.flushPendingRemoteIce(this.activeOfferId ?? '');
              if (this.isMuted) {
                this.sendSignal({ senderId: this.userId, kind: 'mute', muted: true });
              }
            }
          } else if (msg.kind === 'ice_batch' && Array.isArray(msg.candidates)) {
            for (const cand of msg.candidates) {
              if (
                this.pc &&
                this.pc.remoteDescription &&
                (!msg.offerId || msg.offerId === this.activeOfferId)
              ) {
                await this.pc.addIceCandidate(new RTCIceCandidate(cand));
              } else {
                this.pendingRemoteIce.push({ offerId: msg.offerId, candidate: cand });
              }
            }
          } else if (msg.kind === 'ice' && msg.candidate) {
            if (
              this.pc &&
              this.pc.remoteDescription &&
              (!msg.offerId || msg.offerId === this.activeOfferId)
            ) {
              await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } else {
              this.pendingRemoteIce.push({ offerId: msg.offerId, candidate: msg.candidate });
            }
          } else if (msg.kind === 'mute') {
            this.callbacks.onPartnerMuted(Boolean(msg.muted));
          } else if (msg.kind === 'leave') {
            this.partnerPresent = false;
            this.clearRetryTimer();
            this.callbacks.onRemoteStream(null);
            this.callbacks.onRemoteSpeaking(false);
            this.callbacks.onPartnerMuted(false);
            this.setStatus('connecting', null, 'بانتظار فتح الشريك للمايك...');
          }
        } catch {
          // Ignore stale/out-of-order WebRTC signals gracefully
        }
      })
      .subscribe(async (status) => {
        if (this.stopped) return;
        if (status === 'SUBSCRIBED') {
          await channel.track({
            user_id: this.userId,
            joined_at: new Date().toISOString(),
          });
          this.sendSignal({ senderId: this.userId, kind: 'join' });
        } else if (status === 'CHANNEL_ERROR') {
          this.setStatus('error', 'تعذر الاتصال بقناة الصوت — تأكد من الإنترنت.');
        }
      });
  }

  private sendSignal(payload: SignalPayload): void {
    if (!this.channel) return;
    void this.channel.send({
      type: 'broadcast',
      event: 'webrtc',
      payload,
    });
  }

  setMuted(muted: boolean): void {
    this.isMuted = muted;
    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !muted;
      }
    }
    if (muted) {
      this.callbacks.onLocalSpeaking(false);
    }
    this.sendSignal({ senderId: this.userId, kind: 'mute', muted });
  }

  /** Safe remote speaking indicator using WebRTC getStats() — never touches <audio> output pipeline */
  private startRemoteStatsMeter(pc: RTCPeerConnection): void {
    if (this.remoteStatsTimer !== null) {
      window.clearInterval(this.remoteStatsTimer);
    }
    this.remoteStatsTimer = window.setInterval(() => {
      if (this.stopped || this.pc !== pc) return;
      void pc
        .getStats()
        .then((stats) => {
          let level = 0;
          stats.forEach((report) => {
            if (report.type === 'inbound-rtp' && report.kind === 'audio') {
              const r = report as unknown as { audioLevel?: number };
              if (typeof r.audioLevel === 'number') {
                level = Math.max(level, r.audioLevel);
              }
            }
          });
          this.callbacks.onRemoteSpeaking(level > 0.025);
        })
        .catch(() => {});
    }, 250);
  }

  private startLocalVolumeMeter(stream: MediaStream, onSpeaking: (speaking: boolean) => void): void {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
      }
      if (this.audioCtx.state === 'suspended') {
        void this.audioCtx.resume().catch(() => {});
      }
      const source = this.audioCtx.createMediaStreamSource(stream);
      const analyser = this.audioCtx.createAnalyser();
      analyser.fftSize = 256;
      source.connect(analyser);

      const data = new Uint8Array(analyser.frequencyBinCount);
      const timer = window.setInterval(() => {
        analyser.getByteFrequencyData(data);
        let sum = 0;
        for (let i = 0; i < data.length; i++) sum += data[i];
        const avg = sum / data.length;
        onSpeaking(avg > 14);
      }, 160);

      this.meterIntervals.push(timer);
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  stop(): void {
    this.stopped = true;
    this.clearRetryTimer();
    this.clearOutgoingIceTimer();
    this.sendSignal({ senderId: this.userId, kind: 'leave' });

    if (this.remoteStatsTimer !== null) {
      window.clearInterval(this.remoteStatsTimer);
      this.remoteStatsTimer = null;
    }

    for (const id of this.meterIntervals) {
      window.clearInterval(id);
    }
    this.meterIntervals = [];
    this.pendingRemoteIce = [];
    this.outgoingIceQueue = [];
    this.activeOfferId = null;
    this.partnerPresent = false;
    this.makingOffer = false;

    if (this.audioCtx) {
      void this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }

    if (this.localStream) {
      for (const track of this.localStream.getTracks()) {
        track.stop();
      }
      this.localStream = null;
    }

    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }

    if (this.channel && supabase) {
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }

    this.callbacks.onLocalSpeaking(false);
    this.callbacks.onRemoteSpeaking(false);
    this.callbacks.onPartnerMuted(false);
    this.callbacks.onRemoteStream(null);
    this.setStatus('idle', null, '');
  }
}

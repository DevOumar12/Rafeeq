import type { RealtimeChannel } from '@supabase/supabase-js';
import { supabase } from './supabase';

export type VoiceStatus = 'idle' | 'connecting' | 'connected' | 'local_preview' | 'error';

export interface VoiceCallbacks {
  onStatusChange: (status: VoiceStatus, error?: string | null) => void;
  onRemoteStream: (stream: MediaStream | null) => void;
  onLocalSpeaking: (speaking: boolean) => void;
  onRemoteSpeaking: (speaking: boolean) => void;
  onPartnerMuted: (muted: boolean) => void;
}

interface SignalPayload {
  senderId: string;
  kind: 'join' | 'offer' | 'answer' | 'ice' | 'leave' | 'mute';
  sdp?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  muted?: boolean;
}

function buildIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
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
    // Public OpenRelay TURN fallback for 4G/5G cellular & strict NAT traversal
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
      }
    );
  }

  return servers;
}

const ICE_SERVERS = buildIceServers();

/**
 * Peer-to-Peer WebRTC Voice Session over Supabase Realtime (Broadcast + Presence).
 * Audio is encrypted end-to-end (DTLS-SRTP) and isolated to the couple's private channel.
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

  private pendingIceCandidates: RTCIceCandidateInit[] = [];
  private makingOffer = false;
  private partnerPresent = false;
  private currentStatus: VoiceStatus = 'idle';
  private retryTimer: number | null = null;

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

  private setStatus(status: VoiceStatus, error?: string | null): void {
    this.currentStatus = status;
    this.callbacks.onStatusChange(status, error);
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
    this.setStatus('connecting', null);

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

    this.startVolumeMeter(this.localStream, (speaking) => {
      this.callbacks.onLocalSpeaking(!this.isMuted && speaking);
    });

    // If running in Local Demo Mode without Supabase keys, provide live local mic preview
    if (!cloudEnabled || !supabase) {
      this.setStatus('local_preview', null);
      return;
    }

    this.setupSignalingChannel();
  }

  private setupPeerConnection(): RTCPeerConnection {
    if (this.pc) {
      this.pc.onicecandidate = null;
      this.pc.ontrack = null;
      this.pc.onconnectionstatechange = null;
      this.pc.oniceconnectionstatechange = null;
      this.pc.close();
      this.pc = null;
    }
    this.pendingIceCandidates = [];

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      iceCandidatePoolSize: 4,
    });
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        track.enabled = !this.isMuted;
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && !this.stopped) {
        this.sendSignal({
          senderId: this.userId,
          kind: 'ice',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      if (this.stopped) return;
      const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
      this.callbacks.onRemoteStream(remoteStream);
      this.startVolumeMeter(remoteStream, (speaking) => {
        this.callbacks.onRemoteSpeaking(speaking);
      });
    };

    const handleStateSync = () => {
      if (!this.pc || this.pc !== pc || this.stopped) return;
      const connState = pc.connectionState;
      const iceState = pc.iceConnectionState;

      if (connState === 'connected' || iceState === 'connected' || iceState === 'completed') {
        this.clearRetryTimer();
        this.setStatus('connected', null);
      } else if (connState === 'failed' || iceState === 'failed') {
        if (this.isInitiator && this.partnerPresent) {
          this.setStatus('connecting', null);
          this.scheduleNegotiationRetry(1200);
        } else {
          this.setStatus('error', 'تعذر الاتصال الصوتي — حاول إعادة فتح المايك.');
        }
      } else if (connState === 'disconnected' || iceState === 'disconnected') {
        if (this.currentStatus === 'connected') {
          this.setStatus('connecting', null);
          if (this.isInitiator && this.partnerPresent) {
            this.scheduleNegotiationRetry(3000);
          }
        }
      }
    };

    pc.onconnectionstatechange = handleStateSync;
    pc.oniceconnectionstatechange = handleStateSync;

    return pc;
  }

  private async flushPendingIceCandidates(): Promise<void> {
    if (!this.pc || !this.pc.remoteDescription) return;
    const queued = this.pendingIceCandidates;
    this.pendingIceCandidates = [];
    for (const candidate of queued) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(candidate));
      } catch {
        // Ignore stale ICE candidates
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
        void this.initiateFreshOffer();
      } else {
        this.sendSignal({ senderId: this.userId, kind: 'join' });
      }
    }, delayMs);
  }

  private async initiateFreshOffer(): Promise<void> {
    if (this.stopped || this.makingOffer) return;
    this.makingOffer = true;
    try {
      const pc = this.setupPeerConnection();
      const offer = await pc.createOffer({ offerToReceiveAudio: true });
      if (this.stopped || this.pc !== pc) return;
      await pc.setLocalDescription(offer);
      this.sendSignal({
        senderId: this.userId,
        kind: 'offer',
        sdp: pc.localDescription?.toJSON() ?? offer,
      });
      // Safety net: if not connected within 8s while partner is present, retry once
      this.scheduleNegotiationRetry(8000);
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
        const partnerNowPresent = Object.keys(state).some((id) => id !== this.userId);
        const wasPresent = this.partnerPresent;
        this.partnerPresent = partnerNowPresent;

        if (partnerNowPresent && !wasPresent) {
          // Partner just entered the voice room!
          if (this.isInitiator) {
            if (this.currentStatus !== 'connected') {
              void this.initiateFreshOffer();
            }
          } else {
            this.sendSignal({ senderId: this.userId, kind: 'join' });
            this.scheduleNegotiationRetry(6000);
          }
        } else if (!partnerNowPresent && wasPresent) {
          this.clearRetryTimer();
          this.callbacks.onRemoteStream(null);
          this.callbacks.onRemoteSpeaking(false);
          this.callbacks.onPartnerMuted(false);
          this.setStatus('connecting', null);
        }
      })
      .on('broadcast', { event: 'webrtc' }, async ({ payload }) => {
        if (this.stopped) return;
        const msg = payload as SignalPayload | null;
        if (!msg || msg.senderId === this.userId) return;

        try {
          if (msg.kind === 'join') {
            this.partnerPresent = true;
            if (this.isInitiator) {
              // Partner joined or requested renegotiation: create a brand-new PC & fresh offer
              // so ICE candidates are freshly gathered and delivered!
              if (this.currentStatus !== 'connected') {
                await this.initiateFreshOffer();
              }
            } else if (this.currentStatus !== 'connected') {
              // Echo join so initiator knows we are listening
              this.sendSignal({ senderId: this.userId, kind: 'join' });
            }
          } else if (msg.kind === 'offer' && msg.sdp) {
            this.partnerPresent = true;
            // Responder always accepts a fresh offer on a clean PC so ICE restarts cleanly
            const pc = this.setupPeerConnection();
            await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            await this.flushPendingIceCandidates();
            const answer = await pc.createAnswer();
            await pc.setLocalDescription(answer);
            this.sendSignal({
              senderId: this.userId,
              kind: 'answer',
              sdp: pc.localDescription?.toJSON() ?? answer,
            });
            // Sync our mute status to partner right away
            if (this.isMuted) {
              this.sendSignal({ senderId: this.userId, kind: 'mute', muted: true });
            }
          } else if (msg.kind === 'answer' && msg.sdp && this.pc) {
            if (this.pc.signalingState === 'have-local-offer') {
              await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
              await this.flushPendingIceCandidates();
              if (this.isMuted) {
                this.sendSignal({ senderId: this.userId, kind: 'mute', muted: true });
              }
            }
          } else if (msg.kind === 'ice' && msg.candidate) {
            if (this.pc && this.pc.remoteDescription) {
              await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
            } else {
              // Buffer ICE candidates arriving before offer/answer completes!
              this.pendingIceCandidates.push(msg.candidate);
            }
          } else if (msg.kind === 'mute') {
            this.callbacks.onPartnerMuted(Boolean(msg.muted));
          } else if (msg.kind === 'leave') {
            this.partnerPresent = false;
            this.clearRetryTimer();
            this.callbacks.onRemoteStream(null);
            this.callbacks.onRemoteSpeaking(false);
            this.callbacks.onPartnerMuted(false);
            this.setStatus('connecting', null);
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

  private startVolumeMeter(stream: MediaStream, onSpeaking: (speaking: boolean) => void): void {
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
      }, 150);

      this.meterIntervals.push(timer);
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  stop(): void {
    this.stopped = true;
    this.clearRetryTimer();
    this.sendSignal({ senderId: this.userId, kind: 'leave' });

    for (const id of this.meterIntervals) {
      window.clearInterval(id);
    }
    this.meterIntervals = [];
    this.pendingIceCandidates = [];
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
    this.setStatus('idle', null);
  }
}

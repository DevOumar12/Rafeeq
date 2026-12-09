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

const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
];

/**
 * Peer-to-Peer WebRTC Voice Session over Supabase Realtime Broadcast.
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

  async start(cloudEnabled: boolean): Promise<void> {
    if (!navigator.mediaDevices?.getUserMedia) {
      this.callbacks.onStatusChange(
        'error',
        'المتصفح لا يدعم الوصول للميكروفون (تأكد من فتح التطبيق عبر HTTPS).'
      );
      return;
    }

    this.callbacks.onStatusChange('connecting', null);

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
      this.callbacks.onStatusChange(
        'error',
        'تعذر الوصول للميكروفون — يرجى السماح بصلاحية المايك من إعدادات المتصفح.'
      );
      return;
    }

    this.startVolumeMeter(this.localStream, (speaking) => {
      this.callbacks.onLocalSpeaking(!this.isMuted && speaking);
    });

    // If running in Local Demo Mode without Supabase keys, provide live local mic preview
    if (!cloudEnabled || !supabase) {
      this.callbacks.onStatusChange('local_preview', null);
      return;
    }

    this.setupPeerConnection();
    this.setupSignalingChannel();
  }

  private setupPeerConnection(): void {
    if (this.pc) {
      this.pc.close();
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    this.pc = pc;

    if (this.localStream) {
      for (const track of this.localStream.getAudioTracks()) {
        pc.addTrack(track, this.localStream);
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        this.sendSignal({
          senderId: this.userId,
          kind: 'ice',
          candidate: event.candidate.toJSON(),
        });
      }
    };

    pc.ontrack = (event) => {
      const [remoteStream] = event.streams;
      if (remoteStream) {
        this.callbacks.onRemoteStream(remoteStream);
        this.startVolumeMeter(remoteStream, (speaking) => {
          this.callbacks.onRemoteSpeaking(speaking);
        });
      }
    };

    pc.onconnectionstatechange = () => {
      if (!this.pc) return;
      const state = this.pc.connectionState;
      if (state === 'connected') {
        this.callbacks.onStatusChange('connected', null);
      } else if (state === 'connecting') {
        this.callbacks.onStatusChange('connecting', null);
      } else if (state === 'failed') {
        this.callbacks.onStatusChange('error', 'تعذر الاتصال الصوتي — حاول إعادة فتح المايك.');
      }
    };
  }

  private setupSignalingChannel(): void {
    const client = supabase;
    if (!client) return;

    const channel = client.channel(`rafeek-voice-${this.coupleId}`, {
      config: {
        broadcast: { self: false },
      },
    });

    this.channel = channel;

    channel
      .on('broadcast', { event: 'webrtc' }, async ({ payload }) => {
        const msg = payload as SignalPayload | null;
        if (!msg || msg.senderId === this.userId) return;

        try {
          if (msg.kind === 'join') {
            // Partner joined voice room; initiator creates fresh offer
            if (this.isInitiator) {
              if (!this.pc || this.pc.signalingState === 'closed') {
                this.setupPeerConnection();
              }
              await this.createAndSendOffer();
            } else {
              // Notify partner we are also present so initiator sends offer
              this.sendSignal({ senderId: this.userId, kind: 'join' });
            }
          } else if (msg.kind === 'offer' && msg.sdp) {
            if (!this.pc || this.pc.signalingState === 'closed') {
              this.setupPeerConnection();
            }
            await this.pc!.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            const answer = await this.pc!.createAnswer();
            await this.pc!.setLocalDescription(answer);
            this.sendSignal({
              senderId: this.userId,
              kind: 'answer',
              sdp: answer,
            });
          } else if (msg.kind === 'answer' && msg.sdp && this.pc) {
            if (this.pc.signalingState === 'have-local-offer') {
              await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
            }
          } else if (msg.kind === 'ice' && msg.candidate && this.pc) {
            await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
          } else if (msg.kind === 'mute') {
            this.callbacks.onPartnerMuted(Boolean(msg.muted));
          } else if (msg.kind === 'leave') {
            this.callbacks.onRemoteStream(null);
            this.callbacks.onRemoteSpeaking(false);
            this.callbacks.onStatusChange('connecting', null);
          }
        } catch {
          // Ignore stale/out-of-order WebRTC signals gracefully
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          this.sendSignal({ senderId: this.userId, kind: 'join' });
          if (this.isInitiator) {
            void this.createAndSendOffer();
          }
        }
      });
  }

  private async createAndSendOffer(): Promise<void> {
    if (!this.pc) return;
    try {
      const offer = await this.pc.createOffer({ offerToReceiveAudio: true });
      await this.pc.setLocalDescription(offer);
      this.sendSignal({
        senderId: this.userId,
        kind: 'offer',
        sdp: offer,
      });
    } catch {
      // ignore
    }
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
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      if (!this.audioCtx) {
        this.audioCtx = new AudioCtx();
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
        onSpeaking(avg > 16);
      }, 150);

      this.meterIntervals.push(timer);
    } catch {
      // Ignore Web Audio restrictions
    }
  }

  stop(): void {
    this.sendSignal({ senderId: this.userId, kind: 'leave' });

    for (const id of this.meterIntervals) {
      window.clearInterval(id);
    }
    this.meterIntervals = [];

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
      this.pc.close();
      this.pc = null;
    }

    if (this.channel && supabase) {
      void supabase.removeChannel(this.channel);
      this.channel = null;
    }

    this.callbacks.onLocalSpeaking(false);
    this.callbacks.onRemoteSpeaking(false);
    this.callbacks.onRemoteStream(null);
    this.callbacks.onStatusChange('idle', null);
  }
}

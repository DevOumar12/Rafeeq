import type { RealtimeChannel } from '@supabase/supabase-js';
import type { LudoGameState } from './ludoEngine';
import { supabase } from './supabase';

export interface OnlineMatchRow {
  id: string;
  couple_id: string;
  player_0_id: string;
  player_1_id: string;
  state: LudoGameState;
  updated_by: string | null;
  updated_at: string;
}

export interface OnlineMatchConnection {
  broadcastState: (state: LudoGameState, updatedBy: string) => void;
  unsubscribe: () => void;
}

export async function fetchOnlineLudoMatch(coupleId: string): Promise<OnlineMatchRow | null> {
  if (!supabase) return null;
  const { data, error } = await supabase
    .from('ludo_matches')
    .select('*')
    .eq('couple_id', coupleId)
    .maybeSingle();

  if (error || !data) return null;
  return data as OnlineMatchRow;
}

export async function upsertOnlineLudoMatch(params: {
  coupleId: string;
  player0Id: string;
  player1Id: string;
  state: LudoGameState;
  updatedBy: string;
}): Promise<boolean> {
  if (!supabase) return false;
  const { error } = await supabase.from('ludo_matches').upsert(
    {
      couple_id: params.coupleId,
      player_0_id: params.player0Id,
      player_1_id: params.player1Id,
      state: params.state,
      updated_by: params.updatedBy,
      updated_at: new Date().toISOString(),
    },
    { onConflict: 'couple_id' }
  );
  if (error) {
    console.warn('[Six Online] upsertOnlineLudoMatch error:', error.message);
  }
  return !error;
}

export function subscribeOnlineLudoMatch(params: {
  coupleId: string;
  userId: string;
  onRemoteState: (state: LudoGameState, updatedBy: string | null) => void;
  onPresenceChange: (partnerOnline: boolean) => void;
  onStatusChange?: (connected: boolean) => void;
}): OnlineMatchConnection {
  const client = supabase;
  if (!client) {
    params.onStatusChange?.(false);
    return {
      broadcastState: () => {},
      unsubscribe: () => {},
    };
  }

  let isSubscribed = false;
  let pendingBroadcast: { state: LudoGameState; updatedBy: string } | null = null;

  const channel: RealtimeChannel = client.channel(`rafeek-ludo-${params.coupleId}`, {
    config: {
      broadcast: { self: false },
      presence: {
        key: params.userId,
      },
    },
  });

  channel
    // 1. Ultra-fast WebSocket Broadcast (<50ms direct spouse-to-spouse delivery!)
    .on('broadcast', { event: 'six_state' }, (msg) => {
      const payload = msg.payload as { state?: LudoGameState; updatedBy?: string } | null;
      if (!payload?.state) return;
      if (payload.updatedBy && payload.updatedBy === params.userId) return;
      params.onRemoteState(payload.state, payload.updatedBy ?? null);
    })
    // 2. Database Postgres Changes backup (guarantees durability even if a broadcast packet was missed)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'ludo_matches',
        filter: `couple_id=eq.${params.coupleId}`,
      },
      (payload) => {
        const row = payload.new as Partial<OnlineMatchRow> | null;
        if (!row?.state) return;
        if (row.updated_by && row.updated_by === params.userId) return;
        params.onRemoteState(row.state, row.updated_by ?? null);
      }
    )
    .on('presence', { event: 'sync' }, () => {
      const presenceState = channel.presenceState();
      const onlineIds = Object.keys(presenceState);
      const partnerPresent = onlineIds.some((id) => id !== params.userId);
      params.onPresenceChange(partnerPresent);
    })
    .subscribe(async (status) => {
      if (status === 'SUBSCRIBED') {
        isSubscribed = true;
        params.onStatusChange?.(true);
        await channel.track({
          user_id: params.userId,
          online_at: new Date().toISOString(),
        });
        if (pendingBroadcast) {
          const queued = pendingBroadcast;
          pendingBroadcast = null;
          void channel.send({
            type: 'broadcast',
            event: 'six_state',
            payload: queued,
          });
        }
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        isSubscribed = false;
        params.onStatusChange?.(false);
      }
    });

  return {
    broadcastState: (state: LudoGameState, updatedBy: string) => {
      if (!isSubscribed) {
        pendingBroadcast = { state, updatedBy };
        return;
      }
      void channel.send({
        type: 'broadcast',
        event: 'six_state',
        payload: { state, updatedBy },
      });
    },
    unsubscribe: () => {
      isSubscribed = false;
      pendingBroadcast = null;
      void client.removeChannel(channel);
    },
  };
}

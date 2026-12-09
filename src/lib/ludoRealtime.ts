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
  return !error;
}

export function subscribeOnlineLudoMatch(params: {
  coupleId: string;
  userId: string;
  onRemoteState: (state: LudoGameState, updatedBy: string | null) => void;
  onPresenceChange: (partnerOnline: boolean) => void;
  onStatusChange?: (connected: boolean) => void;
}): () => void {
  const client = supabase;
  if (!client) {
    params.onStatusChange?.(false);
    return () => {};
  }

  const channel = client.channel(`rafeek-ludo-${params.coupleId}`, {
    config: {
      presence: {
        key: params.userId,
      },
    },
  });

  channel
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
        params.onStatusChange?.(true);
        await channel.track({
          user_id: params.userId,
          online_at: new Date().toISOString(),
        });
      } else if (status === 'CLOSED' || status === 'CHANNEL_ERROR') {
        params.onStatusChange?.(false);
      }
    });

  return () => {
    void client.removeChannel(channel);
  };
}

'use client';

import { useEffect, useState } from 'react';
import { getClient } from '@/lib/supabase';
import { Player } from '@/types';

export function usePlayers(roomId: string | null) {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!roomId) return;
    const db = getClient();

    db.from('players')
      .select('*')
      .eq('room_id', roomId)
      .order('seat')
      .then(({ data }) => {
        setPlayers((data ?? []) as Player[]);
        setLoading(false);
      });

    const channel = db
      .channel(`players:${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'players', filter: `room_id=eq.${roomId}` },
        () => {
          db.from('players')
            .select('*')
            .eq('room_id', roomId)
            .order('seat')
            .then(({ data }) => setPlayers((data ?? []) as Player[]));
        }
      )
      .subscribe();

    return () => { db.removeChannel(channel); };
  }, [roomId]);

  return { players, loading };
}

'use client';

import { useEffect, useState } from 'react';
import { getClient } from '@/lib/supabase';
import { Room } from '@/types';

export function useRoom(roomId: string | null) {
  const [room, setRoom] = useState<Room | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!roomId) return;
    const db = getClient();

    db.from('rooms')
      .select('*')
      .eq('id', roomId)
      .single()
      .then(({ data }) => {
        setRoom(data as Room | null);
        setLoading(false);
      });

    const channel = db
      .channel(`room:${roomId}`)
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'rooms', filter: `id=eq.${roomId}` },
        (payload) => {
          if (payload.eventType === 'DELETE') {
            setRoom(null);
          } else {
            setRoom(payload.new as Room);
          }
        }
      )
      .subscribe();

    return () => { db.removeChannel(channel); };
  }, [roomId]);

  return { room, loading };
}

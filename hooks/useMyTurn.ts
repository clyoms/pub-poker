'use client';

import { Room, Player } from '@/types';

export function useMyTurn(room: Room | null, me: Player | null): boolean {
  if (!room || !me) return false;
  return room.current_actor === me.id;
}

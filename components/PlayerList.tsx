import { Player, Room } from '@/types';

interface Props {
  players: Player[];
  room: Room;
  myId: string;
}

const STATUS_LABEL: Record<string, string> = {
  active: '',
  folded: 'Folded',
  all_in: 'All In',
  sitting_out: 'Sitting Out',
};

export default function PlayerList({ players, room, myId }: Props) {
  const sorted = [...players].sort((a, b) => a.seat - b.seat);

  return (
    <div className="flex flex-col gap-2">
      {sorted.map((p) => {
        const isDealer = p.seat === room.dealer_seat && room.status === 'active';
        const isActor = room.current_actor === p.id;
        const isMe = p.id === myId;

        return (
          <div
            key={p.id}
            className={`flex items-center justify-between px-4 py-3 rounded-xl border transition-colors ${
              isActor
                ? 'border-yellow-400 bg-yellow-900/20'
                : isMe
                ? 'border-green-700 bg-green-950/30'
                : 'border-gray-700 bg-gray-800/50'
            }`}
          >
            <div className="flex items-center gap-2">
              {isDealer && (
                <span className="text-xs font-bold bg-white text-black rounded-full w-5 h-5 flex items-center justify-center">D</span>
              )}
              <span className={`font-semibold ${isMe ? 'text-green-400' : 'text-white'}`}>
                {p.name}{isMe ? ' (you)' : ''}
              </span>
              {STATUS_LABEL[p.status] && (
                <span className="text-xs text-gray-400 ml-1">{STATUS_LABEL[p.status]}</span>
              )}
            </div>
            <div className="text-right">
              <p className="text-sm font-mono text-green-300">€{p.chips.toFixed(2)}</p>
              {p.current_bet > 0 && (
                <p className="text-xs text-yellow-300">bet €{p.current_bet.toFixed(2)}</p>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}

interface Props {
  pot: number;
}

export default function PotDisplay({ pot }: Props) {
  return (
    <div className="text-center">
      <p className="text-xs text-gray-400 uppercase tracking-widest mb-0.5">Pot</p>
      <p className="text-2xl font-bold text-yellow-300">€{pot.toFixed(2)}</p>
    </div>
  );
}

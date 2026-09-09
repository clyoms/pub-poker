export type ReferencePhase = 'preflop' | 'flop' | 'turn' | 'river' | 'settled';

export class ReferenceCheckdownTable {
  readonly seats: number[];
  readonly buttonSeat: number;
  phase: ReferencePhase = 'preflop';
  pendingSeats: number[];
  actionCount = 0;

  constructor(seats: number[], buttonSeat: number) {
    this.seats = [...seats].sort((a, b) => a - b);
    this.buttonSeat = buttonSeat;
    this.pendingSeats = this.preflopOrder();
  }

  private clockwiseAfter(seat: number): number[] {
    return [...this.seats].sort((left, right) => {
      const leftDistance = (left - seat + 6) % 6 || 6;
      const rightDistance = (right - seat + 6) % 6 || 6;
      return leftDistance - rightDistance;
    });
  }

  private preflopOrder(): number[] {
    if (this.seats.length === 2) return this.clockwiseAfter(this.buttonSeat).reverse();
    const afterButton = this.clockwiseAfter(this.buttonSeat);
    const bigBlind = afterButton[1];
    return this.clockwiseAfter(bigBlind);
  }

  currentSeat(): number | null {
    return this.pendingSeats[0] ?? null;
  }

  act(): void {
    if (this.pendingSeats.length === 0) throw new Error('Reference table has no pending actor');
    this.pendingSeats.shift();
    this.actionCount += 1;
    if (this.pendingSeats.length > 0) return;
    if (this.phase === 'river') {
      this.phase = 'settled';
      return;
    }
    this.phase = this.phase === 'preflop' ? 'flop' : this.phase === 'flop' ? 'turn' : 'river';
    this.pendingSeats = this.clockwiseAfter(this.buttonSeat);
  }
}

import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { breakdownTotal, defaultChipBreakdown } from '@/lib/poker/settings';
import { draftFromBuyIn, settingsFromDraft } from '@/components/TableSettingsForm';

const push = vi.fn();
const createRoom = vi.fn();
const joinRoom = vi.fn();

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push, back: vi.fn() }),
  useSearchParams: () => new URLSearchParams('code=ABCDE'),
}));

vi.mock('@/lib/supabase', () => ({
  generateRoomCode: () => 'QWERT',
  getGameRepository: () => ({ createRoom, joinRoom }),
}));

const { default: CreateRoom } = await import('@/app/create/page');
const { default: JoinPage } = await import('@/app/join/page');

beforeEach(() => {
  push.mockReset();
  createRoom.mockReset();
  joinRoom.mockReset();
});

describe('the default table adds up', () => {
  it('turns the default 20 euro setup into exactly 20.00', () => {
    const { settings, errors } = settingsFromDraft(draftFromBuyIn('20.00'));
    expect(errors).toEqual({});
    expect(settings?.buyIn).toBe(2_000);
    expect(settings?.smallBlind).toBe(50);
    expect(settings?.bigBlind).toBe(100);
  });

  it('lays out chips that come to the buy-in exactly, with nothing left over', () => {
    const breakdown = defaultChipBreakdown(2_000);
    expect(breakdownTotal(breakdown)).toBe(2_000);
    expect(breakdown.uncovered).toBe(0);
  });

  it('accepts 1.23 even though no chip set can build it', () => {
    const { settings, errors } = settingsFromDraft(draftFromBuyIn('1.23'));
    expect(errors).toEqual({});
    expect(settings?.buyIn).toBe(123);
    // Chips are presentation only. The stack is 1.23 whatever the chips show,
    // and this is exactly where the old screen disabled the Create Room button.
    expect(defaultChipBreakdown(123).uncovered).toBeGreaterThan(0);
  });

  it('names the field and the rule when a value is out of range', () => {
    expect(settingsFromDraft(draftFromBuyIn('0.50')).errors.buyIn).toBe('Buy-in must be between €1.00 and €10,000.00');
    expect(settingsFromDraft({ ...draftFromBuyIn('20.00'), bigBlind: '0.25' }).errors.bigBlind)
      .toBe('Big blind must be at least the small blind');
    expect(settingsFromDraft({ ...draftFromBuyIn('20.00'), ante: 'lots' }).errors.ante)
      .toContain('two decimal places');
    expect(settingsFromDraft({ ...draftFromBuyIn('20.00'), turnTimerSeconds: '5' }).errors.turnTimerSeconds)
      .toContain('between 10 and 300');
  });
});

describe('creating a room', () => {
  it('walks the three steps on the keyboard alone and labels every control', async () => {
    const user = userEvent.setup();
    render(<CreateRoom />);

    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
    await user.type(screen.getByLabelText('Your name'), 'Liam{Enter}');

    expect(screen.getByText('Step 2 of 3')).toBeInTheDocument();
    // Every label reaches its own control, so getByLabelText finding them is
    // the assertion.
    expect(screen.getByLabelText('Buy-in (€)')).toHaveValue('20.00');
    expect(screen.getByLabelText('Small blind (€)')).toHaveValue('0.50');
    expect(screen.getByLabelText('Big blind (€)')).toHaveValue('1.00');
    expect(screen.getByLabelText('Ante (€)')).toBeInTheDocument();
    expect(screen.getByLabelText('Rebuys')).toBeInTheDocument();

    await user.type(screen.getByLabelText('Turn timer (seconds)'), '{Enter}');
    expect(screen.getByText('Step 3 of 3')).toBeInTheDocument();
    expect(screen.getByText('Every player starts on').closest('div')).toHaveTextContent('€20.00');
    expect(screen.getByText('Chips laid out').closest('div')).toHaveTextContent('€20.00');
  });

  it('refuses to leave step one without a name', async () => {
    const user = userEvent.setup();
    render(<CreateRoom />);
    await user.click(screen.getByRole('button', { name: 'Next' }));
    expect(screen.getByText('Enter the name the table will see.')).toBeInTheDocument();
    expect(screen.getByText('Step 1 of 3')).toBeInTheDocument();
  });

  it('keeps every entered value when the create transaction fails', async () => {
    createRoom.mockResolvedValue({
      ok: false,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'The game service cannot be reached right now.' },
    });
    const user = userEvent.setup();
    render(<CreateRoom />);

    await user.type(screen.getByLabelText('Your name'), 'Liam{Enter}');
    await user.clear(screen.getByLabelText('Buy-in (€)'));
    await user.type(screen.getByLabelText('Buy-in (€)'), '35.00{Enter}');
    await user.click(screen.getByRole('button', { name: 'Create room' }));

    await waitFor(() => expect(screen.getByRole('alert')).toHaveAttribute('data-error-code', 'SERVICE_UNAVAILABLE'));
    expect(screen.getByText('Service unavailable')).toBeInTheDocument();
    expect(push).not.toHaveBeenCalled();

    // Back through the steps: nothing the host typed was thrown away.
    await user.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByLabelText('Buy-in (€)')).toHaveValue('35.00');
    await user.click(screen.getByRole('button', { name: '← Back' }));
    expect(screen.getByLabelText('Your name')).toHaveValue('Liam');
  });

  it('sends the host to the new room when the create succeeds', async () => {
    createRoom.mockResolvedValue({ ok: true, value: {} });
    const user = userEvent.setup();
    render(<CreateRoom />);

    await user.type(screen.getByLabelText('Your name'), 'Liam{Enter}');
    await user.type(screen.getByLabelText('Turn timer (seconds)'), '{Enter}');
    await user.click(screen.getByRole('button', { name: 'Create room' }));

    await waitFor(() => expect(push).toHaveBeenCalledWith('/room/QWERT'));
    expect(createRoom).toHaveBeenCalledWith(expect.objectContaining({
      roomId: 'QWERT',
      settings: expect.objectContaining({ buyIn: 2_000 }),
    }));
  });
});

describe('joining a room', () => {
  it('prefills the code from the shared link', () => {
    render(<JoinPage />);
    expect(screen.getByLabelText('Room code')).toHaveValue('ABCDE');
  });

  it('calls an outage an outage, not a missing room', async () => {
    joinRoom.mockResolvedValue({
      ok: false,
      error: { code: 'SERVICE_UNAVAILABLE', message: 'The game service cannot be reached right now.' },
    });
    const user = userEvent.setup();
    render(<JoinPage />);

    await user.type(screen.getByLabelText('Your name'), 'Ciarán{Enter}');
    await waitFor(() => expect(screen.getByRole('alert')).toHaveAttribute('data-error-code', 'SERVICE_UNAVAILABLE'));
    expect(screen.getByText('Service unavailable')).toBeInTheDocument();
    expect(screen.queryByText('Room unavailable')).not.toBeInTheDocument();
    expect(screen.getByLabelText('Your name')).toHaveValue('Ciarán');
  });

  it('says a full room is full and a missing room is missing', async () => {
    const user = userEvent.setup();
    for (const [code, title] of [['ROOM_FULL', 'Room full'], ['ROOM_NOT_FOUND', 'Room unavailable']] as const) {
      joinRoom.mockResolvedValue({ ok: false, error: { code, message: '' } });
      const view = render(<JoinPage />);
      await user.type(screen.getAllByLabelText('Your name')[0], 'Ciarán{Enter}');
      await waitFor(() => expect(screen.getAllByText(title).length).toBeGreaterThan(0));
      view.unmount();
    }
  });
});

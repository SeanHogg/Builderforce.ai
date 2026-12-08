import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import { listStarterKits } from '@builderforce/ide-templates/kits';
import en from '@/i18n/messages/en.json';
import { StarterKitPicker } from './StarterKitPicker';

// The global mock echoes keys; these assert the real English copy, so a missing key fails too.
vi.unmock('next-intl');

const kits = listStarterKits();
const copy = en.creationCanvas;

function renderPicker({ disabled = false, busyKitId }: { disabled?: boolean; busyKitId?: string } = {}) {
  const onStart = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <StarterKitPicker className="grid" disabled={disabled} busyKitId={busyKitId} onStart={onStart} />
    </NextIntlClientProvider>,
  );
  const cards = within(screen.getByRole('group', { name: copy.starterKitLabel })).getAllByRole('button');
  const cardFor = (label: string) => cards.find((card) => card.querySelector('b')?.textContent === label)!;
  return { onStart, cards, cardFor };
}

describe('StarterKitPicker', () => {
  it('offers every kit as a card, with no dropdown or separate Create step', () => {
    const { cards, cardFor } = renderPicker();
    expect(cards).toHaveLength(kits.length);
    for (const kit of kits) expect(cardFor(kit.label)).toBeDefined();
    expect(screen.queryByRole('combobox')).toBeNull();
    expect(screen.queryByRole('button', { name: 'Create' })).toBeNull();
  });

  it('starts a kit on one click', () => {
    const { onStart, cardFor } = renderPicker();
    fireEvent.click(cardFor(kits[0]!.label));
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith(expect.objectContaining({ value: kits[0]!.value }));
  });

  it('starts nothing while disabled', () => {
    const { onStart, cards } = renderPicker({ disabled: true });
    for (const card of cards) expect((card as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(cards[0]!);
    expect(onStart).not.toHaveBeenCalled();
  });

  it('marks only the kit being created as busy', () => {
    const { cards, cardFor } = renderPicker({ disabled: true, busyKitId: kits[0]!.value });
    const busy = cardFor(kits[0]!.label);
    expect(busy.getAttribute('aria-busy')).toBe('true');
    expect(busy.textContent).toContain(copy.surface.app.start.creating);
    for (const card of cards.filter((candidate) => candidate !== busy)) {
      expect(card.getAttribute('aria-busy')).toBe('false');
      expect(card.textContent).toMatch(new RegExp(`${copy.surface.app.start.kitTagline}|${copy.surface.app.start.mobileKitTagline}|${copy.surface.app.start.agentsKitTagline}`));
    }
  });

  it('words a mobile kit as a phone app, with its own icon', () => {
    const { cardFor } = renderPicker();
    const mobile = cardFor(kits.find((kit) => kit.value === 'expo-node')!.label);
    const web = cardFor(kits.find((kit) => kit.value === 'react-node')!.label);
    expect(mobile.textContent).toContain(copy.surface.app.start.mobileKitTagline);
    expect(web.textContent).toContain(copy.surface.app.start.kitTagline);
    expect(mobile.querySelector('[aria-hidden]')?.innerHTML).not.toBe(web.querySelector('[aria-hidden]')?.innerHTML);
  });

  it('regression: the agent kits are their own labelled group, listed above the app kits', () => {
    const agentKits = kits.filter((kit) => kit.category === 'agents');
    expect(agentKits.length).toBeGreaterThan(0);
    const { cards, cardFor } = renderPicker();
    const group = screen.getByRole('group', { name: copy.starterKitLabel });
    const headings = [...group.querySelectorAll('strong')].map((heading) => heading.textContent);
    expect(headings).toEqual([copy.starterKitAgentsLabel, copy.starterKitLabel]);
    // The first cards are the agent kits, in registry order, wearing the agents tagline.
    agentKits.forEach((kit, index) => {
      expect(cards[index]).toBe(cardFor(kit.label));
      expect(cards[index]!.textContent).toContain(copy.surface.app.start.agentsKitTagline);
    });
    const firstAppCard = cards[agentKits.length]!;
    expect(firstAppCard.textContent).not.toContain(copy.surface.app.start.agentsKitTagline);
    expect(group.textContent!.indexOf(copy.starterKitAgentsLabel)).toBeLessThan(group.textContent!.indexOf(firstAppCard.textContent!));
  });
});

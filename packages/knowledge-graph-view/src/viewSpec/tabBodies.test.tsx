// @vitest-environment jsdom
import { render } from '@testing-library/react';
import type { ReactNode } from 'react';
import { expect, it } from 'vitest';
import { tabBodies } from './tabBodies';

const text = (body: ReactNode) => render(<>{body}</>).container.textContent;

it('puts what waits for a person first with the World\'s own, and chats and agents first with the host\'s', () => {
    const out = tabBodies({ needsYou: 'host', chats: 'host', agents: 'host' }, { needsYou: 'own', chats: 'own', agents: 'own' });
    expect([text(out.needsYou), text(out.chats), text(out.agents)]).toEqual(['ownhost', 'hostown', 'hostown']);
});

it('gives the one there is, and nothing where neither has anything', () => {
    const out = tabBodies(undefined, { agents: 'own' });
    expect([out.needsYou, out.chats, out.agents]).toEqual([undefined, undefined, 'own']);
    expect(tabBodies({ chats: 'host' }, {}).chats).toBe('host');
});

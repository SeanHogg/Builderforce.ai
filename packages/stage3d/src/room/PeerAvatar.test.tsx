import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';

// `Html` portals into a WebGL scene and the figure is three.js geometry; outside a
// scene neither can mount, and neither is what these tests are about.
vi.mock('@react-three/drei', () => ({
  Html: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
vi.mock('./PlayerAvatar', () => ({ AvatarFigure: () => null }));

import { PeerAvatar } from './PeerAvatar';

const base = { position: [0, 0, 0] as [number, number, number], yaw: 0, color: '#4c6ef5', label: 'Ada Lovelace', live: true };

describe('PeerAvatar face', () => {
  it('regression: renders the fallback initial when no renderFace is given and there is no picture', () => {
    render(<PeerAvatar {...base} />);
    expect(screen.getByTestId('peer-face-initial').textContent).toBe('A');
    expect(screen.queryByTestId('peer-face-image')).toBeNull();
  });

  it('renders a round image of their picture by default when they have one', () => {
    render(<PeerAvatar {...base} avatarUrl="https://example.test/ada.png" />);
    const image = screen.getByTestId('peer-face-image') as HTMLImageElement;
    expect(image.getAttribute('src')).toBe('https://example.test/ada.png');
    expect(image.style.borderRadius).toBe('50%');
    expect(screen.queryByTestId('peer-face-initial')).toBeNull();
  });

  it('uses the host face instead of the initial when renderFace is given', () => {
    render(
      <PeerAvatar
        {...base}
        avatarUrl="https://example.test/ada.png"
        renderFace={({ name, avatarUrl }) => <img alt={name} src={avatarUrl} />}
      />,
    );
    expect(screen.queryByTestId('peer-face-initial')).toBeNull();
    expect(screen.getByAltText('Ada Lovelace')).toBeTruthy();
  });

  it('draws no face at all for a person without a picture when the host owns faces', () => {
    render(<PeerAvatar {...base} renderFace={() => <span data-testid="host-face" />} />);
    expect(screen.queryByTestId('host-face')).toBeNull();
    expect(screen.queryByTestId('peer-face-initial')).toBeNull();
  });
});

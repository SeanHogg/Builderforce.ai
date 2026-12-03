import { Button, type ButtonVariant } from './Button';
import { Icon } from './Icon';
import { useAskBrain, type AskBrainRequest } from '@/lib/brain/useAskBrain';

/**
 * The row action every panel offers: hand THIS to the Brain. A thin face over
 * `useAskBrain` — the same primitive, so an error group's "Fix with the Brain" and a
 * panel's "Ask the Brain to set it up" cannot drift into two ways of reaching the
 * composer. `children` is the visible label.
 */
export function AskBrainButton({ ask, variant = 'secondary', size = 'sm', children, className }: {
  ask: AskBrainRequest;
  variant?: ButtonVariant;
  size?: 'sm' | 'md';
  children: React.ReactNode;
  className?: string;
}) {
  const askBrain = useAskBrain();
  return (
    <Button
      type="button"
      variant={variant}
      size={size}
      {...(className ? { className } : {})}
      onClick={(event) => {
        // A row is usually itself clickable (it opens the detail) — asking is not opening.
        event.stopPropagation();
        askBrain(ask);
      }}
    >
      <Icon name="sparkles" size={14} aria-hidden />
      {children}
    </Button>
  );
}

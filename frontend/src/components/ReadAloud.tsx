/**
 * "Read this to me" — one control, wherever there are words.
 *
 * The platform had exactly one use of the browser's speech synthesiser, buried
 * in the meetings room for captions, so nothing a person wrote or generated
 * could be listened to. That excludes anyone reading below the register the
 * model happened to write in — a lower reading level, dyslexia, a second
 * language, tired eyes at the end of a day — from content that is sitting right
 * there on the screen.
 *
 * It decides its own visibility, per the shared-component rule: no caller passes
 * a `canSpeak` boolean, because the same two facts that answer "should this
 * button exist" (is there prose, does this browser speak) are the facts it needs
 * anyway (`useReadAloud`, which a row of icons reads too).
 */

import { Icon } from '@/components/ui/Icon';
import { useReadAloud } from '@/hooks/useReadAloud';

export interface ReadAloudProps {
  /** Plain prose. Callers on the canvas get it from `canvasProseText`. */
  text: string;
  className?: string;
}

export function ReadAloud({ text, className }: ReadAloudProps) {
  const reading = useReadAloud(text);
  if (!reading) return null;
  const label = reading.speaking ? reading.onLabel : reading.label;
  return <button
    type="button"
    className={className}
    title={label}
    onClick={(event) => { event.stopPropagation(); reading.toggle(); }}
  ><span aria-hidden><Icon source={reading.speaking ? '⏸️' : '▶'} size={15} /></span>{label}</button>;
}

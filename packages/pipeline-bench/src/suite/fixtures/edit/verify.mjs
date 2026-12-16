// Acceptance for the single-edit prompt: the greeting now says "Welcome".
import { greet } from './greet.mjs';

if (greet('Ada') !== 'Welcome, Ada!') {
  console.error(`expected "Welcome, Ada!", got "${greet('Ada')}"`);
  process.exit(1);
}

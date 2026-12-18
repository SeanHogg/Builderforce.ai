/**
 * `wizard-of-oz` — deliver the outcome by hand, behind a front end that is real.
 *
 * The customer sees a product. Behind it a person does the work manually, on a
 * clock, against a promise. It is the only proof that tells you whether the
 * OUTCOME is worth paying for independently of whether you can automate it — and
 * it is the one most teams skip, because doing the work by hand feels like
 * cheating. It is not cheating; it is the fastest legitimate way to learn what
 * the automation would have to be good at.
 *
 * ── WHY THE FORM POSTS TO THE COLLECTION THE REAL SYSTEM WILL USE ────────────
 * The request form posts to the same collection a built system would. When the
 * human is replaced by code, the front end does not change and the customer never
 * notices — which is the point. A wizard-of-oz built on throwaway plumbing has to
 * be rebuilt to be automated, and then it was a prototype with extra steps.
 *
 * ── WHY THE QUEUE IS NOT A PAGE ON THE SITE (UX-G008) ───────────────────────
 * The operator queue carries requester email addresses. It used to be a public
 * `console.html` fed by a public `/queue` handler (`verify: 'none'`), which made
 * every requester's contact readable by anyone holding the URL. The queue now
 * lives in the authenticated admin console (Admin > Growth > Proof queue), which
 * reads the collection server-side and keeps the SLA clock and the overdue state:
 * the failure mode of a concierge test is "the human forgot", and a queue with a
 * clock is the difference between a test and a stack of unanswered requests.
 */

import { escapeHtml } from '@builderforce/creation-canvas-contract';
import { renderProofShell } from '../proofShell';
import { audienceOf, capabilityLabel, criteriaFrom, goalHeadline } from './shared';
import type { RealizationTarget, RealizeContext, RealizationOutput } from '../realizationTarget';

/** The collection the request form posts to. Exported: the admin console's
 *  operator queue (`application/admin/adminProofConsoles.ts`) reads it back. */
export const WIZARD_OF_OZ_COLLECTION = 'requests';
const COLLECTION = WIZARD_OF_OZ_COLLECTION;

/** The promise the operator is held to. Stated on the customer's page, measured
 *  in the admin console — one number in two places, so it cannot quietly drift. */
export const WIZARD_OF_OZ_SLA_MINUTES = 60;
const SLA_MINUTES = WIZARD_OF_OZ_SLA_MINUTES;

function renderRequestPage(ctx: RealizeContext): string {
  const { spec } = ctx;
  const what = spec.capabilities.length ? capabilityLabel(spec.capabilities[0]!) : 'your request';

  const body = `  <section style="margin-top:0">
    <div class="card">
      <h2>Ask for ${escapeHtml(what.toLowerCase())}</h2>
      <p class="muted">Tell us what you need. You will have an answer within ${SLA_MINUTES} minutes.</p>
      <form id="request" novalidate>
        <div class="field">
          <label for="email">Where should we send it?</label>
          <input id="email" name="email" type="email" required autocomplete="email" placeholder="you@company.com" />
        </div>
        <div class="field">
          <label for="ask">What do you need?</label>
          <textarea id="ask" name="ask" rows="5" required placeholder="Be as specific as you like — the more detail, the better the answer."></textarea>
        </div>
        <div class="field">
          <label for="urgency">How soon?</label>
          <select id="urgency" name="urgency">
            <option value="today">Today</option>
            <option value="this-week">This week</option>
            <option value="no-rush">No rush</option>
          </select>
        </div>
        <div class="field" style="position:absolute;left:-9999px" aria-hidden="true">
          <label for="company_website">Leave this empty</label>
          <input id="company_website" name="company_website" tabindex="-1" autocomplete="off" />
        </div>
        <button type="submit" id="submit">Send it</button>
        <p class="muted" id="status" role="status" style="margin:12px 0 0;font-size:14px"></p>
      </form>
    </div>
  </section>

  <footer>${escapeHtml(spec.title)} — ${escapeHtml(goalHeadline(spec))}</footer>`;

  const script = `  var form = document.getElementById('request');
  var status = document.getElementById('status');
  var submit = document.getElementById('submit');

  form.addEventListener('submit', function (event) {
    event.preventDefault();
    var email = document.getElementById('email').value.trim();
    var ask = document.getElementById('ask').value.trim();
    if (!email || email.indexOf('@') < 1 || !ask) {
      status.textContent = 'An address and a request, please.';
      return;
    }
    submit.disabled = true;
    status.textContent = 'Sending…';

    fetch('/__api/collections/${COLLECTION}', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: email,
        ask: ask,
        urgency: document.getElementById('urgency').value,
        company_website: document.getElementById('company_website').value,
      }),
    }).then(function (res) {
      if (!res.ok) throw new Error('rejected');
      form.innerHTML = '<h3>We have it</h3><p class="muted">You will hear back within ' +
        ${SLA_MINUTES} + ' minutes at ' + email + '.</p>';
    }).catch(function () {
      submit.disabled = false;
      status.textContent = 'That did not send. Try again in a moment.';
    });
  });`;

  return renderProofShell({
    title: spec.title,
    subtitle: goalHeadline(spec),
    body,
    script,
    maxWidth: 760,
  });
}

export const wizardOfOzTarget: RealizationTarget = {
  key: 'wizard-of-oz',
  name: 'Wizard of Oz',
  summary: 'A real front end with a human behind it, on an SLA clock, using the routes the built system will use.',
  answers: 'Is the outcome worth paying for, before we can automate it?',
  fidelity: 3,
  effort: 2,
  suits: ['ai-agent', 'chat', 'email', 'notifications', 'crm', 'search'],
  strategy: 'declarative',

  build(ctx: RealizeContext): RealizationOutput {
    const { spec } = ctx;

    return {
      summary: `A live request page and an operator queue in the admin console with a ${SLA_MINUTES}-minute clock — the outcome delivered by hand.`,
      files: {
        'index.html': renderRequestPage(ctx),
        'wizard-of-oz/runbook.md': `# ${spec.title} — operator runbook

The customer sees a product. You are the product. Everything below exists so that
stays true.

## The promise

Every request answered within **${SLA_MINUTES} minutes**, in the window you are
running. Put the window on the page if it is not 24/7 — a promise you break on
the first evening teaches you nothing except that you broke it.

## The loop

1. The Proof queue is open (Admin > Growth > Proof queue). It is signed-in only,
   because it lists requester email addresses. Refresh is manual; check it.
2. A request appears. Do the work. By hand. However long it takes.
3. Reply from a real address, as the product would.
4. Log it in the table below, immediately.

## What you are actually measuring

| Question | Where the answer comes from |
|---|---|
| Do people want the outcome? | Repeat requests from the same person |
| What is it worth? | Whether anyone asks the price, and whether they flinch |
| What must the automation be good at? | The step that took you longest, every time |
| Where does it break? | The request you could not fulfil |

## The log

| # | Ask | Minutes to answer | What took the longest | Would code have done it? |
|---|-----|-------------------|-----------------------|--------------------------|
| 1 |     |                   |                       |                          |
| 2 |     |                   |                       |                          |
| 3 |     |                   |                       |                          |

## The rule that makes it a test

Do not tell them. Not because it is a secret — you will tell them afterwards —
but because a customer who knows a person is doing it asks differently, forgives
more, and gives you a reading you cannot use.

## When to stop

At 10 fulfilled requests, or the first time you cannot fulfil one. Both are
results. Running it to 50 because it is working is running a service, not a test.
`,
      },
      handlers: {},
      tasks: [
        {
          order: 10,
          title: `Commit to the ${SLA_MINUTES}-minute promise and the hours you will keep it`,
          description:
            'Decide the window, put it on the request page, and staff it. An SLA broken on the first evening tells you nothing about demand and quite a lot about the test.',
          kind: 'setup',
        },
        {
          order: 20,
          title: 'Wire an alert so a request cannot sit unseen',
          description:
            'The admin console queue does not watch itself, and nobody watches a console all day. Send yourself a message when a request lands — email, SMS, a chat webhook, whatever you already look at. Add a connector step to a handler or turn on the collection’s ticket option.',
          kind: 'build',
        },
        {
          order: 30,
          title: 'Fulfil ten requests by hand and log every one',
          description:
            'Fill in wizard-of-oz/runbook.md as you go, not afterwards. The column that matters is "what took the longest" — that is the specification for the automation.',
          kind: 'setup',
        },
      ],
      requiredConnectors: [],
      requiredSecrets: [],
      requiredCollections: [COLLECTION],
      successCriteria: criteriaFrom(spec, [
        `Ten requests from ${audienceOf(spec)} fulfilled by a human inside the ${SLA_MINUTES}-minute promise.`,
        'No customer worked out that a person was doing it.',
        'The longest manual step is written down — that is what the automation has to be good at.',
      ]),
    };
  },
};

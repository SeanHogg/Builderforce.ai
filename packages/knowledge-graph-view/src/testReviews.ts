/**
 * Test helper (not shipped): the Reviews panel (a tab of the Answer column) is where a review is started. The status chip opens it too, except for a folder never reviewed, where the chip starts a review itself. Like `openList`, it takes
 * testing-library injected so this module imports none.
 */

export interface ReviewsDeps {
    screen: {
        findByTestId(id: string): Promise<HTMLElement>;
        findByRole(role: 'button', options: { name: string }): Promise<HTMLElement>;
    };
    fireEvent: { click(element: Element): unknown };
}


/**
 * Picks the Reviews tab of the Answer column: it opens the Reviews panel and counts NOTHING (planning walks and hashes every file,
 * which the person did not ask for by opening the panel — RunPanel.tsx). The panel shows the idle body until Start review.
 */
export async function openReviews({ screen, fireEvent }: ReviewsDeps): Promise<void> {
    const tab = (await screen.findByTestId('kg-drawer')).querySelector('[role="tab"][data-tab="run"]');
    if (!tab) throw new Error('the Answer column has no Reviews tab');
    fireEvent.click(tab);
}

/** Opens the panel and presses Start review: with nothing planned, the footer's one press counts the files and starts. */
export async function startReviewing(deps: ReviewsDeps): Promise<void> {
    await openReviews(deps);
    await deps.screen.findByTestId('kg-review-idle'); // nothing planned yet
    deps.fireEvent.click(await deps.screen.findByTestId('kg-footer-action'));
}

/** The pinned footer's button, whatever it says now. */
export const footerAction = (deps: Pick<ReviewsDeps, 'screen'>): Promise<HTMLElement> => deps.screen.findByTestId('kg-footer-action');

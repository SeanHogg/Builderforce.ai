/** The words of going inside an object: part of the shell's one table (`AgentWorldCopy`), kept beside what says them. */
export interface InteriorCopy {
    insideTabs: string;
    insideParts: string;
    insideFlow: string;
    insideChecks: string;
    insideStage: string;
    insideNoParts: string;
    insideNoFlow: string;
    insideNoChecks: string;
    insideEmptyPart: string;
    insideOpenObject: string;
    insideEnterPart: string;
    insideStep: string;
    insideFlowKey: string;
    insideReading: string;
    insideReadFailed: string;
    insideCheckAgain: string;
    insidePass: string;
    insideFail: string;
    insideUnknown: string;
    insideAdvice: string;
    insideFix: string;
    insideFixPart: string;
    insideAbout: string;
}

export const INTERIOR_COPY_EN: InteriorCopy = {
    insideTabs: 'What to look at',
    insideParts: 'Parts',
    insideFlow: 'Flow',
    insideChecks: 'Checks',
    insideStage: 'Inside {name}',
    insideNoParts: 'There is nothing in here yet.',
    insideNoFlow: 'Nothing passes through this yet.',
    insideNoChecks: 'There are no rules for this yet.',
    insideEmptyPart: 'Nothing here yet.',
    insideOpenObject: 'Open {name}',
    insideEnterPart: 'Enter {name}',
    insideStep: 'Step {n} of {total}',
    insideFlowKey: 'A dashed line is a step nobody counts yet.',
    insideReading: 'Reading the latest numbers…',
    insideReadFailed: 'The latest numbers could not be read. Rules that need them stay unknown.',
    insideCheckAgain: 'Check again',
    insidePass: 'Fine',
    insideFail: 'Needs fixing',
    insideUnknown: 'Not known yet',
    insideAdvice: 'Worth doing',
    insideFix: 'Fix',
    insideFixPart: 'Fix {name}',
    insideAbout: 'About {name}',
};

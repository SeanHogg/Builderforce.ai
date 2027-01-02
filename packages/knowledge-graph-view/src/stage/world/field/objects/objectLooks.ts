/**
 * What a board object looks like in the World: for every kind a board can hold, the model it stands as (`objectModels.ts`) and the
 * colour it wears. The design draws seven models; a kind it does not name takes the closest one. A new kind without an entry here
 * does not compile. Pure data.
 */

import type { CreationObjectKind } from '@builderforce/creation-canvas-contract';
import type { WorldTone } from '../../../../scene/themeTokens';
import type { ObjectModelName } from './objectModels';

export interface ObjectLook { readonly model: ObjectModelName; readonly tone: WorldTone }

const look = (model: ObjectModelName, tone: WorldTone): ObjectLook => ({ model, tone });

// The design's own.
const CHAT = look('bubble', 'objectChat'), DATA = look('discs', 'objectData'), CHART = look('bars', 'objectChart');
const DOCUMENT = look('sheets', 'objectDocument'), SCREEN = look('screen', 'objectWebsite');
// The same models in the colour of what the object is about.
const MAIL = look('bubble', 'areaReach'), TALK = look('bubble', 'areaRun');
const SUPPLY = look('discs', 'areaRun'), LEARNED = look('discs', 'areaMeasure');
const MONEY = look('bars', 'areaMeasure'), SALES = look('bars', 'areaRun'), RUNS = look('bars', 'areaMake');
const PLAN = look('sheets', 'areaIdea'), CODE_PAPER = look('sheets', 'areaMake'), PEOPLE_PAPER = look('sheets', 'areaRun');
const LAW_PAPER = look('sheets', 'areaMeasure'), REACH_PAPER = look('sheets', 'areaReach');
const TOOL = look('screen', 'areaMake'), MEDIA = look('screen', 'areaReach'), SPACE = look('screen', 'objectData');
const PERSON = look('figure', 'areaRun'), AGENT = look('figure', 'areaMake'), TEAM = look('team', 'areaRun');

export const OBJECT_LOOKS: Readonly<Record<CreationObjectKind, ObjectLook>> = {
    // Building and running.
    flowStep: TOOL, workflow: TOOL, project: TOOL, website: SCREEN, build: TOOL, prototype: SCREEN, code: TOOL, browser: SCREEN, llm: TOOL,
    mcp: TOOL, component: TOOL, template: DOCUMENT, mockup: SCREEN, mockupSet: SCREEN, repository: DATA, selection: CODE_PAPER,
    diagnostics: RUNS, terminal: TOOL, service: TOOL, pullRequest: CODE_PAPER, ciRun: RUNS, deployment: TOOL, productionIncident: TALK,
    environment: TOOL, testPlan: CODE_PAPER, testCase: CODE_PAPER, testRun: RUNS, defect: CODE_PAPER,
    // Talking, and who does the work.
    chat: CHAT, comment: CHAT, standup: TALK, inbox: MAIL, email: MAIL, socialFeed: MAIL, socialPost: MAIL, voice: TALK, call: TALK,
    agent: AGENT, staff: PERSON, role: PERSON, team: TEAM,
    // Data and what is read from it.
    dataset: DATA, table: DATA, spreadsheet: DATA, datasource: DATA, knowledge: DATA, evermind: LEARNED, erd: DATA, lineage: DATA,
    dataContract: DOCUMENT, dataQuality: CHART, chart: CHART, dashboard: CHART, kpi: CHART, metric: CHART, liveMetric: CHART,
    evaluation: CHART, projectComparison: CHART, deliveryRollup: CHART, map: SPACE,
    // Written.
    document: DOCUMENT, report: DOCUMENT, note: DOCUMENT, sticky: DOCUMENT, file: DOCUMENT, slides: DOCUMENT, diagram: DOCUMENT, drawing: DOCUMENT,
    resume: DOCUMENT, url: DOCUMENT, transclusion: DOCUMENT, frame: DOCUMENT, book: DOCUMENT, featureSummary: DOCUMENT, prd: PLAN, task: PLAN,
    roadmap: PLAN, release: PLAN, pitch: PLAN, pitchScorecard: MONEY, pitchQa: TALK, pitchApplication: PLAN, idea: PLAN, poll: TALK,
    calendar: PLAN, timer: TOOL, stopwatch: TOOL, form: DOCUMENT,
    // Made to be watched, heard, played or walked through.
    video: MEDIA, image: MEDIA, animation: MEDIA, podcast: MEDIA, comic: MEDIA, game: MEDIA, cad: SPACE, model3d: SPACE, world: SPACE,
    room: SPACE, scene: SPACE,
    // Learning.
    course: DOCUMENT, practice: DOCUMENT, guidedTour: SCREEN, cohort: TEAM, assignment: DOCUMENT, rubric: DOCUMENT, submission: DOCUMENT,
    gradebook: CHART, accommodation: DOCUMENT, feedbackBank: CHAT, lecture: TALK, officeHours: TALK, curriculumMap: PLAN,
    grantProposal: PLAN, ethicsApproval: LAW_PAPER, preRegistration: DOCUMENT, protocol: DOCUMENT, consentForm: LAW_PAPER,
    participantPool: TEAM, dataManagementPlan: PLAN, literatureReview: DOCUMENT, hypothesis: PLAN, manuscript: DOCUMENT,
    peerReview: CHAT, citation: DOCUMENT, bibliography: DOCUMENT, equation: DOCUMENT,
    // Selling and reaching people.
    salesPipeline: SALES, salesContact: PERSON, salesCampaign: REACH_PAPER, targetMarket: SALES, salesGoal: SALES, salesMeeting: TALK,
    emailCampaign: MAIL, emailTemplate: REACH_PAPER, socialCampaign: REACH_PAPER, funnel: SALES, sequence: MAIL, brandKit: REACH_PAPER,
    audience: TEAM, quote: PEOPLE_PAPER, trial: PEOPLE_PAPER, trustPacket: LAW_PAPER, mutualActionPlan: PLAN,
    // The company.
    company: TEAM, competitor: TEAM, customerSegment: TEAM, gtmPlan: PLAN, marketSize: MONEY, exitScenario: MONEY, battlecard: PLAN,
    customerInterview: TALK, experiment: PLAN, decision: PLAN, risk: LAW_PAPER, objective: PLAN, trigger: TOOL, pricing: MONEY,
    capTable: MONEY, fundingRound: MONEY, investorUpdate: LAW_PAPER, dataRoom: DATA, equityGrant: LAW_PAPER, convertible: LAW_PAPER,
    budget: MONEY, forecast: MONEY, invoice: LAW_PAPER, bill: LAW_PAPER, payRun: MONEY, contract: LAW_PAPER, account: MONEY,
    legalDocument: LAW_PAPER, legalEntity: LAW_PAPER, ipAsset: LAW_PAPER, legalMatter: LAW_PAPER,
    // People and hiring.
    candidate: PERSON, talentPool: TEAM, jobPosting: PEOPLE_PAPER, shortlist: TEAM, interviewLoop: TALK, scorecard: PEOPLE_PAPER,
    offer: PEOPLE_PAPER, placement: PERSON, employee: PERSON, orgChart: TEAM, headcountPlan: SALES, compBand: SALES, policy: LAW_PAPER,
    employeeLifecycle: PEOPLE_PAPER, absencePlan: PEOPLE_PAPER, performanceReview: PEOPLE_PAPER, skillsMatrix: SALES, case: LAW_PAPER,
    obligation: LAW_PAPER, job: PEOPLE_PAPER, jobApplication: PEOPLE_PAPER, applicationPipeline: SALES, coverLetter: DOCUMENT,
    interviewPrep: DOCUMENT, runway: MONEY, timecard: PEOPLE_PAPER,
    // Models and their training.
    notebook: CODE_PAPER, model: LEARNED, trainingRun: RUNS, runComparison: RUNS, labelSet: LEARNED, prompt: CHAT,
    // Operations.
    serviceAsset: SUPPLY, workOrder: PEOPLE_PAPER, visit: PERSON, dispatchBoard: TOOL, serviceAgreement: LAW_PAPER, estimate: PEOPLE_PAPER,
    inspection: PEOPLE_PAPER, certification: LAW_PAPER, inventoryItem: SUPPLY, supplier: TEAM, purchaseOrder: PEOPLE_PAPER,
    shipment: SUPPLY, incident: TALK,
};

/** An object whose kind nobody said, or a newer one: the design draws it as a screen. */
export const PLAIN_LOOK: ObjectLook = look('screen', 'objectChat');

/** The look of a stored kind. */
export const lookOf = (kind: string | undefined): ObjectLook =>
    (kind !== undefined && Object.hasOwn(OBJECT_LOOKS, kind) ? OBJECT_LOOKS[kind as CreationObjectKind] : PLAIN_LOOK);

/** Two groups of the World's words (`AgentWorldCopy`): what a person does to an object on the ground, and what a host does not offer. */

/** What a person can do to an object on the field. */
export interface WorldObjectCopy {
    /** The action bar's chips, and its Danger zone. */
    actLock: string;
    actUnlock: string;
    actHide: string;
    /** The same chip on an object that is hidden. */
    actShow: string;
    actDuplicate: string;
    actCopy: string;
    actDelete: string;
    dangerZone: string;
    /** A handle badge's accessible name; {name} is the object, {verb} its primary action. */
    handleLabel: string;
    /** The tooltip's line after the verb. */
    handleHint: string;
    /** The floating action bar's accessible name. */
    actionBar: string;
    /** A Design-mode drag grip's accessible name; {name} is the piece. */
    gripLabel: string;
    /** An object's resize grip; {name} is the object. */
    resizeLabel: string;
    /** The handle of one of its other sides; {name} is the object, {side} one of the seven below. */
    resizeSideLabel: string;
    sideTop: string;
    sideBottom: string;
    sideLeft: string;
    sideRight: string;
    sideTopLeft: string;
    sideTopRight: string;
    sideBottomLeft: string;
    /** The resize grip of an object that is put away: it opens it first. {name} is the object. */
    expandToResize: string;
    /** An object that waits for an answer; {name} is the object, {question} what is asked. */
    waitingLabel: string;
    /** An object's connect handle; {name} is the object. */
    connectLabel: string;
    /** The connect handle of one named way out of a step; {name} is the step, {outlet} the way out. */
    connectOutletLabel: string;
    /** Said while a connection waits for its other end; {name} is where it starts. */
    connectPick: string;
    /** Said while an object waits for its spot; {name} is the object. */
    placeHint: string;
    /** The hover tip's verb line on a piece Design mode can move (M:4549). */
    dragToMove: string;
}

export interface WorldHostCopy {
    /** What this World does not offer, and why: {what} is a list of the `offer…` words, {why} one of the `absent…` sentences. */
    absentLine: string;
    absentConnecting: string;
    absentSignedOut: string;
    absentUnreachable: string;
    absentNoSession: string;
    absentNoProject: string;
    absentDraft: string;
    absentViewOnly: string;
    absentFailed: string;
    /** This host does not have it; the web app does. */
    absentOnWeb: string;
    offerEditing: string;
    offerPeople: string;
    offerInterior: string;
    offerRoom: string;
    offerRoomTab: string;
    offerRecorded: string;
    offerSessionAgents: string;
    offerControls: string;
    offerSessions: string;
    offerTowns: string;
    offerBuild: string;
    /** The towns as a list, where the World cannot be drawn in 3D. */
    townsHeading: string;
    /** What stands on a town's sign: {name} is its area's ("Make Town"), and My account's own words. */
    townSign: string;
    townSignAccount: string;
    /** Views: shows or puts away the code city's questions, colours and heights, wherever the camera is. */
    codeTools: string;
    /** An open place's panel: back to {name} (its town, or the World), and how wide it stands. */
    placeBack: string;
    placeWider: string;
    placeNarrower: string;
}

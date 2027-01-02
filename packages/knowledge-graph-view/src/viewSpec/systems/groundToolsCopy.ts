/** The words of the ground's own tools, Systems and the World map: part of the shell's one table (`AgentWorldCopy`), kept beside what says them. */
export interface GroundToolsCopy {
    tabSystems: string;
    tabMap: string;
    emptySystems: string;
    emptyMap: string;
    /** The find box over the Systems. */
    systemsFind: string;
    /** A System by its first object; {name} is that object. */
    systemNamed: string;
    systemsIndependent: string;
    /** Selects every object of a System; {name} is the System. */
    systemSelect: string;
    systemSelectAll: string;
    systemRename: string;
    /** Opens the field for the name; {name} is the System. */
    systemRenameOf: string;
    /** The field for the name. */
    systemNameField: string;
    systemNameSave: string;
    /** Nothing fits what was typed in the find box. */
    systemsNone: string;
    /** The camera goes there; {name} is a System, an object, a town or a session. */
    groundFly: string;
    /** What a press on the map does. */
    mapHint: string;
    /** The mark of the ground the camera shows. */
    mapHere: string;
    /** Connect was pressed: the first of the two objects is chosen now. */
    connectFirst: string;
}

export const GROUND_TOOLS_COPY_EN: GroundToolsCopy = {
    tabSystems: 'Systems & independent objects',
    tabMap: 'World map',
    emptySystems: 'No objects on the ground yet',
    emptyMap: 'Nothing stands on the ground yet',
    systemsFind: 'Find an object',
    systemNamed: '{name} system',
    systemsIndependent: 'Independent objects',
    systemSelect: 'Select all of {name}',
    systemSelectAll: 'Select all',
    systemRename: 'Rename',
    systemRenameOf: 'Rename {name}',
    systemNameField: 'Name of the system',
    systemNameSave: 'Save',
    systemsNone: 'No object has that name',
    groundFly: 'Fly to {name}',
    mapHint: 'Select a place or an object to fly there.',
    mapHere: 'You are looking here',
    connectFirst: 'Choose the first object, or press Esc.',
};

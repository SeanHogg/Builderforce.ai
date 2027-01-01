/**
 * The World room designer's words in the editor's language, merged into the panel's label bundle like every other host string
 * (`workspaceInit.ts`). The webview reads them back through the ONE Room designer's `roomDesignerLabelsFrom(lookup, "worldRoom")`
 * (`@builderforce/knowledge-graph-view/room-designer`), so the keys here are `worldRoom.<name>`, `worldRoom.layout.<id>` and
 * `worldRoom.kind.<kind>`. The English is the web catalog's `creationCanvas.surface.room.design`, word for word.
 */

import * as vscode from "vscode";
import { worldRoomStructureWords } from "./worldRoomStructureLabels";

export const WORLD_ROOM_LABEL_PREFIX = "worldRoom";

export function worldRoomLabels(): Record<string, string> {
  const t = vscode.l10n.t;
  const words: Record<string, string> = {
    ...worldRoomStructureWords(),
    rail: t("Room designer"),
    rooms: t("This room"),
    // vscode.l10n has no plural rules, so the summary carries its none / one / many forms; the webview picks one and fills `{n}` / `{area}`.
    "summary.noSeats": t("No seats"),
    "summary.seat": t("{n} seat", { n: "{n}" }),
    "summary.seats": t("{n} seats", { n: "{n}" }),
    "summary.piece": t("{n} piece", { n: "{n}" }),
    "summary.pieces": t("{n} pieces", { n: "{n}" }),
    "summary.area": t("{area} m²", { area: "{area}" }),
    standupNote: t("This is the standup room every session starts in. Pick a layout or add a piece and it becomes this session’s own room."),
    meetHere: t("Meet here"),
    meetingHere: t("Meeting here"),
    presets: t("Start from"),
    presetHint: t("A layout replaces the furniture in this room. Undo brings it back."),
    furniture: t("Add furniture"),
    uploadModel: t("Upload a 3D model"),
    uploadModelHint: t("STL, OBJ, glTF, GLB or STEP. Pieces can stand anywhere in the world: drag them out of HQ."),
    uploading: t("Uploading…"),
    uploadFailed: t("The upload did not go through. Try again."),
    selected: t("Selected piece"),
    noSelection: t("Click a piece in the world to pick it up. Drag to move it, R to turn it, Delete to remove it."),
    rotateLeft: t("Turn left"),
    rotateRight: t("Turn right"),
    pieceWidth: t("Width"),
    pieceHeight: t("Height"),
    pieceDepth: t("Depth"),
    color: t("Colour"),
    resetColor: t("Default colour"),
    image: t("Picture"),
    imagePlaceholder: t("https://… an image to show on it"),
    uploadImage: t("Upload a picture"),
    clearImage: t("Remove picture"),
    imageRefused: t("This address cannot be used. Enter one that starts with https://."),
    remove: t("Remove piece"),
    room: t("Walls and floor"),
    floorWidth: t("Floor width (m)"),
    floorDepth: t("Floor depth (m)"),
    wallHeight: t("Wall height (m)"),
    floorColor: t("Floor colour"),
    wallColor: t("Wall colour"),
    resetColors: t("Default colours"),
    share: t("Share this room"),
    download: t("Download design"),
    uploadDesign: t("Upload design"),
    uploadDesignFailed: t("That file is not a room design."),
    uploadDesignTooBig: t("That file is too big to be a room design."),
    newerVersion: t("This room was saved by a newer version, so it can only be viewed here. Update to change it."),
    sell: t("Sell in the marketplace"),
    sellHint: t("Other teams install a copy of this room and meet in it."),
    saveFirst: t("Change anything in the room and it becomes a design you can sell."),
    "layout.standup": t("Standup room"),
    "layout.boardroom": t("Boardroom"),
    "layout.kitchen": t("Office kitchen"),
    "layout.openPlan": t("Open floor plan"),
    "layout.custom": t("Custom room"),
    "kind.tableRound": t("Round table"),
    "kind.tableLong": t("Long table"),
    "kind.desk": t("Desk"),
    "kind.counter": t("Counter"),
    "kind.chair": t("Chair"),
    "kind.stool": t("Stool"),
    "kind.sofa": t("Sofa"),
    "kind.partition": t("Partition"),
    "kind.whiteboard": t("Whiteboard"),
    "kind.screen": t("Screen"),
    "kind.poster": t("Poster"),
    "kind.shelf": t("Shelf"),
    "kind.fridge": t("Fridge"),
    "kind.plant": t("Plant"),
    "kind.lamp": t("Lamp"),
    "kind.rug": t("Rug"),
    "kind.model": t("Your model"),
  };
  return Object.fromEntries(Object.entries(words).map(([key, word]) => [`${WORLD_ROOM_LABEL_PREFIX}.${key}`, word]));
}

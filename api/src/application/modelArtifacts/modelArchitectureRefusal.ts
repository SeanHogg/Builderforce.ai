/**
 * The API's refusal of a tenant model whose GGUF family the local engine cannot load
 * (docs/specs/own-model.md §4, Serve): the same check and the same code the device's picker shows.
 */
import { MODEL_ARCHITECTURE_UNSUPPORTED, localEngineRefusal } from '@builderforce/model-artifact';
import { StatusError } from '../../domain/shared/errors';

/** A device-only model as it was resolved; `architecture` is an adapter's BASE's, absent when unknown. */
export interface DeviceOnlyModel {
  artifactId: string;
  format: string;
  architecture?: string;
}

/**
 * A call to a model NO engine loads: it runs on device only, and the local engine cannot load its family. 422, typed.
 * The message starts with the code too (`<code>: <detail>`, as the engines word theirs): a chat keeps only the text of
 * a failed step, and the client finds the reader's own sentence by the code in it.
 */
export class ModelArchitectureUnsupportedError extends StatusError<422> {
  constructor(slug: string, { artifactId, format, architecture }: DeviceOnlyModel) {
    super(
      `${MODEL_ARCHITECTURE_UNSUPPORTED}: Model ${slug} is a ${architecture} model. This model's type isn't supported by the local engine yet.`,
      422,
      { fields: { code: MODEL_ARCHITECTURE_UNSUPPORTED, format, architecture, artifactId } },
    );
    this.name = 'ModelArchitectureUnsupportedError';
  }
}

/** Throw when no device could load `model` either, so nobody is sent to an app that would fail. */
export function assertLocalEngineLoads(slug: string, model: DeviceOnlyModel): void {
  if (localEngineRefusal(model)) throw new ModelArchitectureUnsupportedError(slug, model);
}

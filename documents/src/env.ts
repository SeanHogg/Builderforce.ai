/** Bindings of the documents Worker. It has none of its own: it is reached only through the API's service binding. */
export interface Env {
  /** Stamped by the deploy (`--var GIT_SHA:<sha>`); `/health` reports it so a rollout can prove which build is live. */
  GIT_SHA?: string;
}

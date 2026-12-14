/** Vite's inline-worker import (`?worker&inline`): a constructor of the bundled worker. */
declare module '*?worker&inline' {
    const WorkerConstructor: new () => Worker;
    export default WorkerConstructor;
}

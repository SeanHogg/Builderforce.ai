# @seanhogg/builderforce-local-inference

Local-first inference for clients that run the agent loop on the user's machine: the registry of on-device runtimes, the probe of what each one serves, and the plan that tries a capable local model before the cloud gateway. The root entry runs in Node, a page or a service worker; `./model-store` is browser-only.

```bash
npm install @seanhogg/builderforce-local-inference
```

## Subpath exports

| Subpath | What it is |
|---|---|
| `.` | The on-device runtime registry and `local/<runtime>/<model>` ref grammar, the probe of what each runtime serves, and the local-first plan with failover to the cloud gateway. Pure and runtime-neutral: the host injects `fetch`. |
| `./model-store` | The model-weight store: the port, its adapters (IndexedDB, Cache Storage, memory), the download pipeline and the picker's facade. Browser-only. |

## What the root entry gives you

| Task | Exports |
|---|---|
| Find the local runtimes and their models | `probeLocalRuntimes`, `createLocalRuntimeProber`, `LOCAL_RUNTIMES` |
| Read and write `local/<runtime>/<model>` refs | `parseLocalModelRef`, `formatLocalModelRef`, `isLocalModelRef` |
| Browse the built-in catalog, grouped for a model picker | `LOCAL_MODEL_CATALOG`, `localCatalogFor`, `localPickerView` |
| Check whether a model fits this device | `localModelFit`, `deviceMemoryFit`, `estimateWeightBytes` |
| Try local models first, then the cloud | `localFirstPlan`, `runLocalFirst` |

`runLocalFirst(plan, run, options)` tries each attempt in order. Your `run` callback calls `commit()` once it has shown output; after that, a failure is reported instead of moving to the next model. An empty plan throws `LocalFirstUnavailableError`.

## License

MIT © 2026 Sean Hogg. You may use, change and sell this code.

- **If you use the code, attribution is required.** Any copy, or substantial part of it, must keep the copyright notice and permission notice in [LICENSE](./LICENSE).
- **If you read it and build on its ideas, please credit it** with a link to this project.

[NOTICE.md](./NOTICE.md) has the wording to paste, and says where work by others is credited.

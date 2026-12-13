import type { WorldLayerInput, WorldModel } from "./types.js";

const layer = (id: string, label: string, rooms: readonly string[]): WorldLayerInput => ({
  id,
  label,
  rooms: rooms.map((room) => ({ id: room, label: room.split("/").pop()! })),
});

export const MOCKUP_WORLD: WorldModel = {
  districts: [
    {
      id: "api", label: "api/", x: -25, z: -8,
      buildings: [
        {
          id: "orders", label: "orders", layers: [
            layer("routes", "Routes", ["api/src/orders/index.ts"]),
            layer("service", "Service", ["api/src/orders/service.ts", "api/src/orders/discount.ts"]),
            layer("data", "Data", ["api/src/orders/repo.ts", "api/src/orders/types.ts", "api/src/orders/legacyCoupon.ts"]),
            layer("tests", "Tests", ["api/src/orders/service.test.ts", "api/src/orders/discount.test.ts"]),
          ],
        },
        {
          id: "server", label: "server", layers: [
            layer("entry", "Entry", ["api/src/server.ts", "api/src/router.ts"]),
            layer("data", "Data", ["api/src/db.ts"]),
          ],
        },
        {
          id: "auth", label: "auth", layers: [
            layer("session", "Session", ["api/src/auth/session.ts"]),
            layer("guard", "Guard", ["api/src/auth/guard.ts"]),
            layer("tests", "Tests", ["api/src/auth/guard.test.ts"]),
          ],
        },
      ],
    },
    {
      id: "frontend", label: "frontend/src/", x: 25, z: -8,
      buildings: [
        {
          id: "components", label: "components", layers: [
            layer("orders", "Orders", ["frontend/src/components/OrderList.tsx"]),
            layer("cart", "Cart", ["frontend/src/components/Cart.tsx", "frontend/src/components/Cart.test.tsx"]),
            layer("shell", "Shell", ["frontend/src/components/Header.tsx"]),
          ],
        },
        {
          id: "app", label: "app", layers: [
            layer("pages", "Pages", ["frontend/src/app/page.tsx", "frontend/src/app/layout.tsx"]),
          ],
        },
        {
          id: "data", label: "hooks & lib", layers: [
            layer("hooks", "Hooks", ["frontend/src/hooks/useOrders.ts"]),
            layer("lib", "Lib", ["frontend/src/lib/money.ts", "frontend/src/lib/api.ts"]),
          ],
        },
      ],
    },
    {
      id: "vscode", label: "clients/vscode/", x: 25, z: 15,
      buildings: [
        {
          id: "extension", label: "extension", layers: [
            layer("commands", "Commands", ["clients/vscode/src/extension.ts", "clients/vscode/package.json"]),
            layer("views", "Views", ["clients/vscode/src/visualizer/open.ts", "clients/vscode/src/agentWorld/open.test.ts"]),
          ],
        },
        {
          id: "hub", label: "hub", layers: [
            layer("server", "Server", ["clients/vscode/src/hub/server.ts", "clients/vscode/src/hub/token.ts"]),
            layer("status", "Status", ["clients/vscode/src/statusBar.ts"]),
          ],
        },
      ],
    },
    {
      id: "docs", label: "docs/", x: -25, z: 15,
      buildings: [
        {
          id: "docs", label: "docs", layers: [
            layer("specs", "Specs", ["docs/PRD-orders.md"]),
            layer("guides", "Guides", ["docs/README.md", "docs/ARCHITECTURE.md"]),
          ],
        },
      ],
    },
  ],
};

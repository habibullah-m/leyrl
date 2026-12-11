// apps/web/src/routes/_auth/dashboard.orders.tsx
import { Button } from "@leyrl/ui/components/button";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { Truck } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

import { EmptyState, PageHeader, StatusBadge } from "@/components/dashboard-ui";
import { errorMessage, fetchJson, formatMoney, seller, useAutoRefresh } from "@/lib/api";

export const Route = createFileRoute("/_auth/dashboard/orders")({
  loader: () => fetchJson(seller.orders.$get({ query: {} })),
  component: OrdersPage,
});

function OrdersPage() {
  const orders = Route.useLoaderData();
  const router = useRouter();
  const [shippingId, setShippingId] = useState<string | null>(null);

  // New paid orders appear without a refresh.
  useAutoRefresh(Route.id);

  async function ship(id: string) {
    setShippingId(id);
    try {
      const updated = await fetchJson(seller.orders[":id"].ship.$post({ param: { id }, json: {} }));
      toast.success(`Shipped with ${updated.carrier} · ${updated.trackingNumber}`);
      await router.invalidate({ filter: (match) => match.routeId === Route.id });
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setShippingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader title="Orders" description="Paid orders appear here automatically." />

      {orders.length === 0 ? (
        <EmptyState>No orders yet. Buy something from the app to see it land here.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">Order</th>
                <th className="px-4 py-3 font-medium">Buyer</th>
                <th className="px-4 py-3 font-medium">Items</th>
                <th className="px-4 py-3 font-medium">Total</th>
                <th className="px-4 py-3 font-medium">Status</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {orders.map((order) => (
                <tr key={order.id} className="align-top">
                  <td className="px-4 py-3">
                    <p className="font-medium">#{order.id.slice(0, 8)}</p>
                    <p className="text-muted-foreground text-xs">
                      {new Date(order.createdAt).toLocaleString()}
                    </p>
                  </td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{order.buyer?.name ?? "Unknown"}</p>
                    <p className="text-muted-foreground text-xs">{order.buyer?.email}</p>
                  </td>
                  <td className="px-4 py-3">
                    <ul className="space-y-0.5">
                      {order.items.map((item) => (
                        <li key={item.id}>
                          {item.qty}× {item.title}
                          {item.variantLabel && (
                            <span className="text-muted-foreground"> ({item.variantLabel})</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {formatMoney(order.totalCents, order.currency)}
                  </td>
                  <td className="px-4 py-3">
                    <StatusBadge status={order.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    {order.status === "paid" ? (
                      <Button size="sm" disabled={shippingId === order.id} onClick={() => ship(order.id)}>
                        <Truck />
                        {shippingId === order.id ? "Shipping…" : "Mark shipped"}
                      </Button>
                    ) : order.trackingNumber ? (
                      <div className="text-xs">
                        <p>{order.carrier}</p>
                        <p className="font-mono text-muted-foreground">{order.trackingNumber}</p>
                      </div>
                    ) : null}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

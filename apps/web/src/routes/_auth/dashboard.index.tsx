// apps/web/src/routes/_auth/dashboard.index.tsx
import { createFileRoute, Link } from "@tanstack/react-router";

import { EmptyState, PageHeader, StatusBadge } from "@/components/dashboard-ui";
import { fetchJson, formatMoney, seller, useAutoRefresh } from "@/lib/api";

export const Route = createFileRoute("/_auth/dashboard/")({
  loader: () => fetchJson(seller.overview.$get()),
  component: OverviewPage,
});

function OverviewPage() {
  const data = Route.useLoaderData();
  // New orders and likes show up without a refresh.
  useAutoRefresh(Route.id);

  const stats = [
    { label: "Revenue", value: formatMoney(data.revenueCents) },
    { label: "Orders to ship", value: data.toShip },
    { label: "Products", value: data.products },
    { label: "Video likes", value: data.likes },
  ];

  return (
    <div className="space-y-6">
      <PageHeader title="Overview" description="Your store at a glance. Updates every few seconds." />

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {stats.map((stat) => (
          <div key={stat.label} className="rounded-xl border bg-card p-4">
            <p className="text-muted-foreground text-sm">{stat.label}</p>
            <p className="mt-1 font-semibold text-2xl tabular-nums">{stat.value}</p>
          </div>
        ))}
      </div>

      <section className="rounded-xl border bg-card">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <h2 className="font-medium">Recent orders</h2>
          <Link to="/dashboard/orders" className="text-muted-foreground text-sm hover:underline">
            View all
          </Link>
        </div>
        {data.recentOrders.length === 0 ? (
          <div className="p-4">
            <EmptyState>No orders yet. They appear here as soon as a shopper pays.</EmptyState>
          </div>
        ) : (
          <ul className="divide-y">
            {data.recentOrders.map((order) => (
              <li key={order.id} className="flex items-center justify-between gap-3 px-4 py-3 text-sm">
                <div className="min-w-0">
                  <p className="truncate font-medium">{order.buyerName}</p>
                  <p className="text-muted-foreground text-xs">
                    #{order.id.slice(0, 8)} · {new Date(order.createdAt).toLocaleString()}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="tabular-nums">{formatMoney(order.totalCents, order.currency)}</span>
                  <StatusBadge status={order.status} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

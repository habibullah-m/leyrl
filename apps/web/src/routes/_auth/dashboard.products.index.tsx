// apps/web/src/routes/_auth/dashboard.products.index.tsx
import { Button, buttonVariants } from "@leyrl/ui/components/button";
import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { Film, Plus, Trash2, Upload } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { EmptyState, PageHeader, StatusBadge } from "@/components/dashboard-ui";
import { errorMessage, fetchJson, fetchOk, formatMoney, seller, uploadToStream } from "@/lib/api";

export const Route = createFileRoute("/_auth/dashboard/products/")({
  loader: () => fetchJson(seller.products.$get()),
  component: ProductsPage,
});

function ProductsPage() {
  const products = Route.useLoaderData();
  const router = useRouter();
  const refresh = () => router.invalidate({ filter: (match) => match.routeId === Route.id });

  // Ask Stream about videos still uploading or encoding, every 4s until they're ready.
  const pendingKey = products
    .flatMap((p) => p.videos)
    .filter((v) => v.status === "uploading" || v.status === "processing")
    .map((v) => v.id)
    .join(",");

  useEffect(() => {
    if (!pendingKey) return;
    const timer = setTimeout(async () => {
      await Promise.allSettled(
        pendingKey.split(",").map((id) => fetchJson(seller.videos[":id"].sync.$post({ param: { id } }))),
      );
      router.invalidate({ filter: (match) => match.routeId === Route.id });
    }, 4000);
    return () => clearTimeout(timer);
  }, [pendingKey, router]);

  async function remove(id: string, title: string) {
    if (!window.confirm(`Delete "${title}" and its videos?`)) return;
    try {
      await fetchOk(seller.products[":id"].$delete({ param: { id } }));
      toast.success("Product deleted");
      await refresh();
    } catch (error) {
      toast.error(errorMessage(error));
    }
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="Products"
        description="Each product needs at least one ready video to appear in the app."
        action={
          <Link to="/dashboard/products/new" className={buttonVariants()}>
            <Plus />
            New product
          </Link>
        }
      />

      {products.length === 0 ? (
        <EmptyState>No products yet. Create one and upload its video.</EmptyState>
      ) : (
        <div className="overflow-x-auto rounded-xl border bg-card">
          <table className="w-full text-sm">
            <thead className="border-b text-left text-muted-foreground text-xs">
              <tr>
                <th className="px-4 py-3 font-medium">Product</th>
                <th className="px-4 py-3 font-medium">Price</th>
                <th className="px-4 py-3 font-medium">Variants</th>
                <th className="px-4 py-3 font-medium">Ships from</th>
                <th className="px-4 py-3 font-medium">Videos</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody className="divide-y">
              {products.map((product) => {
                const thumbnail = product.videos.find((v) => v.thumbnailUrl)?.thumbnailUrl;
                const stock = product.variants.reduce((total, v) => total + v.stock, 0);
                return (
                  <tr key={product.id}>
                    <td className="px-4 py-3">
                      <div className="flex items-center gap-3">
                        <div className="flex h-14 w-10 shrink-0 items-center justify-center overflow-hidden rounded-md bg-muted">
                          {thumbnail ? (
                            <img src={thumbnail} alt="" className="h-full w-full object-cover" />
                          ) : (
                            <Film className="size-4 text-muted-foreground" />
                          )}
                        </div>
                        <div className="min-w-0 space-y-1">
                          <p className="max-w-56 truncate font-medium">{product.title}</p>
                          <StatusBadge status={product.status} />
                        </div>
                      </div>
                    </td>
                    <td className="px-4 py-3 tabular-nums">
                      {formatMoney(product.priceCents, product.currency)}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {product.variants.length} · {stock} in stock
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {product.shipsFromCity}, {product.shipsFromCountry}
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-1">
                        {product.videos.length === 0 ? (
                          <span className="text-muted-foreground">None</span>
                        ) : (
                          product.videos.map((v) => <StatusBadge key={v.id} status={v.status} />)
                        )}
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex justify-end gap-1">
                        <UploadVideoButton productId={product.id} onDone={refresh} />
                        <Button
                          variant="ghost"
                          size="icon"
                          aria-label={`Delete ${product.title}`}
                          onClick={() => remove(product.id, product.title)}
                        >
                          <Trash2 />
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function UploadVideoButton({ productId, onDone }: { productId: string; onDone: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [progress, setProgress] = useState<number | null>(null);

  async function upload(file: File) {
    try {
      setProgress(0);
      const { uploadURL } = await fetchJson(seller.videos["upload-url"].$post({ json: { productId } }));
      await uploadToStream(uploadURL, file, setProgress);
      toast.success("Video uploaded. It's encoding now.");
      onDone();
    } catch (error) {
      toast.error(errorMessage(error));
    } finally {
      setProgress(null);
    }
  }

  return (
    <>
      <input
        ref={input}
        type="file"
        accept="video/*"
        hidden
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = "";
          if (file) upload(file);
        }}
      />
      <Button
        variant="outline"
        size="sm"
        disabled={progress !== null}
        onClick={() => input.current?.click()}
      >
        <Upload />
        {progress === null ? "Video" : `${progress}%`}
      </Button>
    </>
  );
}

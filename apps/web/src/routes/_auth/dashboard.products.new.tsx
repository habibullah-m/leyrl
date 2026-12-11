// apps/web/src/routes/_auth/dashboard.products.new.tsx
import { Button, buttonVariants } from "@leyrl/ui/components/button";
import { Input } from "@leyrl/ui/components/input";
import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { Plus, X } from "lucide-react";
import { type ChangeEvent, type FormEvent, useState } from "react";
import { toast } from "sonner";

import { Field, PageHeader, Panel, Textarea } from "@/components/dashboard-ui";
import { errorMessage, fetchJson, seller, uploadToStream } from "@/lib/api";

export const Route = createFileRoute("/_auth/dashboard/products/new")({
  component: NewProductPage,
});

type VariantRow = { label: string; price: string; stock: string };

const toCents = (value: string) => Math.round(Number.parseFloat(value || "0") * 100);

/** "Material: Cotton" per line → { Material: "Cotton" } */
function parseSpecs(text: string): Record<string, string> {
  return Object.fromEntries(
    text
      .split("\n")
      .map((line) => line.split(":"))
      .filter((parts) => parts.length >= 2 && parts[0]?.trim())
      .map(([key, ...rest]) => [key?.trim() ?? "", rest.join(":").trim()] as const),
  );
}

/** "0, 4, 9.5" → [0, 4, 9.5] */
const parseSegments = (text: string) =>
  text
    .split(",")
    .map((part) => Number.parseFloat(part.trim()))
    .filter((n) => Number.isFinite(n) && n >= 0);

function NewProductPage() {
  const navigate = useNavigate();
  const [fields, setFields] = useState({
    title: "",
    description: "",
    price: "",
    specs: "",
    shipsFromCity: "",
    shipsFromCountry: "",
    carrier: "",
    shippingCost: "",
    minDays: "",
    maxDays: "",
    caption: "",
    segments: "0",
  });
  const [variants, setVariants] = useState<VariantRow[]>([{ label: "Default", price: "", stock: "10" }]);
  const [file, setFile] = useState<File | null>(null);
  const [status, setStatus] = useState<string | null>(null);

  const set =
    (key: keyof typeof fields) => (event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      setFields((current) => ({ ...current, [key]: event.target.value }));

  const updateVariant = (index: number, key: keyof VariantRow, value: string) =>
    setVariants((rows) => rows.map((row, i) => (i === index ? { ...row, [key]: value } : row)));

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    let productId: string | null = null;

    try {
      setStatus("Saving product…");
      const rows = variants.filter((v) => v.label.trim());
      const product = await fetchJson(
        seller.products.$post({
          json: {
            title: fields.title,
            description: fields.description,
            priceCents: toCents(fields.price),
            specs: parseSpecs(fields.specs),
            shipsFromCity: fields.shipsFromCity,
            shipsFromCountry: fields.shipsFromCountry,
            shippingQuote: fields.carrier
              ? {
                  carrier: fields.carrier,
                  amountCents: toCents(fields.shippingCost),
                  currency: "usd",
                  minDays: Number(fields.minDays || 0),
                  maxDays: Number(fields.maxDays || 0),
                }
              : null,
            variants: (rows.length > 0 ? rows : [{ label: "Default", price: "", stock: "10" }]).map((v) => ({
              label: v.label.trim(),
              priceCents: v.price ? toCents(v.price) : null,
              stock: Number(v.stock || 0),
            })),
          },
        }),
      );
      productId = product.id;

      if (file) {
        setStatus("Uploading video 0%");
        const { uploadURL } = await fetchJson(
          seller.videos["upload-url"].$post({
            json: {
              productId: product.id,
              caption: fields.caption,
              segments: parseSegments(fields.segments),
            },
          }),
        );
        await uploadToStream(uploadURL, file, (pct) => setStatus(`Uploading video ${pct}%`));
      }

      toast.success(file ? "Product saved. The video is encoding." : "Product saved");
      await navigate({ to: "/dashboard/products" });
    } catch (error) {
      if (productId) {
        // Don't let a retry create a duplicate product.
        toast.error(`Product saved, but the video failed: ${errorMessage(error)}. Retry from the list.`);
        await navigate({ to: "/dashboard/products" });
      } else {
        toast.error(errorMessage(error));
        setStatus(null);
      }
    }
  }

  return (
    <form onSubmit={onSubmit} className="mx-auto max-w-3xl space-y-6">
      <PageHeader title="New product" description="Saves the product, then uploads its video to Stream." />

      <Panel title="Details">
        <Field label="Title" htmlFor="title">
          <Input id="title" required minLength={2} value={fields.title} onChange={set("title")} />
        </Field>
        <Field label="Description" htmlFor="description">
          <Textarea id="description" rows={3} value={fields.description} onChange={set("description")} />
        </Field>
        <Field label="Price (USD)" htmlFor="price">
          <Input
            id="price"
            type="number"
            min="0.5"
            step="0.01"
            required
            value={fields.price}
            onChange={set("price")}
          />
        </Field>
        <Field label="Specs" htmlFor="specs" hint="One per line, like Material: Cotton">
          <Textarea id="specs" rows={3} value={fields.specs} onChange={set("specs")} />
        </Field>
      </Panel>

      <Panel
        title="Variants"
        description="Leave price empty to use the product price."
        action={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => setVariants((rows) => [...rows, { label: "", price: "", stock: "10" }])}
          >
            <Plus />
            Add
          </Button>
        }
      >
        {variants.map((variant, index) => (
          <div key={index} className="grid grid-cols-[1fr_7rem_6rem_auto] items-end gap-2">
            <Field label={index === 0 ? "Label" : ""}>
              <Input
                placeholder="Size M / Black"
                value={variant.label}
                onChange={(e) => updateVariant(index, "label", e.target.value)}
              />
            </Field>
            <Field label={index === 0 ? "Price" : ""}>
              <Input
                type="number"
                min="0"
                step="0.01"
                placeholder="—"
                value={variant.price}
                onChange={(e) => updateVariant(index, "price", e.target.value)}
              />
            </Field>
            <Field label={index === 0 ? "Stock" : ""}>
              <Input
                type="number"
                min="0"
                value={variant.stock}
                onChange={(e) => updateVariant(index, "stock", e.target.value)}
              />
            </Field>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label="Remove variant"
              disabled={variants.length === 1}
              onClick={() => setVariants((rows) => rows.filter((_, i) => i !== index))}
            >
              <X />
            </Button>
          </div>
        ))}
      </Panel>

      <Panel title="Shipping" description="Shown on the stamp when the video is paused.">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label="Ships from city" htmlFor="city">
            <Input id="city" required placeholder="Guangzhou" value={fields.shipsFromCity} onChange={set("shipsFromCity")} />
          </Field>
          <Field label="Country" htmlFor="country">
            <Input id="country" required placeholder="China" value={fields.shipsFromCountry} onChange={set("shipsFromCountry")} />
          </Field>
          <Field label="Carrier" htmlFor="carrier">
            <Input id="carrier" placeholder="DHL Express" value={fields.carrier} onChange={set("carrier")} />
          </Field>
          <Field label="Shipping cost (USD)" htmlFor="shippingCost">
            <Input
              id="shippingCost"
              type="number"
              min="0"
              step="0.01"
              value={fields.shippingCost}
              onChange={set("shippingCost")}
            />
          </Field>
          <Field label="Min days" htmlFor="minDays">
            <Input id="minDays" type="number" min="0" value={fields.minDays} onChange={set("minDays")} />
          </Field>
          <Field label="Max days" htmlFor="maxDays">
            <Input id="maxDays" type="number" min="0" value={fields.maxDays} onChange={set("maxDays")} />
          </Field>
        </div>
      </Panel>

      <Panel title="Video" description="Vertical, under 3 minutes and 200 MB.">
        <Field label="File" htmlFor="video">
          <Input
            id="video"
            type="file"
            accept="video/*"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
        </Field>
        <Field label="Caption" htmlFor="caption">
          <Input id="caption" maxLength={300} value={fields.caption} onChange={set("caption")} />
        </Field>
        <Field
          label="Segments"
          htmlFor="segments"
          hint="Start time of each part in seconds, like 0, 4, 9. Drives the progress bar."
        >
          <Input id="segments" value={fields.segments} onChange={set("segments")} />
        </Field>
      </Panel>

      <div className="flex items-center justify-end gap-3">
        {status && <span className="text-muted-foreground text-sm">{status}</span>}
        <Link to="/dashboard/products" className={buttonVariants({ variant: "ghost" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={status !== null}>
          Save product
        </Button>
      </div>
    </form>
  );
}

"use client";

/** What a shop, category or email looks like: the company's own logo first, then a coloured icon for the kind of spending. */
import { useState } from "react";
import { Car, Clapperboard, CodeXml, FileText, GraduationCap, House, Landmark, Lock, Package, Plane, ReceiptText, Repeat, Shirt, ShoppingBag, ShoppingBasket, Smartphone, Undo2, UtensilsCrossed, Zap, type LucideIcon } from "lucide-react";
import { ProductIcon, Tile, type Hue } from "../color-icon";
import type { ShopFace } from "../../lib/api";

const DOC: Record<string, readonly [string, LucideIcon]> = { invoice: ["Invoice", FileText], receipt: ["Receipt", ReceiptText], order: ["Order", Package], refund: ["Refund", Undo2], bill: ["Bill", Zap], renewal: ["Renewal", Repeat] };
const CATEGORY: Record<string, readonly [LucideIcon, Hue]> = {
  groceries: [ShoppingBasket, "green"], eating_out: [UtensilsCrossed, "orange"], shopping: [ShoppingBag, "amber"], electronics: [Smartphone, "blue"], fashion: [Shirt, "pink"], home: [House, "amber"], transport: [Car, "red"], travel: [Plane, "sky"],
  software: [CodeXml, "violet"], subscriptions: [Repeat, "violet"], entertainment: [Clapperboard, "red"], bills: [Zap, "teal"], education: [GraduationCap, "teal"], finance: [Landmark, "green"], private: [Lock, "slate"],
};
export const docName = (t: string | null) => DOC[t ?? ""]?.[0] ?? "Email";
export const CategoryTile = ({ name, size = 28 }: { name: string; size?: number }) => <Tile icon={CATEGORY[name] ?? [Package, "slate"]} size={size} />;

/** `item` lets a purchase from an unknown shop show the thing itself: a shoe, a phone. */
export function ShopIcon({ face, doc, item, size = 40 }: { face: ShopFace & { category?: string }; doc?: string | null; item?: string; size?: number }) {
  const [broken, setBroken] = useState(false);
  if (face.logo && !broken) return <span className="ci shop-logo" style={{ "--ci": `${size}px` } as React.CSSProperties} aria-hidden="true">
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={face.logo} alt="" width={size} height={size} loading="lazy" decoding="async" referrerPolicy="no-referrer" draggable={false} onError={() => setBroken(true)} /></span>;
  if (item !== undefined) return <ProductIcon category={face.category} item={item} shop={face.shop} size={size} />;
  const kind = face.kind ?? face.category;
  if (kind && CATEGORY[kind]) return <CategoryTile name={kind} size={size} />;
  return <Tile icon={[DOC[doc ?? ""]?.[1] ?? FileText, "slate"]} size={size} />;
}

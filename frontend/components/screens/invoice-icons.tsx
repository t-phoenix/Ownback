import { Car, Clapperboard, CodeXml, FileText, GraduationCap, House, Landmark, Lock, Package, Plane, ReceiptText, Repeat, Shirt, ShoppingBag, ShoppingCart, Smartphone, Undo2, Utensils, Zap, type LucideIcon } from "lucide-react";

const DOC: Record<string, [string, LucideIcon]> = { invoice: ["Invoice", FileText], receipt: ["Receipt", ReceiptText], order: ["Order", Package], refund: ["Refund", Undo2], bill: ["Bill", Zap], renewal: ["Renewal", Repeat] };
const CATEGORY: Record<string, LucideIcon> = {
  groceries: ShoppingCart, eating_out: Utensils, shopping: ShoppingBag, electronics: Smartphone, fashion: Shirt, home: House, transport: Car, travel: Plane, software: CodeXml,
  subscriptions: Repeat, entertainment: Clapperboard, bills: Zap, education: GraduationCap, finance: Landmark, private: Lock,
};
export const docName = (t: string | null) => DOC[t ?? ""]?.[0] ?? "Email";
export function DocIcon({ type, size = 17 }: { type: string | null; size?: number }) { const I = DOC[type ?? ""]?.[1] ?? FileText; return <I size={size} aria-hidden="true" />; }
export function CategoryIcon({ name, size = 17 }: { name: string; size?: number }) { const I = CATEGORY[name] ?? Package; return <I size={size} aria-hidden="true" />; }

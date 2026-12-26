"use client";

import type { CSSProperties } from "react";
import {
  ArrowLeftRight, AtSign, BatteryCharging, BedDouble, Bell, Book, BookOpen, Car, Camera, ChartCandlestick, CircleDollarSign, Clapperboard, Cloud, Code, Coffee, Coins, Cpu, Download, Dumbbell,
  FileText, Footprints, Fuel, Gamepad2, Gem, Gift, Glasses, HandCoins, Headphones, Home, Hourglass, Laptop, Landmark, LifeBuoy, Link2, LogOut, Package, Palette, PawPrint, Percent, PiggyBank, Pill, Plane, Plus,
  QrCode, ReceiptText, Send, Settings, ShieldAlert, ShieldCheck, Shirt, ShoppingBag, ShoppingBasket, ShoppingCart, SlidersHorizontal, Smartphone, Sofa, Sparkles, Tablet, ToyBrick,
  Trash2, Tv, UserPlus, UserRound, UtensilsCrossed, Vibrate, WalletCards, Watch, type LucideIcon,
} from "lucide-react";
import type { ActivityCategory } from "../lib/api";
import { productKind, type ProductKind } from "../lib/product-kind";

/**
 * Ownback's coloured icons: a white glyph on a gradient tile, one hue per meaning, the same in every theme.
 * Green = own, blue = holdings and sells, amber = receipts, pink = jars and loans, violet = markets and sends, teal = money in.
 */
export type Hue = "green" | "blue" | "amber" | "pink" | "violet" | "teal" | "sky" | "red" | "orange" | "slate";

const ICONS = {
  home: [Home, "green"], holdings: [WalletCards, "blue"], add: [Plus, "green"], receipts: [ReceiptText, "amber"], jars: [PiggyBank, "pink"],
  markets: [ChartCandlestick, "violet"], settings: [Settings, "slate"], activity: [Bell, "red"],
  funds: [Plus, "teal"], send: [Send, "violet"], receive: [QrCode, "teal"], bridge: [ArrowLeftRight, "sky"], buy: [ShoppingCart, "green"], sell: [CircleDollarSign, "blue"], borrow: [HandCoins, "pink"],
  rewards: [Gift, "orange"], x: [AtSign, "slate"], keep: [Hourglass, "teal"], invite: [UserPlus, "sky"], link: [Link2, "violet"],
  rate: [Percent, "green"], fees: [Coins, "orange"], fallback: [LifeBuoy, "sky"], theme: [Palette, "violet"], vibrate: [Vibrate, "pink"], wallet: [WalletCards, "blue"], profile: [UserRound, "green"],
  how: [BookOpen, "teal"], risks: [ShieldAlert, "orange"], privacy: [ShieldCheck, "green"], terms: [FileText, "slate"], download: [Download, "sky"], trash: [Trash2, "red"], signout: [LogOut, "slate"], rules: [SlidersHorizontal, "slate"],
} as const satisfies Record<string, readonly [LucideIcon, Hue]>;
export type IconName = keyof typeof ICONS;

const ACTIVITY: Record<ActivityCategory, readonly [LucideIcon, Hue]> = {
  receipt: ICONS.receipts, buy: ICONS.buy, sell: ICONS.sell, funds: ICONS.funds, send: ICONS.send, move: ICONS.bridge, loan: [Landmark, "pink"], reward: ICONS.rewards, rules: ICONS.rules, notice: [Bell, "orange"],
};

const PRODUCT: Record<ProductKind, readonly [LucideIcon, Hue]> = {
  phone: [Smartphone, "blue"], headphones: [Headphones, "violet"], vr: [Glasses, "violet"], watch: [Watch, "slate"], gpu: [Cpu, "green"], laptop: [Laptop, "sky"], tablet: [Tablet, "sky"], battery: [BatteryCharging, "green"],
  cloud: [Cloud, "sky"], tv: [Tv, "slate"], camera: [Camera, "slate"], game: [Gamepad2, "violet"], shoes: [Footprints, "orange"], clothes: [Shirt, "pink"], bag: [ShoppingBag, "amber"], car: [Car, "red"], fuel: [Fuel, "red"],
  flight: [Plane, "sky"], hotel: [BedDouble, "blue"], coffee: [Coffee, "amber"], food: [UtensilsCrossed, "orange"], grocery: [ShoppingBasket, "green"], health: [Pill, "teal"], beauty: [Sparkles, "pink"], home: [Sofa, "amber"],
  fitness: [Dumbbell, "red"], book: [Book, "teal"], streaming: [Clapperboard, "red"], software: [Code, "violet"], jewellery: [Gem, "sky"], toy: [ToyBrick, "amber"], pet: [PawPrint, "orange"], other: [Package, "amber"],
};

export function Tile({ icon: [Icon, hue], size, className = "" }: { icon: readonly [LucideIcon, Hue]; size: number; className?: string }) {
  return <span className={`ci hue-${hue} ${className}`} style={{ "--ci": `${size}px` } as CSSProperties} aria-hidden="true"><Icon size={Math.round(size * .56)} strokeWidth={2.1} /></span>;
}

export const ColorIcon = ({ name, size = 34, className }: { name: IconName; size?: number; className?: string }) => <Tile icon={ICONS[name]} size={size} className={className} />;
export const ActivityIcon = ({ category, size = 40 }: { category?: ActivityCategory; size?: number }) => <Tile icon={ACTIVITY[category ?? "notice"] ?? ACTIVITY.notice} size={size} />;
/** The kind of thing you bought: a phone, a shoe, a cloud plan. */
export const ProductIcon = ({ category, item, shop, size = 44 }: { category?: string; item?: string; shop?: string; size?: number }) => <Tile icon={PRODUCT[productKind(category, item, shop)]} size={size} />;

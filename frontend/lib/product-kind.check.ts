// Self-check for receipt icons, on the products real receipts held. Run: npx tsx lib/product-kind.check.ts
import assert from "node:assert/strict";
import { productKind } from "./product-kind";

const is = (want: string, ...t: (string | undefined)[]) => assert.equal(productKind(...t), want, t.join(" / "));
is("shoes", "air cushioned sneaker", "Air Max 90");
is("cloud", "cloud computing infrastructure", "AWS EC2 + S3");
is("cloud", undefined, "Google One 2TB plan");
is("gpu", "graphics processing unit", "NVIDIA GeForce RTX 5090 32GB Founders Edition");
is("battery", "home battery storage", "Tesla Powerwall 3");
is("vr", "vr headset", "Meta Quest 3 512GB");
is("laptop", "windows laptop", "Microsoft Surface Laptop 7 15\"");
is("phone", undefined, "Apple iPhone 16 Pro");
is("laptop", undefined, "Macbook Pro");
is("headphones", undefined, "Apple AirPods Pro (2nd gen)");
is("headphones", "gaming headset");
is("other", undefined, "Mystery object");
is("other", undefined, undefined);
console.log("product kinds ok");

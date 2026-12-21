/** What a purchase is, from the AI's category and the item name, so its row can show a matching icon. */
export type ProductKind =
  | "phone" | "headphones" | "vr" | "watch" | "gpu" | "laptop" | "tablet" | "battery" | "cloud" | "tv" | "camera" | "game" | "shoes" | "clothes"
  | "bag" | "car" | "fuel" | "flight" | "hotel" | "coffee" | "food" | "grocery" | "health" | "beauty" | "home" | "fitness" | "book" | "streaming" | "software" | "jewellery" | "toy" | "pet" | "other";

// First match wins, so the specific ones sit above the broad ones ("home battery storage" before "cloud storage").
const RULES: [ProductKind, RegExp][] = [
  ["headphones", /\b(air ?pods|headphones?|earbuds?|earphones?|headset(?<!vr headset)|speakers?|soundbar)\b/],
  ["vr", /\b(vr|virtual reality|meta quest|vision pro)\b/],
  ["watch", /\b(watch|smartwatch|garmin|fitbit)\b/],
  ["gpu", /\b(gpu|graphics|geforce|rtx|radeon|processor|cpu|ryzen|motherboard|ssd|ram)\b/],
  ["tablet", /\b(ipad|tablet|kindle|e-?reader)\b/],
  ["phone", /\b(iphone|smart ?phone|phone|pixel \d|galaxy s\d+)\b/],
  ["laptop", /\b(laptop|macbook|notebook|chromebook|computer|desktop|imac|mac mini|monitor|keyboard|mouse|printer)\b/],
  ["battery", /\b(battery|powerwall|power bank|charger|solar|inverter)\b/],
  ["cloud", /\b(cloud|ec2|aws|s3|storage|hosting|server|domain|google one|icloud)\b/],
  ["streaming", /\b(netflix|spotify|streaming|movie|cinema|concert|music|prime video|disney)\b/],
  ["tv", /\b(tv|television|projector)\b/],
  ["camera", /\b(camera|lens|gopro|drone)\b/],
  ["game", /\b(playstation|ps5|xbox|nintendo|switch|console|video game|gaming|steam)\b/],
  ["software", /\b(software|subscription|app|saas|licen[cs]e|membership|chatgpt|claude|figma|office 365)\b/],
  ["shoes", /\b(sneakers?|shoes?|boots?|sandals?|air max|jordans?|footwear|slippers?)\b/],
  ["bag", /\b(bag|backpack|luggage|suitcase|handbag|wallet)\b/],
  ["jewellery", /\b(jewell?ery|ring|necklace|bracelet|gold|diamond|earrings?)\b/],
  ["clothes", /\b(shirt|t-?shirt|jeans|dress|jacket|hoodie|clothing|apparel|trousers|pants|socks|sweater|kurta|saree)\b/],
  ["fuel", /\b(fuel|petrol|gasoline|diesel|gas station)\b/],
  ["flight", /\b(flight|airline|airfare|plane ticket)\b/],
  ["hotel", /\b(hotel|airbnb|resort|hostel|lodging)\b/],
  ["car", /\b(car|vehicle|suv|sedan|tyres?|tires?|uber|taxi|ride|scooter|motorcycle|bike|bicycle)\b/],
  ["coffee", /\b(coffee|latte|espresso|cappuccino|tea|starbucks|cafe)\b/],
  ["grocery", /\b(grocer(y|ies)|supermarket|milk|vegetables?|fruits?|snacks?|beverage|soda|cola|chocolate)\b/],
  ["food", /\b(restaurant|meal|pizza|burger|food|dinner|lunch|breakfast|sandwich|big mac)\b/],
  ["beauty", /\b(beauty|cosmetics?|makeup|perfume|skin ?care|shampoo|lipstick)\b/],
  ["health", /\b(medicine|pharmacy|vitamins?|drug|tablets|medical|health|insulin)\b/],
  ["fitness", /\b(gym|fitness|dumbbells?|treadmill|yoga|protein)\b/],
  ["book", /\b(books?|novel|textbook|magazine|course)\b/],
  ["toy", /\b(toys?|lego|doll|puzzle|board game|baby)\b/],
  ["pet", /\b(pet|dog|cat)\b/],
  ["home", /\b(furniture|sofa|chair|table|lamp|mattress|bed|refrigerator|fridge|washing machine|vacuum|appliance|kitchen|cookware|decor|air conditioner|microwave)\b/],
];

export function productKind(...texts: (string | null | undefined)[]): ProductKind {
  // The category is a cleaner signal than the item name, so callers pass it first and it is tried on its own.
  for (const t of texts) {
    const s = t?.toLowerCase();
    const hit = s && RULES.find(([, re]) => re.test(s));
    if (hit) return hit[0];
  }
  return "other";
}

/**
 * Shops and companies people get invoices from: one name, one category and (when an open-licence logo exists) one picture each.
 * It answers "who is this from?" for lists and Insights only. It never decides which company a jar buys; that is resolve.ts.
 *
 * One brand per line: id | name | category | domains | other names. `*` before the id: frontend/public/brands/<id>.svg exists.
 * After adding a starred line run `node backend/scripts/brand-logos.mjs <unpacked simple-icons folder>`.
 */
import type { Category } from '../lib/gmail/facts.js';
import { iconField } from './assets.js';

const LIST = `
*swiggy-instamart|Swiggy Instamart|groceries|instamart.in|instamart
*swiggy|Swiggy|eating_out|swiggy.in swiggy.com|bundl technologies,swiggy food,swiggy dineout
*zomato|Zomato|eating_out|zomato.com|eternal,zomato gold
blinkit|Blinkit|groceries|blinkit.com grofers.com|blink commerce,grofers
zepto|Zepto|groceries|zeptonow.com zepto.co.in|zeptonow,kiranakart technologies
*bigbasket|BigBasket|groceries|bigbasket.com|supermarket grocery supplies,innovative retail concepts,bb now
jiomart|JioMart|groceries|jiomart.com|
dmart|DMart|groceries|dmart.in|avenue supermarts,d mart
licious|Licious|groceries|licious.in|
*instacart|Instacart|groceries|instacart.com|
*tesco|Tesco|groceries|tesco.com|
sainsburys|Sainsbury's|groceries|sainsburys.co.uk|sainsbury s
*asda|Asda|groceries|asda.com|
aldi|Aldi|groceries|aldi.com aldi.us|
*lidl|Lidl|groceries|lidl.com lidl.de|
*carrefour|Carrefour|groceries|carrefour.com|
wholefoods|Whole Foods|groceries|wholefoodsmarket.com|whole foods market
traderjoes|Trader Joe's|groceries||trader joe s
kroger|Kroger|groceries|kroger.com|
*doordash|DoorDash|eating_out|doordash.com|
*ubereats|Uber Eats|eating_out||
*deliveroo|Deliveroo|eating_out|deliveroo.com deliveroo.co.uk|
grubhub|Grubhub|eating_out|grubhub.com|
*justeat|Just Eat|eating_out|just-eat.co.uk|
*glovo|Glovo|eating_out|glovoapp.com|
*foodpanda|foodpanda|eating_out|foodpanda.com|food panda
*starbucks|Starbucks|eating_out|starbucks.com starbucks.in|tata starbucks
*mcdonalds|McDonald's|eating_out|mcdonalds.com mcdonaldsindia.com|mcdonald s,mcdelivery
*burgerking|Burger King|eating_out|burgerking.in bk.com|
*kfc|KFC|eating_out|kfc.com kfc.co.in|
*tacobell|Taco Bell|eating_out|tacobell.com|
dominos|Domino's|eating_out|dominos.co.in dominos.com|domino s,domino s pizza,jubilant foodworks
pizzahut|Pizza Hut|eating_out|pizzahut.com pizzahut.co.in|
subway|Subway|eating_out|subway.com|
chipotle|Chipotle|eating_out|chipotle.com|chipotle mexican grill
eatsure|EatSure|eating_out|eatsure.com|rebel foods,faasos
bluetokai|Blue Tokai|eating_out|bluetokaicoffee.com|blue tokai coffee
opentable|OpenTable|eating_out|opentable.com|
*uber|Uber|transport|uber.com|uber india systems,uber bv,uber trip,uber receipts
ola|Ola|transport|olacabs.com|ola cabs,ani technologies
rapido|Rapido|transport|rapido.bike|roppen transportation
*lyft|Lyft|transport|lyft.com|
*grab|Grab|transport|grab.com|
bolt|Bolt|transport|bolt.eu|
irctc|IRCTC|travel|irctc.co.in|indian railway catering and tourism
redbus|redBus|travel|redbus.in|
*shell|Shell|transport|shell.com|
*airbnb|Airbnb|travel|airbnb.com airbnb.co.in|
*bookingcom|Booking.com|travel|booking.com|booking
*expedia|Expedia|travel|expedia.com expediamail.com|
*tripcom|Trip.com|travel|trip.com|trip
*tripadvisor|Tripadvisor|travel|tripadvisor.com|
makemytrip|MakeMyTrip|travel|makemytrip.com|make my trip
goibibo|Goibibo|travel|goibibo.com|
cleartrip|Cleartrip|travel|cleartrip.com|
ixigo|ixigo|travel|ixigo.com|le travenues technology
agoda|Agoda|travel|agoda.com|
*oyo|OYO|travel|oyorooms.com|oyo rooms,oravel stays
*hilton|Hilton|travel|hilton.com|
*marriott|Marriott|travel|marriott.com|marriott bonvoy
hyatt|Hyatt|travel|hyatt.com|
*indigo|IndiGo|travel|goindigo.in|interglobe aviation,indigo airlines
*airindia|Air India|travel|airindia.com airindia.in|air india express
*akasaair|Akasa Air|travel|akasaair.com|
spicejet|SpiceJet|travel|spicejet.com|
*emirates|Emirates|travel|emirates.com|
*qatarairways|Qatar Airways|travel|qatarairways.com|
*etihadairways|Etihad Airways|travel|etihad.com|etihad
*singaporeairlines|Singapore Airlines|travel|singaporeair.com|
*britishairways|British Airways|travel|ba.com|
*lufthansa|Lufthansa|travel|lufthansa.com|
*ryanair|Ryanair|travel|ryanair.com|
*easyjet|easyJet|travel|easyjet.com|
*delta|Delta Air Lines|travel|delta.com|delta air lines
*unitedairlines|United Airlines|travel|united.com|
*americanairlines|American Airlines|travel|aa.com|
*southwestairlines|Southwest Airlines|travel|southwest.com|southwest
amazon|Amazon|shopping|amazon.com amazon.in amazon.co.uk amazon.de amazon.ca amazon.ae|amazon seller services,amazon retail,amazon eu,amazon pay
primevideo|Prime Video|subscriptions|primevideo.com|amazon prime,amazon prime video
flipkart|Flipkart|shopping|flipkart.com|flipkart internet
meesho|Meesho|shopping|meesho.com|fashnear technologies
snapdeal|Snapdeal|shopping|snapdeal.com|
*ebay|eBay|shopping|ebay.com ebay.co.uk|
*etsy|Etsy|shopping|etsy.com|
*aliexpress|AliExpress|shopping|aliexpress.com|
*alibaba|Alibaba|shopping|alibaba.com|
walmart|Walmart|shopping|walmart.com|
*target|Target|shopping|target.com|
costco|Costco|shopping|costco.com|costco wholesale
temu|Temu|shopping|temu.com temuemail.com|
nykaa|Nykaa|shopping|nykaa.com|fsn e commerce ventures,nykaa e retail,nykaa fashion
sephora|Sephora|shopping|sephora.com|
lego|LEGO|shopping|lego.com|
decathlon|Decathlon|shopping|decathlon.in decathlon.com|decathlon sports
myntra|Myntra|fashion|myntra.com|myntra designs
ajio|AJIO|fashion|ajio.com|
*nike|Nike|fashion|nike.com|
*adidas|adidas|fashion|adidas.com adidas.co.in|
*puma|PUMA|fashion|puma.com|puma sports
*underarmour|Under Armour|fashion|underarmour.com|
*newbalance|New Balance|fashion|newbalance.com|
*reebok|Reebok|fashion|reebok.com|
asics|ASICS|fashion|asics.com|
vans|Vans|fashion|vans.com|
*jordan|Jordan|fashion||air jordan
*zara|Zara|fashion|zara.com|inditex trent
*handm|H&M|fashion|hm.com|h and m,h m,hennes and mauritz
*uniqlo|Uniqlo|fashion|uniqlo.com|
levis|Levi's|fashion|levi.com levi.in|levi s,levi strauss
shein|SHEIN|fashion|shein.com|
gucci|Gucci|fashion|gucci.com|
souledstore|The Souled Store|fashion|thesouledstore.com|souled store
snitch|Snitch|fashion|snitch.co.in|
bewakoof|Bewakoof|fashion|bewakoof.com|
lenskart|Lenskart|fashion|lenskart.com|lenskart solutions
tanishq|Tanishq|fashion|tanishq.co.in|
*ikea|IKEA|home|ikea.com|ikea india
homedepot|Home Depot|home|homedepot.com|the home depot
lowes|Lowe's|home|lowes.com|lowe s
wayfair|Wayfair|home|wayfair.com|
pepperfry|Pepperfry|home|pepperfry.com|
urbancompany|Urban Company|home|urbancompany.com|urbanclap technologies,urbanclap
*apple|Apple|electronics|apple.com|apple distribution,apple com bill,apple services,itunes
*applemusic|Apple Music|subscriptions||
*appletv|Apple TV|subscriptions||
bestbuy|Best Buy|electronics|bestbuy.com|
croma|Croma|electronics|croma.com|infiniti retail
reliancedigital|Reliance Digital|electronics|reliancedigital.in|reliance retail
vijaysales|Vijay Sales|electronics|vijaysales.com|
*samsung|Samsung|electronics|samsung.com|
*sony|Sony|electronics|sony.com|
*lg|LG|electronics|lg.com|lg electronics
*xiaomi|Xiaomi|electronics|mi.com xiaomi.com|
*oneplus|OnePlus|electronics|oneplus.com oneplus.in|
*oppo|OPPO|electronics|oppo.com|
*vivo|vivo|electronics|vivo.com|
nothing|Nothing|electronics|nothing.tech|
*dell|Dell|electronics|dell.com|dell technologies
*hp|HP|electronics|hp.com|hewlett packard
*lenovo|Lenovo|electronics|lenovo.com|
*asus|ASUS|electronics|asus.com|
*acer|Acer|electronics|acer.com|
*msi|MSI|electronics|msi.com|
*nvidia|NVIDIA|electronics|nvidia.com|
*amd|AMD|electronics|amd.com|advanced micro devices
*intel|Intel|electronics|intel.com|
logitech|Logitech|electronics|logitech.com logi.com|
*corsair|Corsair|electronics|corsair.com|
*razer|Razer|electronics|razer.com|
*bose|Bose|electronics|bose.com|
*jbl|JBL|electronics|jbl.com|harman international
*sennheiser|Sennheiser|electronics|sennheiser.com|
*sonos|Sonos|electronics|sonos.com|
*garmin|Garmin|electronics|garmin.com|
*fitbit|Fitbit|electronics|fitbit.com|
gopro|GoPro|electronics|gopro.com|
*dji|DJI|electronics|dji.com|
*boat|boAt|electronics|boat-lifestyle.com|imagine marketing,boat lifestyle
ledger|Ledger|electronics|ledger.com ledger.fr|
*meta|Meta|electronics|meta.com|meta quest
*tesla|Tesla|transport|tesla.com|tesla motors
*bmw|BMW|transport|bmw.com|
*audi|Audi|transport|audi.com|
*toyota|Toyota|transport|toyota.com|
*honda|Honda|transport|honda.com|
*ford|Ford|transport|ford.com|
*hyundai|Hyundai|transport|hyundai.com|
*mahindra|Mahindra|transport|mahindra.com|mahindra and mahindra
aws|Amazon Web Services|software|aws.com amazonaws.com|amazon web services,aws,amazon aws
*googlecloud|Google Cloud|software||google cloud platform,gcp,google cloud emea
azure|Microsoft Azure|software|azure.com|
microsoft|Microsoft|software|microsoft.com|microsoft 365,microsoft ireland operations
*google|Google|software|google.com|google one,google workspace,google asia pacific,google ireland
*googleplay|Google Play|subscriptions||google play store
*github|GitHub|software|github.com|
*gitlab|GitLab|software|gitlab.com|
*vercel|Vercel|software|vercel.com|
*netlify|Netlify|software|netlify.com|
*supabase|Supabase|software|supabase.com supabase.io|
*neon|Neon|software|neon.tech|neon postgres,neondb
*cloudflare|Cloudflare|software|cloudflare.com|
*digitalocean|DigitalOcean|software|digitalocean.com|digital ocean
*render|Render|software|render.com|render services
*railway|Railway|software|railway.app railway.com|railway corp
heroku|Heroku|software|heroku.com|
*flydotio|Fly.io|software|fly.io|fly io
*mongodb|MongoDB|software|mongodb.com|
*redis|Redis|software|redis.com redis.io|
*datadog|Datadog|software|datadoghq.com|
*sentry|Sentry|software|sentry.io|functional software
twilio|Twilio|software|twilio.com|
sendgrid|SendGrid|software|sendgrid.com|
*resend|Resend|software|resend.com|
*postman|Postman|software|postman.com|
*jetbrains|JetBrains|software|jetbrains.com|
*docker|Docker|software|docker.com|
*replicate|Replicate|software|replicate.com|
*huggingface|Hugging Face|software|huggingface.co|
*alchemy|Alchemy|software|alchemy.com|alchemy insights
quicknode|QuickNode|software|quicknode.com|
privy|Privy|software|privy.io|
*namecheap|Namecheap|software|namecheap.com|
*godaddy|GoDaddy|software|godaddy.com|
*hostinger|Hostinger|software|hostinger.com hostinger.in|
*porkbun|Porkbun|software|porkbun.com|
*squarespace|Squarespace|software|squarespace.com|
*wix|Wix|software|wix.com|
*wordpress|WordPress.com|software|wordpress.com|automattic
*webflow|Webflow|software|webflow.com|
*framer|Framer|software|framer.com|
*shopify|Shopify|software|shopify.com|
openai|OpenAI|software|openai.com|chatgpt,openai opco,openai ireland
*anthropic|Anthropic|software|anthropic.com|anthropic pbc
*claude|Claude|software|claude.ai claude.com|
*cursor|Cursor|software|cursor.com cursor.sh|anysphere
*perplexity|Perplexity|software|perplexity.ai|perplexity ai
*elevenlabs|ElevenLabs|software|elevenlabs.io|eleven labs
midjourney|Midjourney|software|midjourney.com|
*suno|Suno|software|suno.com suno.ai|
*notion|Notion|software|notion.so makenotion.com|notion labs
*figma|Figma|software|figma.com|
canva|Canva|software|canva.com|
adobe|Adobe|software|adobe.com|adobe systems,adobe systems software ireland
slack|Slack|software|slack.com|slack technologies
*zoom|Zoom|software|zoom.us zoom.com|zoom video communications,zoom communications
*linear|Linear|software|linear.app|linear orbit
*atlassian|Atlassian|software|atlassian.com atlassian.net|jira,trello
*asana|Asana|software|asana.com|
*clickup|ClickUp|software|clickup.com|mango technologies
*airtable|Airtable|software|airtable.com|formagrid
*zapier|Zapier|software|zapier.com|
*make|Make|software|make.com|
*hubspot|HubSpot|software|hubspot.com|
*mailchimp|Mailchimp|software|mailchimp.com|
*intercom|Intercom|software|intercom.io intercom.com|
*zendesk|Zendesk|software|zendesk.com|
*loom|Loom|software|loom.com|
*miro|Miro|software|miro.com|
*dropbox|Dropbox|software|dropbox.com|
*box|Box|software|box.com|
*evernote|Evernote|software|evernote.com|
*grammarly|Grammarly|software|grammarly.com|
*1password|1Password|software|1password.com|agilebits
*bitwarden|Bitwarden|software|bitwarden.com|
*lastpass|LastPass|software|lastpass.com|
*nordvpn|NordVPN|software|nordvpn.com nordaccount.com|nord security
*expressvpn|ExpressVPN|software|expressvpn.com|
*surfshark|Surfshark|software|surfshark.com|
*proton|Proton|software|proton.me|proton ag,proton mail,protonmail
*netflix|Netflix|subscriptions|netflix.com|netflix entertainment services
*spotify|Spotify|subscriptions|spotify.com|spotify ab,spotify premium
*youtube|YouTube|subscriptions|youtube.com|youtube premium,youtube music
hotstar|JioHotstar|subscriptions|hotstar.com|disney hotstar,disney plus hotstar,jio hotstar
disneyplus|Disney+|subscriptions|disneyplus.com|disney plus,disney
*hbomax|HBO Max|subscriptions|hbomax.com max.com|hbo,max
*paramountplus|Paramount+|subscriptions|paramountplus.com|paramount plus
*crunchyroll|Crunchyroll|subscriptions|crunchyroll.com|
sonyliv|SonyLIV|subscriptions|sonyliv.com|sony liv
zee5|ZEE5|subscriptions|zee5.com|
fancode|FanCode|subscriptions|fancode.com|sporta technologies
*audible|Audible|subscriptions|audible.com audible.in|
kindle|Kindle|subscriptions||amazon kindle
*substack|Substack|subscriptions|substack.com|
*medium|Medium|subscriptions|medium.com|
*patreon|Patreon|subscriptions|patreon.com|
*x|X|subscriptions|x.com twitter.com|twitter,x corp,x premium
linkedin|LinkedIn|subscriptions|linkedin.com|linkedin ireland,linkedin singapore
*newyorktimes|The New York Times|subscriptions|nytimes.com|new york times
*twitch|Twitch|entertainment|twitch.tv|
*steam|Steam|entertainment|steampowered.com|valve,steam store
*epicgames|Epic Games|entertainment|epicgames.com|epic games store
*playstation|PlayStation|entertainment|playstation.com sonyentertainmentnetwork.com|sony interactive entertainment,playstation network
xbox|Xbox|entertainment|xbox.com|
nintendo|Nintendo|entertainment|nintendo.com nintendo.net|
*roblox|Roblox|entertainment|roblox.com|
*ea|EA|entertainment|ea.com|electronic arts
*ubisoft|Ubisoft|entertainment|ubisoft.com|
*gog|GOG|entertainment|gog.com|gog com
*discord|Discord|entertainment|discord.com discordapp.com|discord nitro
*bookmyshow|BookMyShow|entertainment|bookmyshow.com|bigtree entertainment
district|District|entertainment|district.in|district by zomato
pvrinox|PVR INOX|entertainment|pvrcinemas.com pvrinox.com|pvr,inox
*ticketmaster|Ticketmaster|entertainment|ticketmaster.com|
eventbrite|Eventbrite|entertainment|eventbrite.com|
ethglobal|ETHGlobal|entertainment|ethglobal.com|
luma|Luma|entertainment|lu.ma luma-mail.com|
*duolingo|Duolingo|education|duolingo.com|
*coursera|Coursera|education|coursera.org|
*udemy|Udemy|education|udemy.com udemymail.com|
*skillshare|Skillshare|education|skillshare.com|
*edx|edX|education|edx.org|
*airtel|Airtel|bills|airtel.com airtel.in|bharti airtel,airtel payments
*jio|Jio|bills|jio.com|reliance jio,reliance jio infocomm
vi|Vi|bills|vodafoneidea.com myvi.in|vodafone idea
*vodafone|Vodafone|bills|vodafone.com vodafone.co.uk|
*verizon|Verizon|bills|verizon.com verizonwireless.com|verizon wireless
*atandt|AT&T|bills|att.com att-mail.com|at and t,at t
tmobile|T-Mobile|bills|t-mobile.com|t mobile
comcast|Xfinity|bills|xfinity.com comcast.net|comcast
tataplay|Tata Play|bills|tataplay.com|tata sky
tatapower|Tata Power|bills|tatapower.com|
actfibernet|ACT Fibernet|bills|actcorp.in|act,atria convergence technologies
*fedex|FedEx|bills|fedex.com|
*ups|UPS|bills|ups.com|
*dhl|DHL|bills|dhl.com|
bluedart|Blue Dart|bills|bluedart.com|
*paypal|PayPal|finance|paypal.com paypal.in|
*stripe|Stripe|finance|stripe.com|
*razorpay|Razorpay|finance|razorpay.com|
*paytm|Paytm|finance|paytm.com|one97 communications
*phonepe|PhonePe|finance|phonepe.com|
cred|CRED|finance|cred.club|dreamplug technologies
*googlepay|Google Pay|finance||
*cashapp|Cash App|finance|cash.app|
*wise|Wise|finance|wise.com|transferwise
*revolut|Revolut|finance|revolut.com|
*coinbase|Coinbase|finance|coinbase.com|
*binance|Binance|finance|binance.com|
*zerodha|Zerodha|finance|zerodha.com zerodha.net|
groww|Groww|finance|groww.in|
`;

export type Brand = { id: string; name: string; category: Category; /** Served by the web app. */ logo?: string };
const BY_NAME = new Map<string, Brand>(), BY_DOMAIN = new Map<string, Brand>();
/** They send other shops' receipts, so their address says nothing about who sold it. */
const RELAY = new Set(['stripe', 'paypal', 'razorpay', 'paytm', 'phonepe', 'google', 'apple', 'shopify', 'squarespace', 'substack', 'patreon', 'luma']);
const LEGAL = new Set(['inc', 'incorporated', 'corp', 'corporation', 'co', 'company', 'plc', 'ltd', 'limited', 'llc', 'llp', 'lp', 'pvt', 'private', 'pte', 'pbc', 'gmbh', 'sarl', 'bv', 'ab', 'ag', 'sa', 'the', 'com']);
/** Words a company adds to its own name. "Tesla Energy" is Tesla; "Target Opticians" is not Target. */
const OWN = new Set(['store', 'online', 'shop', 'official', 'app', 'platforms', 'energy', 'motors', 'india', 'us', 'usa', 'uk', 'eu', 'europe', 'emea', 'ireland', 'singapore', 'international', 'global', 'distribution', 'operations', 'retail', 'marketplace', 'payments', 'billing', 'subscriptions', 'support', 'team', 'services', 'technologies', 'internet']);

const wordsOf = (s: string) => s.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, ' and ').replace(/\+/g, ' plus ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim().split(' ');
/** "Supabase, Inc." and "supabase.com" are one shop: legal endings, punctuation and case don't count. */
export const shopKey = (name: string): string => { const w = wordsOf(name), kept = w.filter((x) => !LEGAL.has(x)); return (kept.length ? kept : w).join(' '); };

for (const line of LIST.trim().split('\n')) {
  const [raw, name, category, domains, others] = line.split('|') as [string, string, Category, string, string];
  const id = raw.replace('*', ''), b: Brand = { id, name, category, ...(raw !== id ? { logo: `/brands/${id}.svg` } : {}) };
  for (const n of [name, ...others.split(',')]) if (n.trim()) BY_NAME.set(shopKey(n), b);
  for (const d of domains.split(' ')) if (d) BY_DOMAIN.set(d, b);
}
export const BRANDS = [...new Set(BY_NAME.values())];

/** The company behind a shop name. `domain` (the sender's) settles it only when the email isn't sent on behalf of others. */
export function brandOf(name: string | null | undefined, domain?: string | null): Brand | null {
  const words = shopKey(name ?? '').split(' ');
  for (let n = words.length; n > 0; n--) {
    const hit = BY_NAME.get(words.slice(0, n).join(' '));
    if (hit && words.slice(n).every((w) => OWN.has(w))) return hit;
  }
  const from = domain ? BY_DOMAIN.get(domain) : undefined;
  return from && !RELAY.has(from.id) ? from : null;
}

/** Brands whose stock we list under another company's name. */
const LISTED_AS: Record<string, string> = { aws: 'amazon', primevideo: 'amazon', kindle: 'amazon', azure: 'microsoft', xbox: 'microsoft', linkedin: 'microsoft', slack: 'salesforce', disneyplus: 'disney' };
/** How a shop is shown: its proper name and a picture, or no picture (the app then draws the category). Old rows say "Receipt" when no shop was read. */
export function shopFace(name: string | null | undefined, domain?: string | null): { shop: string; brand?: string; logo?: string } {
  const given = name && name !== 'Receipt' ? name : null, b = brandOf(given, domain);
  if (!b) return { shop: given ?? '' };
  const logo = b.logo ?? iconField(`co:${LISTED_AS[b.id] ?? b.id}`).icon;
  return { shop: b.name, brand: b.id, ...(logo ? { logo } : {}) };
}

/** What a hand-added purchase is, from the shop or the product. Specific words come first. */
const KINDS: [Category, RegExp][] = [
  ['groceries', /\b(grocer\w*|supermarket|milk|vegetables?|fruits?|snacks?|beverages?|soda|cola|chocolate|chips|bread|eggs?|cigarettes?)\b/],
  ['eating_out', /\b(restaurant|meal|pizza|burger|dinner|lunch|breakfast|sandwich|coffee|cafe|food delivery)\b/],
  ['fashion', /\b(shoes?|sneakers?|footwear|shirts?|jeans|dress|jacket|hoodie|clothing|apparel|sportswear|sports kit|bag|backpack|watch strap|jewell?ery|sunglasses)\b/],
  ['home', /\b(furniture|sofa|mattress|lamp|appliance|kitchen|cookware|decor|home battery|energy storage|powerwall|refrigerator|washing machine|air conditioner)\b/],
  ['software', /\b(cloud|hosting|software|saas|server|domain|storage plan|ec2|s3|api|developer)\b/],
  ['subscriptions', /\b(subscription|streaming|membership|google one|icloud)\b/],
  ['electronics', /\b(phone|smartphone|iphone|laptop|tablet|ipad|computer|headphones?|earbuds|headset|gpu|graphics|processor|camera|tv|television|monitor|console|charger|smartwatch|electronics?|vr)\b/],
  ['transport', /\b(fuel|petrol|diesel|taxi|ride|cab|car|vehicle|ev charg\w+|bicycle)\b/],
  ['travel', /\b(flight|airline|hotel|airfare|travel|train ticket)\b/],
  ['entertainment', /\b(movie|cinema|concert|event ticket|video game|gaming|game)\b/],
  ['education', /\b(course|textbook|tuition|book|novel)\b/],
];
export function categoryOf(shop: string | null | undefined, ...texts: (string | null | undefined)[]): Category {
  for (const t of texts) { const s = t?.toLowerCase(), hit = s && KINDS.find(([, re]) => re.test(s)); if (hit) return hit[0]; }
  return brandOf(shop)?.category ?? 'other';
}

import type { Metadata } from "next";
import type { ReactNode } from "react";
import { PublicPage } from "../../components/public-page";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Ownback collects, why, who it shares it with, how long it keeps it, and how to get a copy or have it deleted.",
  alternates: { canonical: "/privacy" },
  robots: { index: true, follow: true },
};

const CONTACT = "contact@ownback.tech";
const mail = <a href={`mailto:${CONTACT}`}>{CONTACT}</a>;

/* Facts here must match database/data-privacy-and-security.md and docs/06. Change both together. */
const sections: { h: string; body: ReactNode }[] = [
  { h: "Who we are", body: <>
    <p>Ownback (the app, the website at ownback.tech and app.ownback.tech, and the Android and iOS apps) is run by <strong>Abhinil International</strong>, C-14/30 Swarn Path, Mansarovar, Jaipur, Rajasthan 302020, India. We decide how your personal data is used, so we are responsible for it (the &ldquo;data fiduciary&rdquo; under India&rsquo;s Digital Personal Data Protection Act, 2023).</p>
    <p>For any privacy question or request, email {mail}.</p>
  </> },
  { h: "What we collect", body: <>
    <p><strong>When you sign in:</strong> your email address and first name from Google (through Privy, our sign-in provider), the wallet addresses created for you, and the country your connection comes from, which we use to keep Ownback out of places where it isn&rsquo;t allowed.</p>
    <p><strong>When you add a purchase:</strong> the shop, item names, amount, currency, exchange rate and date. If you snap or upload a receipt, record a voice note or connect Gmail, the photo, audio or email is sent to a private AI model to read those details. <strong>We never store the photo, the audio or the email itself.</strong> We keep only the details above and an ID for the AI request.</p>
    <p><strong>When you save or buy:</strong> your rules (shares, jar sizes, fee limits), how each purchase was split into jars, your deposits, buys, sells and withdrawals, and the on-chain transaction IDs.</p>
    <p><strong>If you connect Gmail:</strong> a read-only access token, stored encrypted, and the IDs of the order emails we read. We only open emails from known shop senders.</p>
    <p><strong>If you turn on notifications:</strong> the push address your browser or phone gives us.</p>
    <p><strong>If you join our updates list</strong> on ownback.tech: your email address.</p>
    <p><strong>Usage data:</strong> the website counts page views with Vercel Web Analytics, which uses no cookies and doesn&rsquo;t identify you. When you arrive from a link in one of our videos, we also count which video and platform the link came from, and nothing about you. Our server logs record your user ID only, never your email, address, shop or amounts.</p>
    <p>We don&rsquo;t collect your contacts, location (beyond country), photo library, or anything from your phone other than what you choose to send.</p>
  </> },
  { h: "What we don't hold", body: <>
    <p>We never hold your wallet keys. With Google sign-in, Privy secures your wallet keys and only you can approve a transaction. With a seed phrase, the phrase stays encrypted on your device. We can&rsquo;t move your money; your vault contract can only pay you.</p>
  </> },
  { h: "Why we use it", body: <>
    <ul>
      <li>To run Ownback for you: sign you in, read your purchases, fill your jars, prepare buys for you to approve, and show your history and holdings.</li>
      <li>To keep Ownback safe and legal: stop fraud and abuse, check that buys go to your own wallet, and block countries where we can&rsquo;t operate.</li>
      <li>To send you what you asked for: notifications you turned on and, if you joined the list, product updates.</li>
    </ul>
    <p>We use your data because you asked us to provide the service, and on your consent when you sign up, connect Gmail or turn on notifications. You can withdraw that consent at any time (see &ldquo;Your choices&rdquo;). <strong>We don&rsquo;t sell your data, show you ads, or use it to train AI models.</strong></p>
  </> },
  { h: "Who we share it with", body: <>
    <p>Only the services we need to run Ownback, each for its own job:</p>
    <ul>
      <li><strong>Privy</strong>: sign-in and your embedded wallets (your email and wallet addresses).</li>
      <li><strong>Google</strong>: sign-in, and Gmail if you connect it.</li>
      <li><strong>0G</strong>: the private AI model that reads receipts, voice notes and order emails. It runs in private mode and doesn&rsquo;t keep what you send.</li>
      <li><strong>Neon</strong> (database), <strong>Render</strong> (our server) and <strong>Vercel</strong> (website and analytics): they store and process data for us under their own security terms.</li>
      <li><strong>Jupiter</strong> and <strong>Circle</strong>: the swap and cross-chain transfer services your approved buys go through. They see your wallet address and the amounts, as anyone on the network can.</li>
      <li><strong>Your browser or phone&rsquo;s push service</strong> (Google, Apple or Mozilla), if you turn on notifications.</li>
    </ul>
    <p>We may also share data if the law requires it, for example a valid order from an Indian court or authority, or to protect users from fraud.</p>
    <p>Some of these services run outside India. We only use providers that keep data secure, and we don&rsquo;t send data to any country the Indian government restricts.</p>
  </> },
  { h: "Public blockchains", body: <>
    <p>Deposits, buys, sells and withdrawals happen on public networks (Arc and Solana). Your wallet address and those transactions are public and permanent. That is how blockchains work, and we can&rsquo;t erase them. We never publish your email, name or shops next to your address. The buy proofs we write to Arkiv contain no personal data and expire after about 180 days.</p>
  </> },
  { h: "Gmail data", body: <>
    <p>Ownback&rsquo;s use of information received from Google APIs follows the <a href="https://developers.google.com/terms/api-services-user-data-policy" target="_blank" rel="noreferrer">Google API Services User Data Policy</a>, including the Limited Use requirements. We ask for read-only access, read only order emails from known shops, keep only the purchase details listed above, and never use Gmail data for ads, sell it, or let people read it except where you ask us to or the law requires. You can remove Ownback&rsquo;s access at any time in your <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">Google Account</a>, or email us and we&rsquo;ll delete our token and revoke it at Google.</p>
  </> },
  { h: "How long we keep it", body: <>
    <ul>
      <li>Photos, voice notes and email contents: never stored.</li>
      <li>Your account, purchases, rules and transaction history: as long as your account exists.</li>
      <li>Activity notifications: 180 days.</li>
      <li>Gmail token: until you disconnect Gmail or delete your account.</li>
      <li>Updates list: until you unsubscribe.</li>
    </ul>
    <p>When you delete your account, we delete all of it, including your transaction history, within 30 days. Copies in our database backups expire within a further 30 days.</p>
  </> },
  { h: "Your choices and rights", body: <>
    <ul>
      <li><strong>Get a copy:</strong> Settings → Download my data gives you everything we hold about you as a file.</li>
      <li><strong>Correct it:</strong> email us and we&rsquo;ll fix or remove the details.</li>
      <li><strong>Delete it:</strong> see <a href="/delete-account">Delete your account</a>.</li>
      <li><strong>Withdraw consent:</strong> remove Ownback&rsquo;s Gmail access in your Google Account, turn off notifications in your browser or phone settings, or unsubscribe from updates, at any time.</li>
      <li><strong>Nominate someone</strong> to exercise these rights for you if you die or can&rsquo;t act yourself: email us.</li>
    </ul>
    <p>We answer every request within 30 days.</p>
  </> },
  { h: "Security", body: <>
    <p>Data travels over encrypted connections. Gmail tokens are encrypted in our database. Sessions are stored on our server and can be revoked. Access to production data is limited to the people who run Ownback. If a breach affects your data, we will tell you and the Data Protection Board of India as the law requires.</p>
  </> },
  { h: "Age", body: <>
    <p>Ownback is only for adults (18 and over). We don&rsquo;t knowingly collect data from anyone younger. If you think a child has signed up, email us and we&rsquo;ll delete the account.</p>
  </> },
  { h: "Complaints", body: <>
    <p>Our Grievance Officer handles privacy complaints: Grievance Officer, Abhinil International, C-14/30 Swarn Path, Mansarovar, Jaipur, Rajasthan 302020, India, {mail}. We acknowledge within 48 hours and resolve within 30 days. If you&rsquo;re not satisfied, you can complain to the Data Protection Board of India.</p>
  </> },
  { h: "Changes", body: <>
    <p>If we change this policy, we&rsquo;ll update the date at the top, and tell you in the app before any change that affects how we use your data takes effect.</p>
  </> },
];

export default function Privacy() {
  return <PublicPage kicker="Your data" title="Privacy Policy" lede="What we collect, why, and how to get it back or deleted. In plain words." updated="2026-12-07">
    <div className="prose-list">{sections.map(s => <section key={s.h}><h2>{s.h}</h2>{s.body}</section>)}</div>
    <p className="fineprint">Also read the <a href="/terms">Terms</a> and the <a href="/risks">Risks</a>.</p>
  </PublicPage>;
}

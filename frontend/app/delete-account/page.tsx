import type { Metadata } from "next";
import { PublicPage } from "../../components/public-page";

export const metadata: Metadata = {
  title: "Delete your account",
  description: "How to delete your Ownback account and all the data we hold about you.",
  alternates: { canonical: "/delete-account" },
  robots: { index: true, follow: true },
};

const CONTACT = "contact@ownback.tech";
const subject = encodeURIComponent("Delete my Ownback account");

export default function DeleteAccount() {
  return <PublicPage kicker="Your data" title="Delete your account" lede="How to delete your Ownback account (Ownback, by Abhinil International) and everything we hold about you." updated="2026-12-07">
    <div className="prose-list">
      <section>
        <h2>1. Move your money out first</h2>
        <p>Deleting your account doesn&rsquo;t touch your money on the blockchain, but once your account is gone you can&rsquo;t reach your wallet through Ownback. Before you ask, withdraw the dollars in your jars and move any shares to a wallet you control. We can&rsquo;t do this for you, because we can&rsquo;t move your money.</p>
      </section>
      <section>
        <h2>2. Email us</h2>
        <p>Email <a href={`mailto:${CONTACT}?subject=${subject}`}>{CONTACT}</a> with the subject &ldquo;Delete my Ownback account&rdquo;, <strong>from the email address you sign in with</strong>. That&rsquo;s how we know the request is yours. If you signed in with a seed phrase, tell us your Ownback wallet address and we&rsquo;ll explain how to prove it&rsquo;s yours.</p>
      </section>
      <section>
        <h2>3. What happens next</h2>
        <p>We reply within 7 days to confirm, then delete your account within 30 days of your request and email you when it&rsquo;s done.</p>
      </section>
      <section>
        <h2>What we delete</h2>
        <ul>
          <li>Your account: email, name, wallet addresses, country and referral code.</li>
          <li>Every purchase: shops, items, amounts and dates.</li>
          <li>Your rules, jars, deposits, buys, sells, withdrawals and activity.</li>
          <li>Your Gmail connection (we also revoke it at Google), notification settings and share cards.</li>
          <li>Your sign-in record at Privy, our sign-in provider.</li>
        </ul>
        <p>Copies in our database backups expire within a further 30 days. We never stored your receipt photos, voice notes or emails, so there is nothing of those to delete.</p>
      </section>
      <section>
        <h2>What we can&rsquo;t delete</h2>
        <p>Transactions on public blockchains (Arc and Solana) are permanent and visible to anyone. They show wallet addresses and amounts, but not your name or email. Buy proofs on Arkiv hold no personal data and expire after about 180 days.</p>
      </section>
      <section>
        <h2>Delete only some data</h2>
        <p>To delete some data without closing your account, for example your purchase history or your Gmail connection, email us and say what to delete. You can remove Ownback&rsquo;s Gmail access yourself in your <a href="https://myaccount.google.com/permissions" target="_blank" rel="noreferrer">Google Account</a> at any time, and Settings → Download my data gives you a copy of everything first.</p>
      </section>
    </div>
    <p className="fineprint">More on how we handle your data: <a href="/privacy">Privacy Policy</a>.</p>
  </PublicPage>;
}

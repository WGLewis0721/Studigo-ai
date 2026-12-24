"use client";

import { useActionState, useEffect, useRef } from "react";
import { managePlanAction, startPlanAction, type PlanState } from "@/lib/actions/membership";
import type { Offer, PlanCard } from "@/lib/membership";

const NEWS = {
  paid: "Thank you. Every class is open now.",
  waiting: "Your payment is still being confirmed. Open this page again in a minute to see your plan."
};

export function MembershipCard({ card, offer, news = null }: { card: PlanCard; offer: Offer | "unreachable" | null; news?: keyof typeof NEWS | null }) {
  const section = useRef<HTMLElement>(null);
  const price = offer === "unreachable" ? null : offer;
  const [state, action, busy] = useActionState<PlanState>(card.action === "buy" ? startPlanAction : managePlanAction, {});

  // The door hides this page until it is answered, so the browser's own jump to #membership has nothing to land on yet.
  useEffect(() => {
    if (window.location.hash === "#membership") section.current?.scrollIntoView({ block: "start" });
  }, []);

  return (
    <section className="guMember" id="membership" ref={section} aria-labelledby="grown-ups-membership">
      <h2 className="guSectionTitle" id="grown-ups-membership">Your membership</h2>
      {news && <p className="guNote" role="status">{NEWS[news]}</p>}
      <div className="guMemberNow" data-warn={card.warn}>
        <h3>{card.title}</h3>
        {card.lines.map((line) => <p className="guBody" key={line}>{line}</p>)}
      </div>

      {card.action === "buy" && (
        <dl className="guMemberSides">
          <div>
            <dt>Free</dt>
            <dd>One class. Lessons, questions, this report, study plans, and packs to print or use with no internet.</dd>
          </div>
          <div data-full>
            <dt>Family plan{price && <span>{price.price}</span>}</dt>
            <dd>Every class your child takes, with all of that in each one.</dd>
          </div>
        </dl>
      )}

      {card.action === "apple" && <p className="guBody">You bought this through Apple. To change or stop it, open Settings on your iPhone or iPad, tap your name, then tap Subscriptions.</p>}
      {card.action === "buy" && !price && <p className="guBody">{offer ? "We could not reach the payment page just now. Try again in a moment." : "The family plan is not on sale yet."}</p>}
      {(card.action === "manage" || (card.action === "buy" && price)) && (
        <form action={action}>
          <button className={card.action === "buy" || card.warn ? "guButton" : "guButton guButtonQuiet"} disabled={busy}>
            {busy ? "Opening" : card.action === "buy" ? "Get the family plan" : card.warn ? "Update how you pay" : "Change or stop the plan"}
          </button>
          {card.action === "buy" && price && <p className="guBody guSmall">{price.price}. It renews {price.renewal} until you stop it, and you can stop it from this page. Stripe takes the payment. Studigo never sees your card.</p>}
          <p className="guError" role="alert">{state.error}</p>
        </form>
      )}
    </section>
  );
}

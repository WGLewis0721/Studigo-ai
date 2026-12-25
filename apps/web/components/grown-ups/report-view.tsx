import type { ClassReport, GrownUpsReport, ReportTopic, Tonight } from "@/lib/grown-ups-report";

export function TonightView({ tonight }: { tonight: Tonight | null }) {
  return (
    <section className="guTonight" aria-labelledby="grown-ups-tonight">
      <p className="guKicker" id="grown-ups-tonight">Tonight</p>
      {tonight ? (
        <>
          <p className="guLead">{tonight.suggestion}</p>
          <p className="guReason">{tonight.reason}</p>
        </>
      ) : (
        <p className="guLead">Nothing is due or slipping tonight.</p>
      )}
    </section>
  );
}

function Group({ title, note, items }: { title: string; note?: string; items: ReportTopic[] }) {
  if (items.length === 0) return null;
  return (
    <div className="guGroup">
      <h4 className="guGroupTitle">{title}</h4>
      {note && <p className="guGroupNote">{note}</p>}
      <ul className="guList">
        {items.map((item) => (
          <li key={item.topicId}>{item.title}</li>
        ))}
      </ul>
    </div>
  );
}

function ClassBlock({ klass }: { klass: ClassReport }) {
  const headingId = `grown-ups-class-${klass.roomId}`;
  return (
    <article className="guClass" aria-labelledby={headingId}>
      <h3 className="guClassTitle" id={headingId}>{klass.title}</h3>
      {klass.message && <p className="guNote" role="status">{klass.message}</p>}
      {(klass.state === "read" || klass.state === "nothing_practiced") && (
        <>
          <Group title="Slipped" note="Had it, then it slipped. It can come back." items={klass.slipped} />
          <Group title="Done on their own" items={klass.alone} />
          <Group title="Still known after a night away" items={klass.kept} />
          <Group title="Only with help so far" items={klass.withHelp} />
          <Group title="Started, not there yet" items={klass.tried} />
          <Group title="Not started yet" items={klass.notStarted} />
          <Group title="Pages missing" note="Add these class files again to keep going." items={klass.pagesMissing} />
        </>
      )}
    </article>
  );
}

export function ReportView({ classes, howKnown }: { classes: GrownUpsReport["classes"]; howKnown: string }) {
  return (
    <section className="guReport" aria-labelledby="grown-ups-report">
      <h2 className="guSectionTitle" id="grown-ups-report">What is done, and what slipped</h2>
      {classes.map((klass) => (
        <ClassBlock key={klass.roomId} klass={klass} />
      ))}
      <p className="guHow">{howKnown}</p>
    </section>
  );
}

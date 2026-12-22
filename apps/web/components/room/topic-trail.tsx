/** One mark for each topic in the guide, filled in as the student finishes them. */
export function TopicTrail({ done, total }: { done: number; total: number }) {
  return <div className="learnTrail" role="img" aria-label={`${done} of ${total} topics done`}>
    {Array.from({ length: total }, (_, index) => <i key={index} data-done={index < done} />)}
  </div>;
}

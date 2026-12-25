import type { ClassFacts } from "./facts";

/** What a round is about: its topic, or the whole class. */
export const playTopicOr = ({ title, topics }: Pick<ClassFacts, "title" | "topics">, topicIds: string[]): string => topicIds.length === 1 ? topics.find((topic) => topic.id === topicIds[0])?.title ?? title : title;

import { z } from "zod";

export const letters = ["A", "B", "C", "D"] as const;
export const difficulty = z.enum(["Easy", "Medium", "Hard"]);
export const identifier = z.string().regex(/^[a-zA-Z0-9_-]{1,80}$/);
const line = (max: number) => z.string().trim().min(1).max(max);
const option = line(160);
const image = z.union([z.literal(""), z.url().max(512).refine(url => /^https:\/\/[^\s<>"{}\[\]@]+$/i.test(url))]);
export const questionSchema = z.strictObject({
  id: identifier, text: line(500), options: z.tuple([option, option, option, option]),
  correct: z.enum(letters), explanation: z.string().max(600), difficulty,
  image, source: z.string().max(300), seconds: z.number().int().min(5).max(600),
  points: z.number().int().min(1).max(10000),
}).refine(q => new Set(q.options.map(o => o.toLowerCase())).size === 4, "Answer options must be distinct");
export const settingsSchema = z.strictObject({
  mode: z.enum(["classic", "speed", "streak", "team"]),
  minPercent: z.number().int().min(0).max(100), maxPercent: z.number().int().min(0).max(200),
  streakBonus: z.number().int().min(0).max(10000),
  participation: z.number().int().min(0).max(10000), autoAdvance: z.boolean(),
  revealOnTimeout: z.boolean().optional(), revealWhenAllAnswered: z.boolean().optional(), countdownNotice: z.boolean().optional(),
  showScores: z.boolean(), xp: z.number().int().min(0).max(100000),
  gold: z.number().int().min(0).max(100000), reward: z.string().max(250),
  teams: z.array(z.strictObject({ playerId: identifier, name: line(60) })).max(100),
}).refine(s => s.minPercent <= s.maxPercent && new Set(s.teams.map(t => t.playerId)).size === s.teams.length);
export const defaults: z.infer<typeof settingsSchema> = {
  mode: "classic", minPercent: 30, maxPercent: 100, streakBonus: 100, participation: 0,
  autoAdvance: false, showScores: false, xp: 0, gold: 0, reward: "", teams: [],
};
export const quizSchema = z.strictObject({
  title: line(120), description: z.string().max(1000), category: line(60), difficulty,
  tags: z.array(line(30)).max(12), settings: settingsSchema, questions: z.array(questionSchema).max(40),
}).refine(q => new Set(q.questions.map(item => item.id)).size === q.questions.length, "Question IDs must be unique");
export const publishedSchema = quizSchema.safeExtend({
  id: identifier, questions: z.array(questionSchema).min(1).max(40),
});
export const scoreSchema = z.strictObject({
  id: identifier, name: line(160), team: z.string().max(60), points: z.number().int().min(0).max(2147483647),
  correct: z.number().int().nonnegative(), incorrect: z.number().int().nonnegative(),
  unanswered: z.number().int().nonnegative(), averageMs: z.number().int().nonnegative(),
  longest: z.number().int().nonnegative(), accuracy: z.number().min(0).max(100),
});
export const snapshotSchema = z.strictObject({
  id: identifier, quizId: identifier, title: line(120), sequence: z.number().int().min(1).max(2147483647),
  phase: z.enum(["open", "paused", "closed", "revealed", "completed"]), index: z.number().int().nonnegative(),
  total: z.number().int().min(1).max(40), deadline: z.number().int().nonnegative(),
  remaining: z.number().int().nonnegative(), connected: z.number().int().nonnegative(),
  onlinePlayers: z.array(z.strictObject({ id: identifier, name: line(160) })).max(100).optional(),
  answered: z.number().int().nonnegative(), unanswered: z.number().int().nonnegative(),
  question: line(500), options: z.tuple([option, option, option, option]),
  correct: z.enum(letters).nullable(), distribution: z.tuple([z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative(), z.number().int().nonnegative()]).nullable(),
  scores: z.array(scoreSchema).max(100), startedAt: z.number().int().min(1).max(253402300799999),
  endedAt: z.number().int().min(0).max(253402300799999),
  answers: z.array(z.strictObject({ playerId: identifier, questionId: identifier,
    choice: z.enum(letters), at: z.number().int().min(1).max(253402300799999), elapsedMs: z.number().int().min(0).max(600000),
  })).max(4000).optional(),
}).refine(s => s.index < s.total && ((["open","paused","closed"].includes(s.phase)) ? s.correct === null && s.distribution === null : true)
  && (s.phase === "completed" ? s.endedAt >= s.startedAt : s.endedAt === 0)
  && (s.phase === "completed" || s.answers === undefined)
  && new Set(s.scores.map(p => p.id)).size === s.scores.length);
export type Quiz = z.infer<typeof quizSchema>;
export type Question = z.infer<typeof questionSchema>;
export type Snapshot = z.infer<typeof snapshotSchema>;
export type PublishedQuiz = z.infer<typeof publishedSchema>;
